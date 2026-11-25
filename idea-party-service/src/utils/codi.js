// Generació de codi de sala i de token privat al servidor. Cap d'aquests valors
// és acceptat del client en alta (els DTO .strict() ho garanteixen).
const crypto = require("node:crypto");

// Sense O/0 ni I/1 per evitar confusions en llegir el codi en veu alta.
const ALFABET_CODI = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const LONGITUD_CODI = 4;
const INTENTS_CODI = 20;

function generarCodiPartida(randomInt = crypto.randomInt) {
    let codi = "";
    for (let i = 0; i < LONGITUD_CODI; i++) {
        codi += ALFABET_CODI[randomInt(ALFABET_CODI.length)];
    }
    return codi;
}

function generarToken(uuid = crypto.randomUUID) {
    return uuid();
}

module.exports = {
    ALFABET_CODI,
    LONGITUD_CODI,
    INTENTS_CODI,
    generarCodiPartida,
    generarToken
};
