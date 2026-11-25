const { test } = require("node:test");
const assert = require("node:assert/strict");
const WebSocket = require("ws");
const { crearServidor } = require("../src/server.js");

// Fora de producció, el mateix host i loopback són orígens acceptats.
process.env.NODE_ENV = "test";

async function ambServidor(consultaDb, fn) {
    const { server } = crearServidor({ consultaDb });

    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });

    const port = server.address().port;
    try {
        await fn(port);
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
}

// SELECT 1 torna {ok:1}; la consulta d'esquema ha de tornar les 7 taules IDEA_*
// perquè /health/db respongui 200 sense tocar MySQL real.
const TAULES_IDEA_MOCK = [
    { name: "IDEA_PARTIDA" },
    { name: "IDEA_JUGADOR" },
    { name: "IDEA_TABLERO" },
    { name: "IDEA_CASILLA" },
    { name: "IDEA_TURNO" },
    { name: "IDEA_PREGUNTA" },
    { name: "IDEA_RESPUESTA" }
];

function consultaOk(taules = TAULES_IDEA_MOCK) {
    return async (sql) => String(sql).includes("information_schema")
        ? taules
        : [{ ok: 1 }];
}

function consultaKo() {
    return async () => {
        throw new Error("aquest missatge no s'ha de filtrar");
    };
}

function obrirWebsocket(url, headers = {}) {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(url, { headers });
        ws.once("open", () => resolve(ws));
        ws.once("error", reject);
    });
}

test("GET /health és barat i no toca la BD", async () => {
    await ambServidor(consultaKo(), async (port) => {
        const resposta = await fetch(`http://127.0.0.1:${port}/health`);
        assert.equal(resposta.status, 200);
        assert.deepEqual(await resposta.json(), {
            status: "ok",
            service: "idea-party-service"
        });
    });
});

test("GET /idea-party/api/health informa del servei i del comptador de sales", async () => {
    await ambServidor(consultaOk(), async (port) => {
        const resposta = await fetch(`http://127.0.0.1:${port}/idea-party/api/health`);
        assert.equal(resposta.status, 200);
        assert.deepEqual(await resposta.json(), {
            ok: true,
            service: "idea-party-service",
            rooms: 0
        });
    });
});

test("GET /idea-party/api/health/db comprova connectivitat i esquema IDEA_*", async () => {
    await ambServidor(consultaOk(), async (port) => {
        const resposta = await fetch(`http://127.0.0.1:${port}/idea-party/api/health/db`);
        assert.equal(resposta.status, 200);
        assert.deepEqual(await resposta.json(), { ok: true });
    });

    await ambServidor(consultaKo(), async (port) => {
        const resposta = await fetch(`http://127.0.0.1:${port}/idea-party/api/health/db`);
        assert.equal(resposta.status, 503);
        assert.deepEqual(await resposta.json(), {
            error: "La base de dades no està disponible"
        });
    });
});

test("WS només accepta /idea-party/ws i valida l'origen", async () => {
    await ambServidor(consultaOk(), async (port) => {
        await assert.rejects(
            () => obrirWebsocket(`ws://127.0.0.1:${port}/ws`),
            /Unexpected server response: 400/
        );

        const permes = await obrirWebsocket(`ws://127.0.0.1:${port}/idea-party/ws`, {
            Origin: `http://127.0.0.1:${port}`
        });
        await new Promise((resolve) => {
            permes.once("close", resolve);
            permes.close();
        });

        await assert.rejects(
            () => obrirWebsocket(`ws://127.0.0.1:${port}/idea-party/ws`, {
                Origin: "http://evil.example"
            }),
            /Unexpected server response: 403/
        );
    });
});
