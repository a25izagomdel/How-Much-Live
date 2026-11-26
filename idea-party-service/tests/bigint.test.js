const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    LIMIT_BIGINT,
    aBigInt,
    aDecimal,
    distanciaBigInt,
    compararDecimals
} = require("../src/utils/bigint.js");

test("aBigInt accepta cadenes decimals exactes, incloses > 2^53", () => {
    assert.equal(aBigInt("0"), 0n);
    assert.equal(aBigInt("-1"), -1n);
    assert.equal(aBigInt("9007199254740993"), 9007199254740993n);
    assert.equal(aBigInt("9223372036854775807"), LIMIT_BIGINT.max);
    assert.equal(aBigInt("-9223372036854775808"), LIMIT_BIGINT.min);
});

test("aBigInt rebutja nombres, decimals, exponent i cadenes invàlides", () => {
    for (const valor of [42, 1.5, "1.5", "1e3", "+1", "1 2", "abc", "", " 1 ", null, undefined]) {
        assert.equal(aBigInt(valor), null, `no ha d'acceptar ${String(valor)}`);
    }
});

test("aBigInt rebutja valors fora del rang BIGINT signat sense arrodonir", () => {
    assert.equal(aBigInt("9223372036854775808"), null);
    assert.equal(aBigInt("-9223372036854775809"), null);
    assert.equal(aBigInt("999999999999999999999999"), null);
});

test("aDecimal serialitza BigInt a cadena exacta sense passar per Number", () => {
    assert.equal(aDecimal(9007199254740993n), "9007199254740993");
    assert.equal(aDecimal("9007199254740993"), "9007199254740993");
    assert.equal(aDecimal(null), null);
    assert.equal(aDecimal("no-enter"), null);
});

test("distanciaBigInt calcula amb BigInt i detecta desbordament", () => {
    assert.equal(distanciaBigInt("9007199254740993", "9007199254740990"), 3n);
    assert.equal(distanciaBigInt("10", "10"), 0n);
    assert.equal(distanciaBigInt("-5", "5"), 10n);
    assert.equal(
        distanciaBigInt("9223372036854775807", "-9223372036854775808"),
        null,
        "la distància excedeix BIGINT i s'ha de rebutjar"
    );
    assert.equal(distanciaBigInt("1.5", "1"), null);
});

test("compararDecimals ordenaBigInt i posa null al final", () => {
    assert.equal(compararDecimals("9007199254740992", "9007199254740993"), -1);
    assert.equal(compararDecimals("7", "7"), 0);
    assert.equal(compararDecimals("9", "8"), 1);
    assert.equal(compararDecimals(null, "1"), 1);
    assert.equal(compararDecimals("1", null), -1);
});
