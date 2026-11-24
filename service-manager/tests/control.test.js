'use strict';

const assert = require('node:assert/strict');
const { test, before, after, beforeEach, afterEach } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');

const managed = require('../src/control/managed-services');
const docker = require('../src/control/docker-controller');
const alertas = require('../src/control/alerts');
const registry = require('../src/registry/service.registry');

const ENV_KEYS = [
    'NODE_ENV',
    'MANAGER_PASSWORD',
    'MANAGED_SERVICES_JSON',
    'MANAGED_SERVICES_FILE',
    'DOCKER_COMMAND_TIMEOUT_MS',
    'MAX_LOG_BYTES',
    'LOG_TAIL_LINES',
    'ALLOW_PRIVATE_MANAGER_TARGETS',
    'FAKE_DOCKER_MODE',
    'SERVICE_MANAGER_URL',
    'SERVICE_MANAGER_PASSWORD',
    'SERVICE_NAME',
    'SERVICE_URL',
    'SERVICE_HEALTH'
];
const envInicial = Object.fromEntries(ENV_KEYS.map((clave) => [clave, process.env[clave]]));
const pathInicial = process.env.PATH;

let dirTemporal;
let ficheroArgs;
let servidor;
let baseUrl;

function crearApp() {
    const app = express();
    app.use(express.json());
    // Mismo orden que src/index.js.
    app.use('/services', require('../src/routes/control.routes'));
    app.use('/services', require('../src/routes/service.routes'));
    app.get('/health', (req, res) => res.json({ status: 'ok', service: 'service-manager' }));
    app.use((req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));
    return app;
}

async function peticion(metodo, ruta, { body, headers = {} } = {}) {
    const respuesta = await fetch(`${baseUrl}${ruta}`, {
        method: metodo,
        headers: {
            ...(body ? { 'Content-Type': 'application/json' } : {}),
            ...headers
        },
        body: body ? JSON.stringify(body) : undefined
    });
    const texto = await respuesta.text();
    let datos = texto;
    try {
        datos = JSON.parse(texto);
    } catch {
        // Se devuelve el texto tal cual si no es JSON.
    }
    return { status: respuesta.status, body: datos };
}

function auth(password = 'secreto-manager') {
    return { 'x-manager-password': password };
}

function nombreUnico(prefijo) {
    return `${prefijo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

before(async () => {
    dirTemporal = fs.mkdtempSync(path.join(os.tmpdir(), 'manager-control-'));
    ficheroArgs = path.join(dirTemporal, 'docker-args.log');
    const ejecutable = path.join(dirTemporal, 'docker');
    const script = [
        '#!/bin/sh',
        `printf '%s\\n' "$*" >> "${ficheroArgs}"`,
        'case "$FAKE_DOCKER_MODE" in',
        '  slow) sleep 1 ;;',
        "  logs-big) i=0; while [ $i -lt 100 ]; do printf 'linea-%s token=super-secreto\\n' \"$i\"; i=$((i+1)); done ;;",
        "  fail) echo 'fallo simulado del daemon' >&2; exit 7 ;;",
        "  *) printf 'container-id\\n' ;;",
        'esac',
        ''
    ].join('\n');
    fs.writeFileSync(ejecutable, script, { mode: 0o755 });
    process.env.PATH = `${dirTemporal}${path.delimiter}${pathInicial}`;
    process.env.FAKE_DOCKER_LOG = ficheroArgs;

    servidor = await new Promise((resuelto) => {
        const servidorLocal = crearApp().listen(0, '127.0.0.1', () => resuelto(servidorLocal));
    });
    baseUrl = `http://127.0.0.1:${servidor.address().port}`;
});

beforeEach(() => {
    for (const clave of ENV_KEYS) delete process.env[clave];
    process.env.NODE_ENV = 'development';
    process.env.FAKE_DOCKER_MODE = 'ok';
    if (fs.existsSync(ficheroArgs)) fs.writeFileSync(ficheroArgs, '');
});

afterEach(() => {
    for (const clave of ENV_KEYS) {
        if (envInicial[clave] === undefined) delete process.env[clave];
        else process.env[clave] = envInicial[clave];
    }
});

after(async () => {
    if (servidor) await new Promise((resuelto) => servidor.close(resuelto));
    process.env.PATH = pathInicial;
    delete process.env.FAKE_DOCKER_LOG;
    if (dirTemporal) fs.rmSync(dirTemporal, { recursive: true, force: true });
});

test('auth: sin password en production falla cerrado; /health y GET siguen públicos', async () => {
    process.env.NODE_ENV = 'production';
    process.env.MANAGER_PASSWORD = 'secreto-manager';
    const nombre = nombreUnico('test-publico');
    const registro = await peticion('POST', '/services/register', {
        body: { name: nombre, url: 'http://game-service:3000' },
        headers: auth()
    });
    assert.equal(registro.status, 201);

    delete process.env.MANAGER_PASSWORD;
    const gestion = await peticion('POST', '/services/game/start');
    assert.equal(gestion.status, 503);
    assert.match(gestion.body.error, /contraseña del gestor no configurada/);

    assert.equal((await peticion('GET', '/health')).status, 200);
    assert.equal((await peticion('GET', '/services')).status, 200);
    assert.equal((await peticion('GET', `/services/${nombre}`)).status, 200);

    process.env.MANAGER_PASSWORD = 'secreto-manager';
    assert.equal((await peticion('DELETE', `/services/${nombre}`, { headers: auth() })).status, 200);
});

test('auth: password correcta e incorrecta en registro, baja y control', async () => {
    process.env.NODE_ENV = 'production';
    process.env.MANAGER_PASSWORD = 'secreto-manager';
    const nombre = nombreUnico('test-auth');

    const sinCabecera = await peticion('POST', '/services/register', {
        body: { name: nombre, url: 'http://game-service:3000' }
    });
    assert.equal(sinCabecera.status, 401);

    const incorrecta = await peticion('POST', '/services/register', {
        body: { name: nombre, url: 'http://game-service:3000' },
        headers: auth('equivocada')
    });
    assert.equal(incorrecta.status, 401);

    const correcta = await peticion('POST', '/services/register', {
        body: { name: nombre, url: 'http://game-service:3000', health: '/health' },
        headers: auth()
    });
    assert.equal(correcta.status, 201);
    assert.equal(correcta.body.service.name, nombre);

    const control = await peticion('POST', '/services/game/start', { headers: auth() });
    assert.equal(control.status, 200);

    const baja = await peticion('DELETE', `/services/${nombre}`, { headers: auth() });
    assert.equal(baja.status, 200);
    assert.deepEqual(baja.body, { message: 'Servicio eliminado' });
});

test('allowlist: el cliente elige nombre, nunca contenedor ni host', async () => {
    assert.equal(managed.resolve('game').container, 'game_service');
    assert.equal(managed.resolve('frontend').container, 'vue_frontend');
    assert.equal(managed.resolve('xampp').container, 'xampp_container2');
    assert.equal(managed.resolve('manager').container, 'service_manager');
    assert.equal(managed.resolve('game').host, 'local');

    process.env.MANAGED_SERVICES_JSON = JSON.stringify({
        permitido: { container: 'contenedor_permitido' },
        remoto: { container: 'contenedor_remoto', host: 'ssh://servidor-remoto' }
    });
    assert.equal(managed.resolve('remoto'), null);
    assert.equal(managed.resolve('permitido').host, 'local');

    for (const ruta of ['/services/no-permitido/start', '/services/no-permitido/status', '/services/no-permitido/alerts']) {
        const metodo = ruta.endsWith('start') ? 'POST' : 'GET';
        const respuesta = await peticion(metodo, ruta, { headers: auth() });
        assert.equal(respuesta.status, 404, ruta);
    }
    assert.equal(fs.readFileSync(ficheroArgs, 'utf8'), '');
});

test('control: start, stop, restart, status, logs y alertas', async () => {
    process.env.MANAGER_PASSWORD = 'secreto-manager';

    for (const [metodo, ruta, accion] of [
        ['POST', '/services/game/start', 'start'],
        ['POST', '/services/game/stop', 'stop'],
        ['POST', '/services/game/restart', 'restart'],
        ['GET', '/services/game/status', 'status'],
        ['GET', '/services/game/logs', 'logs']
    ]) {
        const respuesta = await peticion(metodo, ruta, { headers: auth() });
        assert.equal(respuesta.status, 200, `${metodo} ${ruta}`);
        assert.equal(respuesta.body.service, 'game');
        assert.equal(respuesta.body.action, accion);
        assert.equal(respuesta.body.code, 0);
        assert.equal(respuesta.body.error, null);
        if (accion === 'status') assert.equal(respuesta.body.status, 'container-id');
        if (accion === 'logs') {
            assert.deepEqual(respuesta.body.lines, ['container-id']);
            assert.equal(respuesta.body.truncated, false);
        }
    }

    const args = fs.readFileSync(ficheroArgs, 'utf8');
    assert.match(args, /start game_service/);
    assert.match(args, /stop game_service/);
    assert.match(args, /restart game_service/);
    assert.match(args, /inspect -f \{\{\.State\.Status\}\} game_service/);
    assert.match(args, /logs --tail 30 game_service/);
    assert.doesNotMatch(args, /ssh:\/\//);

    const conTail = await peticion('GET', '/services/game/logs?tail=7', { headers: auth() });
    assert.equal(conTail.status, 200);
    const argsConTail = fs.readFileSync(ficheroArgs, 'utf8');
    assert.match(argsConTail, /logs --tail 7 game_service/);

    alertas.registrarTransicion('game', 'online', 'offline');
    const respuesta = await peticion('GET', '/services/game/alerts', { headers: auth() });
    assert.equal(respuesta.status, 200);
    assert.equal(respuesta.body.service, 'game');
    assert.ok(respuesta.body.alerts.some((alerta) => alerta.from === 'online' && alerta.to === 'offline'));

    const accionInvalida = await peticion('GET', '/services/game/destruir', { headers: auth() });
    assert.equal(accionInvalida.status, 400);
});

test('control: cola por servicio devuelve 409 si hay operación en curso', async () => {
    process.env.MANAGER_PASSWORD = 'secreto-manager';
    process.env.FAKE_DOCKER_MODE = 'slow';

    const respuestas = await Promise.all([
        peticion('POST', '/services/game/start', { headers: auth() }),
        peticion('POST', '/services/game/stop', { headers: auth() })
    ]);
    const estados = respuestas.map((respuesta) => respuesta.status).sort();
    assert.deepEqual(estados, [200, 409]);
    const rechazada = respuestas.find((respuesta) => respuesta.status === 409);
    assert.match(rechazada.body.error, /operación en curso/);

    await new Promise((resuelto) => setTimeout(resuelto, 1100));
    process.env.FAKE_DOCKER_MODE = 'ok';
    assert.equal((await peticion('POST', '/services/game/start', { headers: auth() })).status, 200);
});

test('control: timeout del comando Docker y liberación de la cola', async () => {
    process.env.MANAGER_PASSWORD = 'secreto-manager';
    process.env.DOCKER_COMMAND_TIMEOUT_MS = '120';
    process.env.FAKE_DOCKER_MODE = 'slow';

    const respuesta = await peticion('POST', '/services/game/restart', { headers: auth() });
    assert.equal(respuesta.status, 504);
    assert.equal(respuesta.body.error, 'Tiempo de espera agotado');

    await new Promise((resuelto) => setTimeout(resuelto, 1100));
    process.env.FAKE_DOCKER_MODE = 'ok';
    assert.equal((await peticion('GET', '/services/game/status', { headers: auth() })).status, 200);
});

test('control: logs truncados y secretos redactados', async () => {
    process.env.MANAGER_PASSWORD = 'secreto-manager';
    process.env.MAX_LOG_BYTES = '200';
    process.env.FAKE_DOCKER_MODE = 'logs-big';

    const respuesta = await peticion('GET', '/services/game/logs', { headers: auth() });
    assert.equal(respuesta.status, 200);
    assert.equal(respuesta.body.truncated, true);
    assert.ok(Buffer.byteLength(respuesta.body.output, 'utf8') <= 200);
    assert.doesNotMatch(respuesta.body.output, /super-secreto/);
    assert.match(respuesta.body.output, /\[REDACTED\]/);
});

test('registro: SSRF bloqueado en producción y override explícito', async () => {
    process.env.NODE_ENV = 'production';
    process.env.MANAGER_PASSWORD = 'secreto-manager';
    const nombre = nombreUnico('test-ssrf');

    const loopback = await peticion('POST', '/services/register', {
        body: { name: nombre, url: 'http://127.0.0.1:9' },
        headers: auth()
    });
    assert.equal(loopback.status, 400);
    assert.match(loopback.body.error, /URL inválida/);

    const protocolo = await peticion('POST', '/services/register', {
        body: { name: nombre, url: 'ftp://ejemplo.invalid' },
        headers: auth()
    });
    assert.equal(protocolo.status, 400);

    const ruta = await peticion('POST', '/services/register', {
        body: { name: nombre, url: 'http://game-service:3000', health: '/../secreto' },
        headers: auth()
    });
    assert.equal(ruta.status, 400);
    assert.match(ruta.body.error, /health inválida/);

    process.env.ALLOW_PRIVATE_MANAGER_TARGETS = 'true';
    const permitido = await peticion('POST', '/services/register', {
        body: { name: nombre, url: 'http://127.0.0.1:9' },
        headers: auth()
    });
    assert.equal(permitido.status, 201);
    assert.equal((await peticion('DELETE', `/services/${nombre}`, { headers: auth() })).status, 200);
});

test('registro: un setStatus tardío no resucita un servicio borrado ni una generación vieja', () => {
    const nombre = nombreUnico('test-generacion');
    registry.registerService({ name: nombre, url: 'http://ejemplo.invalid', health: '/health' });
    const primera = registry.getService(nombre).generation;

    registry.removeService(nombre);
    registry.setStatus(nombre, 'online', primera);
    assert.equal(registry.getService(nombre), undefined);

    registry.registerService({ name: nombre, url: 'http://ejemplo.invalid', health: '/health' });
    const segunda = registry.getService(nombre).generation;
    assert.notEqual(segunda, primera);

    registry.setStatus(nombre, 'offline', primera);
    assert.equal(registry.getService(nombre).status, 'online');

    registry.setStatus(nombre, 'offline', segunda);
    assert.equal(registry.getService(nombre).status, 'offline');
    registry.removeService(nombre);
});

test('game-service: register.js envía x-manager-password cuando está configurada', async () => {
    const fetchOriginal = global.fetch;
    const llamadas = [];
    global.fetch = async (url, init) => {
        llamadas.push({ url, init });
        return { ok: true, status: 200 };
    };

    try {
        process.env.SERVICE_MANAGER_URL = 'http://127.0.0.1:4000';
        process.env.SERVICE_MANAGER_PASSWORD = 'secreto-manager';
        process.env.SERVICE_NAME = nombreUnico('test-heartbeat');
        const ruta = require.resolve('../../game-service/src/register');
        delete require.cache[ruta];
        const registro = require(ruta);

        assert.equal(await registro.registerService(), true);
        await registro.deregisterService();

        assert.equal(llamadas.length, 2);
        assert.equal(llamadas[0].init.headers['x-manager-password'], 'secreto-manager');
        assert.equal(llamadas[1].init.headers['x-manager-password'], 'secreto-manager');
        assert.match(llamadas[0].url, /\/services\/register$/);
    } finally {
        global.fetch = fetchOriginal;
    }
});
