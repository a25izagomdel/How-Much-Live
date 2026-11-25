const express = require("express");

// REST propi d'IDEA PARTY: només alta i lectura bàsica a Fase 2.
// No hi ha PUT /rooms/:codi ni /catalog/* en aquesta fase.
function crearRutesSala(controlador) {
    const router = express.Router();

    router.post("/rooms", controlador.create);
    router.get("/rooms/:codi", controlador.getById);

    return router;
}

module.exports = { crearRutesSala };
