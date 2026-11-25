// Segon pool mysql2, de només lectura, per a PREGUNTA/CATEGORIA. El pool de
// IDEA_* (utils/pool.js) continua sent l'únic d'escriptura. supportBigNumbers i
// bigNumberStrings mantenen els BIGINT com a cadenes decimals exactes.
const mysql = require("mysql2/promise");
const { configuracioCatalog, catalogConfigurat } = require("../config/catalog-database.js");
const { ErrorDomini } = require("../utils/app-error.js");

let pool = null;

function obtenirPool() {
    if (!catalogConfigurat()) return null;
    if (!pool) {
        const config = configuracioCatalog();
        const limit = Number(config.connectionLimit);
        pool = mysql.createPool({
            host: config.host,
            port: config.port,
            user: config.user,
            password: config.password,
            database: config.database,
            timezone: "Z",
            dateStrings: ["DATE"],
            supportBigNumbers: true,
            bigNumberStrings: true,
            connectionLimit: Number.isInteger(limit) && limit > 0 ? limit : 5,
            waitForConnections: true,
            queueLimit: 0
        });
    }
    return pool;
}

async function consultaCatalog(sql, params = []) {
    const actiu = obtenirPool();
    if (!actiu) {
        throw new ErrorDomini(
            "CATALOG_UNAVAILABLE",
            503,
            "El catàleg de preguntes no està disponible"
        );
    }
    const [files] = await actiu.execute(sql, params);
    return files;
}

async function tancarCatalogPool() {
    if (!pool) return;
    await pool.end();
    pool = null;
}

module.exports = { catalogConfigurat, obtenirPool, consultaCatalog, tancarCatalogPool };
