const express = require('express');
const router = express.Router();
const categoryController = require('../controllers/category.controller');

// Definim les rutes del CRUD de categories
router.get('/', categoryController.getAll);
router.get('/:id', categoryController.getById);      // Obtenir una per ID
router.post('/', categoryController.create);         // Crear nova categoria
router.put('/:id', categoryController.update);       // Actualitzar categoria
router.delete('/:id', categoryController.delete);

module.exports = router;