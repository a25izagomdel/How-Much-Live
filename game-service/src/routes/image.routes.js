const express = require("express");
const ImageController = require("../controllers/image.controller.js");

const router = express.Router();

router.get("/search", ImageController.search);

module.exports = router;
