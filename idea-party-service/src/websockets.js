const { WebSocketServer, WebSocket } = require("ws");

const SalaService = require("./services/sala.service.js");
const { GestorSales } = require("./services/gestor-sales.js");
const { TornService } = require("./services/torn.service.js");
const { DauService } = require("./services/dau.service.js");
const { VictoriaService } = require("./services/victoria.service.js");
const { parseMissatge } = require("./dtos/sala.dto.js");
const { ErrorDomini } = require("./utils/app-error.js");

const CODIS_ERROR = Object.freeze({
    ROOM_NOT_FOUND: "ROOM_NOT_FOUND",
    ROOM_ALREADY_JOIN: "ROOM_ALREADY_JOIN",
    NAME_REQUIRED: "NAME_REQUIRED",
    NAME_IN_USE: "NAME_IN_USE",
    TOKEN_REQUIRED: "TOKEN_REQUIRED",
    INVALID_TOKEN: "INVALID_TOKEN",
    PARTICIPANT_MISMATCH: "PARTICIPANT_MISMATCH",
    NOT_HOST: "NOT_HOST",
    NO_HOST: "NO_HOST",
    GAME_STARTED: "GAME_STARTED",
    GAME_NOT_STARTED: "GAME_NOT_STARTED",
    TURN_NOT_OPEN: "TURN_NOT_OPEN",
    ALREADY_ANSWERED: "ALREADY_ANSWERED",
    INVALID_ANSWER: "INVALID_ANSWER",
    ANSWER_OUT_OF_RANGE: "ANSWER_OUT_OF_RANGE",
    NO_QUESTIONS: "NO_QUESTIONS",
    QUESTION_NOT_FOUND: "QUESTION_NOT_FOUND",
    CATALOG_UNAVAILABLE: "CATALOG_UNAVAILABLE",
    NOT_IN_ROOM: "NOT_IN_ROOM",
    TURN_LIMIT: "TURN_LIMIT",
    MESSAGE_TYPE_ERROR: "MESSAGE_TYPE_ERROR",
    NO_DICE_RIGHT: "NO_DICE_RIGHT",
    NO_DICE_PENDING: "NO_DICE_PENDING",
    GAME_FINISHED: "GAME_FINISHED",
    SERVER_ERROR: "SERVER_ERROR"
});

const {
    ROOM_NOT_FOUND, NAME_REQUIRED, NAME_IN_USE, TOKEN_REQUIRED,
    INVALID_TOKEN, PARTICIPANT_MISMATCH, NOT_HOST, NO_HOST, GAME_STARTED,
    GAME_NOT_STARTED, TURN_NOT_OPEN, ALREADY_ANSWERED, INVALID_ANSWER, ANSWER_OUT_OF_RANGE,
    NO_QUESTIONS, QUESTION_NOT_FOUND, CATALOG_UNAVAILABLE, NOT_IN_ROOM,
    TURN_LIMIT, MESSAGE_TYPE_ERROR, NO_DICE_RIGHT, NO_DICE_PENDING,
    GAME_FINISHED, SERVER_ERROR
} = CODIS_ERROR;

function hostnameDeCapcalera(header) {
    const valor = String(header || "").trim().toLowerCase();
    if (valor === "::1") return valor;
    if (valor.startsWith("[")) {
        const fi = valor.indexOf("]");
        return fi > -1 ? valor.slice(1, fi) : "";
    }
    return valor.split(":")[0];
}

// Mateix criteri que game-service: accepta clients sense Origin, els orígens
// de WS_ALLOWED_ORIGINS i el mateix host. Loopback només fora de producció.
function verificarOrigen(info, callback) {
    const origin = info.origin || info.req?.headers?.origin;
    if (!origin) return callback(true);

    const permesos = String(process.env.WS_ALLOWED_ORIGINS || "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

    if (permesos.includes(origin)) return callback(true);

    try {
        const url = new URL(origin);
        const host = hostnameDeCapcalera(info.req.headers.host);
        const origenHost = hostnameDeCapcalera(url.hostname);

        if (origenHost && origenHost === host) return callback(true);

        const esProduccio = String(process.env.NODE_ENV || "").toLowerCase() === "production";
        if (!esProduccio && ["localhost", "127.0.0.1", "::1"].includes(origenHost)) {
            return callback(true);
        }
    } catch {
        return callback(false, 403, "Forbidden");
    }

    return callback(false, 403, "Forbidden");
}

function connect(server, {
    servei,
    gestor,
    tornServei,
    dauServei,
    victoriaServei,
    catalog,
    log = console.log
} = {}) {
    const wss = new WebSocketServer({
        server,
        path: "/idea-party/ws",
        verifyClient: verificarOrigen
    });

    const serveiEfectiu = servei || new SalaService();
    const gestorEfectiu = gestor || new GestorSales({ servei: serveiEfectiu });
    const tornServeiEfectiu = tornServei || new TornService();
    const dauServeiEfectiu = dauServei || new DauService();
    const victoriaServeiEfectiu = victoriaServei || new VictoriaService();
    const catalogEfectiu = catalog || null;

    function enviar(ws, type, payload) {
        if (ws.readyState !== WebSocket.OPEN) return;
        ws.send(JSON.stringify({ type, payload }));
    }

    function enviarErrorWS(ws, code, message) {
        enviar(ws, "ERROR", { code, message });
    }

    function codiError(error) {
        const codi = error?.code;
        if (codi && Object.values(CODIS_ERROR).includes(codi)) return codi;
        return SERVER_ERROR;
    }

    function difondre(codi_partida) {
        const estat = gestorEfectiu.estatPublic(codi_partida);
        if (!estat) return;
        const sala = gestorEfectiu.obtenir(codi_partida);
        for (const jugador of sala.jugadors.values()) {
            if (jugador.ws) enviar(jugador.ws, "ROOM_STATE", estat);
        }
    }

    gestorEfectiu.enCanviHost = (codi_partida) => difondre(codi_partida);

    // Snapshot privat per a qui entra. Inclou camps additivos de Fase 3 però
    // cap token llevat del destinatari i cap solució abans del tancament.
    function estatPerJugador(codi_partida, id_participant) {
        const sala = gestorEfectiu.obtenir(codi_partida);
        const publicEstat = gestorEfectiu.estatPublic(codi_partida);
        if (!sala || !publicEstat) return null;
        const resposta = sala.respostes.get(id_participant) || null;
        return {
            ...publicEstat,
            pregunta: sala.preguntaActual && catalogEfectiu
                ? catalogEfectiu.preguntaPublica(sala.preguntaActual)
                : null,
            jaHaRespost: sala.answered.has(id_participant),
            valor_estimat_propi: resposta ? resposta.valor_estimat : null
        };
    }

    function payloadPregunta(codi_partida, torn) {
        const sala = gestorEfectiu.obtenir(codi_partida);
        return {
            codi_partida,
            num_torn: torn.numero,
            num_torns: sala?.configuracio?.num_torns ?? null,
            pregunta: torn.pregunta,
            modalitat: torn.modalitat ?? null,
            deadline_vot: torn.deadline_vot ?? null,
            durada_vot_ms: torn.durada_vot_ms ?? null,
            ara_servidor_ms: Date.now()
        };
    }

    // D-16: compte enrere públic de la pausa. El client només mostra la barra;
    // la transició a la pregunta següent la fa el servidor en vèncer el timer.
    function payloadPausa(codi_partida) {
        const sala = gestorEfectiu.obtenir(codi_partida);
        if (!sala || !sala.pausaProxima) return null;
        const ara = gestorEfectiu.araMs();
        const restant = sala.pausaDeadlineMs !== null
            ? Math.max(0, sala.pausaDeadlineMs - ara)
            : Math.max(0, sala.tempsRestantPausaMs ?? 0);
        return {
            codi_partida,
            num_torn: (sala.torn_actual ?? 0) + 1,
            restant_ms: restant,
            deadline_ms: sala.pausaDeadlineMs ?? null,
            ara_servidor_ms: ara
        };
    }

    function difondrePregunta(codi_partida, torn, preguntaInterna) {
        gestorEfectiu.aplicarTorn(codi_partida, torn, preguntaInterna);
        const payload = payloadPregunta(codi_partida, torn);
        const sala = gestorEfectiu.obtenir(codi_partida);
        for (const jugador of sala.jugadors.values()) {
            if (jugador.ws) enviar(jugador.ws, "QUESTION_STARTED", payload);
        }
        difondre(codi_partida);
    }

    function payloadResultats(codi_partida, resultats) {
        // resposta_correcta només apareix aquí, després del tancament.
        return {
            codi_partida,
            num_torn: resultats.torn.numero,
            ultim_torn: resultats.ultim_torn,
            resposta_correcta: resultats.resposta_correcta,
            unitat: resultats.unitat,
            enunciat: resultats.enunciat,
            distancies: resultats.distancies,
            top3: resultats.top3,
            tirades: resultats.tirades
        };
    }

    function difondreResultats(codi_partida, payload) {
        const sala = gestorEfectiu.obtenir(codi_partida);
        for (const jugador of sala.jugadors.values()) {
            if (jugador.ws) enviar(jugador.ws, "QUESTION_RESULTS", payload);
        }
        difondre(codi_partida);
    }

    function difondreATothom(codi_partida, type, payload) {
        const sala = gestorEfectiu.obtenir(codi_partida);
        if (!sala) return;
        for (const jugador of sala.jugadors.values()) {
            if (jugador.ws) enviar(jugador.ws, type, payload);
        }
    }

    // D-06 / B-1: la pregunta es tanca en la seva transacció i obre la fase de
    // daus; després, en acabar les tirades (o en renunciar per timeout), el
    // tancament del torn —si encara és obert— i l'obertura del següent comparteixen
    // UNA transacció amb tancarIObrir(). El Map només es muta després del commit.
    // Si l'obertura falla, el tancament fa rollback i la sala queda en fase
    // "daus" amb un ERROR determinista, sense rearmar el timeout en bucle.
    async function finalitzarFaseDaus(codi_partida, {
        validarHost = null,
        desdePausa = false
    } = {}) {
        const sala = gestorEfectiu.obtenir(codi_partida);
        if (!sala || sala.fase !== "daus" || sala.finalitzantDaus) return;
        // D-16: acabar les tirades només arrenca la pausa de 5 s. La transacció
        // que tanca el torn i obre el següent espera al timer; així no hi ha cap
        // torn obert a BD mentre els clients veuen el compte enrere. `desdePausa`
        // distingeix el venciment del timer d'una crida que encara no l'ha
        // programat, per no rearmar la pausa en bucle.
        if (!desdePausa) {
            if (sala.pausaProxima) return;
            gestorEfectiu.cancelarDau(sala);
            gestorEfectiu.programarPausa(sala);
            sala.pausaValidarHost = validarHost || null;
            const pausa = payloadPausa(codi_partida);
            if (pausa) difondreATothom(codi_partida, "NEXT_QUESTION_IN", pausa);
            return;
        }
        sala.pausaProxima = false;
        sala.finalitzantDaus = true;
        try {
            const jugadors = [...sala.jugadors.values()].map((jugador) => ({
                id_jugador: jugador.id_participant,
                nom: jugador.nom,
                simbol: jugador.simbol,
                posicio: jugador.posicio
            }));
            const longitud = sala.taulell?.longitud ?? sala.configuracio?.longitud_taulell;
            const victoria = victoriaServeiEfectiu.resoldre({
                jugadors,
                longitud,
                ultim_torn: sala.ultimTorn
            });
            const final = victoria.final;

            let preguntaSeguent = null;
            if (!final) {
                preguntaSeguent = gestorEfectiu.seguentPregunta(codi_partida);
                if (!preguntaSeguent) {
                    throw new ErrorDomini(NO_QUESTIONS, 503, "No queden preguntes per al següent torn");
                }
            }

            // `validarHost` només s'usa quan la finalització la demana l'host
            // explícitament; es revalida dins de la transacció.
            const resultat = await tornServeiEfectiu.tancarIObrir(
                codi_partida,
                preguntaSeguent,
                {
                    modalitat: sala.modalitat_pendent ?? null,
                    final,
                    ultim_torn: sala.ultimTorn,
                    validar: validarHost
                }
            );

            if (final || resultat.final) {
                gestorEfectiu.marcarFinal(codi_partida, victoria.guanyador);
                difondreATothom(codi_partida, "GAME_FINISH", {
                    codi_partida,
                    guanyador: victoria.guanyador,
                    classificacio: victoria.classificacio,
                    num_torn: sala.torn_actual
                });
                difondre(codi_partida);
                return;
            }

            gestorEfectiu.consumirSeguentPregunta(codi_partida);
            difondrePregunta(codi_partida, resultat.tornSeguent, preguntaSeguent);
        } catch (error) {
            // Estat terminal i difusió explícita: no es rearma el timeout i no
            // queda una sala en "daus" sense cap manera de saber què ha fallat.
            const estatError = gestorEfectiu.marcarErrorDaus(codi_partida, {
                code: codiError(error),
                message: error?.message || "No s'ha pogut avançar la partida"
            });
            if (estatError) {
                difondreATothom(codi_partida, "ERROR", estatError);
                difondre(codi_partida);
            }
            // L'ERROR ja s'ha difós amb el codi determinista. Relançar-lo faria
            // que el handler WS enviàs un segon ERROR genèric al mateix client.
            return estatError;
        } finally {
            sala.finalitzantDaus = false;
        }
    }

    // Renúncia per timeout de dau: es consumeixen les tirades pendents sense
    // generar cap dau i s'avança al tancament del torn.
    gestorEfectiu.enTimeoutDau = (codi_partida) => {
        const sala = gestorEfectiu.obtenir(codi_partida);
        if (!sala || sala.fase !== "daus") return;
        const rendits = gestorEfectiu.renunciarTirades(codi_partida);
        if (rendits.length > 0) difondre(codi_partida);
        finalitzarFaseDaus(codi_partida).catch((error) => {
            console.error("[IDEA PARTY] error en el timeout de dau:", error.code || error.name);
        });
    };

    // Tancament de la PREGUNTA: host, última resposta i timeout convergeixen
    // aquí. Es tanca el torn en una transacció, es desa i es difon el resultat
    // i s'obre la fase de daus amb el Map ja sincronitzat (BD === Map). La fase
    // de daus separa necessàriament aquest commit de l'obertura del torn
    // següent, que finalitzarFaseDaus() fa amb tancarIObrir() (B-1).
    async function tancarPregunta(codi_partida, { validarHost = null } = {}) {
        const sala = gestorEfectiu.obtenir(codi_partida);
        if (!sala || sala.tancantPregunta || sala.estat_torn !== "obert") return;
        sala.tancantPregunta = true;
        let faseDausOberta = false;
        try {
            const resultats = await tornServeiEfectiu.tancar(codi_partida, {
                validar: validarHost
            });
            if (resultats.jaTancat) return;

            const payload = payloadResultats(codi_partida, resultats);

            // Escriptura a BD confirmada: ara sí, es muta el Map i es difon.
            gestorEfectiu.aplicarResultats(codi_partida, payload);
            difondreResultats(codi_partida, payload);

            gestorEfectiu.entrarFaseDaus(codi_partida, {
                num_torn: resultats.torn.numero,
                ultim_torn: resultats.ultim_torn
            });
            faseDausOberta = true;
            difondre(codi_partida);

            const pendents = gestorEfectiu.tiradesPendents(codi_partida);
            if (pendents.length === 0) {
                await finalitzarFaseDaus(codi_partida, { validarHost });
                return;
            }

            // TURN_STARTED s'emet UNA sola vegada en entrar a la fase de daus.
            // `id_jugador` és el primer jugador amb tirades pendents ordenat
            // per id ASC (D-02): serveix per posar els indicadors de torn, no
            // per donar cap dret extra ni bloquejar els altres jugadors.
            difondreATothom(codi_partida, "TURN_STARTED", {
                codi_partida,
                num_torn: resultats.torn.numero,
                id_jugador: pendents[0]
            });
        } catch (error) {
            // Només reprenem el vot si encara no s'ha obert la fase de daus:
            // si ha fallat l'obertura del torn següent, ja s'ha difós un ERROR
            // determinista des de finalitzarFaseDaus() i no s'ha de rearmar cap
            // temporitzador de pregunta tancada.
            if (!faseDausOberta) gestorEfectiu.reprendreVot(codi_partida);
            throw error;
        } finally {
            sala.tancantPregunta = false;
        }
    }

    // El temporitzador del gestor només calcula temps; el tancament real i la
    // seva autoritat viuen aquí. Errors només es registren per codi.
    gestorEfectiu.enTimeoutVot = (codi_partida) => {
        tancarPregunta(codi_partida).catch((error) => {
            console.error("[IDEA PARTY] error en el timeout de pregunta:", error.code || error.name);
        });
    };

    // D-16: en vèncer la pausa es recupera la validació d'host que havia
    // sol·licitat el tancament i s'executa la transacció existent amb el
    // senyal `desdePausa` per no tornar a programar la pausa.
    gestorEfectiu.enTimeoutPausa = (codi_partida) => {
        const sala = gestorEfectiu.obtenir(codi_partida);
        if (!sala || sala.fase !== "daus") return;
        const validarHost = sala.pausaValidarHost || null;
        sala.pausaValidarHost = null;
        finalitzarFaseDaus(codi_partida, { validarHost, desdePausa: true }).catch((error) => {
            console.error("[IDEA PARTY] error en el timeout de pausa:", error.code || error.name);
        });
    };

    async function gestionarJOIN(ws, sessio, dades) {
        const codi = dades.codi_partida;
        if (!gestorEfectiu.obtenir(codi)) {
            throw new ErrorDomini(ROOM_NOT_FOUND, 404, "Sala no trobada");
        }

        const resultat = await serveiEfectiu.unirJugador({
            codi_partida: codi,
            nom: dades.nom,
            id_participant: dades.id_participant,
            token: dades.token
        });

        if (!gestorEfectiu.registrar(codi, resultat.jugador, ws)) {
            throw new ErrorDomini(SERVER_ERROR, 409, "La sala està plena");
        }

        sessio.codi_partida = codi;
        sessio.id_participant = resultat.jugador.id_jugador;

        const sala = gestorEfectiu.obtenir(codi);
        const jugador = sala.jugadors.get(sessio.id_participant);
        const snapshot = estatPerJugador(codi, sessio.id_participant);

        // El token privat viatja NOMÉS en aquest missatge, al destinatari.
        enviar(ws, "joined", {
            codi_partida: codi,
            id_participant: jugador.id_participant,
            token: resultat.jugador.rejoin_token,
            nom: jugador.nom,
            role: jugador.role,
            ready: jugador.ready,
            simbol: jugador.simbol,
            posicio: jugador.posicio,
            estat: sala.estat,
            mode: sala.mode,
            configuracio: sala.configuracio,
            jugadors: snapshot.jugadors,
            taulell: sala.taulell || null,
            torn_actual: snapshot.torn_actual,
            estat_torn: snapshot.estat_torn,
            fase: snapshot.fase,
            pregunta: snapshot.pregunta,
            jaHaRespost: snapshot.jaHaRespost,
            valor_estimat_propi: snapshot.valor_estimat_propi,
            ultims_resultats: snapshot.ultims_resultats,
            tirades: snapshot.tirades,
            tirades_pendents: snapshot.tirades_pendents,
            tirats: snapshot.tirats,
            modalitat_pendent: snapshot.modalitat_pendent,
            guanyador: snapshot.guanyador,
            deadline_vot: snapshot.deadline_vot,
            durada_vot_ms: snapshot.durada_vot_ms,
            deadline_dau_ms: snapshot.deadline_dau_ms
        });

        difondre(codi);
        // D-16: qui es reconnecta durant la pausa rep el compte enrere perquè
        // el seu client pugui mostrar el mateix estat que la resta de la sala.
        const pausa = payloadPausa(codi);
        if (pausa) enviar(ws, "NEXT_QUESTION_IN", pausa);
    }

    async function gestionarReady(ws, sessio, dades) {
        if (!sessio.codi_partida || !sessio.id_participant) {
            throw new ErrorDomini(PARTICIPANT_MISMATCH, 403, "Cal unir-se a la sala primer");
        }
        const jugador = gestorEfectiu.marcarReady(
            sessio.codi_partida,
            sessio.id_participant,
            dades.ready
        );
        if (!jugador) {
            throw new ErrorDomini(PARTICIPANT_MISMATCH, 403, "Participant no trobat a la sala");
        }
        difondre(sessio.codi_partida);
    }

    async function gestionarStart(ws, sessio) {
        if (!sessio.codi_partida || !sessio.id_participant) {
            throw new ErrorDomini(PARTICIPANT_MISMATCH, 403, "Cal unir-se a la sala primer");
        }
        const sala = gestorEfectiu.obtenir(sessio.codi_partida);
        if (!sala) {
            throw new ErrorDomini(ROOM_NOT_FOUND, 404, "Sala no trobada");
        }
        const jugador = sala.jugadors.get(sessio.id_participant);
        if (!jugador) {
            throw new ErrorDomini(PARTICIPANT_MISMATCH, 403, "Participant no trobat a la sala");
        }
        if (!sala.hostId) {
            throw new ErrorDomini(NO_HOST, 409, "La sala no té amfitrió");
        }
        if (jugador.role !== "host") {
            throw new ErrorDomini(NOT_HOST, 403, "Només l'amfitrió pot iniciar la partida");
        }
        if (sala.estat !== "esperant") {
            throw new ErrorDomini(GAME_STARTED, 409, "La partida ja ha començat");
        }

        const resultat = await serveiEfectiu.iniciarPartida(
            sessio.codi_partida,
            sessio.id_participant
        );

        gestorEfectiu.aplicarInici(sessio.codi_partida, resultat);
        const estat = gestorEfectiu.estatPublic(sessio.codi_partida);
        const payload = {
            codi_partida: sessio.codi_partida,
            estat: resultat.estat,
            mode: resultat.mode,
            configuracio: resultat.configuracio,
            num_torns: resultat.num_torns,
            taulell: resultat.taulell,
            simbols: resultat.simbols,
            posicions: resultat.posicions,
            jugadors: estat.jugadors
        };

        for (const participant of sala.jugadors.values()) {
            if (participant.ws) enviar(participant.ws, "GAME_STARTED", payload);
        }

        if (resultat.torn) {
            difondrePregunta(
                sessio.codi_partida,
                resultat.torn,
                resultat.preguntes[0]
            );
        }
    }

    async function gestionarSubmitAnswer(ws, sessio, dades) {
        if (!sessio.codi_partida || !sessio.id_participant) {
            throw new ErrorDomini(PARTICIPANT_MISMATCH, 403, "Cal unir-se a la sala primer");
        }
        const sala = gestorEfectiu.obtenir(sessio.codi_partida);
        if (!sala) {
            throw new ErrorDomini(ROOM_NOT_FOUND, 404, "Sala no trobada");
        }
        if (sala.estat !== "en curs") {
            throw new ErrorDomini(GAME_NOT_STARTED, 409, "La partida no està en curs");
        }
        if (sala.estat_torn !== "obert") {
            throw new ErrorDomini(TURN_NOT_OPEN, 409, "No hi ha cap pregunta oberta");
        }
        if (sala.answered.has(sessio.id_participant)) {
            throw new ErrorDomini(ALREADY_ANSWERED, 409, "Ja has respost aquesta pregunta");
        }
        if (!sala.jugadors.has(sessio.id_participant)) {
            throw new ErrorDomini(NOT_IN_ROOM, 403, "El jugador no pertany a la sala");
        }

        let resultat;
        try {
            resultat = await tornServeiEfectiu.responder(
                sessio.codi_partida,
                sessio.id_participant,
                dades.valor_estimat
            );
        } catch (error) {
            // El deadline de BD pot haver vencut mentre el timer en memòria s'ha
            // perdut (sala buida en vèncer). Es tanca aquí, amb el guard de
            // `tancantPregunta`, sense canviar el codi d'error al client.
            if (error?.code === TURN_NOT_OPEN &&
                gestorEfectiu.obtenir(sessio.codi_partida) === sala &&
                sala.estat_torn === "obert") {
                await tancarPregunta(sessio.codi_partida).catch((tancament) => {
                    console.error(
                        "[IDEA PARTY] error en tancar per deadline:",
                        tancament.code || tancament.name
                    );
                });
            }
            throw error;
        }

        gestorEfectiu.registrarResposta(
            sessio.codi_partida,
            sessio.id_participant,
            resultat.valor_estimat
        );

        enviar(ws, "ANSWER_RECEIVED", {
            codi_partida: sessio.codi_partida,
            num_torn: resultat.torn.numero,
            accepted: true,
            valor_estimat: resultat.valor_estimat
        });
        difondre(sessio.codi_partida);

        const connectats = gestorEfectiu.participantsConnectats(sessio.codi_partida);
        if (connectats.length > 0 && connectats.every(
            (jugador) => sala.answered.has(jugador.id_participant)
        )) {
            await tancarPregunta(sessio.codi_partida);
        }
    }

    // Fase 4: el client només demana tirar; el servidor genera el valor i la
    // posició. El guard `tirant` és per sala i es revalida dins de la
    // transacció de DauService abans de escriure res.
    async function gestionarRollDice(ws, sessio) {
        if (!sessio.codi_partida || !sessio.id_participant) {
            throw new ErrorDomini(PARTICIPANT_MISMATCH, 403, "Cal unir-se a la sala primer");
        }
        const codi = sessio.codi_partida;
        const sala = gestorEfectiu.obtenir(codi);
        if (!sala) {
            throw new ErrorDomini(ROOM_NOT_FOUND, 404, "Sala no trobada");
        }
        if (sala.estat === "acabada" || sala.fase === "final") {
            throw new ErrorDomini(GAME_FINISHED, 409, "La partida ja ha acabat");
        }
        if (sala.estat !== "en curs") {
            throw new ErrorDomini(GAME_NOT_STARTED, 409, "La partida no està en curs");
        }
        if (sala.fase !== "daus") {
            throw new ErrorDomini(NO_DICE_RIGHT, 409, "No és la fase de daus");
        }
        const id_jugador = sessio.id_participant;
        if (sala.tirant !== null) {
            throw new ErrorDomini(NO_DICE_RIGHT, 409, "Ja hi ha una tirada en curs");
        }
        if (!sala.connectatsAlTancar.has(id_jugador) || (sala.tirades.get(id_jugador) || 0) <= 0) {
            throw new ErrorDomini(NO_DICE_PENDING, 409, "No tens tirades pendents");
        }

        sala.tirant = id_jugador;
        // Generació de la fase de daus que autoritza AQUESTA tirada. Si el
        // timeout de dau (o un nou torn) canvia la generació, la tirada queda
        // invalidada encara que ja hagi fet commit a la BD.
        const generacio = sala.generacioDau;
        try {
            const validarTirant = () => {
                if (gestorEfectiu.obtenir(codi) !== sala ||
                    !gestorEfectiu.tiradaVigent(codi, id_jugador, generacio)) {
                    throw new ErrorDomini(NO_DICE_RIGHT, 409, "La tirada ja no és vigent");
                }
            };
            const tirada = await dauServeiEfectiu.tirar({
                codi_partida: codi,
                id_jugador,
                validarTirant
            });

            // Revalidació sincrònica després del commit i abans de mutar el Map
            // o difondre: no pot haver-hi cap timeout intercalat aquí perquè no
            // hi ha cap await entre la comprovació i les mutacions.
            if (!gestorEfectiu.tiradaVigent(codi, id_jugador, generacio)) {
                enviarErrorWS(ws, NO_DICE_RIGHT, "La tirada ja no és vigent");
                return;
            }
            const registrada = gestorEfectiu.registrarTirada(codi, id_jugador, {
                valor: tirada.valor,
                moviments: tirada.moviments,
                deltaTirades: tirada.deltaTirades,
                modalitat: tirada.modalitat,
                generacio
            });
            if (!registrada) {
                enviarErrorWS(ws, NO_DICE_RIGHT, "La tirada ja no és vigent");
                return;
            }
            difondreATothom(codi, "DICE_ROLLED", {
                codi_partida: codi,
                id_jugador,
                valor: tirada.valor,
                tirades_restants: sala.tirades.get(id_jugador) || 0
            });
            for (const moviment of tirada.moviments) {
                difondreATothom(codi, "PLAYER_MOVED", { codi_partida: codi, ...moviment });
            }
            if (tirada.efecte) {
                difondreATothom(codi, "EFFECT_APPLIED", {
                    codi_partida: codi,
                    codi_efecte: tirada.efecte.codi_efecte,
                    tipus: tirada.efecte.tipus,
                    parametres: tirada.efecte.parametres,
                    sentit: tirada.efecte.sentit,
                    afectats: tirada.efecte.afectats
                });
            }
            difondre(codi);

            if (gestorEfectiu.tiradesPendents(codi).length === 0) {
                await finalitzarFaseDaus(codi);
            }
        } finally {
            if (sala.tirant === id_jugador) sala.tirant = null;
        }
    }

    async function gestionarEndTurn(ws, sessio) {
        if (!sessio.codi_partida || !sessio.id_participant) {
            throw new ErrorDomini(PARTICIPANT_MISMATCH, 403, "Cal unir-se a la sala primer");
        }
        const sala = gestorEfectiu.obtenir(sessio.codi_partida);
        if (!sala) {
            throw new ErrorDomini(ROOM_NOT_FOUND, 404, "Sala no trobada");
        }
        const jugador = sala.jugadors.get(sessio.id_participant);
        if (!jugador) {
            throw new ErrorDomini(PARTICIPANT_MISMATCH, 403, "Participant no trobat a la sala");
        }
        if (jugador.role !== "host") {
            throw new ErrorDomini(NOT_HOST, 403, "Només l'amfitrió pot tancar la pregunta");
        }
        if (sala.estat !== "en curs") {
            throw new ErrorDomini(GAME_NOT_STARTED, 409, "La partida no està en curs");
        }
        if (sala.estat_torn !== "obert") {
            throw new ErrorDomini(TURN_NOT_OPEN, 409, "No hi ha cap pregunta oberta");
        }
        // Revalidació dins de la transacció: si el rol ha canviat (traspàs)
        // mentre s'esperava el bloqueig, es rebutja sense tancar la pregunta.
        await tancarPregunta(sessio.codi_partida, {
            validarHost: () => {
                const actual = gestorEfectiu.obtenir(sessio.codi_partida);
                if (actual !== sala ||
                    sala.jugadors.get(sessio.id_participant)?.role !== "host") {
                    throw new ErrorDomini(NOT_HOST, 403, "Només l'amfitrió pot tancar la pregunta");
                }
            }
        });
    }

    wss.on("connection", (ws) => {
        const sessio = { codi_partida: null, id_participant: null };

        ws.on("message", async (dada) => {
            let missatge;
            try {
                missatge = JSON.parse(dada.toString());
            } catch {
                return enviarErrorWS(ws, MESSAGE_TYPE_ERROR, "Missatge no vàlid");
            }

            const tipus = missatge && typeof missatge.type === "string"
                ? missatge.type
                : "desconegut";
            // Mai es registra el missatge complet: pot contenir el token privat.
            log(
                "[IDEA PARTY] WS",
                tipus,
                missatge?.codi_partida ?? sessio.codi_partida ?? "-",
                missatge?.id_participant ?? sessio.id_participant ?? "-"
            );

            const validacio = parseMissatge(missatge);
            if (!validacio || !validacio.success) {
                return enviarErrorWS(ws, MESSAGE_TYPE_ERROR, "Tipus de missatge no suportat");
            }

            try {
                switch (missatge.type) {
                    case "JOIN_ROOM":
                        return await gestionarJOIN(ws, sessio, validacio.data);
                    case "ready":
                        return await gestionarReady(ws, sessio, validacio.data);
                    case "START_GAME":
                        return await gestionarStart(ws, sessio);
                    case "SUBMIT_ANSWER":
                        return await gestionarSubmitAnswer(ws, sessio, validacio.data);
                    case "END_TURN":
                        return await gestionarEndTurn(ws, sessio);
                    case "ROLL_DICE":
                        return await gestionarRollDice(ws, sessio);
                    default:
                        return enviarErrorWS(ws, MESSAGE_TYPE_ERROR, "Tipus de missatge no suportat");
                }
            } catch (error) {
                console.error(
                    "[IDEA PARTY] error WS:",
                    tipus,
                    error.code || error.name
                );
                return enviarErrorWS(
                    ws,
                    codiError(error),
                    error instanceof ErrorDomini
                        ? error.message
                        : "No s'ha pogut completar l'operació"
                );
            }
        });

        ws.on("close", () => {
            if (!sessio.codi_partida || !sessio.id_participant) return;
            const canviat = gestorEfectiu.desconnectar(
                sessio.codi_partida,
                sessio.id_participant,
                ws
            );
            if (canviat) difondre(sessio.codi_partida);
        });
    });

    return wss;
}

module.exports = {
    connect,
    verificarOrigen,
    hostnameDeCapcalera,
    CODIS_ERROR
};
