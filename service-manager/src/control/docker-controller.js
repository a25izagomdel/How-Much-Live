const { spawn } = require('node:child_process');
const { StringDecoder } = require('node:string_decoder');

const managed = require('./managed-services');

const ACCIONES = new Set(['start', 'stop', 'restart', 'status', 'logs']);

// Una operación por servicio: las mutaciones se serializan y el resto recibe 409.
const ocupados = new Set();

class ControlError extends Error {
    constructor(status, code, message) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

function enteroPositivo(valor, defecto, maximo) {
    const numero = Number(valor);
    if (!Number.isFinite(numero) || numero <= 0) return defecto;
    return Math.min(maximo, Math.floor(numero));
}

function timeoutMs() {
    return enteroPositivo(process.env.DOCKER_COMMAND_TIMEOUT_MS, 5000, 60000);
}

function tailLines(valorSolicitado) {
    if (valorSolicitado !== undefined && valorSolicitado !== null && valorSolicitado !== '') {
        return enteroPositivo(valorSolicitado, 30, 1000);
    }
    return enteroPositivo(process.env.LOG_TAIL_LINES, 30, 1000);
}

function maxLogBytes() {
    return enteroPositivo(process.env.MAX_LOG_BYTES, 65536, 1048576);
}

function argsPara(accion, container, opciones = {}) {
    switch (accion) {
        case 'start': return ['start', container];
        case 'stop': return ['stop', container];
        case 'restart': return ['restart', container];
        case 'status': return ['inspect', '-f', '{{.State.Status}}', container];
        case 'logs': return ['logs', '--tail', String(tailLines(opciones.tail)), container];
        default: throw new ControlError(400, 'INVALID_ACTION', 'Acción no válida');
    }
}

// Los logs de un contenedor pueden contener secretos de terceros: se recortan
// asignaciones típicas antes de devolverlos por HTTP.
function sanarSalida(texto) {
    return texto
        .replace(/((?:x-manager-password|password|passwd|token|secret)\s*[:=]\s*)(\S+)/gi, '$1[REDACTED]')
        .replace(/(--(?:token|password|secret)\s+)(\S+)/gi, '$1[REDACTED]');
}

function ejecutarComando(service, action, entrada, opciones) {
    const args = argsPara(action, entrada.container, opciones);
    const maximo = maxLogBytes();
    const decoder = new StringDecoder('utf8');

    return new Promise((resolve) => {
        // El cliente nunca controla el binario ni los argumentos del daemon.
        const child = spawn('docker', args, { shell: false, windowsHide: true });

        let texto = '';
        let bytes = 0;
        let truncado = false;
        let finalizado = false;
        let tiempoAgotado = false;

        const temporizador = setTimeout(() => {
            tiempoAgotado = true;
            child.kill('SIGKILL');
        }, timeoutMs());
        temporizador.unref?.();

        function finalizar(codi, error) {
            if (finalizado) return;
            finalizado = true;
            clearTimeout(temporizador);
            texto += decoder.end();
            const salida = sanarSalida(texto.trim());

            if (tiempoAgotado) {
                return resolve({
                    service,
                    action,
                    code: null,
                    status: 'timeout',
                    output: salida,
                    error: 'Tiempo de espera agotado'
                });
            }
            if (error) {
                return resolve({
                    service,
                    action,
                    code: null,
                    status: 'error',
                    output: salida,
                    error: 'Docker no disponible'
                });
            }
            if (codi !== 0) {
                return resolve({
                    service,
                    action,
                    code: codi,
                    status: 'error',
                    output: salida,
                    error: 'El comando Docker devolvió un error'
                });
            }

            const comun = {
                service,
                action,
                code: codi,
                error: null
            };
            if (action === 'status') {
                return resolve({ ...comun, status: salida.split(/\r?\n/)[0] || 'unknown', output: salida });
            }
            if (action === 'logs') {
                const lineas = salida ? salida.split(/\r?\n/) : [];
                return resolve({
                    ...comun,
                    status: 'ok',
                    output: salida,
                    lines: lineas,
                    truncated: truncado || lineas.length > tailLines(opciones.tail)
                });
            }
            return resolve({ ...comun, status: 'ok', output: salida });
        }

        child.stdout.on('data', (chunk) => {
            const anteriores = bytes;
            bytes += chunk.length;
            const parte = decoder.write(chunk);
            if (bytes > maximo) {
                truncado = true;
                const permitido = Math.max(0, maximo - anteriores);
                texto += parte.slice(0, permitido);
            } else {
                texto += parte;
            }
        });
        child.stderr.on('data', (chunk) => {
            // Se acota también stderr para no crear memoria ilimitada.
            const anteriores = bytes;
            bytes += chunk.length;
            const parte = decoder.write(chunk);
            if (bytes <= maximo) texto += parte;
            else {
                truncado = true;
                texto += parte.slice(0, Math.max(0, maximo - anteriores));
            }
        });
        child.on('error', () => finalizar(null, new Error('spawn')));
        child.on('close', (codi) => finalizar(codi, null));
    });
}

async function ejecutar(service, action, opciones = {}) {
    if (!ACCIONES.has(action)) {
        throw new ControlError(400, 'INVALID_ACTION', 'Acción no válida');
    }

    const entrada = managed.resolve(service);
    if (!entrada) {
        throw new ControlError(404, 'SERVICE_NOT_ALLOWED', 'Servicio no permitido');
    }
    if (ocupados.has(service)) {
        throw new ControlError(409, 'IN_PROGRESS', 'Hay una operación en curso para este servicio');
    }

    ocupados.add(service);
    try {
        return await ejecutarComando(service, action, entrada, opciones);
    } finally {
        ocupados.delete(service);
    }
}

function estadoHttp(resultado) {
    if (resultado.error === 'Tiempo de espera agotado') return 504;
    if (resultado.error) return 502;
    return 200;
}

module.exports = {
    ACCIONES,
    ControlError,
    ejecutar,
    estadoHttp
};
