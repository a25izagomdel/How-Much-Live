
const services = new Map();

// Registrar un servicio
function registerService(service) {
    services.set(service.name, {
        ...service,
        status: 'online',
        registeredAt: new Date()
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
    getService,
    getAllServices,
    removeService
};
