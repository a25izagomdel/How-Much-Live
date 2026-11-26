const { test } = require("node:test");
const assert = require("node:assert/strict");
const { ambServidor } = require("./helpers.js");

async function crearSala(port, cos) {
    return fetch(`http://127.0.0.1:${port}/idea-party/api/rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cos)
    });
}

test("POST /idea-party/api/rooms: 201 amb token privat i configuració per defecte", async () => {
    await ambServidor({}, async (port) => {
        const resposta = await crearSala(port, { nom: "Host" });
        assert.equal(resposta.status, 201);
        const cos = await resposta.json();
        assert.deepEqual(Object.keys(cos).sort(), [
            "codi_partida", "configuracio", "estat", "id_participant", "mode", "token"
        ].sort());
        assert.equal(cos.codi_partida, "AAAA");
        assert.equal(cos.id_participant, 1);
        assert.equal(cos.estat, "esperant");
        assert.equal(cos.mode, "idea-party");
        assert.deepEqual(cos.configuracio, {
            id_categoria: null,
            longitud_taulell: 20,
            num_torns: 10
        });
        assert.equal(typeof cos.token, "string");
    });
});

test("POST /rooms: 400 si la DTO rebutja camps prohibits o rangs", async () => {
    await ambServidor({}, async (port) => {
        const injectat = await crearSala(port, { nom: "Host", token: "fals" });
        assert.equal(injectat.status, 400);
        const rang = await crearSala(port, { nom: "Host", longitud_taulell: 1 });
        assert.equal(rang.status, 400);
    });
});

test("GET /rooms/:codi: estat públic sense token i 404 si no existeix", async () => {
    await ambServidor({}, async (port) => {
        const creada = await (await crearSala(port, { nom: "Host" })).json();

        const resposta = await fetch(
            `http://127.0.0.1:${port}/idea-party/api/rooms/${creada.codi_partida}`
        );
        assert.equal(resposta.status, 200);
        const cos = await resposta.json();
        assert.deepEqual(cos, {
            codi_partida: "AAAA",
            estat: "esperant",
            count: 1,
            hostId: 1,
            configuracio: creada.configuracio,
            mode: "idea-party"
        });
        assert.equal(JSON.stringify(cos).includes("token"), false);

        const absent = await fetch(`http://127.0.0.1:${port}/idea-party/api/rooms/ZZZZ`);
        assert.equal(absent.status, 404);
        assert.deepEqual(await absent.json(), { error: "Sala no trobada" });
    });
});

test("PUT /rooms/:codi no s'implementa; /catalog/* ja existeix a Fase 3", async () => {
    await ambServidor({}, async (port) => {
        const put = await fetch(`http://127.0.0.1:${port}/idea-party/api/rooms/AAAA`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: "{}"
        });
        assert.equal(put.status, 404);
        const catalog = await fetch(`http://127.0.0.1:${port}/idea-party/api/catalog/categories`);
        assert.equal(catalog.status, 200);
        const cos = await catalog.json();
        assert.deepEqual(cos, [{ id_categoria: 1, nom_categoria: "General" }]);
    });
});
