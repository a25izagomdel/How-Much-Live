const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    classificar,
    projectarResultats
} = require("../src/utils/classificacio.js");

function resposta(id_jugador, valor_estimat, distancia, nom = `J${id_jugador}`) {
    return { id_jugador, nom, simbol: "◆", valor_estimat, distancia };
}

test("D-02: desempat per id_jugador, no per ordre d'arribada", () => {
    const desordenades = [
        resposta(5, "10", "1"),
        resposta(2, "10", "1"),
        resposta(9, "12", "3")
    ];
    const ordenades = classificar(desordenades);
    assert.deepEqual(ordenades.map((j) => j.id_jugador), [2, 5, 9]);
    assert.deepEqual(ordenades.map((j) => j.posicio), [1, 1, 3]);
});

test("D-03 opció B: tots els empatats al tall de tercera reben tirada", () => {
    const resultat = projectarResultats(classificar([
        resposta(3, "10", "1"),
        resposta(1, "10", "1"),
        resposta(4, "10", "1"),
        resposta(2, "10", "1"),
        resposta(5, "20", "11")
    ]));
    assert.equal(resultat.top3.length, 3, "top3 mostra com a màxim 3 entrades");
    assert.deepEqual(resultat.tirades, [
        { id_participant: 1, quantitat: 1 },
        { id_participant: 2, quantitat: 1 },
        { id_participant: 3, quantitat: 1 },
        { id_participant: 4, quantitat: 1 }
    ]);
    assert.equal(resultat.tirades.length, 4, "tirades és la llista autoritativa");
});

test("D-03: amb distàncies distintes només els tres primers reben tirada", () => {
    const resultat = projectarResultats(classificar([
        resposta(1, "10", "1"),
        resposta(2, "11", "2"),
        resposta(3, "12", "3"),
        resposta(4, "20", "11")
    ]));
    assert.deepEqual(resultat.top3.map((j) => j.id_participant), [1, 2, 3]);
    assert.deepEqual(resultat.tirades.map((j) => j.id_participant), [1, 2, 3]);
});

test("encert exacte suma +1 tirada i pot compartir posició", () => {
    const classificats = classificar([
        resposta(7, "42", "0"),
        resposta(2, "42", "0"),
        resposta(9, "43", "1")
    ]);
    const resultat = projectarResultats(classificats);
    assert.deepEqual(resultat.tirades, [
        { id_participant: 2, quantitat: 2 },
        { id_participant: 7, quantitat: 2 },
        { id_participant: 9, quantitat: 1 }
    ]);
    assert.deepEqual(classificats.map((j) => j.posicio), [1, 1, 3]);
});

test("distàncies BIGINT grans s'ordenen amb BigInt sense pèrdua", () => {
    const classificats = classificar([
        resposta(1, "9007199254740994", "2"),
        resposta(2, "9007199254740993", "1"),
        resposta(3, "9007199254740995", "3")
    ]);
    assert.deepEqual(classificats.map((j) => j.distancia), ["1", "2", "3"]);
    assert.deepEqual(classificats.map((j) => j.id_jugador), [2, 1, 3]);
});

test("amb menys de tres jugadors, només el més proper rep tirada", () => {
    const resultat = projectarResultats(classificar([
        resposta(2, "5", "0"),
        resposta(1, "6", "1")
    ]));
    assert.deepEqual(resultat.tirades, [
        { id_participant: 2, quantitat: 2 }
    ]);
    assert.equal(resultat.top3.length, 2);
});

test("D-16: qui no respon apareix amb haRespost false, sense posició ni tirada", () => {
    const resultat = projectarResultats(classificar([
        resposta(1, "10", "0"),
        resposta(2, "11", "1"),
        resposta(3, "12", "2"),
        { id_jugador: 4, nom: "J4", simbol: "◆", valor_estimat: null, distancia: null }
    ]));
    const senseResposta = resultat.distancies.find((j) => j.id_participant === 4);
    assert.ok(senseResposta, "segueix al resultat, no desapareix del taulell");
    assert.equal(senseResposta.haRespost, false);
    assert.equal(senseResposta.posicio, null);
    assert.equal(senseResposta.distancia, null);
    assert.equal(resultat.tirades.some((j) => j.id_participant === 4), false);
    assert.equal(resultat.top3.some((j) => j.id_participant === 4), false);
});
