// utils/pool.js
const mysql = require('mysql2/promise');
const dbConfig = require('../config/database');

// Un únic pool per a tota l'aplicació, amb la mateixa configuració del T1
const pool = mysql.createPool({
    ...dbConfig, // host, port, user, password, database...
    // Els BIGINT (resposta_correcta, valor_estimat) han de tornar com a cadena
    // decimal: convertir-los a Number pot perdre precisió en reconstruir
    // l'estat de la partida des de la BD (per exemple, en reconnectar).
    supportBigNumbers: true,
    bigNumberStrings: true,
    connectionLimit: 10, // Màxim de connexions obertes alhora
    waitForConnections: true, // Si estan totes ocupades, espera torn
    queueLimit: 0 // Cua d'espera sense límit
});

// Consulta senzilla: el pool agafa i retorna la connexió automàticament.
// Si es passa una connexió (per a transaccions), s'utilitza aquesta.
async function consulta(sql, params = [], connexio = null) {
    if (connexio) {
        const [files] = await connexio.execute(sql, params);
        return files;
    }
    const [files] = await pool.execute(sql, params);
    return files;
}

// Per a transaccions: una connexió concreta que s'ha d'alliberar
async function obtenirConnexio() {
    return pool.getConnection();
}

// Retorna una connexió del pool al seu lloc.
// S'ha de cridar sempre al finally d'una transacció.
function alliberarConnexio(connexio) {
    if (connexio) {
        connexio.release();
    }
}

async function tancarPool() {
    await pool.end();
}

module.exports = { consulta, obtenirConnexio, alliberarConnexio, tancarPool };
