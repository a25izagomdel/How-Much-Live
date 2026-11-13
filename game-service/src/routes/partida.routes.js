const express = require("express");
const PartidaController = require("../controllers/partida.controller.js");

const router = express.Router();

router.get("/", PartidaController.getAll);
router.get("/:id", PartidaController.getById);
router.post("/", PartidaController.create);
router.patch("/:id/estat", PartidaController.actualitzarEstat);
router.delete("/:id", PartidaController.delete);

module.exports = router;
