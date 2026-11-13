
const {
    registerService,
    getService,
    getAllServices,
    removeService
} = require('../registry/service.registry');

const NAME_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;

function urlValida(valor) {
    try {
        const url = new URL(valor);
        return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
        return false;
    }
}

// Registrar servicio
function register(req, res) {
    const { name, url, health } = req.body || {};

    if (!name || !url) {
        return res.status(400).json({
            error: 'Nombre y URL obligatorios'
        });
    }

    if (!NAME_RE.test(name)) {
        return res.status(400).json({
            error: 'Nombre inválido: usa minúsculas, números y guiones (máx. 32)'
        });
    }

    if (!urlValida(url)) {
        return res.status(400).json({
            error: 'URL inválida: debe ser http(s)'
        });
    }

    registerService({
        name,
        url,
        health: health || '/health'
    });

    return res.status(201).json({
        message: 'Servicio registrado',
        service: getService(name)
    });
}

// Listar servicios
function list(req, res) {
    return res.json(getAllServices());
}

// Buscar servicio
function find(req, res) {
    const service = getService(req.params.name);

    if (!service) {
        return res.status(404).json({
            error: 'Servicio no encontrado'
        });
    }

    return res.json(service);
}

// Eliminar servicio
function unregister(req, res) {
    const service = getService(req.params.name);

    if (!service) {
        return res.status(404).json({
            error: 'Servicio no encontrado'
        });
    }

    removeService(req.params.name);

    return res.json({
        message: 'Servicio eliminado'
    });
}

module.exports = {
    register,
    list,
    find,
    unregister
};
