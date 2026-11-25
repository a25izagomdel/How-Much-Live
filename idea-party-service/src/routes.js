const express = require("express");
const AppError = require("./utils/app-error.js");
const { enviarError } = require("./utils/http-error.js");
const { consulta } = require("./utils/pool.js");
const { crearRutesSala } = require("./routes/sala.routes.js");
const { crearRutesCatalog } = require("./routes/catalog.routes.js");

const TAULES_IDEA = Object.freeze([
    "IDEA_PARTIDA",
    "IDEA_JUGADOR",
    "IDEA_TABLERO",
    "IDEA_CASILLA",
    "IDEA_TURNO",
    "IDEA_PREGUNTA",
    "IDEA_RESPUESTA"
]);

// El prefix /idea-party/api és propi d'aquest servei i no afegeix cap ruta ni
// payload als contractes existents de game-service. consultaDb és injectable
// per provar /health/db sense MySQL.
function createRouter(rooms, consultaDb = consulta, controladorSala = null, controladorCatalog = null) {
    const router = express.Router();

    router.get("/health", (req, res) => {
        res.json({
            ok: true,
            service: "idea-party-service",
            rooms: rooms.size
        });
    });

    // /health (arrel) continua sent barat i no toca MySQL. Aquest endpoint
    // comprova CONNECTIVITAT amb SELECT 1 i que existeixen les 7 taules IDEA_*.
    router.get("/health/db", async (req, res) => {
        try {
            await consultaDb("SELECT 1 AS ok");

            const marcadors = TAULES_IDEA.map(() => "?").join(", ");
            const files = await consultaDb(
                `SELECT TABLE_NAME AS name FROM information_schema.TABLES
                 WHERE TABLE_SCHEMA = ?
                   AND TABLE_NAME IN (${marcadors})`,
                [
                    process.env.DB_NAME || "HowMuch",
                    ...TAULES_IDEA
                ]
            );

            const trobades = new Set(
                files.map((fila) => fila.name ?? fila.TABLE_NAME ?? fila.table_name)
            );
            const falta = TAULES_IDEA.some((taula) => !trobades.has(taula));
            if (falta) {
                throw new AppError(503, "Falta esquema IDEA PARTY");
            }

            return res.json({ ok: true });
        } catch (error) {
            // No filtram SQL, noms de columna ni missatges interns de MySQL.
            console.error(
                "[IDEA PARTY] error en la comprovació de BD:",
                error.code ?? error.name
            );
            return enviarError(res, new AppError(503, "La base de dades no està disponible"));
        }
    });

    if (controladorSala) {
        router.use(crearRutesSala(controladorSala));
    }
    if (controladorCatalog) {
        router.use(crearRutesCatalog(controladorCatalog));
    }

    return router;
}

module.exports = { createRouter, TAULES_IDEA };
