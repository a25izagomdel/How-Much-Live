// Guard de les operacions d'administració del banc de preguntes.
// La capçalera x-admin-token és obligatòria; en producció, si no s'ha
// configurat ADMIN_TOKEN, totes les peticions d'administració fallen tancat.
const AppError = require('../utils/app-error.js');
const { enviarError } = require('../utils/http-error.js');

const TOKEN_DEV = 'dev-admin-token';

// Es llegeix en cada petició (no a l'arrencada) perquè els tests i els
// desplegaments poden ajustar l'entorn sense recarregar el mòdul.
function tokenAdministrador() {
    const configurat = process.env.ADMIN_TOKEN;
    if (typeof configurat === 'string' && configurat.length > 0) return configurat;

    const esProduccio = String(process.env.NODE_ENV || '').toLowerCase() === 'production';
    return esProduccio ? null : TOKEN_DEV;
}

// Utilitzat per /api/health: certifica si hi ha alguna forma d'administrar.
function adminConfigured() {
    return tokenAdministrador() !== null;
}

function requireAdmin(req, res, next) {
    const esperat = tokenAdministrador();
    const rebut = req.get('x-admin-token');

    if (!esperat || !rebut || rebut !== esperat) {
        return enviarError(res, new AppError(
            403,
            "No autoritzat: cal la capçalera x-admin-token amb un token d'administrador vàlid"
        ));
    }

    return next();
}

module.exports = { requireAdmin, adminConfigured };
