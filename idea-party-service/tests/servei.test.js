const { test } = require("node:test");
const assert = require("node:assert/strict");
const SalaService = require("../src/services/sala.service.js");
const {
    crearConnexioFake,
    repositoriMemoria
} = require("./helpers.js");

function crearServei({ repositori, randomInt, uuid, esCodiEnUs, config } = {}) {
    const connexio = crearConnexioFake();
    const servei = new SalaService({
        repositori: repositori || repositoriMemoria(config),
        randomInt: randomInt || (() => 0),
        uuid: uuid || (() => "token-private-1"),
        obtenirConnexio: async () => connexio,
        alliberarConnexio: () => connexio.release(),
        esCodiEnUs,
        ara: () => "2026-11-25"
    });
    return { servei, connexio, repositori: servei.repositori };
}

async function salaNova(opcions = {}) {
    const context = crearServei(opcions);
    const sala = await context.servei.crearSala({
        nom: "Host",
        id_categoria: null,
        longitud_taulell: 5,
        num_torns: 3
    });
    return { ...context, sala };
}

function codiError(error) {
    return error.code;
}

test("crearSala: una transacció crea partida, taulell, caselles i host", async () => {
    const { servei, connexio, repositori, sala } = await salaNova();

    assert.equal(sala.codi_partida, "AAAA");
    assert.equal(sala.id_participant, 1);
    assert.equal(sala.estat, "esperant");
    assert.equal(sala.mode, "idea-party");
    assert.deepEqual(sala.configuracio, {
        id_categoria: null,
        longitud_taulell: 5,
        num_torns: 3
    });
    assert.deepEqual(connexio.esdeveniments, ["begin", "commit"]);
    assert.equal(connexio.alliberada, true);
    assert.equal(repositori.estat.caselles.length, 5);
    assert.equal(repositori.estat.caselles[0].tipus, "inici");
    assert.equal(repositori.estat.caselles[4].tipus, "final");
    assert.equal(repositori.estat.jugadors[0].role, "host");
    assert.equal(repositori.estat.jugadors[0].rejoin_token, "token-private-1");
});

test("crearSala: rollback si falla una insert i el codi en us del Map s'evita", async () => {
    let n = 0;
    const randomInt = () => {
        const valor = Math.floor(n / 4);
        n++;
        return valor;
    };
    const context = crearServei({ randomInt, esCodiEnUs: (codi) => codi === "AAAA" });
    const sala = await context.servei.crearSala({
        nom: "Host", id_categoria: 8, longitud_taulell: 2, num_torns: 1
    });
    assert.equal(sala.codi_partida, "BBBB");

    const connexioKo = crearConnexioFake();
    const repoKo = repositoriMemoria();
    repoKo.insertCaselles = async () => { throw new Error("fallada simulada"); };
    const serveiKo = new SalaService({
        repositori: repoKo,
        randomInt: () => 0,
        uuid: () => "t",
        obtenirConnexio: async () => connexioKo,
        alliberarConnexio: () => connexioKo.release()
    });
    await assert.rejects(() => serveiKo.crearSala({
        nom: "Host", id_categoria: null, longitud_taulell: 2, num_torns: 1
    }), /fallada simulada/);
    assert.deepEqual(connexioKo.esdeveniments, ["begin", "rollback"]);
});

test("obtenirSala retorna estat públic sense cap token", async () => {
    const { servei, sala } = await salaNova();
    const resposta = await servei.obtenirSala(sala.codi_partida);
    assert.equal(JSON.stringify(resposta).includes("token"), false);
    assert.equal(resposta.hostId, 1);
    assert.equal(resposta.count, 1);
    assert.equal(resposta.mode, "idea-party");
    await assert.rejects(
        () => servei.obtenirSala("ZZZZ"),
        (error) => codiError(error) === "ROOM_NOT_FOUND"
    );
});

test("unirJugador valida token, nom i estat de la sala", async () => {
    const { servei, sala, repositori } = await salaNova();

    await assert.rejects(
        () => servei.unirJugador({ codi_partida: sala.codi_partida, id_participant: 1 }),
        (error) => codiError(error) === "TOKEN_REQUIRED"
    );
    await assert.rejects(
        () => servei.unirJugador({
            codi_partida: sala.codi_partida, id_participant: 1, token: "incorrecte"
        }),
        (error) => codiError(error) === "INVALID_TOKEN"
    );
    await assert.rejects(
        () => servei.unirJugador({ codi_partida: sala.codi_partida }),
        (error) => codiError(error) === "NAME_REQUIRED"
    );
    await assert.rejects(
        () => servei.unirJugador({ codi_partida: sala.codi_partida, nom: "Host" }),
        (error) => codiError(error) === "NAME_IN_USE"
    );

    const rejoin = await servei.unirJugador({
        codi_partida: sala.codi_partida, id_participant: 1, token: sala.token
    });
    assert.equal(rejoin.nou, false);
    assert.equal(rejoin.jugador.role, "host");

    const nou = await servei.unirJugador({
        codi_partida: sala.codi_partida, nom: "Jugador"
    });
    assert.equal(nou.nou, true);
    assert.equal(nou.jugador.role, "jugador");
    assert.equal(repositori.estat.jugadors.length, 2);

    repositori.estat.partida.estat = "en curs";
    await assert.rejects(
        () => servei.unirJugador({ codi_partida: sala.codi_partida, nom: "Later" }),
        (error) => codiError(error) === "GAME_STARTED"
    );
});

test("unirJugador: token invàlid de longitud diferent o igual dona INVALID_TOKEN", async () => {
    const { servei, sala } = await salaNova();
    const invalids = [
        "x",                    // longitud diferent
        "token-private-X"       // mateixa longitud, contingut diferent
    ];

    assert.equal(invalids[1].length, sala.token.length);

    for (const token of invalids) {
        await assert.rejects(
            () => servei.unirJugador({
                codi_partida: sala.codi_partida,
                id_participant: sala.id_participant,
                token
            }),
            (error) => {
                assert.equal(codiError(error), "INVALID_TOKEN");
                assert.equal(error.status, 403);
                assert.equal(error.message, "Token privat no vàlid");
                return true;
            }
        );
    }

    const rejoin = await servei.unirJugador({
        codi_partida: sala.codi_partida,
        id_participant: sala.id_participant,
        token: sala.token
    });
    assert.equal(rejoin.jugador.rejoin_token, sala.token);
});

test("unirJugador respecta l'ordre de bloqueig PARTIDA → TABLERO → CASILLA → JUGADOR", async () => {
    const { servei, sala, repositori } = await salaNova();
    await servei.unirJugador({ codi_partida: sala.codi_partida, nom: "Segon" });

    const noms = repositori.estat.crides.map((crida) => crida.nom);
    const bloquejos = noms.filter((nom) => nom.startsWith("bloquejar"));
    assert.deepEqual(bloquejos, [
        "bloquejarPartida",
        "bloquejarTablero",
        "bloquejarCaselles"
    ]);
    assert.ok(noms.indexOf("bloquejarPartida") < noms.indexOf("findJugadorByNom"));
});

test("iniciarPartida: només host, símbols únics, estat en curs i rebuig del segon start", async () => {
    let n = 0;
    const { servei, sala, repositori } = await salaNova({ randomInt: () => (n++ % 8) });
    await servei.unirJugador({ codi_partida: sala.codi_partida, nom: "Segon" });

    await assert.rejects(
        () => servei.iniciarPartida(sala.codi_partida, 2),
        (error) => codiError(error) === "NOT_HOST"
    );

    const resultat = await servei.iniciarPartida(sala.codi_partida, 1);
    assert.equal(resultat.estat, "en curs");
    assert.equal(resultat.taulell.caselles[0].tipus, "inici");
    assert.equal(resultat.taulell.caselles[4].tipus, "final");
    assert.equal(new Set(Object.values(resultat.simbols)).size, 2);
    assert.deepEqual(Object.values(resultat.posicions), [1, 1]);
    assert.equal(repositori.estat.partida.data_inici, "2026-11-25");

    await assert.rejects(
        () => servei.iniciarPartida(sala.codi_partida, 1),
        (error) => codiError(error) === "GAME_STARTED"
    );
});

test("transferirHost: canvia el rol persistit al primer jugador connectat", async () => {
    const { servei, sala, repositori } = await salaNova();
    await servei.unirJugador({ codi_partida: sala.codi_partida, nom: "Segon" });
    const resultat = await servei.transferirHost(sala.codi_partida, 2);
    assert.equal(resultat.id_host, 2);
    assert.equal(repositori.estat.jugadors[0].role, "jugador");
    assert.equal(repositori.estat.jugadors[1].role, "host");
});

test("transferirHost: validarTraspas que llança provoca rollback i no toca la BD", async () => {
    const { servei, connexio, repositori, sala } = await salaNova();
    await servei.unirJugador({ codi_partida: sala.codi_partida, nom: "Segon" });

    let validat = false;
    await assert.rejects(
        () => servei.transferirHost(sala.codi_partida, 2, {
            validarTraspas: async () => {
                validat = true;
                throw new Error("canvi de context");
            }
        }),
        /canvi de context/
    );

    assert.equal(validat, true);
    const ultimaTransaccio = connexio.esdeveniments.slice(
        connexio.esdeveniments.lastIndexOf("begin")
    );
    assert.deepEqual(ultimaTransaccio, ["begin", "rollback"]);

    const crides = repositori.estat.crides.map((crida) => crida.nom);
    assert.ok(crides.includes("bloquejarJugadors"));
    assert.equal(crides.includes("transferirHost"), false);
    assert.equal(repositori.estat.jugadors[0].role, "host");
    assert.equal(repositori.estat.jugadors[1].role, "jugador");
});

test("NO_HOST: sala sense host persistent", async () => {
    const { servei, sala, repositori } = await salaNova();
    repositori.estat.jugadors.forEach((j) => { j.role = "jugador"; });
    await assert.rejects(
        () => servei.iniciarPartida(sala.codi_partida, 1),
        (error) => codiError(error) === "NO_HOST"
    );
});
