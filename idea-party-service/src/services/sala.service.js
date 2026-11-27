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
const { CODIS_EFECTE, obtenirEfecte } = require("../utils/efectes.js");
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

function esDupEntry(error) {
    const codi = error?.code || error?.parent?.code || error?.original?.code;
    return codi === "ER_DUP_ENTRY";
}

function configuracioDe(partida) {
    return {
        id_categoria: partida.id_categoria ?? null,
        longitud_taulell: partida.longitud_taulell,
        num_torns: partida.num_torns
    };
}

// Genera el layout del taulell: inici/final fixes, i ~25% de caselles
// elegibles (2..N-1) marcades com a especials amb un efecte aleatori del
// registre. randomInt és injectable per fer les proves deterministes.
function construirCaselles(longitud, randomInt) {
    const caselles = [];
    for (let numero = 1; numero <= longitud; numero++) {
        let tipus = "normal";
        let codi_efecte = null;
        if (numero === 1) {
            tipus = "inici";
        } else if (numero === longitud) {
            tipus = "final";
        } else if (randomInt(100) < 25 && CODIS_EFECTE.length > 0) {
            tipus = "especial";
            codi_efecte = CODIS_EFECTE[randomInt(CODIS_EFECTE.length)];
        }
        caselles.push({ numero, tipus, codi_efecte });
    }
    return caselles;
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
    // distribuïdes amb game-service. El codi guanyador es registra amb un
    // callback local (no amb this) perquè dues sales simultànies no es
    // trepitgin el lock.
    async ambTransaccio(fn) {
        const conn = await this.obtenirConnexio();
        let codiReservat = null;
        const registrarCodi = (codi) => { codiReservat = codi; };

        try {
            await conn.beginTransaction();
            const resultat = await fn(conn, registrarCodi);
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
            if (codiReservat) await this.alliberarCodi(conn, codiReservat);
            this.alliberarConnexio(conn);
        }
    }

    // Un error en RELEASE_LOCK mai ha de substituir l'error real de la
    // transacció (insert, commit, rollback, ...).
    async alliberarCodi(conn, codi) {
        try {
            await this.repositori.alliberarCodi(codi, conn);
        } catch {
            // S'ignora a propòsit: la connexió es retorna igualment al pool.
        }
    }

    // Codi únic: GET_LOCK compartit amb l'altra taula, comprovació de les dues
    // taules amb la mateixa connexió i reintents fins a INTENTS_CODI. El lock
    // del candidat que xoca s'allibera abans de provar el següent; només el
    // guanyador es registra al callback i es manté fins al commit/rollback.
    async triarCodi(conn, registrarCodi = () => {}, pressupost = { usats: 0 }) {
        while (pressupost.usats < INTENTS_CODI) {
            pressupost.usats++;
            const codi = generarCodiPartida(this.randomInt);
            if (this.esCodiEnUs(codi)) continue;
            if (!(await this.repositori.reservarCodi(codi, conn))) continue;

            let conservar = false;
            try {
                const propi = await this.repositori.findPartida(codi, conn);
                const altre = await this.repositori.codiEnUsAltreServei(codi, conn);
                if (!propi && !altre) {
                    registrarCodi(codi);
                    conservar = true;
                    return codi;
                }
            } finally {
                if (!conservar) await this.alliberarCodi(conn, codi);
            }
        }
        throw new ErrorDomini("SERVER_ERROR", 503, "No s'ha pogut generar un codi de sala únic");
    }

    // Crea PARTIDA + TABLERO + CASILLES + host en una sola transacció.
    // Ordre d'inserció: IDEA_PARTIDA → IDEA_TABLERO → IDEA_CASILLA → IDEA_JUGADOR.
    // La UNIQUE de IDEA_PARTIDA és l'últim recurs: si xoca, es torna a generar.
    async crearSala(dades) {
        // Pressupost compartit: els reintents per ER_DUP_ENTRY no poden
        // superar els 20 candidats totals.
        const pressupost = { usats: 0 };
        while (pressupost.usats < INTENTS_CODI) {
            try {
                return await this._crearSalaAmbCodi(dades, pressupost);
            } catch (error) {
                if (!esDupEntry(error)) throw error;
            }
        }
        throw new ErrorDomini("SERVER_ERROR", 503, "No s'ha pogut generar un codi de sala únic");
    }

    async _crearSalaAmbCodi(dades, pressupost) {
        return this.ambTransaccio(async (conn, registrarCodi) => {
            const codi_partida = await this.triarCodi(conn, registrarCodi, pressupost);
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
            const caselles = construirCaselles(dades.longitud_taulell, this.randomInt);
            await this.repositori.insertCaselles(id_tablero, caselles, conn);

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
                        tipus: casella.tipus,
                        codi_efecte: casella.codi_efecte ?? null,
                        sentit: obtenirEfecte(casella.codi_efecte)?.sentit ?? null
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
