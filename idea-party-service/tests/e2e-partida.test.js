// Prova E2E opcional contra el servei desplegat localment i MySQL real.
// No s'executa a CI llevat que s'estableixi IDEA_E2E=1 i el servei estigui
// accessible a IDEA_E2E_API / IDEA_E2E_WS. No importa cap mòdul de game-service.
// El token privat només es llegeix dels missatges `joined`, mai s'imprimeix ni
// s'escriu en fitxers ni en logs.
const test = require("node:test");
const assert = require("node:assert/strict");
const WebSocket = require("ws");

const ACTIVA = process.env.IDEA_E2E === "1";
const API = process.env.IDEA_E2E_API || "http://127.0.0.1:5173/idea-party/api";
const WS = process.env.IDEA_E2E_WS || "ws://127.0.0.1:5173/idea-party/ws";

function crearClient() {
    const esdeveniments = [];
    const handlers = new Set();
    const ws = new WebSocket(WS);

    ws.on("message", (dada) => {
        const missatge = JSON.parse(dada.toString());
        esdeveniments.push(missatge);
        for (const handler of [...handlers]) handler(missatge);
    });

    return {
        ws,
        esdeveniments,
        async obrir() {
            if (ws.readyState === WebSocket.OPEN) return;
            await new Promise((resoldre, rebutjar) => {
                const timer = setTimeout(
                    () => rebutjar(new Error("Timeout en obrir el WebSocket")),
                    10000
                );
                ws.once("open", () => { clearTimeout(timer); resoldre(); });
                ws.once("error", (error) => { clearTimeout(timer); rebutjar(error); });
            });
        },
        esperar(tipus, { desde = 0, timeout = 20000, on = () => true } = {}) {
            const trobat = esdeveniments.slice(desde).find(
                (m) => m.type === tipus && on(m)
            );
            if (trobat) return Promise.resolve(trobat);
            return new Promise((resoldre, rebutjar) => {
                const handler = (missatge) => {
                    if (missatge.type !== tipus || !on(missatge)) return;
                    neteja();
                    resoldre(missatge);
                };
                const timer = setTimeout(() => {
                    neteja();
                    rebutjar(new Error(`Timeout esperant ${tipus}`));
                }, timeout);
                function neteja() {
                    clearTimeout(timer);
                    handlers.delete(handler);
                }
                handlers.add(handler);
            });
        },
        enviar(missatge) {
            ws.send(JSON.stringify(missatge));
        },
        tancar() {
            try { ws.terminate(); } catch { /* ja tancat */ }
        }
    };
}

const prova = ACTIVA ? test : test.skip;

prova("E2E: partida completa IDEA PARTY amb dos clients i BIGINT", { timeout: 90000 }, async (t) => {
    const clients = [];
    t.after(() => {
        for (const client of clients) client.tancar();
    });

    const sufix = `${Date.now()}`;
    const resposta = await fetch(`${API}/rooms`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            nom: `E2E-Host-${sufix}`,
            id_categoria: 1,
            longitud_taulell: 2,
            num_torns: 1
        })
    });
    assert.equal(resposta.status, 201, "la creació de la sala ha de retornar 201");
    const sala = await resposta.json();
    assert.equal(sala.mode, "idea-party");
    assert.equal(sala.configuracio.num_torns, 1);

    const host = crearClient();
    clients.push(host);
    await host.obrir();
    host.enviar({
        type: "JOIN_ROOM",
        codi_partida: sala.codi_partida,
        id_participant: sala.id_participant,
        token: sala.token
    });
    const hostUnit = await host.esperar("joined");
    assert.equal(hostUnit.payload.role, "host", "l'amfitrió conserva el rol");
    const hostId = hostUnit.payload.id_participant;

    const jugador = crearClient();
    clients.push(jugador);
    await jugador.obrir();
    jugador.enviar({
        type: "JOIN_ROOM",
        codi_partida: sala.codi_partida,
        nom: `E2E-Jugador-${sufix}`
    });
    const jugadorUnit = await jugador.esperar("joined");
    const jugadorId = jugadorUnit.payload.id_participant;
    assert.notEqual(jugadorId, hostId);

    // Reconexió amb token dins del període de gràcia: el mateix participant i
    // el seu estat públic s'han de recuperar sense crear un jugador nou.
    jugador.tancar();
    const jugadorReconnect = crearClient();
    clients.push(jugadorReconnect);
    await jugadorReconnect.obrir();
    jugadorReconnect.enviar({
        type: "JOIN_ROOM",
        codi_partida: sala.codi_partida,
        id_participant: jugadorId,
        token: jugadorUnit.payload.token
    });
    const reunit = await jugadorReconnect.esperar("joined");
    assert.equal(reunit.payload.id_participant, jugadorId, "el rejoin conserva l'id");
    assert.equal(reunit.payload.jaHaRespost, false);

    host.enviar({ type: "START_GAME" });
    const iniciHost = await host.esperar("GAME_STARTED");
    const iniciJugador = await jugadorReconnect.esperar("GAME_STARTED");
    assert.equal(iniciHost.payload.estat, "en curs");
    assert.equal(iniciJugador.payload.codi_partida, sala.codi_partida);

    const preguntaHost = await host.esperar("QUESTION_STARTED");
    const preguntaJugador = await jugadorReconnect.esperar("QUESTION_STARTED");
    assert.equal(preguntaJugador.payload.num_torn, preguntaHost.payload.num_torn);
    assert.equal(
        JSON.stringify(preguntaHost.payload).includes("resposta_correcta"),
        false,
        "la solució no es difon abans del tancament"
    );

    const decimalGran = "9007199254740993";
    host.enviar({ type: "SUBMIT_ANSWER", valor_estimat: decimalGran });
    const acorHost = await host.esperar("ANSWER_RECEIVED");
    assert.equal(
        acorHost.payload.valor_estimat,
        decimalGran,
        "el BIGINT torna intacte com a cadena decimal"
    );
    jugadorReconnect.enviar({ type: "SUBMIT_ANSWER", valor_estimat: "1" });
    await jugadorReconnect.esperar("ANSWER_RECEIVED");

    const resultatsHost = await host.esperar("QUESTION_RESULTS");
    const resultatsJugador = await jugadorReconnect.esperar("QUESTION_RESULTS");
    assert.ok("resposta_correcta" in resultatsHost.payload);
    assert.equal(resultatsJugador.payload.num_torn, resultatsHost.payload.num_torn);
    assert.ok(Array.isArray(resultatsHost.payload.tirades));

    const perClient = new Map([
        [hostId, host],
        [jugadorId, jugadorReconnect]
    ]);
    const pendents = new Map(
        resultatsHost.payload.tirades
            .filter((t) => perClient.has(Number(t.id_participant)))
            .map((t) => [Number(t.id_participant), Number(t.quantitat)])
    );
    assert.ok(pendents.size > 0, "almenys un jugador rep dret a tirada");

    for (let torn = 0; torn < 20 && [...pendents.values()].some((n) => n > 0); torn++) {
        for (const [id, quantitat] of [...pendents]) {
            if (quantitat <= 0) continue;
            const client = perClient.get(id);
            // El proxy pot lliurar diversos frames en el mateix esdeveniment:
            // el punt de partida s'ha de prendre ABANS d'enviar la tirada.
            const desdeTirada = client.esdeveniments.length;
            client.enviar({ type: "ROLL_DICE" });
            // DICE_ROLLED es difon a tota la sala: cal esperar el del jugador
            // que està tirant, no pas el primer que arribi al client.
            const dau = await client.esperar("DICE_ROLLED", {
                desde: desdeTirada,
                on: (missatge) => Number(missatge.payload.id_jugador) === id
            });
            assert.equal(dau.payload.id_jugador, id);
            assert.ok(dau.payload.valor >= 1 && dau.payload.valor <= 6);
            pendents.set(id, Number(dau.payload.tirades_restants));
        }
    }
    const moviments = clients.flatMap((client) => client.esdeveniments || [])
        .filter((missatge) => missatge.type === "PLAYER_MOVED");
    assert.ok(moviments.length > 0, "hi ha almenys un moviment sincronitzat");
    for (const missatge of moviments) {
        assert.ok("posicio_from" in missatge.payload);
        assert.ok("posicio_to" in missatge.payload);
        assert.ok(missatge.payload.posicio_to >= 1 && missatge.payload.posicio_to <= 2);
    }
    assert.ok([...pendents.values()].every((n) => n === 0), "es consumeixen les tirades");

    const finalHost = await host.esperar("GAME_FINISH", { timeout: 20000 });
    const finalJugador = await jugadorReconnect.esperar("GAME_FINISH", { timeout: 20000 });
    assert.equal(finalHost.payload.codi_partida, sala.codi_partida);
    assert.equal(finalJugador.payload.guanyador.id_jugador, finalHost.payload.guanyador.id_jugador);
    assert.equal(finalHost.payload.classificacio.length, 2);

    // D-16 (present al codi, encara no documentat): la pausa abans del següent
    // torn s'anuncia amb un compte enrere públic.
    const pauses = clients.flatMap((client) => client.esdeveniments)
        .filter((missatge) => missatge.type === "NEXT_QUESTION_IN");
    assert.ok(pauses.length > 0, "la pausa del torn s'ha difós");
    assert.ok(pauses[0].payload.restant_ms > 0);
    assert.ok("deadline_ms" in pauses[0].payload);

    // Cap difusió pública pot contenir el token privat.
    const tokenHost = sala.token;
    const tokenJugador = jugadorUnit.payload.token;
    for (const client of clients) {
        for (const missatge of client.esdeveniments) {
            if (missatge.type === "joined") continue;
            const text = JSON.stringify(missatge);
            assert.equal(text.includes(tokenHost), false, "el token no es difon");
            assert.equal(text.includes(tokenJugador), false, "el token no es difon");
        }
    }
});
