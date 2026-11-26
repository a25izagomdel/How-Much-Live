const { test } = require("node:test");
const assert = require("node:assert/strict");
const { TornService } = require("../src/services/torn.service.js");
const { crearConnexioFake, repositoriMemoria, catalogFals } = require("./helpers.js");

function crearContext({ numTorns = 3, respostaCorrecta = "9007199254740993" } = {}) {
    const repositori = repositoriMemoria({
        id_categoria: null, longitud_taulell: 5, num_torns: numTorns
    });
    repositori.estat.partida.codi_partida = "AAAA";
    repositori.estat.partida.estat = "en curs";
    repositori.estat.tablero = { id_tablero: 1, longitud: 5 };
    repositori.estat.jugadors = [1, 2, 3].map((id) => ({
        id_jugador: id,
        codi_partida: "AAAA",
        nom: `J${id}`,
        simbol: "◆",
        posicio: 1,
        rejoin_token: `token-${id}`,
        role: id === 1 ? "host" : "jugador"
    }));
    const connexio = crearConnexioFake(repositori.estat);
    const catalog = catalogFals({ respostaCorrecta });
    const tornServei = new TornService({
        repositori,
        catalog,
        obtenirConnexio: async () => connexio,
        alliberarConnexio: () => connexio.release(),
        araMs: () => 1000,
        tempsVotMs: 60000
    });
    return { repositori, connexio, catalog, tornServei };
}

test("obrirTorn: ordre de bloqueig ampliat i pregunta pública sense solució", async () => {
    const { tornServei, repositori, connexio } = crearContext();
    const pregunta = await tornServei.catalog.repositori.obtenirPerJoc(1);
    const torn = await tornServei.obrirTorn("AAAA", pregunta);

    assert.equal(torn.numero, 1);
    assert.equal(torn.estat, "obert");
    assert.equal(JSON.stringify(torn.pregunta).includes("resposta_correcta"), false);
    assert.deepEqual(connexio.esdeveniments, ["begin", "commit"]);
    assert.equal(connexio.alliberada, true);

    const bloquejos = repositori.estat.crides
        .map((crida) => crida.nom)
        .filter((nom) => nom.startsWith("bloquejar"));
    assert.deepEqual(bloquejos, [
        "bloquejarPartida",
        "bloquejarTablero",
        "bloquejarCaselles",
        "bloquejarJugadors",
        "bloquejarTornsPartida"
    ]);
});

test("responder: desa valor i distància BIGINT com a cadenes exactes", async () => {
    const { tornServei, repositori } = crearContext();
    await tornServei.obrirTorn("AAAA", await tornServei.catalog.repositori.obtenirPerJoc(1));

    const resultat = await tornServei.responder("AAAA", 1, "9007199254740992");
    assert.equal(resultat.distancia, "1");
    assert.equal(resultat.valor_estimat, "9007199254740992");
    assert.equal(repositori.estat.respostes.length, 1);
    assert.equal(repositori.estat.respostes[0].valor_estimat, "9007199254740992");
    assert.equal(repositori.estat.respostes[0].distancia, "1");
});

test("responder: estimació no BIGINT es rebutja abans d'obrir transacció", async () => {
    const { tornServei, connexio } = crearContext();
    await assert.rejects(
        () => tornServei.responder("AAAA", 1, "1.5"),
        (error) => error.code === "INVALID_ANSWER"
    );
    assert.deepEqual(connexio.esdeveniments, []);
});

test("responder: resposta duplicada fa rollback i proposa ALREADY_ANSWERED", async () => {
    const { tornServei, connexio } = crearContext();
    await tornServei.obrirTorn("AAAA", await tornServei.catalog.repositori.obtenirPerJoc(1));
    connexio.esdeveniments.length = 0;

    await tornServei.responder("AAAA", 1, "10");
    await assert.rejects(
        () => tornServei.responder("AAAA", 1, "11"),
        (error) => error.code === "ALREADY_ANSWERED"
    );
    assert.deepEqual(connexio.esdeveniments.slice(-2), ["begin", "rollback"]);
});

test("tancar: resultats D-02/D-03 i solució en cadena; D-06 no marca acabada", async () => {
    const { tornServei, repositori } = crearContext({ numTorns: 1 });
    await tornServei.obrirTorn("AAAA", await tornServei.catalog.repositori.obtenirPerJoc(1));
    await tornServei.responder("AAAA", 2, "9007199254740993");
    await tornServei.responder("AAAA", 1, "9007199254740992");
    await tornServei.responder("AAAA", 3, "9007199254740994");

    const resultat = await tornServei.tancar("AAAA");
    assert.equal(resultat.jaTancat, false);
    assert.equal(resultat.resposta_correcta, "9007199254740993");
    assert.equal(resultat.ultim_torn, true);
    // D-06: la partida només s'acaba en acabar la fase de daus, no en tancar
    // la pregunta. L'estat es decideix a tancarIObrir().
    assert.equal(resultat.estat_partida, "en curs");
    assert.deepEqual(resultat.top3.map((j) => j.id_participant), [2, 1, 3]);
    assert.deepEqual(resultat.tirades, [
        { id_participant: 2, quantitat: 2 },
        { id_participant: 1, quantitat: 1 },
        { id_participant: 3, quantitat: 1 }
    ]);
    assert.equal(repositori.estat.partida.estat, "en curs");
});

test("B-1: tancarIObrir fa rollback del tancament si falla l'obertura del torn següent", async () => {
    const { tornServei, repositori, connexio } = crearContext({ numTorns: 3 });
    await tornServei.obrirTorn("AAAA", await tornServei.catalog.repositori.obtenirPerJoc(1));
    connexio.esdeveniments.length = 0;

    const insertTornOriginal = repositori.insertTorn;
    repositori.insertTorn = async () => { throw new Error("fallada en obrir torn"); };
    const preguntaSeguent = await tornServei.catalog.repositori.obtenirPerJoc(2);

    await assert.rejects(
        () => tornServei.tancarIObrir("AAAA", preguntaSeguent),
        /fallada en obrir torn/
    );

    // Un sol commit fallit: ni el torn 1 queda tancat ni apareix el torn 2.
    assert.equal(repositori.estat.torns.length, 1);
    assert.equal(repositori.estat.torns[0].estat, "obert");
    assert.equal(repositori.estat.partida.estat, "en curs");
    assert.deepEqual(connexio.esdeveniments.slice(-2), ["begin", "rollback"]);

    // La sala pot avançar: es restaura el mètode i la crida reeixida tanca el
    // torn 1 i obre el 2 en una sola transacció.
    repositori.insertTorn = insertTornOriginal;
    const resultat = await tornServei.tancarIObrir(
        "AAAA",
        await tornServei.catalog.repositori.obtenirPerJoc(2)
    );
    assert.equal(resultat.final, false);
    assert.equal(resultat.tornSeguent.numero, 2);
    assert.equal(repositori.estat.torns[0].estat, "tancat");
    assert.equal(repositori.estat.torns[1].estat, "obert");
});

test("tancarIObrir: final marca la partida acabada en la mateixa transacció", async () => {
    const { tornServei, repositori, connexio } = crearContext({ numTorns: 2 });
    await tornServei.obrirTorn("AAAA", await tornServei.catalog.repositori.obtenirPerJoc(1));
    connexio.esdeveniments.length = 0;

    const resultat = await tornServei.tancarIObrir("AAAA", null, { final: true });
    assert.equal(resultat.final, true);
    assert.equal(resultat.tornSeguent, null);
    assert.equal(repositori.estat.partida.estat, "acabada");
    assert.deepEqual(connexio.esdeveniments, ["begin", "commit"]);
});

test("tancar: és idempotent i el segon tancament no difon resultats", async () => {
    const { tornServei } = crearContext();
    await tornServei.obrirTorn("AAAA", await tornServei.catalog.repositori.obtenirPerJoc(1));
    await tornServei.responder("AAAA", 1, "10");
    await tornServei.tancar("AAAA");
    const segon = await tornServei.tancar("AAAA");
    assert.deepEqual(segon, { jaTancat: true });
});

test("tancar: una fallada de BD fa rollback i no tanca el torn", async () => {
    const { tornServei, repositori, connexio } = crearContext();
    await tornServei.obrirTorn("AAAA", await tornServei.catalog.repositori.obtenirPerJoc(1));
    connexio.esdeveniments.length = 0;
    repositori.tancarTorn = async () => { throw new Error("fallada simulada"); };

    await assert.rejects(() => tornServei.tancar("AAAA"), /fallada simulada/);
    assert.deepEqual(connexio.esdeveniments.slice(-2), ["begin", "rollback"]);
    assert.equal(repositori.estat.torns[0].estat, "obert");
});

test("prepararPrimerTorn: bloqueja TURNO i escriu dins de la transacció del caller", async () => {
    const { tornServei, connexio, repositori } = crearContext();
    const conn = await tornServei.obtenirConnexio();
    await conn.beginTransaction();
    const torn = await tornServei.prepararPrimerTorn(conn, {
        id_partida: 1,
        pregunta: await tornServei.catalog.repositori.obtenirPerJoc(2)
    });
    assert.equal(torn.numero, 1);
    assert.deepEqual(connexio.esdeveniments, ["begin"]);
    assert.equal(JSON.stringify(torn.pregunta).includes("resposta_correcta"), false);
    assert.equal(repositori.estat.torns.length, 1);
    await conn.commit();
});

test("responder: un deadline vencut es rebutja amb TURN_NOT_OPEN i no desa res", async () => {
    const { tornServei, repositori, connexio } = crearContext();
    await tornServei.obrirTorn("AAAA", await tornServei.catalog.repositori.obtenirPerJoc(1));
    connexio.esdeveniments.length = 0;
    // El rellotge injectat avança per sobre del deadline desat (ara + 60 s).
    tornServei.araMs = () => 120000;

    await assert.rejects(
        () => tornServei.responder("AAAA", 1, "9007199254740993"),
        (error) => error.code === "TURN_NOT_OPEN"
    );
    assert.equal(repositori.estat.respostes.length, 0);
    assert.deepEqual(connexio.esdeveniments.slice(-2), ["begin", "rollback"]);
});

test("tancar: qui no respon apareix amb haRespost false i sense tirada", async () => {
    const { tornServei } = crearContext({ numTorns: 1 });
    await tornServei.obrirTorn("AAAA", await tornServei.catalog.repositori.obtenirPerJoc(1));
    await tornServei.responder("AAAA", 2, "9007199254740993");

    const resultat = await tornServei.tancar("AAAA");
    assert.equal(resultat.distancies.length, 3);
    assert.deepEqual(resultat.distancies.map((d) => d.haRespost), [true, false, false]);
    assert.deepEqual(resultat.tirades, [{ id_participant: 2, quantitat: 2 }]);
});
