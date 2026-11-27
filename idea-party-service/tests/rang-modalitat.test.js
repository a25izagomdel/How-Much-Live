const { test } = require("node:test");
const assert = require("node:assert/strict");
const { aplicarRangAmpliat, aplicarModalitatPregunta } = require("../src/utils/rang-modalitat.js");

test("aplicarRangAmpliat: eixampla el rang i desplaça el centre (id parell)", () => {
    const pregunta = { id_pregunta: 10, minimo: "0", maximo: "100", resposta_correcta: "50" };
    const r = aplicarRangAmpliat(pregunta);
    // span=100, extra=100, parell => esquerra=200, dreta=100
    assert.equal(r.minimo, "-200");
    assert.equal(r.maximo, "200");
    assert.equal(r.resposta_correcta, "50");
    assert.notEqual(r, pregunta);
});

test("aplicarRangAmpliat: asimetria invertida per id senar", () => {
    const pregunta = { id_pregunta: 11, minimo: "0", maximo: "100" };
    const r = aplicarRangAmpliat(pregunta);
    // senar => esquerra=100, dreta=200
    assert.equal(r.minimo, "-100");
    assert.equal(r.maximo, "300");
});

test("aplicarRangAmpliat: span zero usa extra 1", () => {
    const r = aplicarRangAmpliat({ id_pregunta: 2, minimo: "5", maximo: "5" });
    // span=0, extra=1, parell => -2/+1
    assert.equal(r.minimo, "3");
    assert.equal(r.maximo, "6");
});

test("aplicarRangAmpliat: manté resposta correcta dins del rang", () => {
    const pregunta = { id_pregunta: 7, minimo: "-10", maximo: "10", resposta_correcta: "0" };
    const r = aplicarRangAmpliat(pregunta);
    const min = BigInt(r.minimo);
    const max = BigInt(r.maximo);
    const rc = BigInt(pregunta.resposta_correcta);
    assert.ok(rc >= min && rc <= max);
});

test("aplicarModalitatPregunta: només aplica rang_ampliat", () => {
    const pregunta = { id_pregunta: 10, minimo: "0", maximo: "100" };
    assert.equal(aplicarModalitatPregunta(pregunta, "pista"), pregunta);
    const ampliada = aplicarModalitatPregunta(pregunta, "rang_ampliat");
    assert.equal(ampliada.minimo, "-200");
    assert.equal(ampliada.maximo, "200");
});
