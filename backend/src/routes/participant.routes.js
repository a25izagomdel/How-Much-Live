const express = require("express");
const ParticipantController = require("../controllers/participant.controller.js");

const router = express.Router();

router.get("/", ParticipantController.getAll);
router.get("/:id", ParticipantController.getById);
router.post("/", ParticipantController.create);
router.patch("/:id", ParticipantController.update);
router.delete("/:id", ParticipantController.delete);

module.exports = router;
