
const {
    registerService,
    getService,
    getAllServices,
    removeService
} = require('../registry/service.registry');

const NAME_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;

function permitirDestinosPrivados() {
    return process.env.ALLOW_PRIVATE_MANAGER_TARGETS === 'true';
}

function ipv4Privada(host) {
    const partes = host.split('.').map(Number);
    if (partes.length !== 4 || partes.some((parte) => !Number.isInteger(parte))) return false;
    const [a, b] = partes;
    return a === 0 || a === 10 || a === 127
        || (a === 169 && b === 254)
        || (a === 172 && b >= 16 && b <= 31)
        || (a === 192 && b === 168)
        || (a === 100 && b >= 64 && b <= 127)
        || a >= 224;
}

function ipv6Privada(host) {
    const normalizado = host.toLowerCase().replace(/^\[|\]$/g, '');
    if (normalizado.startsWith('::ffff:')) {
        return ipv4Privada(normalizado.slice(7));
    }
    return normalizado === '::' || normalizado === '::1'
        || /^f[cd]/.test(normalizado)
        || /^fe[89ab]/.test(normalizado)
        || normalizado.startsWith('ff');
}

function hostPrivado(host) {
    if (!host) return true;
    const normalizado = host.toLowerCase().replace(/^\[|\]$/g, '');
    if (normalizado === 'localhost' || normalizado.endsWith('.localhost')
        || normalizado === 'localhost.localdomain') return true;
    if (normalizado.includes(':')) return ipv6Privada(normalizado);
    return ipv4Privada(normalizado);
}

function urlValida(valor) {
    let url;
    try {
        url = new URL(valor);
    } catch {
        return false;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    // En producción se bloquean loopback, privadas y link-local salvo override explícito.
    // En desarrollo/CI se conserva el comportamiento anterior (registros 127.0.0.1).
    if (process.env.NODE_ENV === 'production' && !permitirDestinosPrivados()
        && hostPrivado(url.hostname)) return false;
    return true;
}

function healthValido(valor) {
    return typeof valor === 'string' && valor.startsWith('/')
        && !valor.includes('..') && !valor.startsWith('//');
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
            error: 'URL inválida: debe ser http(s) y un destino permitido'
        });
    }

    const rutaHealth = health || '/health';
    if (!healthValido(rutaHealth)) {
        return res.status(400).json({
            error: 'Ruta de health inválida'
        });
    }

    registerService({
        name,
        url,
        health: rutaHealth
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
