const express = require("express");
const RespostaController = require("../controllers/resposta.controller.js");

const router = express.Router();

router.get("/", RespostaController.getAll);
router.get("/:id", RespostaController.getById);
router.post("/", RespostaController.create);
router.patch("/:id", RespostaController.update);
router.delete("/:id", RespostaController.delete);

module.exports = router;
