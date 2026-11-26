const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    CrearSalaDTO,
    JoinRoomDTO,
    RollDiceDTO,
    parseMissatge,
    RespostaSalaDTO,
    MISSATGES_NO_IMPLEMENTATS
} = require("../src/dtos/sala.dto.js");

test("D-07: alta amb valors per defecte 20 caselles i 10 torns", () => {
    const resultat = CrearSalaDTO.safeParse({ nom: "Host" });
    assert.equal(resultat.success, true);
    assert.deepEqual(resultat.data, {
        nom: "Host",
        id_categoria: null,
        longitud_taulell: 20,
        num_torns: 10
    });
});

test("D-07: rangs tancats 2..100 i 1..100", () => {
    assert.equal(CrearSalaDTO.safeParse({
        nom: "Host", longitud_taulell: 2, num_torns: 1
    }).success, true);
    assert.equal(CrearSalaDTO.safeParse({
        nom: "Host", longitud_taulell: 100, num_torns: 100
    }).success, true);
    assert.equal(CrearSalaDTO.safeParse({
        nom: "Host", longitud_taulell: 1
    }).success, false);
    assert.equal(CrearSalaDTO.safeParse({
        nom: "Host", longitud_taulell: 101
    }).success, false);
    assert.equal(CrearSalaDTO.safeParse({
        nom: "Host", num_torns: 0
    }).success, false);
    assert.equal(CrearSalaDTO.safeParse({
        nom: "Host", num_torns: 101
    }).success, false);
});

test("alta .strict() rebutja mode, posicio, simbol i token", () => {
    const base = { nom: "Host" };
    for (const camp of ["mode", "posicio", "simbol", "token"]) {
        const resultat = CrearSalaDTO.safeParse({ ...base, [camp]: "injectat" });
        assert.equal(resultat.success, false, `ha de rebutjar ${camp}`);
    }
    assert.equal(CrearSalaDTO.safeParse({ nom: "  " }).success, false);
});

test("DTO de WS rebutja tipus aliens i camps sobrants", () => {
    assert.equal(parseMissatge({
        type: "SUBMIT_ANSWER", valor_estimat: "42"
    }).success, true);
    assert.equal(parseMissatge({ type: "NEW_GAME" }), null);
    assert.equal(parseMissatge({
        type: "START_GAME", posicio: 5
    }).success, false);
    assert.equal(parseMissatge({
        type: "JOIN_ROOM", codi_partida: "ABCD", nom: "Host", token: "x"
    }).success, true);
    assert.equal(parseMissatge({
        type: "JOIN_ROOM", codi_partida: "ABCD", id_participant: 1, token: "x", role: "host"
    }).success, false);
    assert.equal(JoinRoomDTO.safeParse({
        type: "JOIN_ROOM", codi_partida: "ABC"
    }).success, false);
});

test("ROLL_DICE .strict(): el client no pot imposar dau, posició, punts, mode ni token", () => {
    assert.equal(RollDiceDTO.safeParse({ type: "ROLL_DICE" }).success, true);
    for (const camp of ["valor", "posicio", "punts", "mode", "token", "id_jugador"]) {
        const resultat = RollDiceDTO.safeParse({ type: "ROLL_DICE", [camp]: 6 });
        assert.equal(resultat.success, false, `ha de rebutjar ${camp}`);
    }
    assert.equal(parseMissatge({ type: "ROLL_DICE" }).success, true);
});

test("NEW_GAME i SET_MODE continuen sense implementar", () => {
    assert.equal(MISSATGES_NO_IMPLEMENTATS.has("NEW_GAME"), true);
    assert.equal(MISSATGES_NO_IMPLEMENTATS.has("SET_MODE"), true);
    assert.equal(MISSATGES_NO_IMPLEMENTATS.has("ROLL_DICE"), false);
    assert.equal(parseMissatge({ type: "NEW_GAME" }), null);
    assert.equal(parseMissatge({ type: "SET_MODE", mode: "contrarellotge" }), null);
});

test("la resposta pública de sala no pot contenir token", () => {
    const resposta = RespostaSalaDTO({
        codi_partida: "ABCD",
        estat: "esperant",
        count: 1,
        hostId: 1,
        configuracio: { id_categoria: null, longitud_taulell: 20, num_torns: 10 },
        token: "no-ho-hauria-de-portar",
        rejoin_token: "tampoc"
    });
    assert.equal(JSON.stringify(resposta).includes("token"), false);
    assert.equal(resposta.mode, "idea-party");
});
