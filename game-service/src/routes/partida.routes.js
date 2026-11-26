const express = require("express");
const PartidaController = require("../controllers/partida.controller.js");

const router = express.Router();

router.get("/", PartidaController.getAll);
// Rutes específiques abans de /:id.
router.get("/:id/classificacio", PartidaController.classificacio);
router.get("/:id/export", PartidaController.exportarCSV);
router.get("/:id/exportar-csv", PartidaController.exportarCSV);
router.get("/:id/export-json", PartidaController.exportarJSON);

router.get("/:id", PartidaController.getById);
router.post("/", PartidaController.create);
router.put("/:id", PartidaController.update);
router.patch("/:id/estat", PartidaController.actualitzarEstat);
router.delete("/:id", PartidaController.delete);

module.exports = router;
