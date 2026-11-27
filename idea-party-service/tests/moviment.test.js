// D-05: clamp en última casella; efectes centralitzats al servidor.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { clampPosicio, avancarPosicio, ordenarPerId } = require("../src/utils/moviment.js");
const { MovimentService, limitarTirades } = require("../src/services/moviment.service.js");
const { codiEfecteCasella } = require("../src/services/moviment.service.js");

const jugadors = [
    { id_jugador: 2, posicio: 3 },
    { id_jugador: 1, posicio: 2 }
];

test("posició sempre dins 1..longitud, amb clamp i sense rebots", () => {
    assert.equal(clampPosicio(0, 10), 1);
    assert.equal(clampPosicio(-5, 10), 1);
    assert.equal(clampPosicio(11, 10), 10);
    assert.equal(avancarPosicio(9, 6, 10), 10);
    assert.equal(avancarPosicio(1, 1, 10), 2);
    assert.throws(() => clampPosicio(1.5, 10), /no vàlida/);
});

test("ordenarPerId: desempat determinista id ASC", () => {
    assert.deepEqual(ordenarPerId(jugadors).map((j) => j.id_jugador), [1, 2]);
});

test("codiEfecteCasella: només caselles especials amb codi", () => {
    const caselles = [
        { numero: 2, tipus: "normal", codi_efecte: "no" },
        { numero: 3, tipus: "especial", codi_efecte: "tirada_addicional" }
    ];
    assert.equal(codiEfecteCasella(caselles, 2), null);
    assert.equal(codiEfecteCasella(caselles, 3), "tirada_addicional");
    assert.equal(codiEfecteCasella(caselles, 4), null);
});

test("sense efecte: un sol moviment i cap tirada addicional", () => {
    const servei = new MovimentService({ randomInt: () => 0 });
    const res = servei.resoldre({
        id_jugador: 1, valor: 3, longitud: 10, posicio_from: 2,
        jugadors, tirades_pendents: 2, codi_efecte: null
    });
    assert.equal(res.posicio_to, 5);
    assert.equal(res.moviments.length, 1);
    assert.equal(res.efecte, null);
    assert.equal(res.deltaTirades, 0);
    assert.equal(res.tirades_restants, 1);
});

test("efecte moviment: la fitxa que tira avança caselles addicionals", () => {
    const servei = new MovimentService({ randomInt: () => 0 });
    const res = servei.resoldre({
        id_jugador: 1, valor: 1, longitud: 10, posicio_from: 1,
        jugadors, tirades_pendents: 1, codi_efecte: "avancar_caselles"
    });
    assert.equal(res.posicio_to, 4); // 1 + 1 del dau + 2 de l'efecte
    assert.equal(res.moviments.length, 1);
    assert.deepEqual(res.efecte.afectats, [1]);
});

test("efecte retroces: clamp a la primera casella", () => {
    const servei = new MovimentService({ randomInt: () => 0 });
    const res = servei.resoldre({
        id_jugador: 1, valor: 1, longitud: 10, posicio_from: 1,
        jugadors, tirades_pendents: 1, codi_efecte: "retrocedir_caselles"
    });
    assert.equal(res.posicio_to, 1);
});

test("efecte moviment_altre: afecta un altre jugador amb objectiu determinista", () => {
    const servei = new MovimentService({ randomInt: () => 0 });
    const res = servei.resoldre({
        id_jugador: 1, valor: 1, longitud: 10, posicio_from: 1,
        jugadors, tirades_pendents: 1, codi_efecte: "retrocedir_altre"
    });
    assert.equal(res.moviments.length, 2);
    assert.equal(res.moviments[1].id_jugador, 2);
    assert.equal(res.moviments[1].posicio_from, 3);
    assert.equal(res.moviments[1].posicio_to, 4);
    assert.deepEqual(res.efecte.afectats, [2]);
});

test("efecte tirada: guanyar i perdre, amb tope de 3", () => {
    const servei = new MovimentService({ randomInt: () => 0 });
    const guanya = servei.resoldre({
        id_jugador: 1, valor: 1, longitud: 10, posicio_from: 1,
        jugadors, tirades_pendents: 3, codi_efecte: "tirada_addicional"
    });
    assert.equal(guanya.deltaTirades, 1);
    assert.equal(limitarTirades(guanya.tirades_restants), 3);
    const perd = servei.resoldre({
        id_jugador: 1, valor: 1, longitud: 10, posicio_from: 1,
        jugadors, tirades_pendents: 2, codi_efecte: "perdre_tirada"
    });
    assert.equal(perd.deltaTirades, -1);
    assert.equal(perd.tirades_restants, 0);
});

test("efecte modalitat: rang_ampliat s'aplica i codis eliminats no tenen efecte", () => {
    const servei = new MovimentService({ randomInt: () => 0 });
    const rang = servei.resoldre({
        id_jugador: 1, valor: 1, longitud: 10, posicio_from: 1,
        jugadors, tirades_pendents: 1, codi_efecte: "modalitat_desfavorable"
    });
    assert.equal(rang.modalitat, "rang_ampliat");
    const eliminat = servei.resoldre({
        id_jugador: 1, valor: 1, longitud: 10, posicio_from: 1,
        jugadors, tirades_pendents: 1, codi_efecte: "modalitat_pista"
    });
    assert.equal(eliminat.efecte, null);
    assert.equal(eliminat.modalitat, null);
});

test("codi desconegut: cap efecte, cap esdeveniment", () => {
    const servei = new MovimentService({ randomInt: () => 0 });
    const res = servei.resoldre({
        id_jugador: 1, valor: 1, longitud: 10, posicio_from: 1,
        jugadors, tirades_pendents: 1, codi_efecte: "no_existeix"
    });
    assert.equal(res.efecte, null);
    assert.equal(res.modalitat, null);
    assert.equal(res.deltaTirades, 0);
});
