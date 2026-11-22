const express = require('express');
const router = express.Router();
const multer = require('multer');
const preguntaController = require('../controllers/pregunta.controller');

// Configuració de multer per desar temporalment el fitxer JSON a la carpeta 'uploads/'
const upload = multer({ dest: 'uploads/' });

// Definim les rutes del CRUD de preguntes
router.get('/', preguntaController.getAll);           // Obtenir totes (amb include de categoria)
router.get('/:id', preguntaController.getById);      // Obtenir una per ID
router.post('/', preguntaController.create);         // Crear nova pregunta
router.put('/:id', preguntaController.update);       // Actualitzar pregunta
router.delete('/:id', preguntaController.delete);    // Eliminar pregunta

router.post('/importar', upload.single('fitxer'), preguntaController.importar); // Importar preguntes des de JSON

module.exports = router;