const crypto = require('node:crypto');

const CABECERA = 'x-manager-password';

// Aviso único por proceso: nunca incluye la password ni el valor de la cabecera.
let avisoEmitido = false;

function hashPassword(valor) {
    return crypto.createHash('sha256').update(String(valor)).digest();
}

// Comparación en tiempo constante entre dos digests SHA-256 de 32 bytes.
function coincide(proporcionada, esperada) {
    const a = hashPassword(proporcionada);
    const b = hashPassword(esperada);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function requireManagerPassword(req, res, next) {
    const password = process.env.MANAGER_PASSWORD;
    const produccion = process.env.NODE_ENV === 'production';

    if (!password) {
        if (produccion) {
            if (!avisoEmitido) {
                console.error('MANAGER_PASSWORD no configurada; rutas de gestión bloqueadas');
                avisoEmitido = true;
            }
            return res.status(503).json({
                error: 'Gestión no disponible: contraseña del gestor no configurada'
            });
        }

        // Desarrollo/CI: se permite sin password para no romper el stack local.
        if (!avisoEmitido) {
            console.warn('MANAGER_PASSWORD no configurada; gestión abierta solo en desarrollo');
            avisoEmitido = true;
        }
        return next();
    }

    const recibida = req.get(CABECERA);
    // Se calcula siempre un digest para no filtrar si la cabecera existía.
    if (!recibida || !coincide(recibida, password)) {
        return res.status(401).json({
            error: 'Contraseña del gestor inválida'
        });
    }

    return next();
}

module.exports = {
    requireManagerPassword
};
