// Registre al gestor M9 amb el mateix patró que game-service. El servei pot
// arrencar encara que el gestor no conegui encara «idea-party» a la seva
// allowlist (això es configure a Fase 6).
const SERVICE_NAME = process.env.SERVICE_NAME || "idea-party";
const SERVICE_URL =
    process.env.SERVICE_URL ||
    `http://idea-party-service:${process.env.PORT || 3100}`;
const HEALTH_PATH = process.env.SERVICE_HEALTH || "/health";
const HEARTBEAT_MS = Number(process.env.HEARTBEAT_MS || 15000);
const REGISTER_TIMEOUT_MS = Number(process.env.REGISTER_TIMEOUT_MS || 3000);

let timer = null;
let lastState = "unknown";

function managerUrl() {
    return process.env.SERVICE_MANAGER_URL;
}

async function registerService() {
    const manager = managerUrl();

    if (!manager) {
        if (lastState !== "disabled") {
            console.warn("SERVICE_MANAGER_URL no configurada; registro desactivado");
            lastState = "disabled";
        }
        return false;
    }

    const service = {
        name: SERVICE_NAME,
        url: SERVICE_URL,
        health: HEALTH_PATH
    };

    const headers = {
        "Content-Type": "application/json"
    };
    const managerPassword = process.env.SERVICE_MANAGER_PASSWORD;
    if (managerPassword) {
        headers["x-manager-password"] = managerPassword;
    }

    try {
        const response = await fetch(`${manager}/services/register`, {
            method: "POST",
            headers,
            body: JSON.stringify(service),
            signal: AbortSignal.timeout(REGISTER_TIMEOUT_MS)
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        if (lastState !== "online") {
            console.log(`Servicio "${SERVICE_NAME}" registrado en el gestor`);
            lastState = "online";
        }
        return true;
    } catch (error) {
        if (lastState !== "error") {
            console.error("Error registrando en el gestor:", error.message);
            lastState = "error";
        }
        return false;
    }
}

function startHeartbeat() {
    registerService();
    timer = setInterval(registerService, HEARTBEAT_MS);
    timer.unref?.();
}

function stopHeartbeat() {
    if (timer) clearInterval(timer);
    timer = null;
}

async function deregisterService() {
    const manager = managerUrl();
    if (!manager) return;

    const headers = {};
    const managerPassword = process.env.SERVICE_MANAGER_PASSWORD;
    if (managerPassword) {
        headers["x-manager-password"] = managerPassword;
    }

    try {
        await fetch(`${manager}/services/${SERVICE_NAME}`, {
            method: "DELETE",
            headers,
            signal: AbortSignal.timeout(2000)
        });
        console.log(`Servicio "${SERVICE_NAME}" dado de baja del gestor`);
    } catch (error) {
        console.error("No se pudo dar de baja del gestor:", error.message);
    }
}

module.exports = {
    registerService,
    startHeartbeat,
    stopHeartbeat,
    deregisterService
};
