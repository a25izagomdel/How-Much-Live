const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    GestorSales,
    TEMPS_GRACIA_MS,
    TRASPAS_CANCELAT
} = require("../src/services/gestor-sales.js");

function crearGestor(opcions = {}) {
    const timers = [];
    let seguent = 0;
    let canvisHost = [];
    const servei = opcions.servei || {
        transferirHost: async (codi, id) => ({ id_host: id })
    };
    const gestor = new GestorSales({
        servei,
        tempsGracia: opcions.tempsGracia ?? TEMPS_GRACIA_MS,
        setTimeoutFn: (fn, ms) => {
            const handle = { id: ++seguent, fn, ms, cancelat: false };
            timers.push(handle);
            return handle;
        },
        clearTimeoutFn: (handle) => { if (handle) handle.cancelat = true; },
        enCanviHost: (codi, id) => canvisHost.push({ codi, id })
    });
    gestor.afegirSala({
        codi_partida: "ABCD",
        estat: "esperant",
        configuracio: { id_categoria: null, longitud_taulell: 20, num_torns: 10 },
        hostId: 1
    });
    return { gestor, timers, canvisHost };
}

const host = (ws) => ({ id_jugador: 1, nom: "Host", role: "host", ws });
const jugador = (id, ws) => ({ id_jugador: id, nom: `J${id}`, role: "jugador", ws });

// Servei fals amb una porta asíncrona: permet canviar l'estat de la sala
// mentre «transferirHost» està pendent, exactament com la transacció real.
function serveiAmbPorta() {
    const estat = { errors: [], opcions: null };
    let alliberar = null;
    const servei = {
        async transferirHost(codi, id, opcions = {}) {
            estat.opcions = opcions;
            await new Promise((resolve) => { alliberar = resolve; });
            try {
                await opcions.validarTraspas();
            } catch (error) {
                estat.errors.push(error);
                throw error;
            }
            return { id_host: id };
        }
    };
    return {
        servei,
        estat,
        alliberar() { alliberar(); }
    };
}

test("D-11: sala buida s'esborra després de 60 s de gràcia", () => {
    const { gestor, timers } = crearGestor();
    const ws = {};
    gestor.registrar("ABCD", host(ws), ws);
    assert.equal(gestor.desconnectar("ABCD", 1, ws), true);
    assert.equal(timers.length, 2);
    assert.ok(timers.every((t) => t.ms === 60000));

    const buida = timers.find((t) => !t.cancelat);
    buida.fn();
    assert.equal(gestor.count, 0);
});

test("D-11: traspàs de l'host al primer jugador connectat quan expira la gràcia", async () => {
    const transferits = [];
    const { gestor, timers, canvisHost } = crearGestor({
        servei: {
            transferirHost: async (codi, id) => { transferits.push({ codi, id }); }
        }
    });
    const wsHost = {};
    const wsJugador = {};
    gestor.registrar("ABCD", host(wsHost), wsHost);
    gestor.registrar("ABCD", jugador(2, wsJugador), wsJugador);

    gestor.desconnectar("ABCD", 1, wsHost);
    const hostTimer = timers.find((t) => !t.cancelat);
    await hostTimer.fn();

    assert.deepEqual(transferits, [{ codi: "ABCD", id: 2 }]);
    assert.equal(gestor.obtenir("ABCD").hostId, 2);
    assert.equal(gestor.estatPublic("ABCD").jugadors[0].role, "jugador");
    assert.equal(gestor.estatPublic("ABCD").jugadors[1].role, "host");
    assert.deepEqual(canvisHost, [{ codi: "ABCD", id: 2 }]);
    assert.equal(gestor.obtenir("ABCD").timers.host, null);
    assert.equal(timers[0].cancelat, true);
});

test("D-11: successor desconnectat durant la transacció no esdevé host i es rearma la gràcia", async () => {
    const porta = serveiAmbPorta();
    const { gestor, canvisHost } = crearGestor({ servei: porta.servei });
    const wsHost = {};
    const wsSeguent = {};
    const wsTercer = {};
    gestor.registrar("ABCD", host(wsHost), wsHost);
    gestor.registrar("ABCD", jugador(2, wsSeguent), wsSeguent);
    gestor.registrar("ABCD", jugador(3, wsTercer), wsTercer);

    gestor.desconnectar("ABCD", 1, wsHost);
    const handle = gestor.obtenir("ABCD").timers.host;
    const promesa = handle.fn();

    // El successor marxa mentre la transacció encara no ha fet commit, però
    // queda un altre jugador connectat que pot ser el proper successor.
    gestor.desconnectar("ABCD", 2, wsSeguent);
    porta.alliberar();
    await promesa;

    const sala = gestor.obtenir("ABCD");
    assert.equal(porta.estat.errors.length, 1);
    assert.equal(porta.estat.errors[0].code, TRASPAS_CANCELAT);
    assert.equal(sala.hostId, 1);
    assert.equal(sala.jugadors.get(2).role, "jugador");
    assert.deepEqual(canvisHost, []);
    assert.ok(sala.timers.host);
    assert.notEqual(sala.timers.host, handle);
});

test("D-11: host original reconectat durant la transacció cancel·la el traspàs", async () => {
    const porta = serveiAmbPorta();
    const { gestor, canvisHost } = crearGestor({ servei: porta.servei });
    const wsHost = {};
    const wsSeguent = {};
    gestor.registrar("ABCD", host(wsHost), wsHost);
    gestor.registrar("ABCD", jugador(2, wsSeguent), wsSeguent);

    gestor.desconnectar("ABCD", 1, wsHost);
    const handle = gestor.obtenir("ABCD").timers.host;
    const promesa = handle.fn();

    // reconnectar() cancel·la el handle: la validació dins de la transacció
    // ha de fallar i no s'ha de rearmar cap gràcia.
    const wsReconnectat = {};
    gestor.registrar("ABCD", host(wsReconnectat), wsReconnectat);
    porta.alliberar();
    await promesa;

    const sala = gestor.obtenir("ABCD");
    assert.equal(porta.estat.errors.length, 1);
    assert.equal(porta.estat.errors[0].code, TRASPAS_CANCELAT);
    assert.equal(sala.hostId, 1);
    assert.equal(sala.jugadors.get(1).ws, wsReconnectat);
    assert.deepEqual(canvisHost, []);
    assert.equal(sala.timers.host, null);
});

test("D-11: reconnectar l'host cancela la seva gràcia i la de sala buida", () => {
    const { gestor, timers } = crearGestor();
    const wsVell = {};
    gestor.registrar("ABCD", host(wsVell), wsVell);
    gestor.desconnectar("ABCD", 1, wsVell);

    const wsNou = {};
    gestor.registrar("ABCD", host(wsNou), wsNou);
    assert.equal(timers.every((t) => t.cancelat), true);
    assert.equal(gestor.count, 1);
});

test("D-11: un socket obsolet no esborra la sessió nova", () => {
    const { gestor, timers } = crearGestor();
    const wsVell = {};
    const wsNou = {};
    gestor.registrar("ABCD", host(wsVell), wsVell);
    gestor.registrar("ABCD", host(wsNou), wsNou);

    assert.equal(gestor.desconnectar("ABCD", 1, wsVell), false);
    assert.equal(timers.length, 0);
    assert.equal(gestor.estatPublic("ABCD").jugadors[0].connectat, true);
    assert.equal(gestor.desconnectar("ABCD", 1, wsNou), true);
});

test("D-11: shutdown cancela tots els timers pendents", () => {
    const { gestor, timers } = crearGestor();
    const wsHost = {};
    const wsJugador = {};
    gestor.registrar("ABCD", host(wsHost), wsHost);
    gestor.registrar("ABCD", jugador(2, wsJugador), wsJugador);
    gestor.desconnectar("ABCD", 1, wsHost);
    gestor.desconnectar("ABCD", 2, wsJugador);

    gestor.aturar();
    assert.equal(timers.length, 2);
    assert.ok(timers.every((t) => t.cancelat));
});

test("estatPublic no exposa tokens ni sockets", () => {
    const { gestor } = crearGestor();
    const ws = {};
    gestor.registrar("ABCD", { ...host(ws), rejoin_token: "secret" }, ws);
    const estat = gestor.estatPublic("ABCD");
    assert.equal(JSON.stringify(estat).includes("secret"), false);
    assert.equal(JSON.stringify(estat).includes("ws"), false);
});

test("termini de pregunta vençut en reprendre: es tanca sense programar un timer mort", () => {
    const tancaments = [];
    const gestor = new GestorSales({
        servei: {},
        enTimeoutVot: (codi) => tancaments.push(codi)
    });
    gestor.afegirSala({
        codi_partida: "ABCD",
        estat: "en curs",
        configuracio: { id_categoria: null, longitud_taulell: 20, num_torns: 10 },
        hostId: 1
    });
    const sala = gestor.obtenir("ABCD");
    sala.estat_torn = "obert";
    sala.tempsRestantVotMs = 0;

    gestor.reprendreVot("ABCD");

    assert.deepEqual(tancaments, ["ABCD"]);
    assert.equal(sala.timers.vot, null);
});
