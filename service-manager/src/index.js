
const express = require('express');

const serviceRoutes = require('./routes/service.routes');

const app = express();

app.use(express.json());

// Rutas del gestor
app.use('/services', serviceRoutes);

// Comprobar estado del gestor
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        service: 'service-manager'
    });
});

const PORT = process.env.PORT || 4000;

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Service Manager activo en puerto ${PORT}`);
});
