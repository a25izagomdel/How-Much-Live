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

function enviarError(res, error) {
    return res.status(statusPerError(error)).json({ error: error.message });
}

module.exports = { statusPerError, enviarError };
