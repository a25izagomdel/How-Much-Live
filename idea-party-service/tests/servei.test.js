const { test } = require("node:test");
const assert = require("node:assert/strict");
const SalaService = require("../src/services/sala.service.js");
const SalaRepository = require("../src/repositories/sala.repository.js");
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

test("crearSala: descarta un codi de PARTIDA i conserva el lock del guanyador", async () => {
    let n = 0;
    const randomInt = () => {
        const valor = Math.floor(n / 4);
        n++;
        return valor;
    };
    const { servei, repositori, connexio } = crearServei({ randomInt });
    repositori.codiEnUsAltreServei = async (codi, conn) => {
        assert.ok(conn, "la lectura de PARTIDA ha d'anar amb la connexió de la transacció");
        return codi === "AAAA";
    };
    const alliberarOriginal = repositori.alliberarCodi;
    repositori.alliberarCodi = async (codi, conn) => {
        connexio.esdeveniments.push(`release:${codi}`);
        return alliberarOriginal.call(repositori, codi, conn);
    };

    const sala = await servei.crearSala({
        nom: "Host", id_categoria: 8, longitud_taulell: 2, num_torns: 1
    });

    assert.equal(sala.codi_partida, "BBBB");
    const noms = repositori.estat.crides.map((crida) => crida.nom);
    assert.deepEqual(noms.filter((nom) => ["reservarCodi", "alliberarCodi"].includes(nom)), [
        "reservarCodi", "alliberarCodi", "reservarCodi", "alliberarCodi"
    ]);
    // El candidat xocat s'allibera abans del commit; el guanyador, després.
    assert.deepEqual(connexio.esdeveniments, ["begin", "release:AAAA", "commit", "release:BBBB"]);
    assert.deepEqual(repositori.estat.codisReservats, []);
});

test("crearSala: rollback i RELEASE_LOCK del codi guanyador si falla una insert", async () => {
    const { servei, repositori, connexio } = crearServei();
    repositori.insertPartida = async () => { throw new Error("fallada simulada"); };
    const alliberarOriginal = repositori.alliberarCodi;
    repositori.alliberarCodi = async (codi, conn) => {
        connexio.esdeveniments.push(`release:${codi}`);
        return alliberarOriginal.call(repositori, codi, conn);
    };

    await assert.rejects(() => servei.crearSala({
        nom: "Host", id_categoria: null, longitud_taulell: 2, num_torns: 1
    }), /fallada simulada/);

    assert.deepEqual(connexio.esdeveniments, ["begin", "rollback", "release:AAAA"]);
    assert.deepEqual(repositori.estat.codisReservats, []);
});

test("crearSala: com a màxim 20 candidats i error SERVER_ERROR si tots xoquen", async () => {
    let candidats = 0;
    const { servei, repositori, connexio } = crearServei();
    repositori.codiEnUsAltreServei = async () => { candidats++; return true; };

    await assert.rejects(() => servei.crearSala({
        nom: "Host", id_categoria: null, longitud_taulell: 2, num_torns: 1
    }), (error) => codiError(error) === "SERVER_ERROR" && error.status === 503);

    assert.equal(candidats, 20);
    assert.equal(repositori.estat.crides.filter((crida) => crida.nom === "reservarCodi").length, 20);
    assert.equal(repositori.estat.crides.filter((crida) => crida.nom === "alliberarCodi").length, 20);
    assert.deepEqual(connexio.esdeveniments, ["begin", "rollback"]);
});

test("crearSala: ER_DUP_ENTRY a IDEA_PARTIDA reintenta amb un codi nou", async () => {
    let n = 0;
    const randomInt = () => {
        const valor = Math.floor(n / 4);
        n++;
        return valor;
    };
    const { servei, repositori } = crearServei({ randomInt });
    let intents = 0;
    repositori.insertPartida = async () => {
        intents++;
        if (intents < 3) {
            throw Object.assign(new Error("codi duplicat"), { code: "ER_DUP_ENTRY" });
        }
        return 1;
    };

    const sala = await servei.crearSala({
        nom: "Host", id_categoria: 8, longitud_taulell: 2, num_torns: 1
    });

    assert.equal(sala.codi_partida, "CCCC");
    assert.equal(intents, 3);
    assert.equal(repositori.estat.crides.filter((crida) => crida.nom === "reservarCodi").length, 3);
    assert.deepEqual(repositori.estat.codisReservats, []);
});

test("crearSala: 20 ER_DUP_ENTRY esgoten el pressupost amb SERVER_ERROR", async () => {
    const { servei, repositori } = crearServei();
    repositori.insertPartida = async () => {
        throw Object.assign(new Error("codi duplicat"), { code: "ER_DUP_ENTRY" });
    };

    await assert.rejects(() => servei.crearSala({
        nom: "Host", id_categoria: 8, longitud_taulell: 2, num_torns: 1
    }), (error) => codiError(error) === "SERVER_ERROR" && error.status === 503);

    assert.equal(repositori.estat.crides.filter((crida) => crida.nom === "reservarCodi").length, 20);
    assert.deepEqual(repositori.estat.codisReservats, []);
});

test("repositori: SQL de lock compartit i taula PARTIDA tolerant", async () => {
    const sqls = [];
    const consulta = async (sql, params) => {
        sqls.push({ sql, params });
        if (sql.includes("GET_LOCK")) return [{ obtingut: 1 }];
        if (sql.includes("RELEASE_LOCK")) return [{ alliberat: 1 }];
        if (sql.includes("FROM PARTIDA")) return params[0] === "A7K2" ? [{ 1: 1 }] : [];
        return [];
    };
    const repositori = new SalaRepository({ consulta });
    const conn = {};

    assert.equal(await repositori.reservarCodi("A7K2", conn), true);
    assert.equal(await repositori.codiEnUsAltreServei("A7K2", conn), true);
    assert.equal(await repositori.codiEnUsAltreServei("ZZZZ", conn), false);
    await repositori.alliberarCodi("A7K2", conn);

    assert.match(sqls[0].sql, /GET_LOCK\(CONCAT\(DATABASE\(\), ':codi:', \?\), 2\)/);
    assert.deepEqual(sqls[0].params, ["A7K2"]);
    assert.match(sqls[1].sql, /SELECT 1 FROM PARTIDA WHERE codi_partida = \? LIMIT 1/);
    assert.match(sqls[3].sql, /RELEASE_LOCK\(CONCAT\(DATABASE\(\), ':codi:', \?\)\)/);
    assert.deepEqual(sqls[3].params, ["A7K2"]);

    const senseLock = new SalaRepository({ consulta: async () => [{ obtingut: 0 }] });
    assert.equal(await senseLock.reservarCodi("AAAA", conn), false);

    const error = Object.assign(new Error("taula inexistent"), { code: "ER_NO_SUCH_TABLE" });
    const repositoriAntic = new SalaRepository({ consulta: async () => { throw error; } });
    assert.equal(await repositoriAntic.codiEnUsAltreServei("A7K2", conn), false);
});

test("repositori: GET_LOCK accepta '1' de MySQL 8 i rebutja 0/null", async () => {
    const conn = {};
    const valors = [
        [1, true], ["1", true], [1n, true], [true, true],
        [0, false], ["0", false], [null, false], [undefined, false]
    ];

    for (const [valor, esperat] of valors) {
        const repositori = new SalaRepository({
            consulta: async () => [{ obtingut: valor }]
        });
        assert.equal(
            await repositori.reservarCodi("A7K2", conn),
            esperat,
            `GET_LOCK amb ${String(valor)}`
        );
    }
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

test("crearSala: genera caselles especials (~25%) amb codi_efecte vàlid i sentit", async () => {
    let tirades100 = 0;
    const randomInt = (max) => {
        if (max === 32) return 0; // codi AAAA
        if (max === 100) {
            tirades100++;
            return tirades100 % 3 === 0 ? 10 : 80; // algunes especials, altres normals
        }
        return 0; // selecció d'efecte / altres
    };
    const { servei, repositori } = crearServei({ randomInt });
    await servei.crearSala({
        nom: "Host", id_categoria: null, longitud_taulell: 10, num_torns: 3
    });
    const caselles = repositori.estat.caselles;
    assert.equal(caselles.length, 10);
    assert.equal(caselles[0].tipus, "inici");
    assert.equal(caselles[9].tipus, "final");
    for (const c of caselles) {
        if (c.numero === 1 || c.numero === 10) {
            assert.notEqual(c.tipus, "especial");
            assert.equal(c.codi_efecte, null);
        } else if (c.tipus === "especial") {
            assert.equal(typeof c.codi_efecte, "string");
            assert.ok(c.codi_efecte.length > 0);
        } else {
            assert.equal(c.tipus, "normal");
            assert.equal(c.codi_efecte, null);
        }
    }
    assert.ok(caselles.some((c) => c.tipus === "especial"), "ha d'haver-hi alguna casella especial");
    assert.ok(caselles.some((c) => c.tipus === "normal"), "ha d'haver-hi alguna casella normal");
});

test("iniciarPartida: taulell inclou codi_efecte i sentit per a caselles especials", async () => {
    let n = 0;
    // randomInt que sempre retorna 0: totes les elegibles seran especials
    const { servei, sala } = await salaNova({
        randomInt: () => 0,
        config: { longitud_taulell: 5, num_torns: 3 }
    });
    const resultat = await servei.iniciarPartida(sala.codi_partida, 1);
    const caselles = resultat.taulell.caselles;
    assert.equal(caselles[0].tipus, "inici");
    assert.equal(caselles[0].sentit, null);
    assert.equal(caselles[4].tipus, "final");
    // Caselles 2,3,4 amb randomInt=0 i max=100 -> 0 < 25 => especial
    for (const c of caselles.slice(1, 4)) {
        assert.equal(c.tipus, "especial");
        assert.equal(typeof c.codi_efecte, "string");
        assert.ok(["positiu", "negatiu"].includes(c.sentit));
    }
});
