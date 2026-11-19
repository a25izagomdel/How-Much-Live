const express = require('express');
const router = express.Router();
const preguntaController = require('../controllers/pregunta.controller');

// Definim les rutes del CRUD de preguntes
router.get('/', preguntaController.getAll);           // Obtenir totes (amb include de categoria)
router.get('/:id', preguntaController.getById);      // Obtenir una per ID
router.post('/', preguntaController.create);         // Crear nova pregunta
router.put('/:id', preguntaController.update);       // Actualitzar pregunta
router.delete('/:id', preguntaController.delete);    // Eliminar pregunta

module.exports = router;