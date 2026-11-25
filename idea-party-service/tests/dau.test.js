// D-04: dau generat sempre al servidor, 6 cares, generador injectable.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { CARES_DAU, generarValorDau, valorDauValid } = require("../src/utils/dau.js");
const { DauService } = require("../src/services/dau.service.js");
const {
    crearConnexioFake,
    repositoriMemoria,
    catalogFals
} = require("./helpers.js");
const { TornService } = require("../src/services/torn.service.js");
const { MovimentService } = require("../src/services/moviment.service.js");
const { ErrorDomini } = require("../src/utils/app-error.js");

function crearContext({ longitud = 6, codiEfecte = null } = {}) {
    const repositori = repositoriMemoria({
        id_categoria: null, longitud_taulell: longitud, num_torns: 3
    });
    repositori.estat.partida.codi_partida = "AAAA";
    repositori.estat.partida.estat = "en curs";
    repositori.estat.tablero = { id_tablero: 1, longitud };
    repositori.estat.jugadors = [1, 2].map((id) => ({
        id_jugador: id,
        codi_partida: "AAAA",
        nom: `J${id}`,
        simbol: "◆",
        posicio: 1,
        rejoin_token: `token-${id}`,
        role: id === 1 ? "host" : "jugador"
    }));
    repositori.estat.caselles = [{ numero: 2, tipus: "especial", codi_efecte: codiEfecte }];
    const connexio = crearConnexioFake(repositori.estat);
    const torn = new TornService({
        repositori,
        catalog: catalogFals(),
        obtenirConnexio: async () => connexio,
        alliberarConnexio: () => connexio.release()
    });
    return { repositori, connexio, torn };
}

test("generarValorDau: 1..6 determinista amb generador injectable", () => {
    assert.equal(CARES_DAU, 6);
    assert.equal(generarValorDau(() => 0), 1);
    assert.equal(generarValorDau(() => 5), 6);
    assert.equal(valorDauValid(1), true);
    assert.equal(valorDauValid(6), true);
    assert.equal(valorDauValid(0), false);
    assert.equal(valorDauValid(7), false);
    assert.throws(() => generarValorDau(() => 6), /fora de rang/);
    assert.throws(() => generarValorDau(() => -1), /fora de rang/);
});

test("DauService.tirar: desa posicions dins d'una transacció i retorna el dau del servidor", async () => {
    const { repositori, connexio, torn } = crearContext();
    const pregunta = await torn.catalog.repositori.obtenirPerJoc(1);
    await torn.obrirTorn("AAAA", pregunta);
    connexio.esdeveniments.length = 0;

    const dau = new DauService({
        repositori,
        moviment: new MovimentService({ randomInt: () => 5 }),
        randomInt: () => 5,
        obtenirConnexio: async () => connexio,
        alliberarConnexio: () => connexio.release()
    });
    const resultat = await dau.tirar({ codi_partida: "AAAA", id_jugador: 1 });

    assert.equal(resultat.valor, 6);
    assert.equal(resultat.id_jugador, 1);
    assert.equal(resultat.num_torn, 1);
    assert.equal(resultat.posicio_from, 1);
    assert.equal(resultat.posicio_to, 6); // clamp a la darrera casella
    assert.equal(resultat.es_meta, true);
    assert.equal(resultat.efecte, null); // la casella 2 no és on cau
    assert.deepEqual(connexio.esdeveniments, ["begin", "commit"]);
    assert.equal(repositori.estat.jugadors[0].posicio, 6);
    assert.equal(repositori.estat.jugadors[1].posicio, 1);
});

test("DauService.tirar: revalida el guard dins de la transacció i fa rollback", async () => {
    const { repositori, connexio, torn } = crearContext();
    const pregunta = await torn.catalog.repositori.obtenirPerJoc(1);
    await torn.obrirTorn("AAAA", pregunta);
    connexio.esdeveniments.length = 0;

    const dau = new DauService({
        repositori,
        moviment: new MovimentService({ randomInt: () => 0 }),
        randomInt: () => 0,
        obtenirConnexio: async () => connexio,
        alliberarConnexio: () => connexio.release()
    });
    await assert.rejects(
        () => dau.tirar({
            codi_partida: "AAAA",
            id_jugador: 1,
            validarTirant: () => { throw new ErrorDomini("NO_DICE_RIGHT", 409, "no vigent"); }
        }),
        /no vigent/
    );

    assert.deepEqual(connexio.esdeveniments, ["begin", "rollback"]);
    assert.equal(repositori.estat.jugadors[0].posicio, 1);
    assert.equal(repositori.estat.crides.some((c) => c.nom === "desarPosicio"), false);
});

test("DauService.tirar: revalida després d'escriure i abans del commit", async () => {
    const { repositori, connexio, torn } = crearContext();
    const pregunta = await torn.catalog.repositori.obtenirPerJoc(1);
    await torn.obrirTorn("AAAA", pregunta);
    connexio.esdeveniments.length = 0;

    const dau = new DauService({
        repositori,
        moviment: new MovimentService({ randomInt: () => 0 }),
        randomInt: () => 0,
        obtenirConnexio: async () => connexio,
        alliberarConnexio: () => connexio.release()
    });
    let crides = 0;
    await assert.rejects(
        () => dau.tirar({
            codi_partida: "AAAA",
            id_jugador: 1,
            validarTirant: () => {
                crides += 1;
                if (crides === 2) {
                    throw new ErrorDomini("NO_DICE_RIGHT", 409, "tirada invalidada pel timeout");
                }
            }
        }),
        /invalidada pel timeout/
    );

    // Dues revalidacions: abans de bloquejar i just abans del commit. Encara
    // que ja s'haguessin calculat les escriptures, no s'ha confirmat res.
    assert.equal(crides, 2);
    assert.deepEqual(connexio.esdeveniments, ["begin", "rollback"]);
    assert.equal(repositori.estat.jugadors[0].posicio, 1);
    assert.equal(repositori.estat.crides.some((c) => c.nom === "desarPosicio"), false);
});

test("DauService.tirar: rebutja jugador alienu i partida no iniciada", async () => {
    const { repositori, torn } = crearContext();
    const dau = new DauService({
        repositori,
        moviment: new MovimentService({ randomInt: () => 0 }),
        randomInt: () => 0,
        obtenirConnexio: async () => crearConnexioFake(),
        alliberarConnexio: () => {}
    });
    await assert.rejects(
        () => dau.tirar({ codi_partida: "AAAA", id_jugador: 99 }),
        /jugador no pertany/
    );
    repositori.estat.partida.estat = "esperant";
    await assert.rejects(
        () => dau.tirar({ codi_partida: "AAAA", id_jugador: 1 }),
        /no està en curs/
    );
});
