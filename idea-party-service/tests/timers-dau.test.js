// Fase 4: temporitzador de dau (renúncia), pausa/represa/cancel·lació i
// snapshots additivos. Timers falsos: cap espera real.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { GestorSales, TEMPS_DAU_MS } = require("../src/services/gestor-sales.js");

function crearGestor(opcions = {}) {
    const timers = [];
    const timeoutsDau = [];
    let seguent = 0;
    let ara = 1000;
    const gestor = new GestorSales({
        servei: { transferirHost: async () => ({ id_host: 1 }) },
        tempsDau: opcions.tempsDau ?? TEMPS_DAU_MS,
        setTimeoutFn: (fn, ms) => {
            const handle = { id: ++seguent, fn, ms, cancelat: false };
            timers.push(handle);
            return handle;
        },
        clearTimeoutFn: (handle) => { if (handle) handle.cancelat = true; },
        enTimeoutDau: (codi) => timeoutsDau.push(codi),
        araMs: () => ara
    });
    gestor.afegirSala({
        codi_partida: "ABCD",
        estat: "en curs",
        configuracio: { id_categoria: null, longitud_taulell: 10, num_torns: 2 },
        hostId: 1
    });
    return {
        gestor,
        timers,
        timeoutsDau,
        avancar(ms) { ara += ms; }
    };
}

const host = (ws) => ({ id_jugador: 1, id_participant: 1, nom: "Host", role: "host", ws });
const jugador = (id, ws) => ({
    id_jugador: id, id_participant: id, nom: `J${id}`, role: "jugador", ws
});

test("entrarFaseDaus: programa la renúncia i només compta connectats", () => {
    const { gestor, timers } = crearGestor({ tempsDau: 5000 });
    const ws = {};
    gestor.registrar("ABCD", host(ws), ws);
    gestor.registrar("ABCD", jugador(2, {}), {});
    gestor.entrarFaseDaus("ABCD", { num_torn: 1, ultim_torn: false });

    const sala = gestor.obtenir("ABCD");
    assert.equal(sala.fase, "daus");
    assert.equal(sala.estat_torn, "tancat");
    const dau = timers.find((t) => t.ms === 5000 && !t.cancelat);
    assert.ok(dau, "timer de dau programat");
    assert.deepEqual(gestor.tiradesPendents("ABCD"), []);

    sala.tirades.set(1, 1);
    sala.tirades.set(2, 2);
    sala.tirades.set(3, 9); // desconnectat: no té dret
    assert.deepEqual(gestor.tiradesPendents("ABCD"), [1, 2]);
});

test("renunciarTirades: consumeix sense generar dau i atura el timer", () => {
    const { gestor, timers } = crearGestor({ tempsDau: 5000 });
    const ws = {};
    gestor.registrar("ABCD", host(ws), ws);
    gestor.registrar("ABCD", jugador(2, {}), {});
    gestor.entrarFaseDaus("ABCD", { num_torn: 1 });
    const sala = gestor.obtenir("ABCD");
    sala.tirades.set(1, 2);
    sala.tirades.set(2, 1);
    sala.tirades.set(3, 3); // desconnectat

    const rendits = gestor.renunciarTirades("ABCD");
    assert.deepEqual(rendits, [
        { id_jugador: 1, quantitat: 2 },
        { id_jugador: 2, quantitat: 1 }
    ]);
    assert.equal(sala.tirades.size, 0);
    assert.equal(sala.timers.dau, null);
    assert.ok(timers.filter((t) => t.ms === 5000).every((t) => t.cancelat));
});

test("sala buida: pausa el dau i reprèn el temps restant en reconnectar", () => {
    const { gestor, timers, timeoutsDau, avancar } = crearGestor({ tempsDau: 5000 });
    const wsHost = {};
    gestor.registrar("ABCD", host(wsHost), wsHost);
    gestor.entrarFaseDaus("ABCD", { num_torn: 1 });
    const sala = gestor.obtenir("ABCD");
    sala.tirades.set(1, 2);

    avancar(2000);
    assert.equal(gestor.desconnectar("ABCD", 1, wsHost), true);
    assert.equal(sala.timers.dau, null);
    assert.equal(sala.tempsRestantDauMs, 3000);

    avancar(10000); // fora de línia: el compte no avança
    const wsNou = {};
    gestor.registrar("ABCD", host(wsNou), wsNou);
    const repres = timers.find((t) => t.ms === 3000 && !t.cancelat);
    assert.ok(repres, "timer repres amb el temps restant");
    assert.equal(sala.tempsRestantDauMs, 3000);

    repres.fn();
    assert.equal(timeoutsDau.length, 1);
    assert.deepEqual(timeoutsDau, ["ABCD"]);
});

test("registrarTirada: descompta dret, tope 3, desa valors i posicions", () => {
    const { gestor } = crearGestor();
    const ws = {};
    gestor.registrar("ABCD", host(ws), ws);
    gestor.entrarFaseDaus("ABCD", { num_torn: 1 });
    const sala = gestor.obtenir("ABCD");
    sala.tirades.set(1, 2);

    gestor.registrarTirada("ABCD", 1, {
        valor: 4,
        moviments: [{ id_jugador: 1, posicio_from: 1, posicio_to: 5 }],
        deltaTirades: 2,
        modalitat: "pista"
    });
    assert.equal(sala.tirades.get(1), 3, "tope de 3 tirades");
    assert.deepEqual(sala.tirats.get(1), [4]);
    assert.equal(sala.jugadors.get(1).posicio, 5);
    assert.equal(sala.modalitat_pendent, "pista");
    assert.equal(sala.tirant, null);
    assert.equal(gestor.estatPublic("ABCD").tirades_pendents[1], 3);
    assert.deepEqual(gestor.estatPublic("ABCD").tirats[1], [4]);
});

test("marcarFinal i aturar cancel·len qualsevol timer de dau pendent", () => {
    const { gestor, timers } = crearGestor({ tempsDau: 5000 });
    const ws = {};
    gestor.registrar("ABCD", host(ws), ws);
    gestor.entrarFaseDaus("ABCD", { num_torn: 1 });
    assert.ok(timers.some((t) => t.ms === 5000 && !t.cancelat));

    gestor.marcarFinal("ABCD", { id_jugador: 1 });
    const sala = gestor.obtenir("ABCD");
    assert.equal(sala.fase, "final");
    assert.equal(sala.estat, "acabada");
    assert.equal(sala.guanyador.id_jugador, 1);
    assert.ok(timers.filter((t) => t.ms === 5000).every((t) => t.cancelat));

    const ws2 = {};
    const sala2 = gestor.afegirSala({
        codi_partida: "EFGH", estat: "en curs",
        configuracio: { longitud_taulell: 10, num_torns: 2 }, hostId: 2
    });
    gestor.registrar("EFGH", jugador(2, ws2), ws2);
    gestor.entrarFaseDaus("EFGH", { num_torn: 1 });
    assert.ok(timers.some((t) => !t.cancelat));
    gestor.aturar();
    assert.ok(timers.every((t) => t.cancelat));
    assert.equal(sala2.timers.dau, null);
});

test("snapshot públic: camps de Fase 4 sense token ni solució", () => {
    const { gestor } = crearGestor();
    const ws = {};
    gestor.registrar("ABCD", host(ws), ws);
    gestor.registrar("ABCD", jugador(2, {}), {});
    gestor.entrarFaseDaus("ABCD", { num_torn: 1 });
    const estat = gestor.estatPublic("ABCD");
    assert.equal(estat.fase, "daus");
    assert.equal(estat.torn_actual, 1);
    assert.equal(estat.guanyador, null);
    assert.equal(estat.modalitat_pendent, null);
    assert.ok(estat.deadline_dau_ms);
    assert.equal(JSON.stringify(estat).includes("token"), false);
    assert.equal(JSON.stringify(estat).includes("resposta_correcta"), false);
});

test("generacioDau: entrar, renunciar i marcar final invaliden tirades en curs", () => {
    const { gestor } = crearGestor();
    const ws = {};
    gestor.registrar("ABCD", host(ws), ws);
    gestor.entrarFaseDaus("ABCD", { num_torn: 1 });
    const sala = gestor.obtenir("ABCD");
    const generacio = sala.generacioDau;

    sala.tirades.set(1, 1);
    sala.tirant = 1;
    assert.equal(gestor.tiradaVigent("ABCD", 1, generacio), true);

    gestor.renunciarTirades("ABCD");
    assert.equal(gestor.tiradaVigent("ABCD", 1, generacio), false);
    assert.equal(
        gestor.registrarTirada("ABCD", 1, {
            valor: 6,
            moviments: [{ id_jugador: 1, posicio_from: 1, posicio_to: 7 }],
            modalitat: "pista",
            generacio
        }),
        false,
        "una tirada renunciada no pot mutar el Map"
    );
    assert.equal(sala.jugadors.get(1).posicio, 1);
    assert.equal(sala.modalitat_pendent, null);

    // Una nova fase incrementa la generació, també després del final.
    gestor.entrarFaseDaus("ABCD", { num_torn: 2 });
    assert.equal(gestor.tiradaVigent("ABCD", 1, generacio), false);
    const generacio2 = sala.generacioDau;
    sala.tirant = 1;
    gestor.marcarFinal("ABCD", { id_jugador: 1 });
    assert.equal(gestor.tiradaVigent("ABCD", 1, generacio2), false);
});

test("reprendreDau amb temps esgotat executa la renúncia sense rearmar", () => {
    const { gestor, timers, timeoutsDau } = crearGestor({ tempsDau: 5000 });
    const ws = {};
    gestor.registrar("ABCD", host(ws), ws);
    gestor.entrarFaseDaus("ABCD", { num_torn: 1 });
    const sala = gestor.obtenir("ABCD");
    gestor.pausarDau("ABCD");
    sala.tempsRestantDauMs = 0;

    gestor.reprendreDau("ABCD");
    assert.deepEqual(timeoutsDau, ["ABCD"]);
    assert.equal(sala.timers.dau, null);
    assert.ok(timers.filter((t) => t.ms === 5000).every((t) => t.cancelat));
});

test("marcarErrorDaus: estat terminal sense timer ni mutacions de joc", () => {
    const { gestor, timers } = crearGestor({ tempsDau: 5000 });
    const ws = {};
    gestor.registrar("ABCD", host(ws), ws);
    gestor.entrarFaseDaus("ABCD", { num_torn: 1 });
    const sala = gestor.obtenir("ABCD");
    sala.tirades.set(1, 2);

    const error = gestor.marcarErrorDaus("ABCD", { code: "NO_QUESTIONS", message: "sense preguntes" });
    assert.deepEqual(error, { code: "NO_QUESTIONS", message: "sense preguntes" });
    assert.equal(sala.timers.dau, null);
    assert.equal(sala.tirant, null);
    assert.deepEqual(gestor.estatPublic("ABCD").error_daus, error);
    assert.ok(timers.filter((t) => t.ms === 5000).every((t) => t.cancelat));
});
