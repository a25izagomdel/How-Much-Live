const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    ambServidor, obrirWebsocket, enviar, observar, catalogFals
} = require("./helpers.js");

const SOLUCIO = "9007199254740993";

async function crearSala(port, cos = {}) {
    const resposta = await fetch(`http://127.0.0.1:${port}/idea-party/api/rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: "Host", num_torns: 2, longitud_taulell: 6, ...cos })
    });
    assert.equal(resposta.status, 201);
    return resposta.json();
}

async function unirHost(ws, obs, sala) {
    enviar(ws, {
        type: "JOIN_ROOM",
        codi_partida: sala.codi_partida,
        id_participant: sala.id_participant,
        token: sala.token
    });
    await obs.esperar((m) => m.type === "joined");
}

test("WS: modalitat rang_ampliat eixampla min/max al torn següent i el servidor rebutja fora de rang", async () => {
    const catalog = catalogFals({
        numPreguntes: 30,
        respostaCorrecta: "50"
    });
    // Rang petit per poder provar fora de rang fàcilment.
    catalog.repositori.obtenirPerJoc = async (id) => ({
        id_pregunta: Number(id),
        enunciat: `Pregunta ${id}`,
        unitat: "unitats",
        minimo: "0",
        maximo: "100",
        id_categoria: 1,
        nom_categoria: "General",
        resposta_correcta: "50"
    });

    await ambServidor({ catalog }, async (port, ctx) => {
        const sala = await crearSala(port);
        ctx.repositori.estat.caselles = [
            { numero: 1, tipus: "inici", codi_efecte: null },
            { numero: 2, tipus: "especial", codi_efecte: "modalitat_desfavorable" }
        ];
        const ws = await obrirWebsocket(port);
        const obs = observar(ws);
        await unirHost(ws, obs, sala);
        enviar(ws, { type: "START_GAME" });
        await obs.esperar((m) => m.type === "QUESTION_STARTED");

        // Encerta per obtenir tirades; cau a casella 2 amb modalitat_desfavorable.
        enviar(ws, { type: "SUBMIT_ANSWER", valor_estimat: "50" });
        await obs.esperar((m) => m.type === "QUESTION_RESULTS");
        await obs.esperar((m) => m.type === "TURN_STARTED");
        enviar(ws, { type: "ROLL_DICE" });
        await obs.esperar((m) => m.type === "DICE_ROLLED");
        await obs.esperar((m) => m.type === "EFFECT_APPLIED");

        enviar(ws, { type: "ROLL_DICE" });
        await obs.esperar((m) => m.type === "DICE_ROLLED");

        const torn2 = (await obs.esperar(
            (m) => m.type === "QUESTION_STARTED" && m.payload.num_torn === 2
        )).payload;
        assert.equal(torn2.modalitat, "rang_ampliat");
        // Rang original 0..100, span 100, extra 100. id_pregunta del torn 2 determina costat.
        const min = BigInt(torn2.pregunta.minimo);
        const max = BigInt(torn2.pregunta.maximo);
        const span = max - min;
        assert.ok(span > 100n, "rang ampliat");
        assert.ok(BigInt("50") >= min && BigInt("50") <= max, "resposta correcta dins del rang");

        // Fora del rang ampliat: ha de ser rebutjat.
        const fora = (max + 1n).toString();
        enviar(ws, { type: "SUBMIT_ANSWER", valor_estimat: fora });
        const err = (await obs.esperar((m) => m.type === "ERROR")).payload;
        assert.equal(err.code, "ANSWER_OUT_OF_RANGE");

        ws.close();
    });
});
