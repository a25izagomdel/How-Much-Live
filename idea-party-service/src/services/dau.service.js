// Fase 4: el servidor genera el dau, resol el moviment i desa les posicions
// dins d'una única transacció. El client només envia ROLL_DICE (sense valor).
// El guard `tirant` del Map es revalida aquí, DINS de la transacció, mitjançant
// el callback `validarTirant` que injecta la capa WS.
const { ErrorDomini } = require("../utils/app-error.js");
const { generarValorDau } = require("../utils/dau.js");
const { avancarPosicio } = require("../utils/moviment.js");
const { codiEfecteCasella } = require("./moviment.service.js");
const { TiradaRepository } = require("../repositories/tirada.repository.js");
const {
    obtenirConnexio: obtenirConnexioPool,
    alliberarConnexio: alliberarConnexioPool
} = require("../utils/pool.js");

class DauService {
    constructor({
        repositori,
        moviment,
        randomInt,
        obtenirConnexio,
        alliberarConnexio
    } = {}) {
        this.repositori = repositori || new TiradaRepository();
        this.moviment = moviment || null;
        this.randomInt = randomInt || ((max) => require("node:crypto").randomInt(max));
        this.obtenirConnexio = obtenirConnexio || obtenirConnexioPool;
        this.alliberarConnexio = alliberarConnexio || alliberarConnexioPool;
    }

    async ambTransaccio(fn, { abansCommit } = {}) {
        const conn = await this.obtenirConnexio();
        try {
            await conn.beginTransaction();
            const resultat = await fn(conn);
            // Revalidació final abans del commit: si el timeout de dau ha
            // canviat la fase mentre s'esperaven els bloquejos, no es confirma
            // cap escriptura ni es difon res després.
            if (typeof abansCommit === "function") await abansCommit(conn);
            await conn.commit();
            return resultat;
        } catch (error) {
            try {
                await conn.rollback();
            } catch {
                // Conservam l'error original si la connexió ja és invalidada.
            }
            throw error;
        } finally {
            this.alliberarConnexio(conn);
        }
    }

    async tirar({ codi_partida, id_jugador, validarTirant } = {}) {
        if (!Number.isInteger(id_jugador) || id_jugador <= 0) {
            throw new ErrorDomini("NO_DICE_RIGHT", 403, "Tirada sense jugador vàlid");
        }
        const moviment = this.moviment;
        if (!moviment) {
            throw new ErrorDomini("SERVER_ERROR", 503, "Resolució de moviment no disponible");
        }

        return this.ambTransaccio(async (conn) => {
            // Revalidació dins de la transacció: si el guard de la sala ha
            // canviat mentre s'esperava la connexió, la tirada es rebutja i es
            // fa rollback sense escriure res.
            if (typeof validarTirant === "function") validarTirant(conn);

            const partida = await this.repositori.bloquejarPartida(codi_partida, conn); // 1
            if (!partida) {
                throw new ErrorDomini("ROOM_NOT_FOUND", 404, "Sala no trobada");
            }
            if (partida.estat !== "en curs") {
                throw new ErrorDomini("GAME_NOT_STARTED", 409, "La partida no està en curs");
            }

            const tablero = await this.repositori.bloquejarTablero(codi_partida, conn); // 2
            if (!tablero) {
                throw new ErrorDomini("SERVER_ERROR", 503, "Taulell no disponible");
            }
            const caselles = await this.repositori.bloquejarCaselles(tablero.id_tablero, conn); // 3
            const jugadors = await this.repositori.bloquejarJugadors(codi_partida, conn); // 4
            const jugador = jugadors.find((item) => item.id_jugador === id_jugador);
            if (!jugador) {
                throw new ErrorDomini("NOT_IN_ROOM", 403, "El jugador no pertany a la sala");
            }

            const torn = await this.repositori.bloquejarTornObert(codi_partida, conn); // 5
            const num_torn = torn?.numero ?? null;

            const valor = generarValorDau(this.randomInt);
            const longitud = Number(tablero.longitud);
            const posicio_from = Number(jugador.posicio);
            const res = moviment.resoldre({
                id_jugador,
                valor,
                longitud,
                posicio_from,
                jugadors,
                tirades_pendents: 0, // el Map és l'autoritat del dret; vegeu tiradesRestants
                codi_efecte: codiEfecteCasella(
                    caselles,
                    avancarPosicio(posicio_from, valor, longitud)
                )
            });

            // Només s'escriuen les posicions que canvien realment. Totes les
            // escriptures van dins de la mateixa transacció, abans del commit.
            for (const movimentJugador of res.moviments) {
                if (movimentJugador.posicio_from !== movimentJugador.posicio_to) {
                    await this.repositori.desarPosicio(
                        movimentJugador.id_jugador,
                        movimentJugador.posicio_to,
                        conn
                    );
                }
            }

            return {
                valor,
                id_jugador,
                num_torn,
                posicio_from: res.posicio_from,
                posicio_to: res.posicio_to,
                moviments: res.moviments,
                efecte: res.efecte,
                // El dret real el descompta la capa WS al Map; aquí només es
                // calcula l'ajust de l'efecte (tirada addicional / pèrdua).
                deltaTirades: res.deltaTirades,
                modalitat: res.modalitat,
                es_meta: res.posicio_to === longitud
            };
        }, {
            abansCommit: (conn) => {
                if (typeof validarTirant === "function") validarTirant(conn);
            }
        });
    }
}

module.exports = { DauService };
