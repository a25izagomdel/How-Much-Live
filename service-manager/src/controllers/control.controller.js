const managed = require('../control/managed-services');
const docker = require('../control/docker-controller');
const alertas = require('../control/alerts');

function servicioNoPermitido(res) {
    return res.status(404).json({
        error: 'Servicio no permitido'
    });
}

function responderError(res, error) {
    const status = error instanceof docker.ControlError ? error.status : 502;
    // No se registran comandos, rutas ni mensajes internos de Docker.
    if (!(error instanceof docker.ControlError)) console.error('Error en el plano de control Docker');
    return res.status(status).json({
        error: error instanceof docker.ControlError ? error.message : 'No se pudo completar la operación Docker'
    });
}

function crearAccion(action) {
    return async (req, res) => {
        const { name } = req.params;
        if (!managed.resolve(name)) return servicioNoPermitido(res);

        try {
            // `tail` es opcional y se acota en el adaptador Docker; el cliente nunca
            // elige el contenedor ni el comando.
            const opciones = action === 'logs' ? { tail: req.query.tail } : {};
            const resultado = await docker.ejecutar(name, action, opciones);
            const status = docker.estadoHttp(resultado);
            if (status !== 200) {
                return res.status(status).json({
                    error: resultado.error,
                    service: resultado.service,
                    action: resultado.action
                });
            }
            return res.json(resultado);
        } catch (error) {
            return responderError(res, error);
        }
    };
}

async function accionGenerica(req, res) {
    const { name, action } = req.params;
    if (!managed.resolve(name)) return servicioNoPermitido(res);
    if (!docker.ACCIONES.has(action)) {
        return res.status(400).json({
            error: 'Acción no válida'
        });
    }
    return crearAccion(action)(req, res);
}

function getAlerts(req, res) {
    const { name } = req.params;
    if (!managed.resolve(name)) return servicioNoPermitido(res);
    return res.json({
        service: name,
        alerts: alertas.listar(name)
    });
}

module.exports = {
    start: crearAccion('start'),
    stop: crearAccion('stop'),
    restart: crearAccion('restart'),
    status: crearAccion('status'),
    logs: crearAccion('logs'),
    accionGenerica,
    getAlerts
};
