const express = require("express");
const RondaController = require("../controllers/ronda.controller.js");

const router = express.Router();

router.get("/", RondaController.getAll);
router.get("/:id", RondaController.getById);
router.post("/", RondaController.create);
router.patch("/:id/estat", RondaController.actualitzarEstat);
router.post("/:id/calcular", RondaController.calcular);
router.delete("/:id", RondaController.delete);

module.exports = router;
