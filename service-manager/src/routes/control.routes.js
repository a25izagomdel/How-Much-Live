const express = require('express');

const control = require('../controllers/control.controller');
const { requireManagerPassword } = require('../middleware/auth');

const router = express.Router();

// Se monta antes de service.routes para que /services/:name/... no choque con /:name.
router.post('/:name/start', requireManagerPassword, control.start);
router.post('/:name/stop', requireManagerPassword, control.stop);
router.post('/:name/restart', requireManagerPassword, control.restart);
router.get('/:name/status', requireManagerPassword, control.status);
router.get('/:name/logs', requireManagerPassword, control.logs);
router.get('/:name/alerts', requireManagerPassword, control.getAlerts);

// Cualquier otra acción bajo un servicio permitido se rechaza con 400.
router.all('/:name/:action', requireManagerPassword, control.accionGenerica);

module.exports = router;
