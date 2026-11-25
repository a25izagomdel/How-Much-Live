// Error amb codi HTTP associat, per distingir 400/404/409/503 a les capes superiors.
class AppError extends Error {
    constructor(status, message) {
        super(message);
        this.name = "AppError";
        this.status = status;
    }
}

// Error de domini del protocol IDEA PARTY: afegeix el codi públic que s'envia
// dins d'un esdeveniment ERROR de WebSocket. El missatge és sempre segur.
class ErrorDomini extends AppError {
    constructor(code, status, message) {
        super(status, message);
        this.name = "ErrorDomini";
        this.code = code;
    }
}

module.exports = AppError;
module.exports.AppError = AppError;
module.exports.ErrorDomini = ErrorDomini;
