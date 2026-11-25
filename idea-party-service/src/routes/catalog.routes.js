const express = require("express");

// Prefix propi /idea-party/api: no afegeix cap ruta a /api ni a /manager.
function crearRutesCatalog(controlador) {
    const router = express.Router();

    router.get("/catalog/categories", controlador.categories);
    router.get("/catalog/preguntes", controlador.preguntes);

    return router;
}

module.exports = { crearRutesCatalog };
