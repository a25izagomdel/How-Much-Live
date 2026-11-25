const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    SIMBOLS,
    MAX_JUGADORS,
    assignarSimbols
} = require("../src/utils/simbols.js");

test("D-10: conjunt tancat de 8 símbols Unicode i màxim 8 jugadors", () => {
    assert.deepEqual([...SIMBOLS], ["🚀", "🪐", "⭐", "🌙", "🎲", "🎯", "🧠", "🔥"]);
    assert.equal(MAX_JUGADORS, 8);
});

test("D-10: símbols únics dins d'una sala, inclòs el cas de 8 jugadors", () => {
    const assignats = assignarSimbols(8, () => 0);
    assert.equal(assignats.length, 8);
    assert.equal(new Set(assignats).size, 8);
    for (const simbol of assignats) {
        assert.equal(SIMBOLS.includes(simbol), true);
    }
});

test("D-10: randomInt injectable fa l'assignació reproducible", () => {
    const seq = [3, 1, 4, 1, 5, 9, 2];
    const fer = () => {
        let i = 0;
        return assignarSimbols(5, (max) => {
            const valor = seq[i++ % seq.length];
            return valor < max ? valor : valor % max;
        });
    };
    assert.deepEqual(fer(), fer());
    assert.equal(new Set(fer()).size, 5);
});

test("D-10: quantitat fora de 1..8 falla", () => {
    assert.throws(() => assignarSimbols(0, () => 0), RangeError);
    assert.throws(() => assignarSimbols(9, () => 0), RangeError);
});
