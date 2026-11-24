const {
    getAllServices,
    getService,
    setStatus
} = require('../registry/service.registry');
const { registrarTransicion } = require('../control/alerts');

const INTERVAL_MS = Number(process.env.HEALTH_INTERVAL_MS || 15000);
const TIMEOUT_MS = Number(process.env.HEALTH_TIMEOUT_MS || 2000);

let timer = null;
let ejecutando = false;

function aplicarEstado(service, estado) {
    const actual = getService(service.name);
    if (!actual || actual.generation !== service.generation) return;

    setStatus(service.name, estado, service.generation);
    if (service.status !== estado) {
        registrarTransicion(service.name, service.status, estado);
    }
}

async function comprobar(service) {
    const base = String(service.url).replace(/\/$/, '');
    const health = service.health || '/health';

    try {
        const response = await fetch(`${base}${health}`, {
            signal: AbortSignal.timeout(TIMEOUT_MS)
        });
        aplicarEstado(service, response.ok ? 'online' : 'offline');
    } catch {
        aplicarEstado(service, 'offline');
    }
}

async function ejecutarComprobaciones() {
    // Evita solapar ciclos si algún servicio tarda en responder.
    if (ejecutando) return;
    ejecutando = true;

    try {
        await Promise.all(getAllServices().map(comprobar));
    } finally {
        ejecutando = false;
    }
}

function startHealthChecks() {
    ejecutarComprobaciones();
    timer = setInterval(ejecutarComprobaciones, INTERVAL_MS);
    timer.unref?.();
}

function stopHealthChecks() {
    if (timer) clearInterval(timer);
    timer = null;
}

module.exports = {
    startHealthChecks,
    stopHealthChecks
};
