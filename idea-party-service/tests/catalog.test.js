const { test } = require("node:test");
const assert = require("node:assert/strict");
const { CatalogRepository } = require("../src/catalog/catalog.repository.js");
const { CatalogService, esComodi } = require("../src/catalog/catalog.service.js");
const { ErrorDomini } = require("../src/utils/app-error.js");
const {
    ambServidor,
    obrirWebsocket,
    enviar,
    observar,
    catalogFals
} = require("./helpers.js");

test("adaptador readonly: columnes explícites i solució només al mètode intern", async () => {
    const registre = [];
    const consulta = async (sql, params) => {
        registre.push({ sql, params });
        if (String(sql).includes("COUNT(*)")) return [{ total: "5" }];
        return [{ id_pregunta: 1, id_categoria: 1, nom_categoria: "General" }];
    };
    const repositori = new CatalogRepository({ consulta });

    await repositori.categories();
    await repositori.idsPreguntes({ id_categoria: 1 });
    await repositori.obtenirPublica(1);
    await repositori.obtenirPerJoc(1);
    await repositori.llistarPubliques({ id_categoria: null, limit: 5, offset: 0 });

    for (const { sql } of registre) {
        assert.equal(String(sql).includes("SELECT *"), false, "cap SELECT *");
    }
    const ambSolucio = registre.filter(({ sql }) => String(sql).includes("resposta_correcta"));
    assert.equal(ambSolucio.length, 1, "només obtenirPerJoc llegeix la solució");
});

test("adaptador: wildcard 8/null, projecció pública sense resposta_correcta", async () => {
    assert.equal(esComodi(null), true);
    assert.equal(esComodi(8), true);
    assert.equal(esComodi(3), false);

    const catalog = catalogFals({ respostaCorrecta: "9007199254740993" });
    const publica = catalog.preguntaPublica(await catalog.repositori.obtenirPerJoc(1));
    assert.equal(JSON.stringify(publica).includes("resposta_correcta"), false);
    assert.deepEqual(publica, {
        id_pregunta: 1,
        enunciat: "Pregunta 1",
        unitat: "unitats",
        minimo: "0",
        maximo: "9223372036854775807",
        id_categoria: 1,
        nom_categoria: "General"
    });

    const llistat = await catalog.llistar({ limit: 3, offset: 1 });
    assert.equal(llistat.total, 30);
    assert.equal(llistat.preguntes.length, 3);
    assert.equal(JSON.stringify(llistat).includes("resposta_correcta"), false);

    const categories = await catalog.categories();
    assert.equal(JSON.stringify(categories).includes("resposta_correcta"), false);

    const seleccionades = await catalog.seleccionarPreguntes({ quantitat: 4, usades: new Set() });
    assert.equal(seleccionades.length, 4);
    assert.equal(new Set(seleccionades.map((p) => p.id_pregunta)).size, 4);
    assert.equal(JSON.stringify(seleccionades.map((p) => catalog.preguntaPublica(p)))
        .includes("resposta_correcta"), false);
});

test("GET /catalog/preguntes: query .strict(), rangs i cap solució", async () => {
    await ambServidor({}, async (port) => {
        const ok = await fetch(
            `http://127.0.0.1:${port}/idea-party/api/catalog/preguntes?categoria=1&limit=2&offset=1`
        );
        assert.equal(ok.status, 200);
        const cos = await ok.json();
        assert.equal(cos.preguntes.length, 2);
        assert.equal(cos.limit, 2);
        assert.equal(cos.offset, 1);
        assert.equal(JSON.stringify(cos).includes("resposta_correcta"), false);

        const rang = await fetch(`http://127.0.0.1:${port}/idea-party/api/catalog/preguntes?limit=51`);
        assert.equal(rang.status, 400);
        const sobrant = await fetch(
            `http://127.0.0.1:${port}/idea-party/api/catalog/preguntes?resposta_correcta=42`
        );
        assert.equal(sobrant.status, 400);
    });
});

test("GET /catalog/preguntes: `categoria` del query arriba com a `id_categoria`", async () => {
    const catalog = catalogFals();
    let rebut = null;
    catalog.llistar = async (args) => {
        rebut = args;
        return { preguntes: [], total: 0, limit: args.limit, offset: args.offset };
    };
    await ambServidor({ catalog }, async (port) => {
        const resposta = await fetch(
            `http://127.0.0.1:${port}/idea-party/api/catalog/preguntes?categoria=3&limit=2&offset=1`
        );
        assert.equal(resposta.status, 200);
        assert.deepEqual(rebut, { id_categoria: 3, limit: 2, offset: 1 });
    });
});

async function iniciarAmbCatalog(port, catalog) {
    const resposta = await fetch(`http://127.0.0.1:${port}/idea-party/api/rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: "Host", num_torns: 1 })
    });
    const sala = await resposta.json();
    const ws = await obrirWebsocket(port);
    const obs = observar(ws);
    enviar(ws, {
        type: "JOIN_ROOM",
        codi_partida: sala.codi_partida,
        id_participant: sala.id_participant,
        token: sala.token
    });
    await obs.esperar((m) => m.type === "joined");
    enviar(ws, { type: "START_GAME" });
    return { ws, obs, sala };
}

test("START_GAME falla segur amb CATALOG_UNAVAILABLE i no canvia l'estat", async () => {
    const catalog = catalogFals();
    catalog.seleccionarPreguntes = async () => {
        throw new ErrorDomini("CATALOG_UNAVAILABLE", 503, "El catàleg de preguntes no està disponible");
    };
    await ambServidor({ catalog }, async (port) => {
        const { ws, obs, sala } = await iniciarAmbCatalog(port, catalog);
        const error = await obs.esperar((m) => m.type === "ERROR");
        assert.equal(error.payload.code, "CATALOG_UNAVAILABLE");
        assert.equal(obs.missatges.some((m) => m.type === "GAME_STARTED"), false);

        const estat = await (await fetch(
            `http://127.0.0.1:${port}/idea-party/api/rooms/${sala.codi_partida}`
        )).json();
        assert.equal(estat.estat, "esperant");
        ws.close();
    });
});

test("START_GAME falla amb NO_QUESTIONS sense obrir cap torn", async () => {
    const catalog = catalogFals();
    catalog.seleccionarPreguntes = async () => {
        throw new ErrorDomini("NO_QUESTIONS", 503, "No hi ha prou preguntes");
    };
    await ambServidor({ catalog }, async (port, ctx) => {
        const { ws, obs } = await iniciarAmbCatalog(port, catalog);
        const error = await obs.esperar((m) => m.type === "ERROR");
        assert.equal(error.payload.code, "NO_QUESTIONS");
        assert.equal(ctx.repositori.estat.torns.length, 0);
        assert.equal(ctx.repositori.estat.partida.estat, "esperant");
        ws.close();
    });
});
