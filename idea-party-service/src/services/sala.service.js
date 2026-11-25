// Servei de sales IDEA PARTY. Totes les regles d'autoritat i d'estat es
// comproven aquí, dins de transaccions i amb bloqueig de la partida. El Map en
// memòria només es muta després de fer commit (ho fan el controlador i el WS).
const crypto = require("node:crypto");

const SalaRepository = require("../repositories/sala.repository.js");
const AppError = require("../utils/app-error.js");
const { ErrorDomini } = AppError;
const {
    generarCodiPartida,
    generarToken,
    INTENTS_CODI
} = require("../utils/codi.js");
const { assignarSimbols, MAX_JUGADORS } = require("../utils/simbols.js");
const {
    obtenirConnexio: obtenirConnexioPool,
    alliberarConnexio: alliberarConnexioPool
} = require("../utils/pool.js");

// Comparació de tokens en temps constant: mateixa codificació utf8 i control
// previ de longitud (timingSafeEqual exigeix buffers de la mateixa mida).
function tokenCoincideix(esperat, rebut) {
    const bufEsperat = Buffer.from(String(esperat ?? ""), "utf8");
    const bufRebut = Buffer.from(String(rebut ?? ""), "utf8");
    if (bufEsperat.length !== bufRebut.length) return false;
    return crypto.timingSafeEqual(bufEsperat, bufRebut);
}

function configuracioDe(partida) {
    return {
        id_categoria: partida.id_categoria ?? null,
        longitud_taulell: partida.longitud_taulell,
        num_torns: partida.num_torns
    };
}

class SalaService {
    constructor({
        repositori,
        randomInt,
        uuid,
        obtenirConnexio,
        alliberarConnexio,
        esCodiEnUs,
        ara,
        catalog,
        tornService
    } = {}) {
        this.repositori = repositori || new SalaRepository();
        this.catalog = catalog || null;
        // Fase 3: si hi ha servei de torns, la primera pregunta s'obre dins
        // d'aquesta mateixa transacció. Sense ell es manté el comportament de
        // Fase 2 (útil per a les proves del contracte antic).
        this.tornService = tornService || null;
        this.randomInt = randomInt || crypto.randomInt;
        this.uuid = uuid || crypto.randomUUID;
        this.obtenirConnexio = obtenirConnexio || obtenirConnexioPool;
        this.alliberarConnexio = alliberarConnexio || alliberarConnexioPool;
        this.esCodiEnUs = esCodiEnUs || (() => false);
        this.ara = ara || (() => new Date().toISOString().slice(0, 10));
    }

    // commit / rollback / release sempre en ordre, sense transaccions
    // distribuïdes amb game-service.
    async ambTransaccio(fn) {
        const conn = await this.obtenirConnexio();
        try {
            await conn.beginTransaction();
            const resultat = await fn(conn);
            await conn.commit();
            return resultat;
        } catch (error) {
            try {
                await conn.rollback();
            } catch {
                // Si la connexió ja és invalidada, conservam l'error original.
            }
            throw error;
        } finally {
            this.alliberarConnexio(conn);
        }
    }

    // Codi únic: es comprova al Map (callback) i amb UNIQUE a la taula, dins
    // de la mateixa transacció. Reintenta fins a INTENTS_CODI.
    async triarCodi(conn) {
        for (let intent = 0; intent < INTENTS_CODI; intent++) {
            const codi = generarCodiPartida(this.randomInt);
            if (this.esCodiEnUs(codi)) continue;
            if (await this.repositori.findPartida(codi, conn)) continue;
            return codi;
        }
        throw new ErrorDomini("SERVER_ERROR", 503, "No s'ha pogut generar un codi de sala");
    }

    // Crea PARTIDA + TABLERO + CASILLES + host en una sola transacció.
    // Ordre d'inserció: IDEA_PARTIDA → IDEA_TABLERO → IDEA_CASILLA → IDEA_JUGADOR.
    async crearSala(dades) {
        return this.ambTransaccio(async (conn) => {
            const codi_partida = await this.triarCodi(conn);
            const token = generarToken(this.uuid);

            const id_partida = await this.repositori.insertPartida({
                codi_partida,
                id_categoria: dades.id_categoria,
                longitud_taulell: dades.longitud_taulell,
                num_torns: dades.num_torns
            }, conn);

            const id_tablero = await this.repositori.insertTablero(
                id_partida,
                dades.longitud_taulell,
                conn
            );
            await this.repositori.insertCaselles(
                id_tablero,
                dades.longitud_taulell,
                conn
            );

            const id_jugador = await this.repositori.insertJugador({
                codi_partida,
                nom: dades.nom,
                token,
                role: "host"
            }, conn);

            return {
                codi_partida,
                id_participant: id_jugador,
                token,
                estat: "esperant",
                configuracio: configuracioDe({
                    id_categoria: dades.id_categoria,
                    longitud_taulell: dades.longitud_taulell,
                    num_torns: dades.num_torns
                }),
                mode: "idea-party"
            };
        });
    }

    async obtenirSala(codi_partida) {
        const partida = await this.repositori.findPartida(codi_partida);
        if (!partida) {
            throw new ErrorDomini("ROOM_NOT_FOUND", 404, "Sala no trobada");
        }

        const [count, host] = await Promise.all([
            this.repositori.comptarJugadors(codi_partida),
            this.repositori.findHost(codi_partida)
        ]);

        return {
            codi_partida: partida.codi_partida,
            estat: partida.estat,
            count,
            hostId: host ? host.id_jugador : null,
            configuracio: configuracioDe(partida),
            mode: "idea-party"
        };
    }

    // Unió per token (reconnexió) o per nom (sala esperant). Bloqueja la
    // partida amb FOR UPDATE abans de qualsevol decisió sobre l'estat.
    async unirJugador({ codi_partida, nom, id_participant, token }) {
        return this.ambTransaccio(async (conn) => {
            const partida = await this.repositori.bloquejarPartida(codi_partida, conn); // 1
            if (!partida) {
                throw new ErrorDomini("ROOM_NOT_FOUND", 404, "Sala no trobada");
            }

            const tablero = await this.repositori.bloquejarTablero(codi_partida, conn); // 2
            if (tablero) {
                await this.repositori.bloquejarCaselles(tablero.id_tablero, conn); // 3
            }

            if (id_participant !== undefined && id_participant !== null) {
                if (!token) {
                    throw new ErrorDomini("TOKEN_REQUIRED", 400, "Cal el token privat");
                }
                const jugador = await this.repositori.findJugadorById(id_participant, conn); // 4
                if (!jugador || !tokenCoincideix(jugador.rejoin_token, token)) {
                    throw new ErrorDomini("INVALID_TOKEN", 403, "Token privat no vàlid");
                }
                if (jugador.codi_partida !== codi_partida) {
                    throw new ErrorDomini("PARTICIPANT_MISMATCH", 403, "El jugador no pertany a aquesta sala");
                }
                return { jugador, partida, tablero, nou: false };
            }

            if (!nom) {
                throw new ErrorDomini("NAME_REQUIRED", 400, "Cal un nom per unir-s'hi");
            }
            if (partida.estat !== "esperant") {
                throw new ErrorDomini("GAME_STARTED", 409, "La partida ja ha començat");
            }

            const existent = await this.repositori.findJugadorByNom(codi_partida, nom, conn); // 4
            if (existent) {
                throw new ErrorDomini("NAME_IN_USE", 409, "Aquest nom ja està en ús");
            }

            const count = await this.repositori.comptarJugadors(codi_partida, conn); // 4
            if (count >= MAX_JUGADORS) {
                throw new ErrorDomini("SERVER_ERROR", 409, "La sala està plena (màxim 8 jugadors)");
            }

            const id_jugador = await this.repositori.insertJugador({
                codi_partida,
                nom,
                token: generarToken(this.uuid),
                role: "jugador"
            }, conn);
            const jugador = await this.repositori.findJugadorById(id_jugador, conn);

            return { jugador, partida, tablero, nou: true };
        });
    }

    // Només l'host d'una sala esperant pot iniciar. Assigna símbols únics i
    // estables desats a IDEA_JUGADOR i retorna el taulell complet.
    async iniciarPartida(codi_partida, id_participant) {
        // El catàleg és un pool readonly separat: es llegeix abans de la
        // transacció d'escriptura. Si no n'hi ha prou, es falla sense haver
        // tocat l'estat de la partida ni haver pres cap bloqueig.
        let preguntes = null;
        if (this.tornService && this.catalog) {
            const configuracio = await this.repositori.findPartida(codi_partida);
            if (!configuracio) {
                throw new ErrorDomini("ROOM_NOT_FOUND", 404, "Sala no trobada");
            }
            preguntes = await this.catalog.seleccionarPreguntes({
                id_categoria: configuracio.id_categoria,
                quantitat: configuracio.num_torns,
                usades: new Set()
            });
        }

        return this.ambTransaccio(async (conn) => {
            const partida = await this.repositori.bloquejarPartida(codi_partida, conn); // 1
            if (!partida) {
                throw new ErrorDomini("ROOM_NOT_FOUND", 404, "Sala no trobada");
            }
            if (partida.estat !== "esperant") {
                throw new ErrorDomini("GAME_STARTED", 409, "La partida ja ha començat");
            }

            const tablero = await this.repositori.bloquejarTablero(codi_partida, conn); // 2
            if (!tablero) {
                throw new AppError(500, "No s'ha pogut iniciar la partida");
            }
            const caselles = await this.repositori.bloquejarCaselles(tablero.id_tablero, conn); // 3
            const jugadors = await this.repositori.bloquejarJugadors(codi_partida, conn); // 4

            const host = jugadorHost(jugadors);
            if (!host) {
                throw new ErrorDomini("NO_HOST", 409, "La sala no té amfitrió");
            }
            if (host.id_jugador !== id_participant) {
                throw new ErrorDomini("NOT_HOST", 403, "Només l'amfitrió pot iniciar la partida");
            }
            if (jugadors.length > MAX_JUGADORS) {
                throw new ErrorDomini("SERVER_ERROR", 409, "Massa jugadors a la sala");
            }

            const simbols = assignarSimbols(jugadors.length, this.randomInt);
            const mapaSimbols = {};
            const posicions = {};

            for (let i = 0; i < jugadors.length; i++) {
                const jugador = jugadors[i];
                await this.repositori.desarSimbol(jugador.id_jugador, simbols[i], conn);
                mapaSimbols[jugador.id_jugador] = simbols[i];
                posicions[jugador.id_jugador] = 1;
            }

            await this.repositori.activarPartida(codi_partida, this.ara(), conn);

            // Obertura atòmica del primer torn (bloqueig 5: IDEA_TURNO), abans
            // del commit. Si falla, la transacció sencera fa rollback.
            let torn = null;
            if (preguntes && preguntes.length > 0) {
                torn = await this.tornService.prepararPrimerTorn(conn, {
                    id_partida: partida.id_partida,
                    numero: 1,
                    pregunta: preguntes[0]
                });
            }

            return {
                codi_partida,
                torn,
                preguntes: preguntes || [],
                estat: "en curs",
                configuracio: configuracioDe(partida),
                num_torns: partida.num_torns,
                taulell: {
                    id_tablero: tablero.id_tablero,
                    longitud: tablero.longitud,
                    caselles: caselles.map((casella) => ({
                        numero: casella.numero,
                        tipus: casella.tipus
                    }))
                },
                simbols: mapaSimbols,
                posicions,
                mode: "idea-party"
            };
        });
    }

    // Traspàs diferit de l'host després de la gràcia (D-11).
    async transferirHost(codi_partida, id_nou_host, { validarTraspas } = {}) {
        return this.ambTransaccio(async (conn) => {
            const partida = await this.repositori.bloquejarPartida(codi_partida, conn); // 1
            if (!partida) {
                throw new ErrorDomini("ROOM_NOT_FOUND", 404, "Sala no trobada");
            }
            const tablero = await this.repositori.bloquejarTablero(codi_partida, conn); // 2
            if (tablero) {
                await this.repositori.bloquejarCaselles(tablero.id_tablero, conn); // 3
            }
            const jugadors = await this.repositori.bloquejarJugadors(codi_partida, conn); // 4
            const destinatari = jugadors.find((j) => j.id_jugador === id_nou_host);
            if (!destinatari) {
                throw new ErrorDomini("NO_HOST", 409, "No hi ha cap jugador connectat");
            }
            // Validació de concurrència dins de la transacció, just abans
            // d'escriure: si llança, ambTransaccio fa rollback i propaga.
            if (typeof validarTraspas === "function") {
                await validarTraspas();
            }
            await this.repositori.transferirHost(codi_partida, id_nou_host, conn);
            return { id_host: id_nou_host, nom_host: destinatari.nom };
        });
    }
}

function jugadorHost(jugadors) {
    return jugadors.find((jugador) => jugador.role === "host") || null;
}

module.exports = SalaService;
