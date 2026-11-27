// Fase 4 a la capa WS: efecte centralitzat, modalitat persistent al torn
// següent, renúncia per timeout i cap filtració de token/solució.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    ambServidor,
    obrirWebsocket,
    enviar,
    observar,
    crearConnexioFake,
    repositoriMemoria
} = require("./helpers.js");
const { DauService } = require("../src/services/dau.service.js");
const { MovimentService } = require("../src/services/moviment.service.js");

const SOLUCIO = "9007199254740993";

async function crearSala(port, cos = {}) {
    const resposta = await fetch(`http://127.0.0.1:${port}/idea-party/api/rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: "Host", num_torns: 2, longitud_taulell: 6, ...cos })
    });
    assert.equal(resposta.status, 201);
    return resposta.json();
}

async function unirHost(ws, obs, sala) {
    enviar(ws, {
        type: "JOIN_ROOM",
        codi_partida: sala.codi_partida,
        id_participant: sala.id_participant,
        token: sala.token
    });
    await obs.esperar((m) => m.type === "joined");
}

async function tirar(ws, obs, id_jugador, num) {
    enviar(ws, { type: "ROLL_DICE" });
    const dau = (await obs.esperar(
        (m) => m.type === "DICE_ROLLED" && m.payload.id_jugador === id_jugador &&
            m.payload.valor === 1
    )).payload;
    const moviment = (await obs.esperar(
        (m) => m.type === "PLAYER_MOVED" && m.payload.id_jugador === id_jugador &&
            m.payload.posicio_to === num
    )).payload;
    return { dau, moviment };
}

test("WS: efecte de casella, EFFECT_APPLIED i modalitat al torn següent", async () => {
    await ambServidor({}, async (port, ctx) => {
        const sala = await crearSala(port);
        // La casella 2 dispara un efecte de modalitat; les altres són normals.
        ctx.repositori.estat.caselles = [
            { numero: 1, tipus: "inici", codi_efecte: null },
            { numero: 2, tipus: "especial", codi_efecte: "modalitat_desfavorable" }
        ];
        const ws = await obrirWebsocket(port);
        const obs = observar(ws);
        // Segon observador només compta: `esperar` consumeix missatges del seu
        // propi buffer, però tots dos reben els mateixos esdeveniments.
        const comptador = observar(ws);
        await unirHost(ws, obs, sala);
        enviar(ws, { type: "START_GAME" });
        await obs.esperar((m) => m.type === "QUESTION_STARTED");

        // Encert exacte: D-03 dona dues tirades a qui encerta.
        enviar(ws, { type: "SUBMIT_ANSWER", valor_estimat: SOLUCIO });
        await obs.esperar((m) => m.type === "QUESTION_RESULTS");
        await obs.esperar((m) => m.type === "TURN_STARTED");

        const primera = await tirar(ws, obs, sala.id_participant, 2);
        assert.equal(primera.dau.tirades_restants, 1);
        const efecte = (await obs.esperar((m) => m.type === "EFFECT_APPLIED")).payload;
        assert.equal(efecte.codi_efecte, "modalitat_desfavorable");
        assert.equal(efecte.tipus, "modalitat");
        assert.deepEqual(efecte.parametres, { modalitat: "rang_ampliat", durada: 1 });
        assert.equal(efecte.sentit, "negatiu");
        assert.deepEqual(efecte.afectats, [sala.id_participant]);

        const segona = await tirar(ws, obs, sala.id_participant, 3);
        assert.equal(segona.dau.tirades_restants, 0);

        const torn2 = (await obs.esperar(
            (m) => m.type === "QUESTION_STARTED" && m.payload.num_torn === 2
        )).payload;
        assert.equal(torn2.modalitat, "rang_ampliat", "D-09: l'efecte preval al torn següent");
        assert.equal(JSON.stringify(torn2).includes("resposta_correcta"), false);
        assert.equal(ctx.repositori.estat.torns[1].modalitat, "rang_ampliat");
        assert.equal(ctx.repositori.estat.jugadors[0].posicio, 3);

        const emissions = comptador.missatges.filter((m) => m.type === "DICE_ROLLED");
        assert.equal(emissions.length, 2);
        const broadcasts = obs.missatges.filter((m) => m.type !== "joined");
        assert.equal(JSON.stringify(broadcasts).includes(sala.token), false);
        assert.equal(JSON.stringify(obs.missatges.filter(
            (m) => m.type === "QUESTION_STARTED"
        )).includes("resposta_correcta"), false);
        ws.close();
    });
});

test("WS: timeout de dau = renúncia, consumeix tirades sense generar dau", async () => {
    await ambServidor({ extra: { tempsDauMs: 40 } }, async (port, ctx) => {
        const sala = await crearSala(port);
        const ws = await obrirWebsocket(port);
        const obs = observar(ws);
        await unirHost(ws, obs, sala);
        enviar(ws, { type: "START_GAME" });
        await obs.esperar((m) => m.type === "QUESTION_STARTED");

        enviar(ws, { type: "SUBMIT_ANSWER", valor_estimat: SOLUCIO });
        await obs.esperar((m) => m.type === "QUESTION_RESULTS");
        const daus = (await obs.esperar((m) => m.type === "TURN_STARTED")).payload;
        assert.equal(daus.id_jugador, sala.id_participant);

        // Cap tirada: el timeout consumeix les dues pendents i obre el torn 2.
        const torn2 = (await obs.esperar(
            (m) => m.type === "QUESTION_STARTED" && m.payload.num_torn === 2,
            2000
        )).payload;
        assert.equal(torn2.modalitat, null);
        assert.equal(obs.missatges.some((m) => m.type === "DICE_ROLLED"), false);
        const estat = (await obs.esperar(
            (m) => m.type === "ROOM_STATE" && m.payload.torn_actual === 2
        )).payload;
        assert.equal(estat.fase, "pregunta");
        assert.equal(Object.values(estat.tirades_pendents).every((n) => n === 0), true);
        assert.equal(ctx.repositori.estat.jugadors[0].posicio, 1);
        ws.close();
    });
});

test("WS: tirada després de la final respon GAME_FINISHED", async () => {
    await ambServidor({}, async (port) => {
        const sala = await crearSala(port, { num_torns: 1 });
        const ws = await obrirWebsocket(port);
        const obs = observar(ws);
        await unirHost(ws, obs, sala);
        enviar(ws, { type: "START_GAME" });
        await obs.esperar((m) => m.type === "QUESTION_STARTED");

        // Sense respostes no hi ha tirades: END_TURN entra directament a daus
        // amb zero pendents i, en l'últim torn, finalitza. Un ROLL_DICE
        // posterior ja no té dret.
        enviar(ws, { type: "END_TURN" });
        await obs.esperar((m) => m.type === "QUESTION_RESULTS");
        await obs.esperar((m) => m.type === "GAME_FINISH");
        enviar(ws, { type: "ROLL_DICE" });
        const error = (await obs.esperar((m) => m.type === "ERROR")).payload;
        assert.equal(error.code, "GAME_FINISHED");
        ws.close();
    });
});

test("WS: timeout de dau invalida una tirada en curs sense mutar ni difondre res", async () => {
    const repositori = repositoriMemoria();
    let alliberar = null;
    let senyalTirada = null;
    const enCurs = new Promise((resolve) => { senyalTirada = resolve; });
    const alliberacio = new Promise((resolve) => { alliberar = resolve; });
    let bloquejarSeguent = false;
    const bloquejarPartidaOriginal = repositori.bloquejarPartida.bind(repositori);
    repositori.bloquejarPartida = async (...args) => {
        const resultat = await bloquejarPartidaOriginal(...args);
        if (bloquejarSeguent) {
            bloquejarSeguent = false;
            senyalTirada();
            await alliberacio;
        }
        return resultat;
    };
    // Sense snapshot: aquest fake no ha de desfer canvis aliens (l'obertura del
    // torn 2) en fer rollback; només hem de comprovar que aquesta transacció no
    // confirma.
    const connexio = crearConnexioFake();
    const dauServei = new DauService({
        repositori,
        moviment: new MovimentService({ randomInt: () => 0 }),
        randomInt: () => 0,
        obtenirConnexio: async () => connexio,
        alliberarConnexio: () => connexio.release()
    });

    await ambServidor({
        repositori,
        extra: {
            tempsDauMs: 80,
            dauServei
        }
    }, async (port, ctx) => {
        const sala = await crearSala(port);
        ctx.repositori.estat.caselles = [
            { numero: 1, tipus: "inici", codi_efecte: null },
            { numero: 2, tipus: "especial", codi_efecte: "modalitat_desfavorable" }
        ];
        const ws = await obrirWebsocket(port);
        const obs = observar(ws);
        const comptador = observar(ws);
        await unirHost(ws, obs, sala);
        enviar(ws, { type: "START_GAME" });
        await obs.esperar((m) => m.type === "QUESTION_STARTED");
        enviar(ws, { type: "SUBMIT_ANSWER", valor_estimat: SOLUCIO });
        await obs.esperar((m) => m.type === "QUESTION_RESULTS");
        await obs.esperar((m) => m.type === "TURN_STARTED");

        // Bloquejem la tirada dins de la seva transacció i deixem que venci
        // el timeout de dau (renúncia + obertura del torn 2).
        bloquejarSeguent = true;
        enviar(ws, { type: "ROLL_DICE" });
        await enCurs;
        const torn2 = await obs.esperar(
            (m) => m.type === "QUESTION_STARTED" && m.payload.num_torn === 2,
            2000
        );
        assert.equal(torn2.payload.modalitat, null);

        const abans = comptador.missatges.filter((m) => (
            m.type === "DICE_ROLLED" || m.type === "PLAYER_MOVED" || m.type === "EFFECT_APPLIED"
        )).length;
        alliberar();
        const error = await obs.esperar((m) => m.type === "ERROR" &&
            m.payload.code === "NO_DICE_RIGHT", 2000);
        assert.equal(error.payload.code, "NO_DICE_RIGHT");
        await new Promise((resolve) => setTimeout(resolve, 50));

        const despres = comptador.missatges.filter((m) => (
            m.type === "DICE_ROLLED" || m.type === "PLAYER_MOVED" || m.type === "EFFECT_APPLIED"
        ));
        assert.equal(despres.length, abans, "cap tirada ni efecte després de la renúncia");
        // El repositori en memoria no desfa escritures en un rollback; el que
        // cal comprovar és que la transacció NO confirma i que el Map (autoritat
        // del joc en vida) no rep la tirada.
        assert.deepEqual(connexio.esdeveniments, ["begin", "rollback"]);
        assert.equal(ctx.gestor.obtenir(sala.codi_partida).jugadors.get(sala.id_participant).posicio, 1);
        assert.equal(ctx.repositori.estat.torns[1].modalitat, null);
        ws.close();
    });
});

test("WS: si falla obrir el torn següent, difon ERROR i no rearma timers", async () => {
    const repositori = repositoriMemoria();
    const repositoriTorn = Object.create(repositori);
    const insertTornOriginal = repositori.insertTorn.bind(repositori);
    repositoriTorn.insertTorn = async (dades, conn) => {
        if (dades.numero === 2) throw new Error("fallada en obrir el torn 2");
        return insertTornOriginal(dades, conn);
    };

    await ambServidor({
        repositori,
        extra: { repositoriTorn }
    }, async (port, ctx) => {
        const sala = await crearSala(port);
        const ws = await obrirWebsocket(port);
        const obs = observar(ws);
        const comptador = observar(ws);
        await unirHost(ws, obs, sala);
        enviar(ws, { type: "START_GAME" });
        await obs.esperar((m) => m.type === "QUESTION_STARTED");
        enviar(ws, { type: "SUBMIT_ANSWER", valor_estimat: SOLUCIO });
        await obs.esperar((m) => m.type === "QUESTION_RESULTS");
        await obs.esperar((m) => m.type === "TURN_STARTED");

        // Dues tirades de l'encert exacte: en acabar-les s'intenta obrir el
        // torn 2 i la BD falla. El tancament previ ja estava confirmat.
        enviar(ws, { type: "ROLL_DICE" });
        await obs.esperar((m) => m.type === "DICE_ROLLED");
        enviar(ws, { type: "ROLL_DICE" });
        await obs.esperar((m) => m.type === "DICE_ROLLED");
        const error = (await obs.esperar((m) => m.type === "ERROR")).payload;
        assert.equal(error.code, "SERVER_ERROR");
        const estat = (await obs.esperar(
            (m) => m.type === "ROOM_STATE" && m.payload.error_daus
        )).payload;
        assert.equal(estat.fase, "daus");
        assert.equal(ctx.repositori.estat.torns.length, 1);
        assert.equal(ctx.repositori.estat.torns[0].estat, "tancat");

        await new Promise((resolve) => setTimeout(resolve, 100));
        assert.equal(comptador.missatges.filter((m) => m.type === "ERROR").length, 1);
        assert.equal(comptador.missatges.some(
            (m) => m.type === "QUESTION_STARTED" && m.payload.num_torn === 2
        ), false);
        ws.close();
    });
});
