// Buffer en memoria de transiciones de salud. No se persiste: se reinicia con el proceso.
const LIMITE = Math.max(1, Math.min(500, Number(process.env.MAX_MANAGER_ALERTS) || 50));
const alertas = [];

function registrarTransicion(service, from, to) {
    if (from === to) return;

    alertas.push({
        service,
        from: from ?? 'unknown',
        to: to ?? 'unknown',
        at: new Date().toISOString()
    });

    if (alertas.length > LIMITE) {
        alertas.splice(0, alertas.length - LIMITE);
    }
}

function listar(service) {
    if (!service) return alertas.slice();
    return alertas.filter((alerta) => alerta.service === service);
}

function limpiar() {
    alertas.length = 0;
}

module.exports = {
    registrarTransicion,
    listar,
    limpiar
};
