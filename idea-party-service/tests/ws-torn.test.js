const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    ambServidor,
    obrirWebsocket,
    enviar,
    observar
} = require("./helpers.js");

const SOLUCIO = "9007199254740993";

async function crearSala(port, cos = {}) {
    const resposta = await fetch(`http://127.0.0.1:${port}/idea-party/api/rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: "Host", num_torns: 2, ...cos })
    });
    assert.equal(resposta.status, 201);
    return resposta.json();
}

async function unir(ws, obs, sala, extra = {}) {
    enviar(ws, {
        type: "JOIN_ROOM",
        codi_partida: sala.codi_partida,
        id_participant: sala.id_participant,
        token: sala.token,
        ...extra
    });
    return (await obs.esperar((m) => m.type === "joined")).payload;
}

test("WS: flux complet de dues preguntes amb dau generat pel servidor i GAME_FINISH", async () => {
    await ambServidor({}, async (port, ctx) => {
        const sala = await crearSala(port);
        const hostWs = await obrirWebsocket(port);
        const hostObs = observar(hostWs);
        await unir(hostWs, hostObs, sala);

        const jugadorWs = await obrirWebsocket(port);
        const jugadorObs = observar(jugadorWs);
        const jugador = await unir(jugadorWs, jugadorObs, {
            codi_partida: sala.codi_partida
        }, { nom: "Jugador" });

        enviar(hostWs, { type: "START_GAME" });
        const preguntaHost = (await hostObs.esperar((m) => m.type === "QUESTION_STARTED")).payload;
        const preguntaJugador = (await jugadorObs.esperar((m) => m.type === "QUESTION_STARTED")).payload;
        assert.deepEqual(preguntaHost, preguntaJugador);
        assert.equal(preguntaHost.num_torn, 1);
        assert.equal(preguntaHost.num_torns, 2);
        assert.equal(JSON.stringify(preguntaHost).includes("resposta_correcta"), false);

        const estatObert = (await hostObs.esperar(
            (m) => m.type === "ROOM_STATE" && m.payload.estat_torn === "obert"
        )).payload;
        assert.equal(estatObert.torn_actual, 1);
        assert.deepEqual(estatObert.answered, []);

        // El jugador encerta (BIGINT > 2^53) i el host s'hi acosta per sota.
        enviar(jugadorWs, { type: "SUBMIT_ANSWER", valor_estimat: SOLUCIO });
        const ack = (await jugadorObs.esperar((m) => m.type === "ANSWER_RECEIVED")).payload;
        assert.equal(ack.valor_estimat, SOLUCIO);
        await hostObs.esperar((m) => m.type === "ROOM_STATE" &&
            m.payload.answered.includes(jugador.id_participant));

        enviar(hostWs, { type: "SUBMIT_ANSWER", valor_estimat: "9007199254740992" });
        const resultatHost = (await hostObs.esperar((m) => m.type === "QUESTION_RESULTS")).payload;
        const resultatJugador = (await jugadorObs.esperar((m) => m.type === "QUESTION_RESULTS")).payload;
        assert.deepEqual(resultatHost, resultatJugador);
        assert.equal(resultatHost.resposta_correcta, SOLUCIO);
        assert.deepEqual(resultatHost.top3.map((j) => j.id_participant), [
            jugador.id_participant, sala.id_participant
        ]);
        // Regla <3 jugadors: només el més proper rep tirada. El jugador ha
        // encertat (distància 0) i l'host s'ha acostat (distància 1).
        assert.deepEqual(resultatHost.tirades, [
            { id_participant: jugador.id_participant, quantitat: 2 }
        ]);

        // Fase de daus: TURN_STARTED un sol cop per al jugador amb tirades.
        const iniciDaus = (await hostObs.esperar((m) => m.type === "TURN_STARTED")).payload;
        assert.equal(iniciDaus.num_torn, 1);
        assert.equal(iniciDaus.id_jugador, jugador.id_participant);
        const estatDaus = (await hostObs.esperar(
            (m) => m.type === "ROOM_STATE" && m.payload.fase === "daus"
        )).payload;
        assert.equal(estatDaus.estat_torn, "tancat");
        assert.equal(estatDaus.tirades_pendents[sala.id_participant] || 0, 0);
        assert.equal(estatDaus.tirades_pendents[jugador.id_participant], 2);

        // El client no pot imposar el valor del dau.
        enviar(jugadorWs, { type: "ROLL_DICE", valor: 6 });
        const rebutjat = (await jugadorObs.esperar(
            (m) => m.type === "ERROR" && m.payload.code === "MESSAGE_TYPE_ERROR"
        )).payload;
        assert.equal(rebutjat.code, "MESSAGE_TYPE_ERROR");

        // Els esdeveniments es difonen a tothom: cal esperar el del jugador
        // que tira, no pas qualsevol DICE_ROLLED.
        async function tirar(ws, obs, id_jugador) {
            enviar(ws, { type: "ROLL_DICE" });
            const dau = (await obs.esperar(
                (m) => m.type === "DICE_ROLLED" && m.payload.id_jugador === id_jugador
            )).payload;
            const moviment = (await obs.esperar(
                (m) => m.type === "PLAYER_MOVED" && m.payload.id_jugador === id_jugador
            )).payload;
            return { dau, moviment };
        }

        // randomInt injectat a () => 0: valor 1, clamp dins del taulell.
        const primera = await tirar(jugadorWs, jugadorObs, jugador.id_participant);
        assert.equal(primera.dau.id_jugador, jugador.id_participant);
        assert.equal(primera.dau.valor, 1);
        assert.equal(primera.dau.tirades_restants, 1);
        assert.equal(primera.moviment.posicio_from, 1);
        assert.equal(primera.moviment.posicio_to, 2);
        const segona = await tirar(jugadorWs, jugadorObs, jugador.id_participant);
        assert.equal(segona.dau.tirades_restants, 0);
        assert.equal(segona.moviment.posicio_to, 3);

        const torn2 = (await hostObs.esperar(
            (m) => m.type === "QUESTION_STARTED" && m.payload.num_torn === 2
        )).payload;
        assert.equal(JSON.stringify(torn2).includes("resposta_correcta"), false);
        const estat2 = (await hostObs.esperar(
            (m) => m.type === "ROOM_STATE" && m.payload.torn_actual === 2
        )).payload;
        assert.deepEqual(estat2.answered, []);
        assert.equal(estat2.fase, "pregunta");
        assert.equal(estat2.tirades_pendents[sala.id_participant] || 0, 0);
        assert.equal(estat2.tirades_pendents[jugador.id_participant] || 0, 0);

        // END_TURN tanca la pregunta; sense respostes no hi ha tirades i es
        // decideix la victòria en acabar la fase de daus (D-06).
        enviar(hostWs, { type: "END_TURN" });
        const final = (await hostObs.esperar(
            (m) => m.type === "QUESTION_RESULTS" && m.payload.ultim_torn === true
        )).payload;
        assert.equal(final.num_torn, 2);
        const fi = (await hostObs.esperar((m) => m.type === "GAME_FINISH")).payload;
        assert.equal(fi.codi_partida, sala.codi_partida);
        assert.equal(fi.num_torn, 2);
        // D-06: sense arribar a la meta, guanya la posició més alta: el jugador
        // ha fet dues tirades (posició 3) i l'host s'ha quedat a la posició 1.
        assert.equal(fi.guanyador.id_jugador, jugador.id_participant);
        assert.equal(fi.classificacio.length, 2);
        assert.equal(JSON.stringify(fi).includes("resposta_correcta"), false);
        const acabat = (await hostObs.esperar(
            (m) => m.type === "ROOM_STATE" && m.payload.estat === "acabada"
        )).payload;
        assert.equal(acabat.estat_torn, "tancat");
        assert.equal(acabat.fase, "final");
        await new Promise((resolve) => setTimeout(resolve, 50));
        assert.equal(hostObs.missatges.some(
            (m) => m.type === "QUESTION_STARTED" && m.payload.num_torn === 3
        ), false, "no hi ha torn 3 després de GAME_FINISH");

        const broadcasts = [...hostObs.missatges, ...jugadorObs.missatges]
            .filter((m) => m.type !== "joined");
        assert.equal(JSON.stringify(broadcasts).includes(sala.token), false);
        assert.equal(ctx.repositori.estat.torns.length, 2);
        assert.equal(ctx.repositori.estat.respostes.length, 2);
        hostWs.close();
        jugadorWs.close();
    });
});

test("WS: resposta duplicada i estimació no BIGINT donen errors propis", async () => {
    await ambServidor({}, async (port) => {
        const sala = await crearSala(port);
        const hostWs = await obrirWebsocket(port);
        const obs = observar(hostWs);
        await unir(hostWs, obs, sala);
        const jugadorWs = await obrirWebsocket(port);
        const jugadorObs = observar(jugadorWs);
        await unir(jugadorWs, jugadorObs, {
            codi_partida: sala.codi_partida
        }, { nom: "Jugador" });

        enviar(hostWs, { type: "START_GAME" });
        await obs.esperar((m) => m.type === "QUESTION_STARTED");

        // Forma no decimal: la rebutja el DTO abans de qualsevol transacció.
        enviar(hostWs, { type: "SUBMIT_ANSWER", valor_estimat: "1.5" });
        const invalid = (await obs.esperar((m) => m.type === "ERROR")).payload;
        assert.equal(invalid.code, "MESSAGE_TYPE_ERROR");

        // Forma correcta però fora de BIGINT: el servei respon INVALID_ANSWER.
        enviar(hostWs, { type: "SUBMIT_ANSWER", valor_estimat: "9223372036854775808" });
        const limit = (await obs.esperar((m) => m.type === "ERROR")).payload;
        assert.equal(limit.code, "INVALID_ANSWER");

        enviar(hostWs, { type: "SUBMIT_ANSWER", valor_estimat: "1" });
        await obs.esperar((m) => m.type === "ANSWER_RECEIVED");
        enviar(hostWs, { type: "SUBMIT_ANSWER", valor_estimat: "2" });
        const duplicat = (await obs.esperar((m) => m.type === "ERROR")).payload;
        assert.equal(duplicat.code, "ALREADY_ANSWERED");

        // END_TURN és només de l'host: el jugador rep NOT_HOST.
        enviar(jugadorWs, { type: "END_TURN" });
        const noHost = (await jugadorObs.esperar((m) => m.type === "ERROR")).payload;
        assert.equal(noHost.code, "NOT_HOST");
        hostWs.close();
        jugadorWs.close();
    });
});

test("WS: timeout tanca la pregunta i difon resultats", async () => {
    await ambServidor({ extra: { tempsVotMs: 40 } }, async (port) => {
        const sala = await crearSala(port, { num_torns: 1 });
        const hostWs = await obrirWebsocket(port);
        const obs = observar(hostWs);
        await unir(hostWs, obs, sala);
        enviar(hostWs, { type: "START_GAME" });
        await obs.esperar((m) => m.type === "QUESTION_STARTED");

        const resultats = (await obs.esperar(
            (m) => m.type === "QUESTION_RESULTS", 2000
        )).payload;
        assert.equal(resultats.ultim_torn, true);
        assert.equal(resultats.resposta_correcta, SOLUCIO);
        hostWs.close();
    });
});

test("WS: rejoin a mig torn porta snapshot sense solució i amb la resposta pròpia", async () => {
    await ambServidor({}, async (port) => {
        const sala = await crearSala(port);
        const hostWs = await obrirWebsocket(port);
        const hostObs = observar(hostWs);
        await unir(hostWs, hostObs, sala);
        const jugadorWs = await obrirWebsocket(port);
        const jugadorObs = observar(jugadorWs);
        const jugador = await unir(jugadorWs, jugadorObs, {
            codi_partida: sala.codi_partida
        }, { nom: "Jugador" });

        enviar(hostWs, { type: "START_GAME" });
        await jugadorObs.esperar((m) => m.type === "QUESTION_STARTED");
        enviar(jugadorWs, { type: "SUBMIT_ANSWER", valor_estimat: "123" });
        await jugadorObs.esperar((m) => m.type === "ANSWER_RECEIVED");

        jugadorWs.close();
        await new Promise((resolve) => setTimeout(resolve, 50));
        const rejoinWs = await obrirWebsocket(port);
        const rejoinObs = observar(rejoinWs);
        const snapshot = await unir(rejoinWs, rejoinObs, jugador, {
            id_participant: jugador.id_participant,
            token: jugador.token
        });

        assert.equal(snapshot.estat_torn, "obert");
        assert.equal(snapshot.torn_actual, 1);
        assert.equal(snapshot.jaHaRespost, true);
        assert.equal(snapshot.valor_estimat_propi, "123");
        assert.equal(JSON.stringify(snapshot.pregunta).includes("resposta_correcta"), false);
        assert.equal(JSON.stringify(snapshot.ultims_resultats), "null");
        assert.ok(snapshot.deadline_vot);
        rejoinWs.close();
        hostWs.close();
    });
});
