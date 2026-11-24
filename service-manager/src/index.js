const express = require('express');

const serviceRoutes = require('./routes/service.routes');
const controlRoutes = require('./routes/control.routes');
const {
    startHealthChecks,
    stopHealthChecks
} = require('./health/health-checker');

const app = express();

app.use(express.json());

// CORS opcional (solo si Electron carga desde otro origen)
const corsOrigin = process.env.CORS_ORIGIN;
if (corsOrigin) {
    app.use((req, res, next) => {
        res.setHeader('Access-Control-Allow-Origin', corsOrigin);
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-manager-password');
        if (req.method === 'OPTIONS') return res.sendStatus(204);
        next();
    });
}

// Rutas del gestor: el plano de control va antes de /:name para no ser capturado por él.
app.use('/services', controlRoutes);
app.use('/services', serviceRoutes);

// Comprobar estado del gestor
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        service: 'service-manager'
    });
});

// 404 en JSON: Unity/Electron esperan JSON, no HTML
app.use((req, res) => {
    res.status(404).json({
        error: 'Ruta no encontrada'
    });
});

// Manejador de errores
app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({
        error: 'Error interno'
    });
});

const PORT = process.env.PORT || 4000;

const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Service Manager activo en puerto ${PORT}`);
    startHealthChecks();
});

function shutdown(signal) {
    console.log(`Recibido ${signal}; cerrando Service Manager...`);
    stopHealthChecks();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
