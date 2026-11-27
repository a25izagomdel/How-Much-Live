// Servei de torns de Fase 3 + finalització de Fase 4. Tota l'autoritat (pregunta,
// solució, distància, classificació i tirades) està aquí. El Map només es muta
// després del commit. B-1: el tancament del torn i l'obertura del següent
// comparteixen UNA transacció (tancarIObrir), de manera que un error en
// l'obertura fa rollback del tancament i no deixa la BD tancada amb el Map obert.
const { ErrorDomini } = require("../utils/app-error.js");
const { aBigInt, aDecimal, distanciaBigInt } = require("../utils/bigint.js");
const { classificar, projectarResultats } = require("../utils/classificacio.js");
const { aplicarModalitatPregunta } = require("../utils/rang-modalitat.js");
const TornRepository = require("../repositories/torn.repository.js");
const {
    obtenirConnexio: obtenirConnexioPool,
    alliberarConnexio: alliberarConnexioPool
} = require("../utils/pool.js");

function deadlineDb(ms) {
    return new Date(ms).toISOString().slice(0, 19).replace("T", " ");
}

// `deadline_vot` s'emmagatzema en UTC amb precisió de segon. Se tolera un segon
// per no rebutjar respostes en l'últim instant abans que el timer en memòria
// hagi fet el tancament. Null-safe: els dobles de proves poden no portar deadline.
const TOLERANCIA_DEADLINE_MS = 1000;
function deadlineVencida(deadline, araMs) {
    if (deadline === null || deadline === undefined || deadline === "") return false;
    let ms;
    if (deadline instanceof Date) {
        ms = deadline.getTime();
    } else {
        const text = String(deadline);
        const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)
            ? `${text.replace(" ", "T")}Z`
            : text;
        ms = new Date(iso).getTime();
    }
    return Number.isFinite(ms) && araMs() > ms + TOLERANCIA_DEADLINE_MS;
}

class TornService {
    constructor({
        repositori,
        catalog,
        randomInt,
        araMs,
        obtenirConnexio,
        alliberarConnexio,
        tempsVotMs
    } = {}) {
        this.repositori = repositori || new TornRepository();
        this.catalog = catalog || null;
        this.randomInt = randomInt || ((max) => require("node:crypto").randomInt(max));
        this.araMs = araMs || (() => Date.now());
        this.obtenirConnexio = obtenirConnexio || obtenirConnexioPool;
        this.alliberarConnexio = alliberarConnexio || alliberarConnexioPool;
        this.tempsVotMs = Number.isInteger(tempsVotMs) && tempsVotMs > 0
            ? tempsVotMs
            : 60000;
    }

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
                // Conservam l'error original si la connexió ja és invalidada.
            }
            throw error;
        } finally {
            this.alliberarConnexio(conn);
        }
    }

    // Cridat des de dins de la transacció d'iniciarPartida, després d'haver
    // bloquejat PARTIDA → TABLERO → CASILLA → JUGADOR (ordre 1..4). Aquí es
    // bloqueja TURNO (5) i s'escriuen TURNO i PREGUNTA abans del commit.
    async prepararPrimerTorn(conn, { id_partida, numero = 1, pregunta, modalitat = null } = {}) {
        if (!pregunta) {
            throw new ErrorDomini("NO_QUESTIONS", 503, "No hi ha pregunta per al torn");
        }
        const oberts = await this.repositori.bloquejarTornsPartida(id_partida, conn); // 5
        if (oberts.length > 0) {
            throw new ErrorDomini("TURN_NOT_OPEN", 409, "Ja hi ha un torn obert");
        }

        const preguntaAplicada = aplicarModalitatPregunta(pregunta, modalitat);
        const deadline_vot = deadlineDb(this.araMs() + this.tempsVotMs);
        const id_turno = await this.repositori.insertTorn({
            id_partida,
            numero,
            id_pregunta: preguntaAplicada.id_pregunta,
            modalitat,
            deadline_vot
        }, conn);
        await this.repositori.insertPregunta(id_turno, preguntaAplicada, conn);

        return {
            id_turno,
            numero,
            estat: "obert",
            deadline_vot,
            durada_vot_ms: this.tempsVotMs,
            modalitat,
            pregunta: this.catalog.preguntaPublica(preguntaAplicada)
        };
    }

    // Helpers interns: reben la connexió ja dins d'una transacció. Les crides
    // públiques els embolcallen amb ambTransaccio(); tancarIObrir() els crida
    // tots dos dins d'una SOLA transacció.
    async _obrirTornAmbConnexio(conn, codi_partida, pregunta, { modalitat = null } = {}) {
        const partida = await this.repositori.bloquejarPartida(codi_partida, conn); // 1
        if (!partida) {
            throw new ErrorDomini("ROOM_NOT_FOUND", 404, "Sala no trobada");
        }
        if (partida.estat === "acabada") {
            throw new ErrorDomini("TURN_LIMIT", 409, "La partida ja ha acabat");
        }

        const tablero = await this.repositori.bloquejarTablero(codi_partida, conn); // 2
        if (tablero) {
            await this.repositori.bloquejarCaselles(tablero.id_tablero, conn); // 3
        }
        await this.repositori.bloquejarJugadors(codi_partida, conn); // 4

        const oberts = await this.repositori.bloquejarTornsPartida(partida.id_partida, conn); // 5
        if (oberts.length > 0) {
            throw new ErrorDomini("TURN_NOT_OPEN", 409, "Ja hi ha un torn obert");
        }

        const numero = await this.repositori.maxNumeroTorn(partida.id_partida, conn);
        const seguent = numero + 1;
        if (seguent > Number(partida.num_torns)) {
            throw new ErrorDomini("TURN_LIMIT", 409, "S'han exhaurit els torns");
        }
        if (!pregunta) {
            throw new ErrorDomini("NO_QUESTIONS", 503, "No hi ha pregunta per al torn");
        }

        const preguntaAplicada = aplicarModalitatPregunta(pregunta, modalitat);
        const deadline_vot = deadlineDb(this.araMs() + this.tempsVotMs);
        const id_turno = await this.repositori.insertTorn({
            id_partida: partida.id_partida,
            numero: seguent,
            id_pregunta: preguntaAplicada.id_pregunta,
            modalitat,
            deadline_vot
        }, conn);
        await this.repositori.insertPregunta(id_turno, preguntaAplicada, conn);

        return {
            id_turno,
            numero: seguent,
            estat: "obert",
            deadline_vot,
            durada_vot_ms: this.tempsVotMs,
            modalitat,
            pregunta: this.catalog.preguntaPublica(preguntaAplicada)
        };
    }

    async _tancarAmbConnexio(conn, codi_partida) {
        const partida = await this.repositori.bloquejarPartida(codi_partida, conn); // 1
        if (!partida) {
            throw new ErrorDomini("ROOM_NOT_FOUND", 404, "Sala no trobada");
        }

        const tablero = await this.repositori.bloquejarTablero(codi_partida, conn); // 2
        if (tablero) {
            await this.repositori.bloquejarCaselles(tablero.id_tablero, conn); // 3
        }
        const jugadors = await this.repositori.bloquejarJugadors(codi_partida, conn); // 4

        const torn = await this.repositori.bloquejarTornObert(codi_partida, conn); // 5
        const esUltimTorn = (numero) => Number(numero) >= Number(partida.num_torns);
        if (!torn) {
            // No es pot deduir el número de l'últim torn d'un torn inexistent:
            // tancarIObrir() rep `ultim_torn` de la capa WS, que sí que el té
            // calculat a BD en tancar la pregunta.
            return { jaTancat: true };
        }

        const respostes = await this.repositori.bloquejarRespostes(torn.id_turno, conn); // 6
        const pregunta = await this.repositori.findPreguntaInterna(torn.id_turno, conn);
        if (!pregunta) {
            throw new ErrorDomini("QUESTION_NOT_FOUND", 503, "Pregunta no disponible");
        }

        const perResposta = new Map(respostes.map((resposta) => [
            Number(resposta.id_jugador),
            resposta
        ]));
        // D-16: qui no ha respost també apareix al resultat amb `haRespost:
        // false`. `classificar()` ja deixa els valors null al final i no els
        // dona tirada, així que la regla de joc no canvia: només es fa visible
        // que s'ha quedat a la seva casella.
        const classificats = classificar(jugadors.map((jugador) => {
            const resposta = perResposta.get(Number(jugador.id_jugador));
            if (!resposta) {
                return {
                    id_jugador: jugador.id_jugador,
                    nom: jugador.nom ?? null,
                    simbol: jugador.simbol ?? null,
                    valor_estimat: null,
                    distancia: null
                };
            }
            return {
                id_jugador: jugador.id_jugador,
                nom: jugador.nom ?? null,
                simbol: jugador.simbol ?? null,
                valor_estimat: String(resposta.valor_estimat),
                distancia: String(resposta.distancia)
            };
        }));

        const actualitzats = await this.repositori.tancarTorn(torn.id_turno, conn);
        if (actualitzats === 0) {
            return { jaTancat: true };
        }

        // D-06: la partida NO es marca acabada aquí. El tancament de la pregunta
        // obre la fase de daus; la victòria / fi per torns es decideix en acabar
        // aquesta fase i es desa amb finalitzar()/tancarIObrir().
        const ultim_torn = esUltimTorn(torn.numero);
        return {
            jaTancat: false,
            torn: {
                id_turno: torn.id_turno,
                numero: torn.numero,
                modalitat: torn.modalitat ?? null
            },
            ...projectarResultats(classificats),
            classificats,
            ultim_torn,
            estat_partida: partida.estat,
            resposta_correcta: aDecimal(pregunta.resposta_correcta),
            unitat: pregunta.unitat ?? null,
            enunciat: pregunta.enunciat
        };
    }

    // Obre el torn següent en la seva pròpia transacció. La pregunta ve de la
    // cua en memòria de la sala.
    async obrirTorn(codi_partida, pregunta, opcions = {}) {
        return this.ambTransaccio((conn) => (
            this._obrirTornAmbConnexio(conn, codi_partida, pregunta, opcions)
        ));
    }

    // Tancament únic de la pregunta. Si ja no hi ha cap torn obert torna
    // jaTancat: true perquè host, timeout i última resposta siguin idempotents.
    async tancar(codi_partida, { validar } = {}) {
        return this.ambTransaccio(async (conn) => {
            // END_TURN revalida el rol d'host DINS de la transacció: un canvi
            // de rol o de sala entre la comprovació del Map i el bloqueig fa
            // rollback sense tancar res.
            if (typeof validar === "function") validar(conn);
            return this._tancarAmbConnexio(conn, codi_partida);
        });
    }

    // B-1: tanca el torn obert (si encara n'hi ha) i obre el següent DINS DE LA
    // MATEIXA TRANSACCIÓ. Si l'obertura falla, el tancament també fa rollback:
    // no queda una BD tancada amb el Map en estat "obert". `final` marca la
    // partida com a acabada a la mateixa transacció (D-06).
    async tancarIObrir(codi_partida, preguntaSeguent, {
        modalitat = null,
        final = false,
        ultim_torn = false,
        validar
    } = {}) {
        return this.ambTransaccio(async (conn) => {
            if (typeof validar === "function") validar(conn);
            const tancat = await this._tancarAmbConnexio(conn, codi_partida);

            if (final) {
                await this.repositori.marcarPartidaAcabada(codi_partida, conn);
                return {
                    ...tancat,
                    final: true,
                    tornSeguent: null,
                    estat_partida: "acabada"
                };
            }

            if (tancat.jaTancat && ultim_torn === true) {
                await this.repositori.marcarPartidaAcabada(codi_partida, conn);
                return {
                    ...tancat,
                    final: true,
                    tornSeguent: null,
                    estat_partida: "acabada"
                };
            }

            const tornSeguent = await this._obrirTornAmbConnexio(
                conn,
                codi_partida,
                preguntaSeguent,
                { modalitat }
            );
            return {
                ...tancat,
                final: false,
                tornSeguent,
                estat_partida: "en curs"
            };
        });
    }

    async responder(codi_partida, id_jugador, valor_estimat) {
        // El DTO ja ha validat la cadena; es revalida aquí per si el servei es
        // crida directament. Mai es converteix a Number.
        if (aBigInt(valor_estimat) === null) {
            throw new ErrorDomini("INVALID_ANSWER", 400, "Estimació BIGINT no vàlida");
        }

        return this.ambTransaccio(async (conn) => {
            const partida = await this.repositori.bloquejarPartida(codi_partida, conn); // 1
            if (!partida) {
                throw new ErrorDomini("ROOM_NOT_FOUND", 404, "Sala no trobada");
            }
            if (partida.estat !== "en curs") {
                throw new ErrorDomini("GAME_NOT_STARTED", 409, "La partida no està en curs");
            }

            const tablero = await this.repositori.bloquejarTablero(codi_partida, conn); // 2
            if (tablero) {
                await this.repositori.bloquejarCaselles(tablero.id_tablero, conn); // 3
            }
            const jugadors = await this.repositori.bloquejarJugadors(codi_partida, conn); // 4
            if (!jugadors.some((jugador) => jugador.id_jugador === id_jugador)) {
                throw new ErrorDomini("NOT_IN_ROOM", 403, "El jugador no pertany a la sala");
            }

            const torn = await this.repositori.bloquejarTornObert(codi_partida, conn); // 5
            if (!torn) {
                throw new ErrorDomini("TURN_NOT_OPEN", 409, "No hi ha cap pregunta oberta");
            }
            // Revalidació del termini DINS de la transacció: si el timer en memòria
            // s'ha perdut (sala buiada en vèncer), cap resposta tardana pot obrir
            // una fila nova en un torn que ja hauria d'estar tancat.
            if (deadlineVencida(torn.deadline_vot, this.araMs)) {
                throw new ErrorDomini("TURN_NOT_OPEN", 409, "La pregunta ja ha vencut");
            }

            const respostes = await this.repositori.bloquejarRespostes(torn.id_turno, conn); // 6
            if (respostes.some((resposta) => resposta.id_jugador === id_jugador)) {
                throw new ErrorDomini("ALREADY_ANSWERED", 409, "Ja has respost aquesta pregunta");
            }

            const pregunta = await this.repositori.findPreguntaInterna(torn.id_turno, conn);
            if (!pregunta || aBigInt(pregunta.resposta_correcta) === null) {
                throw new ErrorDomini("QUESTION_NOT_FOUND", 503, "Pregunta no disponible");
            }

            const minim = aBigInt(pregunta.minimo);
            const maxim = aBigInt(pregunta.maximo);
            const valor = aBigInt(valor_estimat);
            if (minim !== null && maxim !== null && valor !== null &&
                (valor < minim || valor > maxim)) {
                throw new ErrorDomini(
                    "ANSWER_OUT_OF_RANGE",
                    400,
                    "L'estimació està fora del rang permès per aquesta pregunta"
                );
            }

            const distancia = distanciaBigInt(valor_estimat, pregunta.resposta_correcta);
            if (distancia === null) {
                throw new ErrorDomini(
                    "TURN_LIMIT",
                    400,
                    "La distància excedeix el rang BIGINT"
                );
            }

            try {
                await this.repositori.insertResposta({
                    id_turno: torn.id_turno,
                    id_jugador,
                    valor_estimat: String(valor_estimat),
                    distancia: distancia.toString()
                }, conn);
            } catch (error) {
                if (error?.code === "ER_DUP_ENTRY") {
                    throw new ErrorDomini("ALREADY_ANSWERED", 409, "Ja has respost aquesta pregunta");
                }
                throw error;
            }

            return {
                torn: {
                    id_turno: torn.id_turno,
                    numero: torn.numero
                },
                valor_estimat: String(valor_estimat),
                distancia: distancia.toString(),
                totalRespostes: respostes.length + 1
            };
        });
    }
}

module.exports = { TornService, deadlineDb };
