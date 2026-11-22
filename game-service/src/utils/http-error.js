const AppError = require("./app-error.js");

// Tradueix errors propis i errors de MySQL a codis HTTP.
function statusPerError(error) {
    if (error instanceof AppError) {
        return error.status;
    }

    switch (error.code) {
        case "ER_DUP_ENTRY":
            return 409;
        case "ER_NO_REFERENCED_ROW_2":
        case "ER_NO_REFERENCED_ROW":
            return 400;
        case "ER_ROW_IS_REFERENCED_2":
        case "ER_ROW_IS_REFERENCED":
            return 409;
        case "ER_BAD_NULL_ERROR":
            return 400;
        default:
            return 500;
    }
}

// Missatges segurs per a errors que no són de domini (p. ex. errors de MySQL):
// no han de filtrar SQL, valors ni detalls interns al client.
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

    const message = error instanceof AppError
        ? error.message
        : (MISSATGES_SEGURS[error.code] || "No s'ha pogut completar l'operació");

    return res.status(status).json({ error: message });
}

module.exports = { statusPerError, enviarError };
