// D-06: victòria i classificació finals només en acabar la fase de daus.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { VictoriaService } = require("../src/services/victoria.service.js");

const servei = new VictoriaService();

test("arribar a la darrera casella guanya, amb desempat per id ASC", () => {
    const res = servei.resoldre({
        longitud: 10,
        jugadors: [
            { id_jugador: 5, nom: "B", simbol: "◆", posicio: 10 },
            { id_jugador: 2, nom: "A", simbol: "●", posicio: 10 },
            { id_jugador: 1, nom: "C", simbol: "▲", posicio: 4 }
        ]
    });
    assert.equal(res.final, true);
    assert.equal(res.guanyador.id_jugador, 2);
    assert.deepEqual(res.classificacio.map((j) => j.id_jugador), [2, 5, 1]);
    assert.equal(JSON.stringify(res).includes("resposta_correcta"), false);
});

test("sense meta i últim torn: guanya la posició més alta", () => {
    const res = servei.resoldre({
        longitud: 10,
        ultim_torn: true,
        jugadors: [
            { id_jugador: 1, nom: "A", simbol: "◆", posicio: 3 },
            { id_jugador: 2, nom: "B", simbol: "●", posicio: 7 }
        ]
    });
    assert.equal(res.final, true);
    assert.equal(res.guanyador.id_jugador, 2);
    assert.deepEqual(res.classificacio.map((j) => j.posicio), [7, 3]);
});

test("sense meta i encara queden torns: no hi ha guanyador", () => {
    const res = servei.resoldre({
        longitud: 10,
        ultim_torn: false,
        jugadors: [{ id_jugador: 1, nom: "A", simbol: "◆", posicio: 9 }]
    });
    assert.equal(res.final, false);
    assert.equal(res.guanyador, null);
    assert.equal(res.classificacio.length, 1);
});

test("empat a posicions: id_jugador ASC decideix", () => {
    const res = servei.resoldre({
        longitud: 10,
        ultim_torn: true,
        jugadors: [
            { id_jugador: 9, posicio: 5, nom: "A", simbol: "◆" },
            { id_jugador: 3, posicio: 5, nom: "B", simbol: "●" }
        ]
    });
    assert.equal(res.guanyador.id_jugador, 3);
    assert.deepEqual(res.classificacio.map((j) => j.id_jugador), [3, 9]);
});

test("sense jugadors: cap guanyador i classificació buida", () => {
    const res = servei.resoldre({ longitud: 10, ultim_torn: true });
    assert.equal(res.final, false);
    assert.equal(res.guanyador, null);
    assert.deepEqual(res.classificacio, []);
});
