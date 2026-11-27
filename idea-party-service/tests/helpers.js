// Utilitats de prova sense MySQL: repositori en memòria, connexió falsa i
// servidor HTTP/WS en port efímer. No importa cap mòdul de game-service.
const WebSocket = require("ws");
const { crearServidor } = require("../src/server.js");
const { CatalogService } = require("../src/catalog/catalog.service.js");

function creacioPartidaPerDefecte() {
    return {
        id_categoria: null,
        longitud_taulell: 20,
        num_torns: 10
    };
}

// `estat` és opcional: si es passa (repositoriMemoria().estat), rollback
// restaura la còpia presa a beginTransaction. Així els tests de transacció
// comproven realment que no queden escrituras huecas després d'un error.
function crearConnexioFake(estat = null) {
    let snapshot = null;
    return {
        esdeveniments: [],
        alliberada: false,
        async beginTransaction() {
            this.esdeveniments.push("begin");
            snapshot = estat ? structuredClone(estat) : null;
        },
        async commit() {
            this.esdeveniments.push("commit");
            snapshot = null;
        },
        async rollback() {
            this.esdeveniments.push("rollback");
            if (snapshot && estat) {
                for (const clau of Object.keys(estat)) delete estat[clau];
                Object.assign(estat, structuredClone(snapshot));
            }
            snapshot = null;
        },
        release() { this.alliberada = true; }
    };
}

// Repositori en memòria amb la mateixa interfícia que sala.repository.js.
function repositoriMemoria(configuracio = creacioPartidaPerDefecte()) {
    const estat = {
        partida: {
            id_partida: 1,
            codi_partida: null,
            estat: "esperant",
            id_categoria: configuracio.id_categoria ?? null,
            longitud_taulell: configuracio.longitud_taulell ?? 20,
            num_torns: configuracio.num_torns ?? 10,
            data_inici: null
        },
        tablero: null,
        caselles: [],
        jugadors: [],
        seguentJugador: 1,
        crides: [],
        codisReservats: [],
        // Estat de Fase 3: torns, pregunta persistida i respostes.
        torns: [],
        preguntesTorn: [],
        respostes: [],
        seguentTorn: 1,
        seguentPreguntaIdea: 1,
        seguentResposta: 1
    };

    const copia = (fila) => fila ? { ...fila } : null;

    function registrar(nom, params) {
        estat.crides.push({ nom, params });
    }

    return {
        estat,
        async findPartida(codi) {
            registrar("findPartida", [codi]);
            return copia(estat.partida.codi_partida === codi ? estat.partida : null);
        },
        async bloquejarPartida(codi, conn) {
            registrar("bloquejarPartida", [codi, Boolean(conn)]);
            return copia(estat.partida.codi_partida === codi ? estat.partida : null);
        },
        async reservarCodi(codi, conn) {
            registrar("reservarCodi", [codi, Boolean(conn)]);
            if (estat.codisReservats.includes(codi)) return false;
            estat.codisReservats.push(codi);
            return true;
        },
        async alliberarCodi(codi, conn) {
            registrar("alliberarCodi", [codi, Boolean(conn)]);
            estat.codisReservats = estat.codisReservats.filter((reservat) => reservat !== codi);
        },
        async codiEnUsAltreServei(codi, conn) {
            registrar("codiEnUsAltreServei", [codi, Boolean(conn)]);
            return false;
        },
        async insertPartida(dades, conn) {
            registrar("insertPartida", [dades.codi_partida, Boolean(conn)]);
            estat.partida.codi_partida = dades.codi_partida;
            estat.partida.id_categoria = dades.id_categoria ?? null;
            estat.partida.longitud_taulell = dades.longitud_taulell;
            estat.partida.num_torns = dades.num_torns;
            return estat.partida.id_partida;
        },
        async activarPartida(codi, data_inici, conn) {
            registrar("activarPartida", [codi, data_inici, Boolean(conn)]);
            estat.partida.estat = "en curs";
            estat.partida.data_inici = data_inici;
        },
        async bloquejarTablero(codi, conn) {
            registrar("bloquejarTablero", [codi, Boolean(conn)]);
            return copia(estat.tablero);
        },
        findTablero(codi) {
            return Promise.resolve(copia(estat.tablero));
        },
        async bloquejarCaselles(id_tablero, conn) {
            registrar("bloquejarCaselles", [id_tablero, Boolean(conn)]);
            return estat.caselles.map(copia);
        },
        findCaselles(id_tablero) {
            return Promise.resolve(estat.caselles.map(copia));
        },
        async insertTablero(id_partida, longitud, conn) {
            registrar("insertTablero", [id_partida, longitud, Boolean(conn)]);
            estat.tablero = { id_tablero: 1, longitud };
            return estat.tablero.id_tablero;
        },
        async insertCaselles(id_tablero, caselles, conn) {
            const longitud = Array.isArray(caselles) ? caselles.length : caselles;
            registrar("insertCaselles", [id_tablero, longitud, Boolean(conn)]);
            const llista = Array.isArray(caselles)
                ? caselles
                : Array.from({ length: longitud }, (_, i) => {
                    const numero = i + 1;
                    let tipus = "normal";
                    if (numero === 1) tipus = "inici";
                    if (numero === longitud) tipus = "final";
                    return { numero, tipus, codi_efecte: null };
                });
            for (const casella of llista) {
                estat.caselles.push({
                    id_casilla: casella.numero,
                    id_tablero,
                    numero: casella.numero,
                    tipus: casella.tipus,
                    codi_efecte: casella.codi_efecte ?? null
                });
            }
        },
        async findJugadorById(id_jugador, conn) {
            registrar("findJugadorById", [id_jugador, Boolean(conn)]);
            return copia(estat.jugadors.find((j) => j.id_jugador === id_jugador) || null);
        },
        async findJugadorByNom(codi, nom, conn) {
            registrar("findJugadorByNom", [nom, Boolean(conn)]);
            return copia(estat.jugadors.find((j) => j.codi_partida === codi && j.nom === nom) || null);
        },
        async findJugadors(codi) {
            return estat.jugadors.filter((j) => j.codi_partida === codi).map(copia);
        },
        async findHost(codi) {
            return copia(estat.jugadors.find((j) => j.codi_partida === codi && j.role === "host") || null);
        },
        async comptarJugadors(codi, conn) {
            registrar("comptarJugadors", [codi, Boolean(conn)]);
            return estat.jugadors.filter((j) => j.codi_partida === codi).length;
        },
        async bloquejarJugadors(codi, conn) {
            registrar("bloquejarJugadors", [codi, Boolean(conn)]);
            return estat.jugadors.filter((j) => j.codi_partida === codi).map(copia);
        },
        async insertJugador(dades, conn) {
            registrar("insertJugador", [dades.nom, Boolean(conn)]);
            const id_jugador = estat.seguentJugador++;
            estat.jugadors.push({
                id_jugador,
                codi_partida: dades.codi_partida,
                nom: dades.nom,
                simbol: null,
                posicio: 1,
                rejoin_token: dades.token,
                role: dades.role
            });
            return id_jugador;
        },
        async desarSimbol(id_jugador, simbol, conn) {
            registrar("desarSimbol", [id_jugador, simbol, Boolean(conn)]);
            const jugador = estat.jugadors.find((j) => j.id_jugador === id_jugador);
            if (jugador) {
                jugador.simbol = simbol;
                jugador.posicio = 1;
            }
        },
        async transferirHost(codi, id_nou_host, conn) {
            registrar("transferirHost", [id_nou_host, Boolean(conn)]);
            for (const j of estat.jugadors) {
                if (j.codi_partida === codi) {
                    j.role = j.id_jugador === id_nou_host ? "host" : "jugador";
                }
            }
        },

        // ---- Fase 3: IDEA_TURNO / IDEA_PREGUNTA / IDEA_RESPUESTA -----------

        async bloquejarTornsPartida(id_partida, conn) {
            registrar("bloquejarTornsPartida", [id_partida, Boolean(conn)]);
            return estat.torns.filter(
                (torn) => torn.id_partida === id_partida && torn.estat === "obert"
            ).map(copia);
        },
        async bloquejarTornObert(codi, conn) {
            registrar("bloquejarTornObert", [codi, Boolean(conn)]);
            const partida = estat.partida.codi_partida === codi ? estat.partida : null;
            const torn = partida && estat.torns.find(
                (t) => t.id_partida === partida.id_partida && t.estat === "obert"
            );
            return copia(torn || null);
        },
        async maxNumeroTorn(id_partida, conn) {
            registrar("maxNumeroTorn", [id_partida, Boolean(conn)]);
            const numeros = estat.torns
                .filter((t) => t.id_partida === id_partida)
                .map((t) => t.numero);
            return numeros.length ? Math.max(...numeros) : 0;
        },
        async insertTorn(dades, conn) {
            registrar("insertTorn", [dades.numero, Boolean(conn)]);
            const id_turno = estat.seguentTorn++;
            estat.torns.push({
                id_turno,
                id_partida: dades.id_partida,
                numero: dades.numero,
                estat: "obert",
                id_pregunta: dades.id_pregunta ?? null,
                modalitat: dades.modalitat ?? null,
                deadline_vot: dades.deadline_vot ?? null
            });
            return id_turno;
        },
        async tancarTorn(id_turno, conn) {
            registrar("tancarTorn", [id_turno, Boolean(conn)]);
            const torn = estat.torns.find((t) => t.id_turno === id_turno);
            if (!torn || torn.estat !== "obert") return 0;
            torn.estat = "tancat";
            return 1;
        },
        async insertPregunta(id_turno, pregunta, conn) {
            registrar("insertPregunta", [id_turno, pregunta.id_pregunta, Boolean(conn)]);
            const id_pregunta_idea = estat.seguentPreguntaIdea++;
            estat.preguntesTorn.push({
                id_pregunta_idea,
                id_turno,
                id_pregunta: pregunta.id_pregunta,
                enunciat: pregunta.enunciat,
                resposta_correcta: String(pregunta.resposta_correcta),
                unitat: pregunta.unitat ?? null,
                minimo: pregunta.minimo === null || pregunta.minimo === undefined
                    ? null : String(pregunta.minimo),
                maximo: pregunta.maximo === null || pregunta.maximo === undefined
                    ? null : String(pregunta.maximo)
            });
            return id_pregunta_idea;
        },
        async findPreguntaInterna(id_turno, conn) {
            registrar("findPreguntaInterna", [id_turno, Boolean(conn)]);
            return copia(estat.preguntesTorn.find((p) => p.id_turno === id_turno) || null);
        },
        async bloquejarRespostes(id_turno, conn) {
            registrar("bloquejarRespostes", [id_turno, Boolean(conn)]);
            return estat.respostes.filter((r) => r.id_turno === id_turno).map(copia);
        },
        async findResposta(id_turno, id_jugador, conn) {
            registrar("findResposta", [id_turno, id_jugador, Boolean(conn)]);
            return copia(estat.respostes.find(
                (r) => r.id_turno === id_turno && r.id_jugador === id_jugador
            ) || null);
        },
        async insertResposta(dades, conn) {
            registrar("insertResposta", [dades.id_turno, dades.id_jugador, Boolean(conn)]);
            const duplicat = estat.respostes.some(
                (r) => r.id_turno === dades.id_turno && r.id_jugador === dades.id_jugador
            );
            if (duplicat) {
                const error = new Error("resposta duplicada");
                error.code = "ER_DUP_ENTRY";
                throw error;
            }
            const id_respuesta = estat.seguentResposta++;
            estat.respostes.push({
                id_respuesta,
                id_turno: dades.id_turno,
                id_jugador: dades.id_jugador,
                valor_estimat: String(dades.valor_estimat),
                distancia: String(dades.distancia)
            });
            return id_respuesta;
        },
        async desarPosicio(id_jugador, posicio, conn) {
            registrar("desarPosicio", [id_jugador, posicio, Boolean(conn)]);
            const jugador = estat.jugadors.find((j) => j.id_jugador === id_jugador);
            if (jugador) jugador.posicio = Number(posicio);
            return jugador ? 1 : 0;
        },
        async marcarPartidaAcabada(codi, conn) {
            registrar("marcarPartidaAcabada", [codi, Boolean(conn)]);
            if (estat.partida.codi_partida === codi && estat.partida.estat === "en curs") {
                estat.partida.estat = "acabada";
                return 1;
            }
            return 0;
        }
    };
}

// Adaptador de catàleg en memòria: la solució existeix internament però cap
// DTO públic la inclou. Permet provar el flux WS complet sense MySQL.
function catalogFals({ numPreguntes = 30, respostaCorrecta = "9007199254740993" } = {}) {
    const files = Array.from({ length: numPreguntes }, (_, i) => ({
        id_pregunta: i + 1,
        enunciat: `Pregunta ${i + 1}`,
        unitat: "unitats",
        minimo: "0",
        maximo: "9223372036854775807",
        id_categoria: 1,
        nom_categoria: "General",
        resposta_correcta: respostaCorrecta
    }));
    const publica = (fila) => {
        if (!fila) return null;
        const { resposta_correcta, ...senseSolucio } = fila;
        return senseSolucio;
    };
    const repositori = {
        async categories() {
            return [{ id_categoria: 1, nom_categoria: "General" }];
        },
        async idsPreguntes() {
            return files.map((fila) => ({ id_pregunta: fila.id_pregunta }));
        },
        async obtenirPublica(id) {
            return publica(files.find((fila) => fila.id_pregunta === Number(id)));
        },
        async obtenirPerJoc(id) {
            const fila = files.find((item) => item.id_pregunta === Number(id));
            return fila ? { ...fila } : null;
        },
        async llistarPubliques({ limit = 20, offset = 0 } = {}) {
            return {
                preguntes: files.slice(offset, offset + limit).map(publica),
                total: files.length
            };
        }
    };
    return new CatalogService({ repositori, randomInt: () => 0 });
}

function opcionsServidor(opcions = {}) {
    const repositori = opcions.repositori || repositoriMemoria();
    const connexio = crearConnexioFake();
    return {
        repositori,
        connexio,
        opcions: {
            repositori,
            repositoriTorn: opcions.repositoriTorn || repositori,
            catalog: opcions.catalog === undefined ? catalogFals() : opcions.catalog,
            randomInt: opcions.randomInt || ((max) => (max === 100 ? 99 : 0)),
            uuid: opcions.uuid || (() => "token-de-prova"),
            obtenirConnexio: async () => connexio,
            alliberarConnexio: () => connexio.release(),
            consultaDb: opcions.consultaDb || (async () => [{ ok: 1 }]),
            ara: () => "2026-11-25",
            araMs: () => 1000,
            // D-16: les proves no esperen 5 s reals entre torns; cada test pot
            // override amb `extra.tempsPausaMs` si vol comprovar la pausa.
            tempsPausaMs: 20,
            ...opcions.extra
        }
    };
}

async function ambServidor(opcions = {}, fn) {
    const preparat = opcionsServidor(opcions);
    const { server, wss, servei, gestor, rooms } = crearServidor(preparat.opcions);

    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });
    const port = server.address().port;

    try {
        await fn(port, { port, server, wss, servei, gestor, rooms, ...preparat });
    } finally {
        // Tanca primer els sockets (l'onClose pot crear timers de gràcia) i
        // després cancel·la tots els timers per no deixar el procés penjat.
        const tancats = [...wss.clients].map((client) => new Promise((resolve) => {
            if (client.readyState === WebSocket.CLOSED) return resolve();
            client.once("close", resolve);
            client.terminate();
        }));
        await Promise.all(tancats);
        gestor.aturar();
        await new Promise((resolve) => server.close(resolve));
    }
}

function obrirWebsocket(port) {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/idea-party/ws`);
        ws.once("open", () => resolve(ws));
        ws.once("error", reject);
    });
}

function enviar(ws, missatge) {
    ws.send(typeof missatge === "string" ? missatge : JSON.stringify(missatge));
}

function seguentMissatge(ws, timeoutMs = 2000) {
    return new Promise((resolve, reject) => {
        const temporitzador = setTimeout(
            () => reject(new Error("Timeout esperant missatge WS")),
            timeoutMs
        );
        ws.once("message", (dada) => {
            clearTimeout(temporitzador);
            resolve(JSON.parse(dada.toString()));
        });
    });
}

// Llegeix missatges fins a trobar el tipus demanat; descarta la resta.
async function esperarTipus(ws, tipus, timeoutMs = 2000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const missatge = await seguentMissatge(ws, deadline - Date.now());
        if (missatge.type === tipus) return missatge.payload;
    }
    throw new Error(`Timeout esperant ${tipus}`);
}

// Observador amb memòria: evita perdre esdeveniments que arriben abans de
// registrar el listener `message` i permet esperar per predicat.
function observar(ws) {
    const missatges = [];
    const esperants = [];

    function resoldre(missatge) {
        const i = esperants.findIndex((esperant) => esperant.predicat(missatge));
        if (i === -1) return false;
        const esperant = esperants[i];
        esperants.splice(i, 1);
        clearTimeout(esperant.temporitzador);
        esperant.resolve(missatge);
        return true;
    }

    ws.on("message", (dada) => {
        const missatge = JSON.parse(dada.toString());
        if (!resoldre(missatge)) missatges.push(missatge);
    });

    return {
        missatges,
        esperar(predicat, timeoutMs = 2000) {
            const i = missatges.findIndex(predicat);
            if (i > -1) return Promise.resolve(missatges.splice(i, 1)[0]);
            return new Promise((resolve, reject) => {
                const esperant = {
                    predicat,
                    resolve,
                    temporitzador: setTimeout(() => {
                        const j = esperants.indexOf(esperant);
                        if (j > -1) esperants.splice(j, 1);
                        reject(new Error("Timeout esperant missatge WS"));
                    }, timeoutMs)
                };
                esperants.push(esperant);
            });
        },
        esborrar() { missatges.length = 0; }
    };
}

module.exports = {
    observar,
    creacioPartidaPerDefecte,
    crearConnexioFake,
    catalogFals,
    repositoriMemoria,
    opcionsServidor,
    ambServidor,
    obrirWebsocket,
    enviar,
    seguentMissatge,
    esperarTipus
};
