// config/database.js
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });
// Configuració adaptada per a MySQL en Docker (T0)
const dbConfig = {
    host: process.env.DB_HOST, // El teu ordinador (millor que 'localhost')
    port: process.env.DB_PORT,
    user: process.env.DB_USER, // Usuari creat al T0
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    timezone: 'Z', // El servidor treballa en hora UTC
    dateStrings: ['DATE'] // Les columnes DATE arriben com a 'AAAA-MM-DD'
};
module.exports = dbConfig;