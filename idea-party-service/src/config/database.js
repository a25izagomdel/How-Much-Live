// config/database.js — pool propi d'IDEA PARTY.
// No es fa servir cap client ni model de game-service: només s'hi arriben
// variables DB_* d'entorn, igual que en els altres serveis CommonJS.
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../../.env") });

const dbConfig = {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    timezone: "Z",
    dateStrings: ["DATE"]
};

module.exports = dbConfig;
