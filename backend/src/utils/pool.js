// utils/pool.js
const mysql = require('mysql2/promise');
const dbConfig = require('../config/database');

// Un únic pool per a tota l'aplicació, amb la mateixa configuració del T1
const pool = mysql.createPool({
    ...dbConfig, // host, port, user, password, database...
    connectionLimit: 10, // Màxim de connexions obertes alhora
    waitForConnections: true, // Si estan totes ocupades, espera torn
    queueLimit: 0 // Cua d'espera sense límit
});

// Consulta senzilla: el pool agafa i retorna la connexió automàticament
async function consulta(sql, params = []) {
    const [files] = await pool.execute(sql, params);
    return files;
}

// Per a transaccions: una connexió concreta que s'ha d'alliberar
async function obtenirConnexio() {
    return pool.getConnection();
}
 
async function tancarPool() {
    await pool.end();
}

module.exports = { consulta, obtenirConnexio, tancarPool };