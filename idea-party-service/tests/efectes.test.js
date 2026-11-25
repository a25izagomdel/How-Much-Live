// Catàleg central d'efectes: validat amb zod, sense taula SQL nova.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    EfecteDTO,
    carregarRegistre,
    obtenirEfecte,
    effecteProbable,
    REGISTRE,
    CODIS_EFECTE
} = require("../src/utils/efectes.js");

const EFECTE_BASE = {
    codi_efecte: "prova",
    tipus: "moviment",
    parametres: { caselles: 1 },
    probabilitat: 1,
    sentit: "positiu"
};

test("el catàleg té els 8 efectes del disseny i són únics", () => {
    assert.equal(REGISTRE.size, 8);
    assert.equal(CODIS_EFECTE.length, 8);
    assert.equal(new Set(CODIS_EFECTE).size, 8);
    for (const codi of CODIS_EFECTE) {
        assert.equal(obtenirEfecte(codi)?.codi_efecte, codi);
    }
});

test("zod rebutja entrades invàlides i camps addicionals", () => {
    assert.equal(EfecteDTO.safeParse(EFECTE_BASE).success, true);
    assert.equal(EfecteDTO.safeParse({ ...EFECTE_BASE, tipus: "invalid" }).success, false);
    assert.equal(EfecteDTO.safeParse({ ...EFECTE_BASE, probabilitat: 1.5 }).success, false);
    assert.equal(EfecteDTO.safeParse({ ...EFECTE_BASE, extra: 1 }).success, false);
    assert.throws(() => carregarRegistre([EFECTE_BASE, EFECTE_BASE]), /duplicat/);
    assert.throws(() => carregarRegistre({}), /llista/);
});

test("codi desconegut o buit no produeix efecte", () => {
    assert.equal(obtenirEfecte("no_existeix"), null);
    assert.equal(obtenirEfecte(null), null);
    assert.equal(obtenirEfecte(""), null);
});

test("effecteProbable es resol al servidor amb el generador injectable", () => {
    assert.equal(effecteProbable(null, () => 0), false);
    assert.equal(effecteProbable({ probabilitat: 0 }, () => 0), false);
    assert.equal(effecteProbable({ probabilitat: 1 }, () => 999), true);
    assert.equal(effecteProbable({ probabilitat: 0.5 }, () => 499), true);
    assert.equal(effecteProbable({ probabilitat: 0.5 }, () => 500), false);
    assert.equal(effecteProbable({ probabilitat: 0.5 }, () => -1), false);
});
