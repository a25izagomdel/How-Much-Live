const services = new Map();

// Registrar (o refrescar) un servicio
function registerService(service) {
    const now = new Date();
    const anterior = services.get(service.name);

    services.set(service.name, {
        ...anterior,
        ...service,
        status: 'online',
        registeredAt: anterior?.registeredAt ?? now,
        lastSeen: now,
        lastCheck: anterior?.lastCheck ?? null
    });
}

// Actualizar el estado tras una comprobación de salud
function setStatus(name, status) {
    const service = services.get(name);
    if (!service) return;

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

// Eliminar un servicio
function removeService(name) {
    services.delete(name);
}

module.exports = {
    registerService,
    setStatus,
    getService,
    getAllServices,
    removeService
};
