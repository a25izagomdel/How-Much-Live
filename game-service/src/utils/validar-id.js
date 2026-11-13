const AppError = require('./app-error.js');

// Converteix un paràmetre de ruta (:id) a un enter positiu.
// Evita que NaN o valors negatius arribin a les consultes SQL.
function validarId(valor) {
    const id = Number(valor);

    if (!Number.isInteger(id) || id <= 0) {
        throw new AppError(400, "L'identificador ha de ser un enter positiu");
    }

    return id;
}

module.exports = { validarId };
