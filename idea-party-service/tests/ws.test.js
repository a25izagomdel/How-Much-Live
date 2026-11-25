const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    ambServidor,
    obrirWebsocket,
    enviar,
    observar
} = require("./helpers.js");

async function crearSala(port, nom = "Host") {
    const resposta = await fetch(`http://127.0.0.1:${port}/idea-party/api/rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom })
    });
    assert.equal(resposta.status, 201);
    return resposta.json();
}

async function unir(port, ws, obs, missatge) {
    enviar(ws, { type: "JOIN_ROOM", codi_partida: missatge.codi_partida, ...missatge });
    const joined = await obs.esperar((m) => m.type === "joined");
    return joined.payload;
}

test("WS: joined privat amb token i ROOM_STATE públic sense token", async () => {
    const logs = [];
    await ambServidor({ extra: { log: (...parts) => logs.push(parts.join(" ")) } }, async (port) => {
        const sala = await crearSala(port);
        const ws = await obrirWebsocket(port);
        const obs = observar(ws);

        const joined = await unir(port, ws, obs, {
            codi_partida: sala.codi_partida,
            id_participant: sala.id_participant,
            token: sala.token
        });
        assert.equal(joined.token, sala.token);
        assert.equal(joined.id_participant, sala.id_participant);
        assert.equal(joined.role, "host");

        const state = (await obs.esperar((m) => m.type === "ROOM_STATE")).payload;
        assert.equal(JSON.stringify(state).includes("token"), false);
        assert.equal(state.count, 1);

        // Cap log conté el missatge complet ni el token privat.
        const text = logs.join("\n");
        assert.equal(text.includes(sala.token), false);
        assert.equal(text.includes("rejoin_token"), false);
        assert.match(text, /\[IDEA PARTY\] WS JOIN_ROOM/);
        ws.close();
    });
});

test("WS: el socket nou substitueix l'antic i el tancament d'aquest no esborra la sessió", async () => {
    await ambServidor({}, async (port) => {
        const sala = await crearSala(port);
        const ws1 = await obrirWebsocket(port);
        const obs1 = observar(ws1);
        const joined1 = await unir(port, ws1, obs1, {
            codi_partida: sala.codi_partida,
            id_participant: sala.id_participant,
            token: sala.token
        });

        const ws2 = await obrirWebsocket(port);
        const obs2 = observar(ws2);
        const joined2 = await unir(port, ws2, obs2, {
            codi_partida: sala.codi_partida,
            id_participant: sala.id_participant,
            token: joined1.token
        });
        assert.equal(joined2.id_participant, joined1.id_participant);

        ws1.close();
        await new Promise((resolve) => setTimeout(resolve, 100));

        // Si el close antic hagués esborrat la sessió, no hi hauria ROOM_STATE.
        enviar(ws2, { type: "ready", ready: true });
        const state = (await obs2.esperar(
            (m) => m.type === "ROOM_STATE" && m.payload.jugadors[0]?.ready === true
        )).payload;
        assert.equal(state.count, 1);
        assert.equal(state.jugadors[0].connectat, true);
        ws2.close();
    });
});

test("WS: ready no auto-inicia la partida", async () => {
    await ambServidor({}, async (port) => {
        const sala = await crearSala(port);
        const ws = await obrirWebsocket(port);
        const obs = observar(ws);
        await unir(port, ws, obs, {
            codi_partida: sala.codi_partida,
            id_participant: sala.id_participant,
            token: sala.token
        });
        obs.esborrar();

        enviar(ws, { type: "ready", ready: true });
        const state = (await obs.esperar((m) => m.type === "ROOM_STATE")).payload;
        assert.equal(state.jugadors[0].ready, true);
        await new Promise((resolve) => setTimeout(resolve, 100));
        assert.equal(obs.missatges.some((m) => m.type === "GAME_STARTED"), false);
        ws.close();
    });
});

test("WS: START_GAME només l'host i un sol cop; difon GAME_STARTED a tothom", async () => {
    await ambServidor({}, async (port) => {
        const sala = await crearSala(port);
        const hostWs = await obrirWebsocket(port);
        const hostObs = observar(hostWs);
        await unir(port, hostWs, hostObs, {
            codi_partida: sala.codi_partida,
            id_participant: sala.id_participant,
            token: sala.token
        });

        const jugadorWs = await obrirWebsocket(port);
        const jugadorObs = observar(jugadorWs);
        const jugador = await unir(port, jugadorWs, jugadorObs, {
            codi_partida: sala.codi_partida, nom: "Jugador"
        });
        assert.equal(jugador.role, "jugador");

        enviar(jugadorWs, { type: "START_GAME" });
        const error = await jugadorObs.esperar((m) => m.type === "ERROR");
        assert.equal(error.payload.code, "NOT_HOST");

        enviar(hostWs, { type: "START_GAME" });
        const startHost = (await hostObs.esperar((m) => m.type === "GAME_STARTED")).payload;
        const startJugador = (await jugadorObs.esperar((m) => m.type === "GAME_STARTED")).payload;
        assert.deepEqual(startHost, startJugador);
        assert.equal(startHost.taulell.caselles.length, 20);
        assert.equal(startHost.taulell.caselles[0].tipus, "inici");
        assert.equal(startHost.taulell.caselles[19].tipus, "final");
        assert.equal(Object.values(startHost.simbols).length, 2);
        assert.equal(JSON.stringify(startHost).includes("token"), false);

        enviar(hostWs, { type: "START_GAME" });
        const segon = await hostObs.esperar(
            (m) => m.type === "ERROR" && m.payload.code === "GAME_STARTED"
        );
        assert.equal(segon.payload.code, "GAME_STARTED");
        hostWs.close();
        jugadorWs.close();
    });
});

test("WS: tipus de Fase 4 respons MESSAGE_TYPE_ERROR", async () => {
    await ambServidor({}, async (port) => {
        const ws = await obrirWebsocket(port);
        const obs = observar(ws);
        for (const tipus of ["ROLL_DICE", "NEW_GAME", "SET_MODE"]) {
            enviar(ws, { type: tipus, valor_estimat: "42" });
            const error = await obs.esperar(
                (m) => m.type === "ERROR" && m.payload.code === "MESSAGE_TYPE_ERROR",
                2000
            );
            assert.equal(error.payload.code, "MESSAGE_TYPE_ERROR");
        }
        ws.close();
    });
});

test("WS: codis d'error propis per a unió, token i identitat", async () => {
    await ambServidor({}, async (port, ctx) => {
        const salaA = await crearSala(port, "HostA");
        // Participant d'una altra sala amb un token vàlid: ha de donar
        // PARTICIPANT_MISMATCH, no pas INVALID_TOKEN.
        ctx.repositori.estat.jugadors.push({
            id_jugador: 99,
            codi_partida: "ZZZZ",
            nom: "Extern",
            simbol: null,
            posicio: 1,
            rejoin_token: salaA.token,
            role: "jugador"
        });
        const ws = await obrirWebsocket(port);
        const obs = observar(ws);

        const cases = [
            [{ codi_partida: "ZZZZ", nom: "X" }, "ROOM_NOT_FOUND"],
            [{ codi_partida: salaA.codi_partida }, "NAME_REQUIRED"],
            [{ codi_partida: salaA.codi_partida, id_participant: 1 }, "TOKEN_REQUIRED"],
            [{ codi_partida: salaA.codi_partida, id_participant: 1, token: "invalid" }, "INVALID_TOKEN"],
            [{ codi_partida: salaA.codi_partida, id_participant: 99, token: salaA.token }, "PARTICIPANT_MISMATCH"]
        ];

        for (const [missatge, codiEsperat] of cases) {
            enviar(ws, { type: "JOIN_ROOM", ...missatge });
            const error = await obs.esperar(
                (m) => m.type === "ERROR" && m.payload.code === codiEsperat
            );
            assert.equal(error.payload.code, codiEsperat);
        }

        await unir(port, ws, obs, {
            codi_partida: salaA.codi_partida,
            id_participant: salaA.id_participant,
            token: salaA.token
        });
        enviar(ws, { type: "JOIN_ROOM", codi_partida: salaA.codi_partida, nom: "HostA" });
        const duplicat = await obs.esperar(
            (m) => m.type === "ERROR" && m.payload.code === "NAME_IN_USE"
        );
        assert.equal(duplicat.payload.code, "NAME_IN_USE");
        ws.close();
    });
});
