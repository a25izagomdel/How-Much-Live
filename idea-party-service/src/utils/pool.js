// utils/pool.js — un únic pool mysql2 per a IDEA PARTY.
const mysql = require("mysql2/promise");
const dbConfig = require("../config/database.js");

const pool = mysql.createPool({
    ...dbConfig,
    // Els BIGINT s'han de mantenir com a cadena decimal: Number() perd
    // precisió per sobre de 2^53. La comparació amb BigInt arribarà a Fase 3.
    supportBigNumbers: true,
    bigNumberStrings: true,
    connectionLimit: 10,
    waitForConnections: true,
    queueLimit: 0
});

async function consulta(sql, params = [], connexio = null) {
    if (connexio) {
        const [files] = await connexio.execute(sql, params);
        return files;
    }
    const [files] = await pool.execute(sql, params);
    return files;
}

async function obtenirConnexio() {
    return pool.getConnection();
}

function alliberarConnexio(connexio) {
    if (connexio) {
        connexio.release();
    }
}

async function tancarPool() {
    await pool.end();
}

module.exports = { consulta, obtenirConnexio, alliberarConnexio, tancarPool };
