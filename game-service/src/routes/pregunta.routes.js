const express = require('express');
const router = express.Router();
const multer = require('multer');
const preguntaController = require('../controllers/pregunta.controller');
const { requireAdmin } = require('../middleware/admin.js');
const { enviarError } = require('../utils/http-error.js');
const AppError = require('../utils/app-error.js');
const path = require('path');

// Fitxers temporals de càrrega: mida acotada i només JSON/CSV.
const upload = multer({
    dest: 'uploads/',
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, callback) => {
        const extensio = path.extname(file.originalname).toLowerCase();
        if (extensio === '.json' || extensio === '.csv' || file.mimetype === 'application/json' || file.mimetype === 'text/csv') {
            return callback(null, true);
        }
        return callback(new AppError(400, "Només s'accepten fitxers JSON o CSV."));
    }
});

const pujarFitxer = (req, res, next) => {
    upload.single('fitxer')(req, res, (error) => {
        if (error) return enviarError(res, error);
        return next();
    });
};

// Les rutes estàtiques van abans de /:id perquè Express no les interpreti com a id.
// Importar, exportar i escriure el banc són operacions d'administració: els
// lectura (/ i /:id) continuen sent públiques i sense resposta correcta.
router.get('/exportar', requireAdmin, preguntaController.exportarJSON);
router.get('/exportar-csv', requireAdmin, preguntaController.exportarCSV);
router.post('/importar', requireAdmin, pujarFitxer, preguntaController.importar);
router.post('/importar-json', requireAdmin, preguntaController.importarJSONBody);
router.post('/importar-csv', requireAdmin, pujarFitxer, preguntaController.importarCSV);

router.get('/', preguntaController.getAll);
router.get('/:id', preguntaController.getById);
router.post('/', requireAdmin, preguntaController.create);
router.put('/:id', requireAdmin, preguntaController.update);
router.delete('/:id', requireAdmin, preguntaController.delete);

module.exports = router;
