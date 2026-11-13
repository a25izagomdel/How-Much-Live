// Error amb codi HTTP associat, per distingir 400/404/409 a les capes superiors.
class AppError extends Error {
    constructor(status, message) {
        super(message);
        this.name = "AppError";
        this.status = status;
    }
}

module.exports = AppError;
