const AppError = require("./app-error.js");

// Tradueix errors propis i errors de MySQL a codis HTTP.
function statusPerError(error) {
    if (error instanceof AppError) {
        return error.status;
    }

    const codi = error.code || error.parent?.code || error.original?.code;

    switch (codi) {
        case "ER_DUP_ENTRY":
            return 409;
        case "ER_NO_REFERENCED_ROW_2":
        case "ER_NO_REFERENCED_ROW":
        case "ER_BAD_NULL_ERROR":
            return 400;
        case "ER_ROW_IS_REFERENCED_2":
        case "ER_ROW_IS_REFERENCED":
            return 409;
        default:
            return 500;
    }
}

// Els errors de domini tenen missatge públic; la resta pot contenir SQL o
// detalls interns i no s'ha de filtrar al client.
const MISSATGES_SEGURS = {
    ER_DUP_ENTRY: "El registre ja existeix",
    ER_NO_REFERENCED_ROW_2: "Referència no vàlida",
    ER_NO_REFERENCED_ROW: "Referència no vàlida",
    ER_ROW_IS_REFERENCED_2: "El registre encara s'està fent servir",
    ER_ROW_IS_REFERENCED: "El registre encara s'està fent servir",
    ER_BAD_NULL_ERROR: "Falten dades obligatòries"
};

function enviarError(res, error) {
    const status = statusPerError(error);

    if (status === 500) {
        return res.status(500).json({ error: "Error intern del servidor" });
    }

    const codi = error.code || error.parent?.code || error.original?.code;
    const message = error instanceof AppError
        ? error.message
        : (MISSATGES_SEGURS[codi] || "No s'ha pogut completar l'operació");

    return res.status(status).json({ error: message });
}

module.exports = { statusPerError, enviarError };
