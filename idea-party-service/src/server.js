const express = require("express");
const http = require("http");
const { createRouter } = require("./routes");
const { connect } = require("./websockets");
const {
    tancarPool,
    consulta,
    obtenirConnexio,
    alliberarConnexio
} = require("./utils/pool.js");
const SalaRepository = require("./repositories/sala.repository.js");
const { TornRepository } = require("./repositories/torn.repository.js");
const SalaService = require("./services/sala.service.js");
const { TornService } = require("./services/torn.service.js");
const { DauService } = require("./services/dau.service.js");
const { VictoriaService } = require("./services/victoria.service.js");
const { MovimentService } = require("./services/moviment.service.js");
const { TiradaRepository } = require("./repositories/tirada.repository.js");
const { GestorSales } = require("./services/gestor-sales.js");
const { CatalogService } = require("./catalog/catalog.service.js");
const { tancarCatalogPool } = require("./catalog/pool.js");
const { crearControladorSala } = require("./controllers/sala.controller.js");
const { crearControladorCatalog } = require("./controllers/catalog.controller.js");
const {
    startHeartbeat,
    stopHeartbeat,
    deregisterService
} = require("./register");

// Fàbrica de dependències: un sol pool, un sol servei i un sol Map per
// servidor. Es poden injectar repositoris, generadors i timers a les proves.
function crearDependencies({
    consultaDb,
    repositori,
    repositoriTorn,
    catalog,
    tornService,
    randomInt,
    uuid,
    obtenirConnexio: obtenirConnexioInjectada,
    alliberarConnexio: alliberarConnexioInjectada,
    esCodiEnUs,
    ara,
    araMs,
    setTimeoutFn,
    clearTimeoutFn,
    tempsGracia,
    tempsVotMs,
    tempsDauMs,
    tempsPausaMs,
    dauServei: dauServeiInjectat,
    victoriaServei: victoriaServeiInjectada,
    log
} = {}) {
    const consultaEfectiva = consultaDb || consulta;
    const repositoriEfectiu = repositori || new SalaRepository({
        consulta: consultaEfectiva
    });
    const catalogEfectiu = catalog || new CatalogService();
    const obtenirConnexioEfectiva = obtenirConnexioInjectada || obtenirConnexio;
    const alliberarConnexioEfectiva = alliberarConnexioInjectada || alliberarConnexio;
    const tornServeiEfectiu = tornService || new TornService({
        repositori: repositoriTorn || new TornRepository({ consulta: consultaEfectiva }),
        catalog: catalogEfectiu,
        obtenirConnexio: obtenirConnexioEfectiva,
        alliberarConnexio: alliberarConnexioEfectiva,
        araMs,
        tempsVotMs
    });
    const movimentServei = new MovimentService({ randomInt });
    const dauServei = dauServeiInjectat || new DauService({
        repositori: repositoriTorn || new TiradaRepository({ consulta: consultaEfectiva }),
        moviment: movimentServei,
        randomInt,
        obtenirConnexio: obtenirConnexioEfectiva,
        alliberarConnexio: alliberarConnexioEfectiva
    });
    const victoriaServei = victoriaServeiInjectada || new VictoriaService();
    const servei = new SalaService({
        repositori: repositoriEfectiu,
        randomInt,
        uuid,
        obtenirConnexio: obtenirConnexioEfectiva,
        alliberarConnexio: alliberarConnexioEfectiva,
        esCodiEnUs,
        ara,
        catalog: catalogEfectiu,
        tornService: tornServeiEfectiu
    });
    const gestor = new GestorSales({
        servei,
        setTimeoutFn,
        clearTimeoutFn,
        tempsGracia,
        tempsDau: tempsDauMs,
        tempsPausa: tempsPausaMs,
        araMs
    });

    return {
        consultaEfectiva,
        servei,
        gestor,
        catalog: catalogEfectiu,
        tornServei: tornServeiEfectiu,
        dauServei,
        victoriaServei,
        log
    };
}

function crearApp(opcions = {}) {
    if (typeof opcions === "function") opcions = { consultaDb: opcions };

    const {
        consultaEfectiva,
        servei,
        gestor,
        catalog
    } = opcions.servei && opcions.gestor
        ? {
            consultaEfectiva: opcions.consultaDb || consulta,
            servei: opcions.servei,
            gestor: opcions.gestor,
            catalog: opcions.catalog || null
        }
        : crearDependencies(opcions);

    const app = express();
    const controlador = crearControladorSala({ servei, gestor });
    const controladorCatalog = catalog
        ? crearControladorCatalog({ catalog })
        : null;

    app.use(express.json());
    app.use("/idea-party/api", createRouter(
        gestor.rooms,
        consultaEfectiva,
        controlador,
        controladorCatalog
    ));

    // /health (arrel) continua sent barat i no toca MySQL.
    app.get("/health", (req, res) => {
        res.json({
            status: "ok",
            service: "idea-party-service"
        });
    });

    return app;
}

// Fàbrica per poder provar HTTP i WS en un port efímer sense arrencar el procés.
function crearServidor(opcions = {}) {
    const dependencies = crearDependencies(opcions);
    const app = crearApp({
        consultaDb: dependencies.consultaEfectiva,
        servei: dependencies.servei,
        gestor: dependencies.gestor,
        catalog: dependencies.catalog
    });
    const server = http.createServer(app);
    const wss = connect(server, {
        servei: dependencies.servei,
        gestor: dependencies.gestor,
        tornServei: dependencies.tornServei,
        dauServei: dependencies.dauServei,
        victoriaServei: dependencies.victoriaServei,
        catalog: dependencies.catalog,
        log: dependencies.log
    });
    return {
        app,
        server,
        wss,
        servei: dependencies.servei,
        tornServei: dependencies.tornServei,
        dauServei: dependencies.dauServei,
        victoriaServei: dependencies.victoriaServei,
        catalog: dependencies.catalog,
        gestor: dependencies.gestor,
        rooms: dependencies.gestor.rooms
    };
}

const { app, server, wss, gestor } = crearServidor();
const PORT = process.env.PORT || 3100;
let cerrando = false;

async function shutdown(signal) {
    if (cerrando) return;
    cerrando = true;
    console.log(`Recibido ${signal}; cerrando Idea Party Service...`);

    stopHeartbeat();
    // Les gràcies de sala buida i d'host desconnectat s'han de cancel·lar.
    gestor.aturar();

    for (const cliente of wss.clients) {
        cliente.close(1001, "servidor cerrando");
    }

    await deregisterService();

    try {
        await tancarPool();
    } catch (error) {
        console.error("No s'ha pogut tancar el pool:", error.message);
    }

    // El pool readonly de catàleg és independent i també s'ha de tancar.
    try {
        await tancarCatalogPool();
    } catch (error) {
        console.error("No s'ha pogut tancar el pool de catàleg:", error.message);
    }

    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
}

if (require.main === module) {
    server.listen(PORT, "0.0.0.0", () => {
        console.log(`Idea Party Service iniciado en puerto ${PORT}`);
        console.log(`HTTP → http://idea-party-service:${PORT}/idea-party/api/health`);
        console.log(`WS   → ws://idea-party-service:${PORT}/idea-party/ws`);

        // El registre és tolerant: si el gestor no respon, el servei continua.
        startHeartbeat();
    });

    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
}

module.exports = {
    crearApp,
    crearServidor,
    crearDependencies,
    shutdown,
    app,
    server,
    wss,
    gestor
};
