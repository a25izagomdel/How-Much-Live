const express = require("express");
const RondaController = require("../controllers/ronda.controller.js");
const AppError = require("../utils/app-error.js");
const { enviarError } = require("../utils/http-error.js");

const router = express.Router();

// Els controllers converteixen req.params.id amb Number(); sense aquest filtre
// un id no numèric esdevé NaN i la consulta acaba sense trobar la ronda. Es
// respon aquí perquè Express no té un gestor global d'errors a server.js.
function validarIdRonda(req, res, next) {
    const id = Number(req.params.id);

    if (!/^\d+$/.test(req.params.id) || !Number.isSafeInteger(id) || id <= 0) {
        return enviarError(res, new AppError(400, "L'id de la ronda no és vàlid"));
    }

    req.params.id = String(id);
    next();
}

router.get("/", RondaController.getAll);
router.get("/:id", RondaController.getById);
router.post("/", RondaController.create);
router.patch("/:id/estat", validarIdRonda, RondaController.actualitzarEstat);
router.post("/:id/calcular", validarIdRonda, RondaController.calcular);
router.delete("/:id", RondaController.delete);

module.exports = router;
