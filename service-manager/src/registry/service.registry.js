const services = new Map();

// generation es aditivo y privado del registro: permite descartar checks de salud
// que terminan después de borrar y volver a registrar un servicio.
let generationGlobal = 0;

// Registrar (o refrescar) un servicio
function registerService(service) {
    const now = new Date();
    const anterior = services.get(service.name);
    const generation = anterior?.generation ?? ++generationGlobal;

    services.set(service.name, {
        ...anterior,
        ...service,
        status: 'online',
        generation,
        registeredAt: anterior?.registeredAt ?? now,
        lastSeen: now,
        lastCheck: anterior?.lastCheck ?? null
    });
}

// Actualizar el estado tras una comprobación de salud.
// Si se indica una generation, solo se aplica a la generación que inició el check.
function setStatus(name, status, generation) {
    const service = services.get(name);
    if (!service) return;
    if (generation !== undefined && generation !== service.generation) return;

    services.set(name, {
        ...service,
        status,
        lastCheck: new Date()
    });
}

// Buscar un servicio
function getService(name) {
    return services.get(name);
}

// Obtener todos los servicios
function getAllServices() {
    return Array.from(services.values());
}

// Eliminar un servicio e invalidar los checks en vuelo.
function removeService(name) {
    if (!services.has(name)) return;
    services.delete(name);
    generationGlobal += 1;
}

module.exports = {
    registerService,
    setStatus,
    getService,
    getAllServices,
    removeService
};
