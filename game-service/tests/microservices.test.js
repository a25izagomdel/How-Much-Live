const assert = require('node:assert/strict');
const WebSocket = require('ws');

const API = process.env.API_BASE_TEST || 'http://localhost:8080';
const MANAGER = process.env.MANAGER_TEST_URL || 'http://127.0.0.1:4000';
const MANAGER_VIA_NGINX = process.env.MANAGER_VIA_NGINX || 'http://localhost:8080/manager';
// El gestor puede exigir x-manager-password (M9). En CI se arranca sin password
// y las variables quedan sin definir, así que el comportamiento no cambia.
const MANAGER_TEST_HEADERS = process.env.MANAGER_TEST_PASSWORD
  ? { 'x-manager-password': process.env.MANAGER_TEST_PASSWORD }
  : {};
const WS_URL = process.env.WS_URL_TEST || 'ws://localhost:8080/ws';
const { verificarOrigen } = require('../src/websockets');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const verificar = (origin, host) => new Promise((resolve) => {
  verificarOrigen(
    { origin, req: { headers: { host } } },
    (ok, status) => resolve({ ok, status })
  );
});

const results = [];

// Si crear la sala falla, els tests que en depenen no aporten informació nova:
// el primer s.registra com a FAIL i la resta com a SKIP amb la mateixa causa.
class SalaNoDisponible extends Error {}
let causaSalaNoDisponible = null;

async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}`);
  } catch (error) {
    if (error instanceof SalaNoDisponible) {
      results.push({ name, ok: false, skipped: true, error: error.message });
      console.log(`SKIP  ${name} → ${error.message}`);
    } else {
      results.push({ name, ok: false, error: error.message });
      console.log(`FAIL  ${name} → ${error.message}`);
    }
  }
}

async function http(method, url, body, extraHeaders = {}) {
  const options = { method, headers: { ...extraHeaders } };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  const response = await fetch(url, options);
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, headers: response.headers, body: json, text };
}

// Campos aditivos de los contadores: deadline absoluto, duración y hora del
// servidor. Se comprueba su coherencia sin esperar a que venza el plazo.
function assertTimer(payload, deadlineKey, duradaKey) {
  assert.equal(typeof payload[deadlineKey], 'number', `${deadlineKey} debe ser numérico`);
  assert.ok(payload[deadlineKey] > 0, `${deadlineKey} debe ser un epoch-ms`);
  assert.equal(typeof payload[duradaKey], 'number', `${duradaKey} debe ser numérico`);
  assert.ok(payload[duradaKey] > 0, `${duradaKey} debe ser positiva`);
  assert.equal(typeof payload.ara_servidor_ms, 'number', 'ara_servidor_ms debe ser numérico');
  assert.ok(
    payload[deadlineKey] - payload.ara_servidor_ms <= payload[duradaKey] + 1000,
    'el deadline no debe superar la duración configurada'
  );
}

// El servidor lee estas variables al arrancar. La suite se ejecuta con las
// mismas variables para poder comprobar el valor exacto de cada modo.
function expectedTimeout(envName, fallback) {
  const value = Number(process.env[envName]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

async function crearSala(nom, numRondas = 1, extra = {}) {
  if (causaSalaNoDisponible) {
    throw new SalaNoDisponible(causaSalaNoDisponible);
  }

  const res = await http('POST', `${API}/api/rooms`, {
    nom,
    id_categoria: 8,
    num_rondas: numRondas,
    num_participants: 5,
    ...extra
  });

  try {
    assert.equal(res.status, 201, `crear sala: HTTP ${res.status}`);
  } catch (error) {
    causaSalaNoDisponible = error.message;
    throw error;
  }
  return res.body;
}

class Client {
  constructor(name) {
    this.name = name;
    this.messages = [];
    this.waiters = [];
    this.ws = null;
  }

  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(WS_URL);

      this.ws.on('open', resolve);
      this.ws.on('error', reject);
      this.ws.on('message', (data) => {
        const message = JSON.parse(data.toString());
        this.messages.push(message);

        this.waiters = this.waiters.filter((waiter) => {
          if (waiter.match(message)) {
            clearTimeout(waiter.timer);
            waiter.resolve(message);
            return false;
          }
          return true;
        });
      });
    });
  }

  send(payload) {
    this.ws.send(JSON.stringify(payload));
  }

  waitFor(type, predicate = () => true, timeout = 8000) {
    const existing = this.messages.find(
      (message) => message.type === type && predicate(message)
    );
    if (existing) return Promise.resolve(existing);

    return new Promise((resolve, reject) => {
      const waiter = {
        match: (message) => message.type === type && predicate(message),
        resolve,
        timer: null
      };

      waiter.timer = setTimeout(() => {
        this.waiters = this.waiters.filter((item) => item !== waiter);
        reject(new Error(`timeout esperando "${type}" en ${this.name}`));
      }, timeout);

      this.waiters.push(waiter);
    });
  }

  count(type) {
    return this.messages.filter((message) => message.type === type).length;
  }

  close() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.close();
  }
}

async function joinRoom(client, sala, nom, idParticipant, token) {
  client.send({
    type: 'JOIN_ROOM',
    codi_partida: sala.codi_partida,
    nom,
    id_participant: idParticipant,
    token
  });
  return client.waitFor('joined');
}

async function main() {
  console.log('\n=== GESTOR DE MICROSERVICIOS ===\n');

  await test('GET /health → 200', async () => {
    const res = await http('GET', `${MANAGER}/health`);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.service, 'service-manager');
  });

  await test('GET /services incluye game online', async () => {
    const res = await http('GET', `${MANAGER}/services`);
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body));
    const game = res.body.find((service) => service.name === 'game');
    assert.ok(game, 'game no está registrado');
    assert.equal(game.status, 'online');
    assert.ok(game.lastSeen);
  });

  await test('GET /services/game devuelve campos completos', async () => {
    const res = await http('GET', `${MANAGER}/services/game`);
    assert.equal(res.status, 200);
    for (const field of ['name', 'url', 'health', 'status', 'registeredAt', 'lastSeen', 'lastCheck']) {
      assert.ok(field in res.body, `falta ${field}`);
    }
  });

  await test('GET /manager/services/game vía nginx', async () => {
    const res = await http('GET', `${MANAGER_VIA_NGINX}/services/game`);
    assert.equal(res.status, 200);
    assert.equal(res.body.name, 'game');
  });

  await test('GET /services/inexistente → 404 JSON', async () => {
    const res = await http('GET', `${MANAGER}/services/inexistente`);
    assert.equal(res.status, 404);
    assert.ok(res.body.error);
  });

  await test('GET ruta desconocida → 404 JSON', async () => {
    const res = await http('GET', `${MANAGER}/ruta-que-no-existe`);
    assert.equal(res.status, 404);
    assert.ok(res.body.error);
    assert.match(res.headers.get('content-type') || '', /json/);
  });

  await test('POST register sin name → 400', async () => {
    const res = await http('POST', `${MANAGER}/services/register`, { url: 'http://x' }, MANAGER_TEST_HEADERS);
    assert.equal(res.status, 400);
    assert.ok(res.body.error);
  });

  await test('POST register con name inválido → 400', async () => {
    const res = await http('POST', `${MANAGER}/services/register`, {
      name: 'MAL Nombre',
      url: 'http://game-service:3000'
    }, MANAGER_TEST_HEADERS);
    assert.equal(res.status, 400);
    assert.match(res.body.error, /Nombre inválido/);
  });

  await test('POST register con url inválida → 400', async () => {
    const res = await http('POST', `${MANAGER}/services/register`, {
      name: 'test-url',
      url: 'ftp://game-service'
    }, MANAGER_TEST_HEADERS);
    assert.equal(res.status, 400);
    assert.match(res.body.error, /URL inválida/);
  });

  await test('POST register válido, idempotente y DELETE', async () => {
    const nombre = `test-temp-${Date.now().toString(36)}`;

    const primero = await http('POST', `${MANAGER}/services/register`, {
      name: nombre,
      url: 'http://game-service:3000',
      health: '/health'
    }, MANAGER_TEST_HEADERS);
    assert.equal(primero.status, 201);
    assert.equal(primero.body.service.status, 'online');

    await sleep(200);
    const segundo = await http('POST', `${MANAGER}/services/register`, {
      name: nombre,
      url: 'http://game-service:3000',
      health: '/health'
    }, MANAGER_TEST_HEADERS);
    assert.equal(segundo.status, 201);
    assert.equal(
      segundo.body.service.registeredAt,
      primero.body.service.registeredAt,
      'registeredAt no debería cambiar'
    );
    assert.notEqual(segundo.body.service.lastSeen, primero.body.service.lastSeen);

    const consulta = await http('GET', `${MANAGER}/services/${nombre}`);
    assert.equal(consulta.status, 200);

    const borrado = await http('DELETE', `${MANAGER}/services/${nombre}`, undefined, MANAGER_TEST_HEADERS);
    assert.equal(borrado.status, 200);

    const despues = await http('GET', `${MANAGER}/services/${nombre}`);
    assert.equal(despues.status, 404);
  });

  await test('health checker: servicio inalcanzable → offline', async () => {
    const nombre = `test-caido-${Date.now().toString(36)}`;
    const registro = await http('POST', `${MANAGER}/services/register`, {
      name: nombre,
      url: 'http://127.0.0.1:9',
      health: '/health'
    }, MANAGER_TEST_HEADERS);
    assert.equal(registro.status, 201);

    await http('GET', `${MANAGER}/services/game`);
    await sleep(16000);

    const res = await http('GET', `${MANAGER}/services/${nombre}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'offline');

    await http('DELETE', `${MANAGER}/services/${nombre}`, undefined, MANAGER_TEST_HEADERS);
  });

  await test('heartbeat: lastSeen de game se actualiza', async () => {
    const antes = (await http('GET', `${MANAGER}/services/game`)).body.lastSeen;
    await sleep(16000);
    const despues = (await http('GET', `${MANAGER}/services/game`)).body.lastSeen;
    assert.ok(
      new Date(despues) > new Date(antes),
      `lastSeen no avanzó: ${antes} → ${despues}`
    );
  });

  console.log('\n=== GAME-SERVICE: API HTTP ===\n');

  await test('GET /api/health → 200', async () => {
    const res = await http('GET', `${API}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(typeof res.body.rooms, 'number');
    assert.equal(typeof res.body.adminConfigured, 'boolean');
    // El valor depèn de l'entorn del contenidor del servidor, no del procés
    // de test: només en podem comprovar el tipus de manera independent.

    const db = await http('GET', `${API}/api/health/db`);
    assert.equal(db.status, 200);
    assert.equal(db.body.ok, true);
  });

  await test('GET /api/preguntes → array sin respuesta', async () => {
    const res = await http('GET', `${API}/api/preguntes`);
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body));
    assert.ok(res.body.length > 0);
    assert.ok(!('answer' in res.body[0]), 'la respuesta no debe exponerse');
  });

  await test('GET /api/categoria → incluye categoría 8', async () => {
    const res = await http('GET', `${API}/api/categoria`);
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body));
    assert.ok(res.body.some((categoria) => categoria.id_categoria === 8));
  });

  await test('POST /api/rooms sin nom → 400', async () => {
    const res = await http('POST', `${API}/api/rooms`, {
      id_categoria: 8,
      num_rondas: 1,
      num_participants: 5
    });
    assert.equal(res.status, 400);
    assert.ok(res.body.errors);
  });

  await test('POST /api/rooms válido → 201 con rondas', async () => {
    const sala = await crearSala('api-test', 2);
    assert.equal(sala.codi_partida.length, 4);
    assert.ok(Number.isInteger(sala.id_participant));
    assert.equal(sala.partida.rondes.length, 2);
  });

  await test('POST /api/rooms no repite preguntas en una partida', async () => {
    const categorias = await http('GET', `${API}/api/categoria`);
    const general = categorias.body.find((c) => c.id_categoria === 8);
    const rondes = Math.min(5, general.num_preguntas);

    const res = await http('POST', `${API}/api/rooms`, {
      nom: 'api-dedupe',
      id_categoria: 8,
      num_rondas: rondes,
      num_participants: 5
    });

    assert.equal(res.status, 201);
    const ids = res.body.partida.rondes.map((ronda) => ronda.id_pregunta);
    assert.equal(ids.length, rondes);
    assert.equal(new Set(ids).size, rondes, 'les preguntes no es poden repetir');
  });

  await test('POST /api/rooms sin preguntas suficientes → 400', async () => {
    const categorias = await http('GET', `${API}/api/categoria`);
    const general = categorias.body.find((c) => c.id_categoria === 8);

    const res = await http('POST', `${API}/api/rooms`, {
      nom: 'api-too-many',
      id_categoria: 8,
      num_rondas: general.num_preguntas + 1,
      num_participants: 5
    });

    assert.equal(res.status, 400);
    assert.ok(res.body.error);
  });

  await test('GET /api/rooms/:id existe y desconocida → 404', async () => {
    const sala = await crearSala('api-room-get', 1);

    const existe = await http('GET', `${API}/api/rooms/${sala.codi_partida}`);
    assert.equal(existe.status, 200);
    assert.equal(existe.body.codi_partida, sala.codi_partida);

    const noExiste = await http('GET', `${API}/api/rooms/ZZZZ`);
    assert.equal(noExiste.status, 404);
  });

  console.log('\n=== GAME-SERVICE: WEBSOCKET ===\n');

  await test('partida completa: ready, ronda, errores, votos, resultados y fin', async () => {
    const sala = await crearSala('ws-host', 1);

    const host = new Client('host');
    const player = new Client('player');

    try {
      await host.connect();
      await player.connect();

      const joinedHost = await joinRoom(host, sala, 'ws-host', sala.id_participant, sala.token);
      assert.equal(joinedHost.payload.role, 'host');
      assert.equal(joinedHost.payload.codi_partida, sala.codi_partida);

      const joinedPlayer = await joinRoom(player, sala, 'ws-player');
      assert.equal(joinedPlayer.payload.role, 'player');

      const estado = await host.waitFor('ROOM_STATE', (m) => m.payload.count === 2);
      assert.equal(estado.payload.jugadors.length, 2);

      // Un jugador no puede iniciar la partida
      player.send({ type: 'START_ROUND' });
      const noHost = await player.waitFor('ERROR', (m) => m.payload.code === 'NOT_HOST');
      assert.ok(noHost);

      // ready en ambos → arranque automático
      host.send({ type: 'ready', ready: true });
      player.send({ type: 'ready', ready: true });

      const inicioHost = await host.waitFor('ROUND_STARTED');
      const inicioPlayer = await player.waitFor('ROUND_STARTED');
      assert.equal(inicioHost.payload.nombre_ronda, 1);
      assert.equal(inicioHost.payload.question.id_pregunta, inicioPlayer.payload.question.id_pregunta);
      assert.ok(inicioHost.payload.question.enunciat);
      assertTimer(inicioHost.payload, 'deadline_vot', 'durada_vot_ms');
      assertTimer(inicioPlayer.payload, 'deadline_vot', 'durada_vot_ms');

      const { minimo, maximo } = inicioHost.payload.question;

      // valor no numérico
      host.send({ type: 'SUBMIT_ANSWER', valor_estimat: 'abc' });
      await host.waitFor('ERROR', (m) => m.payload.code === 'TYPE_NUM');

      // fuera de rango
      host.send({ type: 'SUBMIT_ANSWER', valor_estimat: minimo - 1 });
      await host.waitFor('ERROR', (m) => m.payload.code === 'MIN_MAX');

      // respuesta válida
      const valorHost = Math.round((minimo + maximo) / 2);
      host.send({ type: 'SUBMIT_ANSWER', valor_estimat: valorHost });
      await host.waitFor('ANSWER_RECEIVED', (m) => m.payload.accepted === true);

      // voto duplicado
      host.send({ type: 'SUBMIT_ANSWER', valor_estimat: valorHost + 1 });
      await host.waitFor('ERROR', (m) => m.payload.code === 'ALREADY_ANSWERED');

      // responde el segundo jugador → cierre de ronda
      const valorPlayer = Math.min(maximo, Math.max(minimo, valorHost + 1));
      player.send({ type: 'SUBMIT_ANSWER', valor_estimat: valorPlayer });
      await player.waitFor('ANSWER_RECEIVED');

      const progreso = await host.waitFor(
        'VOTE_PROGRESS',
        (m) => m.payload.answered === 2 && m.payload.total === 2
      );
      assert.ok(progreso);
      assertTimer(progreso.payload, 'deadline_vot', 'durada_vot_ms');

      const resultadosHost = await host.waitFor('ROUND_RESULTS');
      const resultadosPlayer = await player.waitFor('ROUND_RESULTS');
      assert.equal(resultadosHost.payload.results.length, 2);
      assert.equal(resultadosHost.payload.id_ronda, resultadosPlayer.payload.id_ronda);
      assert.ok('resposta_correcta' in resultadosHost.payload);
      assert.ok(
        resultadosHost.payload.results.every(
          (r) => r.distancia === null || typeof r.distancia === 'number'
        )
      );
      assert.deepEqual(
        resultadosHost.payload.results.map((r) => r.distancia),
        resultadosPlayer.payload.results.map((r) => r.distancia)
      );
      assert.equal(resultadosHost.payload.classificacio.length, 2);
      assertTimer(resultadosHost.payload, 'deadline_resultats', 'durada_resultats_ms');

      // con num_rondas = 1, tras 8 s llega GAME_FINISH
      const finHost = await host.waitFor('GAME_FINISH', () => true, 12000);
      const finPlayer = await player.waitFor('GAME_FINISH', () => true, 12000);
      assert.equal(finHost.payload.classificacio.length, 2);
      assert.equal(finPlayer.payload.classificacio.length, 2);
    } finally {
      host.close();
      player.close();
    }
  });

  await test('aislamiento entre salas: ROUND_STARTED no se filtra', async () => {
    const salaA = await crearSala('iso-a', 1);
    const salaB = await crearSala('iso-b', 1);

    const clientA = new Client('iso-a-host');
    const clientB = new Client('iso-b-host');

    try {
      await clientA.connect();
      await clientB.connect();

      await joinRoom(clientA, salaA, 'iso-a-host', salaA.id_participant, salaA.token);
      await joinRoom(clientB, salaB, 'iso-b-host', salaB.id_participant, salaB.token);

      clientA.send({ type: 'START_ROUND' });
      await clientA.waitFor('ROUND_STARTED');

      await sleep(1000);
      assert.equal(clientB.count('ROUND_STARTED'), 0, 'la sala B recibió un ROUND_STARTED ajeno');
    } finally {
      clientA.close();
      clientB.close();
    }
  });

  await test('desconexión: el resto recibe ROOM_STATE actualizado', async () => {
    const sala = await crearSala('disconnect', 1);

    const host = new Client('disc-host');
    const player = new Client('disc-player');

    try {
      await host.connect();
      await player.connect();

      await joinRoom(host, sala, 'disc-host', sala.id_participant, sala.token);
      await joinRoom(player, sala, 'disc-player');

      await host.waitFor('ROOM_STATE', (m) => m.payload.count === 2);

      player.close();

      const estado = await host.waitFor('ROOM_STATE', (m) => m.payload.count === 1);
      assert.equal(estado.payload.jugadors.length, 1);
    } finally {
      host.close();
      player.close();
    }
  });

  await test('errores WS: sala inexistente y tipo inválido', async () => {
    const cliente = new Client('errores');

    try {
      await cliente.connect();

      cliente.send({ type: 'JOIN_ROOM', codi_partida: 'ZZZZ', nom: 'x' });
      await cliente.waitFor('ERROR', (m) => m.payload.code === 'ROOM_NOT_FOUND');

      const sala = await crearSala('ws-errors', 1);
      await joinRoom(cliente, sala, 'ws-errors', sala.id_participant, sala.token);

      cliente.send({ type: 'TIPO_INVALIDO' });
      await cliente.waitFor('ERROR', (m) => m.payload.code === 'MESSAGE_TYPE_ERROR');
    } finally {
      cliente.close();
    }
  });

  await test('join con participante de otra sala → PARTNER_MISMATCH', async () => {
    const sala1 = await crearSala('mismatch-1', 1);
    const sala2 = await crearSala('mismatch-2', 1);

    const cliente = new Client('mismatch');

    try {
      await cliente.connect();
      cliente.send({
        type: 'JOIN_ROOM',
        codi_partida: sala1.codi_partida,
        nom: 'intruso',
        id_participant: sala2.id_participant
      });
      await cliente.waitFor('ERROR', (m) => m.payload.code === 'PARTICIPANT_MISMATCH');
    } finally {
      cliente.close();
    }
  });

  await test('POST /api/rooms devuelve token de reconexión', async () => {
    const sala = await crearSala('token-room', 1);

    assert.equal(typeof sala.token, 'string');
    assert.ok(sala.token.length >= 32, 'el token debe ser un UUID');
  });

  await test('GET /api/participants no expone rejoin_token', async () => {
    const sala = await crearSala('token-hidden', 1);

    const lista = await http(
      'GET',
      `${API}/api/participants?codi_partida=${sala.codi_partida}`
    );
    assert.equal(lista.status, 200);
    assert.ok(Array.isArray(lista.body) && lista.body.length > 0);
    assert.equal(lista.body[0].rejoin_token, undefined);
    assert.equal(lista.body[0].token, undefined);

    const detalle = await http(
      'GET',
      `${API}/api/participants/${sala.id_participant}`
    );
    assert.equal(detalle.status, 200);
    assert.equal(detalle.body.rejoin_token, undefined);
    assert.equal(detalle.body.token, undefined);
  });

  await test('WS: reconexión exige token válido', async () => {
    const sala = await crearSala('token-required', 1);
    const cliente = new Client('token-required');

    try {
      await cliente.connect();

      cliente.send({
        type: 'JOIN_ROOM',
        codi_partida: sala.codi_partida,
        nom: 'token-required',
        id_participant: sala.id_participant
      });
      await cliente.waitFor('ERROR', (m) => m.payload.code === 'TOKEN_REQUIRED');

      cliente.send({
        type: 'JOIN_ROOM',
        codi_partida: sala.codi_partida,
        nom: 'token-required',
        id_participant: sala.id_participant,
        token: 'token-invalido'
      });
      await cliente.waitFor('ERROR', (m) => m.payload.code === 'INVALID_TOKEN');

      const joined = await joinRoom(
        cliente,
        sala,
        'token-required',
        sala.id_participant,
        sala.token
      );

      assert.equal(joined.payload.role, 'host');
      assert.equal(joined.payload.token, sala.token);
    } finally {
      cliente.close();
    }
  });

  await test('WS: nombre repetido sin token → NAME_IN_USE', async () => {
    const sala = await crearSala('name-use', 1);
    const host = new Client('name-use-host');
    const intruso = new Client('name-use-intruso');

    try {
      await host.connect();
      await intruso.connect();

      await joinRoom(host, sala, 'name-use', sala.id_participant, sala.token);

      intruso.send({
        type: 'JOIN_ROOM',
        codi_partida: sala.codi_partida,
        nom: 'name-use'
      });
      await intruso.waitFor('ERROR', (m) => m.payload.code === 'NAME_IN_USE');
    } finally {
      host.close();
      intruso.close();
    }
  });

  await test('WS: reconexión a mitad de ronda recupera pregunta y respuesta', async () => {
    const sala = await crearSala('rejoin-round', 2);
    const host = new Client('rejoin-host');
    let player = new Client('rejoin-player');

    try {
      await host.connect();
      await player.connect();

      await joinRoom(host, sala, 'rejoin-host', sala.id_participant, sala.token);
      const joinedPlayer = await joinRoom(player, sala, 'rejoin-player');

      const idPlayer = joinedPlayer.payload.id_participant;
      const tokenPlayer = joinedPlayer.payload.token;

      host.send({ type: 'ready', ready: true });
      player.send({ type: 'ready', ready: true });

      const inicio = await host.waitFor('ROUND_STARTED');
      const { minimo, maximo } = inicio.payload.question;
      const valor = Math.round((minimo + maximo) / 2);

      player.send({ type: 'SUBMIT_ANSWER', valor_estimat: valor });
      await player.waitFor('ANSWER_RECEIVED');

      player.close();
      await sleep(300);

      player = new Client('rejoin-player-2');
      await player.connect();

      const rejoin = await joinRoom(
        player,
        sala,
        'rejoin-player',
        idPlayer,
        tokenPlayer
      );

      assert.equal(rejoin.payload.estat, 'en curs');
      assert.ok(rejoin.payload.pregunta, 'debe recibir la pregunta abierta');
      assert.equal(
        rejoin.payload.pregunta.id_pregunta,
        inicio.payload.question.id_pregunta
      );
      assert.equal(rejoin.payload.jaHaRespost, true);
      assert.equal(rejoin.payload.ronda, 1);
      assert.equal(rejoin.payload.punts, 0);
      assertTimer(rejoin.payload, 'deadline_vot', 'durada_vot_ms');
      // El rejoin no debe reiniciar el plazo: se reanuda el deadline original.
      assert.equal(rejoin.payload.deadline_vot, inicio.payload.deadline_vot);

      // El host responde y la ronda se cierra con la respuesta recuperada.
      host.send({ type: 'SUBMIT_ANSWER', valor_estimat: minimo });
      const resultados = await host.waitFor('ROUND_RESULTS');
      assert.equal(resultados.payload.results.length, 2);
    } finally {
      host.close();
      player.close();
    }
  });

  await test('WS: reconexión durante los resultados reenvía el marcador', async () => {
    const sala = await crearSala('rejoin-results', 2);
    const host = new Client('res-host');
    const player = new Client('res-player');

    try {
      await host.connect();
      await player.connect();

      await joinRoom(host, sala, 'res-host', sala.id_participant, sala.token);
      const joinedPlayer = await joinRoom(player, sala, 'res-player');

      const idPlayer = joinedPlayer.payload.id_participant;
      const tokenPlayer = joinedPlayer.payload.token;

      host.send({ type: 'ready', ready: true });
      player.send({ type: 'ready', ready: true });

      const inicio = await host.waitFor('ROUND_STARTED');
      const { minimo, maximo } = inicio.payload.question;

      host.send({ type: 'SUBMIT_ANSWER', valor_estimat: minimo });
      player.send({ type: 'SUBMIT_ANSWER', valor_estimat: maximo });

      const resultados = await player.waitFor('ROUND_RESULTS');

      player.close();
      await sleep(300);

      const reconnect = new Client('res-player-2');
      try {
        await reconnect.connect();

        const rejoin = await joinRoom(
          reconnect,
          sala,
          'res-player',
          idPlayer,
          tokenPlayer
        );

        assert.equal(rejoin.payload.estat, 'en curs');
        assert.ok(rejoin.payload.resultats, 'debe recibir los resultados actuales');
        assert.equal(
          rejoin.payload.resultats.id_ronda,
          resultados.payload.id_ronda
        );
        assertTimer(rejoin.payload, 'deadline_resultats', 'durada_resultats_ms');
      } finally {
        reconnect.close();
      }
    } finally {
      host.close();
      player.close();
    }
  });

  await test('WS: sala vacía da margen para reconectar', async () => {
    const sala = await crearSala('grace-room', 1);
    const host = new Client('grace-host');

    try {
      await host.connect();
      await joinRoom(host, sala, 'grace-host', sala.id_participant, sala.token);
    } finally {
      host.close();
    }

    await sleep(400);

    const revivido = new Client('grace-revive');
    try {
      await revivido.connect();

      const joined = await joinRoom(
        revivido,
        sala,
        'grace-host',
        sala.id_participant,
        sala.token
      );

      assert.equal(joined.payload.role, 'host');
    } finally {
      revivido.close();
    }
  });

  await test('WS: F5 de l\'host no li arrabassa el rol durant la gràcia', async () => {
    const sala = await crearSala('host-f5', 1);
    const host = new Client('host-f5-original');
    const player = new Client('host-f5-player');

    try {
      await host.connect();
      await player.connect();

      await joinRoom(host, sala, 'host-f5-original', sala.id_participant, sala.token);
      const joinedPlayer = await joinRoom(player, sala, 'host-f5-player');
      const idPlayer = joinedPlayer.payload.id_participant;

      player.messages.length = 0;
      host.close();
      await sleep(300);

      const senseHost = await player.waitFor(
        'ROOM_STATE',
        (m) => m.payload.count === 1
      );
      assert.equal(senseHost.payload.jugadors[0].id_participant, idPlayer);
      assert.ok(
        !senseHost.payload.jugadors.some((j) => j.role === 'host'),
        'cap jugador ha de tenir el rol host fins que acabi la gràcia'
      );

      const host2 = new Client('host-f5-reconnect');
      try {
        await host2.connect();
        player.messages.length = 0;

        const rejoin = await joinRoom(
          host2,
          sala,
          'host-f5-original',
          sala.id_participant,
          sala.token
        );
        assert.equal(rejoin.payload.role, 'host');

        const ambHost = await player.waitFor(
          'ROOM_STATE',
          (m) => m.payload.jugadors.some((j) => j.role === 'host')
        );
        const hostActual = ambHost.payload.jugadors.find((j) => j.role === 'host');
        assert.equal(hostActual.id_participant, sala.id_participant);
      } finally {
        host2.close();
      }
    } finally {
      host.close();
      player.close();
    }
  });

  console.log('\n=== AMPLIACIÓN B01/B02/B04 ===\n');

  await test('POST /api/participants no devuelve token', async () => {
    const sala = await crearSala('rest-no-token', 1);

    const res = await http('POST', `${API}/api/participants`, {
      nom: 'jugador-rest',
      codi_partida: sala.codi_partida
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.token, undefined);
    assert.equal(res.body.rejoin_token, undefined);
    assert.equal(res.body.nom, 'jugador-rest');
  });

  await test('POST /api/participants con partida iniciada → 409', async () => {
    const sala = await crearSala('rest-started', 1);
    const host = new Client('rest-started-host');

    try {
      await host.connect();
      await joinRoom(host, sala, 'rest-started-host', sala.id_participant, sala.token);
      host.send({ type: 'START_ROUND' });
      await host.waitFor('ROUND_STARTED');

      const res = await http('POST', `${API}/api/participants`, {
        nom: 'tardio',
        codi_partida: sala.codi_partida
      });
      assert.equal(res.status, 409);
    } finally {
      host.close();
    }
  });

  await test('PATCH/DELETE de participante exigen x-rejoin-token', async () => {
    const salaA = await crearSala('token-protect-a', 1);
    const salaB = await crearSala('token-protect-b', 1);
    const url = `${API}/api/participants/${salaA.id_participant}`;

    const patchSin = await http('PATCH', url, { nom: 'cambio' });
    assert.equal(patchSin.status, 403);

    const deleteSin = await http('DELETE', url);
    assert.equal(deleteSin.status, 403);

    const patchAjeno = await http('PATCH', url, { nom: 'cambio' }, {
      'x-rejoin-token': salaB.token
    });
    assert.equal(patchAjeno.status, 404);

    const deleteAjeno = await http('DELETE', url, undefined, {
      'x-rejoin-token': salaB.token
    });
    assert.equal(deleteAjeno.status, 404);
  });

  await test('CLOSE_ROUND: solo el host puede cerrar y emite ROUND_RESULTS', async () => {
    const sala = await crearSala('close-round', 2);
    const host = new Client('close-host');
    const player = new Client('close-player');

    try {
      await host.connect();
      await player.connect();

      await joinRoom(host, sala, 'close-host', sala.id_participant, sala.token);
      await joinRoom(player, sala, 'close-player');

      player.send({ type: 'START_ROUND' });
      await player.waitFor('ERROR', (m) => m.payload.code === 'NOT_HOST');

      player.send({ type: 'CLOSE_ROUND' });
      await player.waitFor('ERROR', (m) => m.payload.code === 'NOT_HOST');

      host.send({ type: 'START_ROUND' });
      await host.waitFor('ROUND_STARTED');
      await player.waitFor('ROUND_STARTED');

      // Nadie responde: es el propio host quien cierra la ronda manualmente.
      host.send({ type: 'CLOSE_ROUND' });

      const resultadosHost = await host.waitFor('ROUND_RESULTS');
      const resultadosPlayer = await player.waitFor('ROUND_RESULTS');
      assert.equal(resultadosHost.payload.results.length, 2);
      assert.equal(resultadosHost.payload.id_ronda, resultadosPlayer.payload.id_ronda);
    } finally {
      host.close();
      player.close();
    }
  });

  await test('WS: ruta distinta i Origen no permès → rechazo', async () => {
    const hostServidor = new URL(WS_URL).host;
    const nodeEnvAnterior = process.env.NODE_ENV;
    const originsAnterior = process.env.WS_ALLOWED_ORIGINS;
    delete process.env.WS_ALLOWED_ORIGINS;

    try {
      // Clients natius i tests: sense Origin.
      assert.deepEqual(await verificar(undefined, hostServidor), { ok: true, status: undefined });
      // Vue: mateix hostname que la petició.
      assert.deepEqual(
        await verificar(`http://${hostServidor}`, hostServidor),
        { ok: true, status: undefined }
      );
      // Origen aliè sempre es rebutja.
      assert.deepEqual(
        await verificar('https://evil.example', hostServidor),
        { ok: false, status: 403 }
      );

      const loopback = [
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        'http://[::1]:5173'
      ];
      const hostProduccio = 'grup2howmuch.dam.inspedralbes.cat';

      process.env.NODE_ENV = 'development';
      for (const origin of loopback) {
        assert.deepEqual(await verificar(origin, hostProduccio), { ok: true, status: undefined });
      }

      process.env.NODE_ENV = 'production';
      for (const origin of loopback) {
        assert.deepEqual(await verificar(origin, hostProduccio), { ok: false, status: 403 });
      }

      // L'allowlist explícita continua podent obrir un origen en producció.
      process.env.WS_ALLOWED_ORIGINS = 'http://localhost:5173';
      assert.deepEqual(
        await verificar('http://localhost:5173', hostProduccio),
        { ok: true, status: undefined }
      );
    } finally {
      if (nodeEnvAnterior === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = nodeEnvAnterior;
      if (originsAnterior === undefined) delete process.env.WS_ALLOWED_ORIGINS;
      else process.env.WS_ALLOWED_ORIGINS = originsAnterior;
    }

    const base = WS_URL.replace(/\/ws\/?$/, '');

    await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${base}/ruta-inexistent`);
      let resuelto = false;
      let temporizador = null;

      const ok = () => {
        if (!resuelto) {
          resuelto = true;
          clearTimeout(temporizador);
          resolve();
        }
      };
      const fallo = (err) => {
        if (!resuelto) {
          resuelto = true;
          clearTimeout(temporizador);
          reject(err);
        }
      };

      ws.on('open', () => {
        ws.close();
        fallo(new Error('la conexión a otra ruta fue aceptada'));
      });
      ws.on('unexpected-response', (req, response) => {
        response.resume();
        ws.terminate();
        // Cualquier respuesta que no sea 101 (incluido el HTML de un proxy)
        // significa que el upgrade a WS fue rechazado.
        ok();
      });
      // Algunos proxies cierran el socket sin enviar respuesta HTTP.
      ws.on('error', () => ok());
      // El servidor de desarrollo de Vite deja la conexión abierta sin
      // responder en rutas desconocidas: sin 101 no hubo upgrade, así que
      // también cuenta como rechazo. Sin este límite la suite se cuelga.
      temporizador = setTimeout(() => {
        ws.terminate();
        ok();
      }, 3000);
    });
  });

  console.log('\n=== MODES DE JOC: CLÀSSIC I IMPOSTOR ===\n');

  await test('API: mode per defecte clàssic, impostor vàlid i valor invàlid', async () => {
    const classica = await crearSala('mode-default', 1);
    assert.equal(classica.mode, 'clasic');

    const consulta = await http('GET', `${API}/api/rooms/${classica.codi_partida}`);
    assert.equal(consulta.body.mode, 'clasic');

    const impostora = await crearSala('mode-impostor', 1, { mode: 'impostor' });
    assert.equal(impostora.mode, 'impostor');

    const contrarellotge = await crearSala('mode-contrarellotge', 1, { mode: 'contrarellotge' });
    assert.equal(contrarellotge.mode, 'contrarellotge');
    const consultaCrono = await http('GET', `${API}/api/rooms/${contrarellotge.codi_partida}`);
    assert.equal(consultaCrono.body.mode, 'contrarellotge');

    const invalida = await http('POST', `${API}/api/rooms`, {
      nom: 'mode-invalid',
      id_categoria: 8,
      num_rondas: 1,
      num_participants: 5,
      mode: '-mode-invalid-'
    });
    assert.equal(invalida.status, 400);
  });

  await test('WS: SET_MODE és només del host i només a la sala', async () => {
    const sala = await crearSala('mode-host', 1);
    const host = new Client('mode-host-host');
    const player = new Client('mode-host-player');

    try {
      await host.connect();
      await player.connect();

      const joinedHost = await joinRoom(host, sala, 'mode-host', sala.id_participant, sala.token);
      assert.equal(joinedHost.payload.mode, 'clasic');
      await joinRoom(player, sala, 'mode-host-player');

      player.send({ type: 'SET_MODE', mode: 'impostor' });
      const noHost = await player.waitFor('ERROR', (m) => m.payload.code === 'NOT_HOST');
      assert.ok(noHost);

      host.send({ type: 'SET_MODE', mode: 'no-existeix' });
      const invalid = await host.waitFor('ERROR', (m) => m.payload.code === 'MODE_INVALID');
      assert.ok(invalid);

      host.send({ type: 'SET_MODE', mode: 'contrarellotge' });
      const estatCronoHost = await host.waitFor('ROOM_STATE', (m) => m.payload.mode === 'contrarellotge');
      const estatCronoPlayer = await player.waitFor('ROOM_STATE', (m) => m.payload.mode === 'contrarellotge');
      assert.equal(estatCronoHost.payload.mode, 'contrarellotge');
      assert.equal(estatCronoPlayer.payload.mode, 'contrarellotge');

      host.send({ type: 'SET_MODE', mode: 'impostor' });
      const estadoHost = await host.waitFor('ROOM_STATE', (m) => m.payload.mode === 'impostor');
      const estadoPlayer = await player.waitFor('ROOM_STATE', (m) => m.payload.mode === 'impostor');
      assert.equal(estadoHost.payload.count, 2);
      assert.equal(estadoPlayer.payload.count, 2);

      // Un cop començada la partida, el mode queda bloquejat.
      host.send({ type: 'ready', ready: true });
      player.send({ type: 'ready', ready: true });
      await host.waitFor('ROUND_STARTED');
      await player.waitFor('ROUND_STARTED');

      host.send({ type: 'SET_MODE', mode: 'clasic' });
      const locked = await host.waitFor('ERROR', (m) => m.payload.code === 'MODE_LOCKED');
      assert.ok(locked);
    } finally {
      host.close();
      player.close();
    }
  });

  await test('WS: contrarellotge té durada pròpia i tanca la ronda sense respostes', async () => {
    const sala = await crearSala('mode-cronometre', 1, { mode: 'contrarellotge' });
    const host = new Client('mode-cronometre-host');
    let hostClasic = null;

    try {
      await host.connect();
      const joined = await joinRoom(host, sala, 'mode-cronometre-host', sala.id_participant, sala.token);
      assert.equal(joined.payload.mode, 'contrarellotge');

      host.send({ type: 'ready', ready: true });
      const ronda = await host.waitFor('ROUND_STARTED');
      assertTimer(ronda.payload, 'deadline_vot', 'durada_vot_ms');
      assert.equal(
        ronda.payload.durada_vot_ms,
        expectedTimeout('CONTRARELLOTGE_TIMEOUT_MS', 8_000),
        'la durada ha de ser la del mode contrarellotge'
      );
      assert.equal(ronda.payload.es_impostor, undefined, 'el cronòmetre no censura la pregunta');
      assert.ok(ronda.payload.question.enunciat);

      // El clàssic conserva el seu termini de 60 s (o el de VOTE_TIMEOUT_MS).
      const classica = await crearSala('mode-cronometre-clasic', 1);
      hostClasic = new Client('mode-cronometre-clasic-host');
      await hostClasic.connect();
      const joinedClasic = await joinRoom(
        hostClasic, classica, 'mode-cronometre-clasic-host', classica.id_participant, classica.token
      );
      assert.equal(joinedClasic.payload.mode, 'clasic');
      hostClasic.send({ type: 'ready', ready: true });
      const rondaClasica = await hostClasic.waitFor('ROUND_STARTED');
      assert.equal(
        rondaClasica.payload.durada_vot_ms,
        expectedTimeout('VOTE_TIMEOUT_MS', 60_000)
      );

      // Ningú respon: el servidor ha de tancar la ronda en vèncer el termini.
      const resultats = await host.waitFor(
        'ROUND_RESULTS', undefined, ronda.payload.durada_vot_ms + 6000
      );
      assert.equal(resultats.payload.nombre_ronda, 1);
      assert.ok(Array.isArray(resultats.payload.results));
      assert.equal(resultats.payload.es_impostor, undefined);
      assert.equal(host.count('ROUND_RESULTS'), 1, 'un sol tancament de la ronda');
    } finally {
      host.close();
      if (hostClasic) hostClasic.close();
    }
  });

  await test('WS: exactament un impostor, pregunta i resultats censurats', async () => {
    const sala = await crearSala('mode-ronda', 2, { mode: 'impostor' });
    const clients = [
      new Client('mode-ronda-host'),
      new Client('mode-ronda-p2'),
      new Client('mode-ronda-p3')
    ];

    try {
      for (const client of clients) await client.connect();

      const hostJoined = await joinRoom(
        clients[0], sala, 'mode-ronda-host', sala.id_participant, sala.token
      );
      assert.equal(hostJoined.payload.mode, 'impostor');
      await joinRoom(clients[1], sala, 'mode-ronda-p2');
      await joinRoom(clients[2], sala, 'mode-ronda-p3');

      await clients[0].waitFor('ROOM_STATE', (m) => m.payload.count === 3);
      for (const client of clients) client.send({ type: 'ready', ready: true });

      const rondes = [];
      for (const client of clients) rondes.push(await client.waitFor('ROUND_STARTED'));

      const impostors = rondes.filter((r) => r.payload.es_impostor === true);
      assert.equal(impostors.length, 1, 'ha de sortir exactament un impostor');
      const real = rondes.find((r) => !r.payload.es_impostor).payload.question;

      for (const ronda of rondes) {
        const question = ronda.payload.question;
        if (ronda.payload.es_impostor) {
          assert.equal(question.id_pregunta, null);
          assert.equal(question.enunciat, null);
          assert.equal(question.unitat, null);
          assert.equal(question.minimo, real.minimo);
          assert.equal(question.maximo, real.maximo);
        } else {
          assert.ok(question.id_pregunta);
          assert.ok(question.enunciat);
          assert.ok(question.unitat);
          assert.equal(ronda.payload.es_impostor, undefined);
        }
      }

      const indexImpostor = rondes.findIndex((r) => r.payload.es_impostor === true);
      const impostor = clients[indexImpostor];

      // Fa servir el mateix rang que la pregunta real i puntua igual.
      impostor.send({
        type: 'SUBMIT_ANSWER',
        valor_estimat: Math.round((real.minimo + real.maximo) / 2)
      });
      await impostor.waitFor('ANSWER_RECEIVED', (m) => m.payload.accepted === true);

      for (let i = 0; i < clients.length; i++) {
        if (i === indexImpostor) continue;
        const { minimo, maximo } = rondes[i].payload.question;
        clients[i].send({
          type: 'SUBMIT_ANSWER',
          valor_estimat: Math.round((minimo + maximo) / 2)
        });
        await clients[i].waitFor('ANSWER_RECEIVED', (m) => m.payload.accepted === true);
      }

      const resultatImpostor = await impostor.waitFor('ROUND_RESULTS');
      assert.equal(resultatImpostor.payload.es_impostor, true);
      assert.equal(resultatImpostor.payload.enunciat, null);
      assert.equal(resultatImpostor.payload.unitat, null);
      assert.equal(resultatImpostor.payload.resposta_correcta, null);
      assert.ok(resultatImpostor.payload.results.some((r) => r.valor_estimat !== null));
      assert.equal(resultatImpostor.payload.results.length, 3);

      for (let i = 0; i < clients.length; i++) {
        if (i === indexImpostor) continue;
        const resultat = await clients[i].waitFor('ROUND_RESULTS');
        assert.equal(resultat.payload.es_impostor, undefined);
        assert.ok(resultat.payload.enunciat);
        assert.equal(resultat.payload.unitat, rondes[i].payload.question.unitat);
        assert.ok('resposta_correcta' in resultat.payload);
      }
    } finally {
      for (const client of clients) client.close();
    }
  });

  await test('WS: el impostor conserva el seu paper en reconectar i NEW_GAME manté el mode', async () => {
    const sala = await crearSala('mode-rejoin', 2, { mode: 'impostor' });
    const host = new Client('mode-rejoin-host');
    const player = new Client('mode-rejoin-player');

    try {
      await host.connect();
      await player.connect();

      const joinedHost = await joinRoom(host, sala, 'mode-rejoin-host', sala.id_participant, sala.token);
      const joinedPlayer = await joinRoom(player, sala, 'mode-rejoin-player');
      for (const client of [host, player]) client.send({ type: 'ready', ready: true });

      const rondaHost = await host.waitFor('ROUND_STARTED');
      const rondaPlayer = await player.waitFor('ROUND_STARTED');
      const impostorClient = rondaHost.payload.es_impostor ? host : player;
      const impostorJoined = impostorClient === host ? joinedHost : joinedPlayer;
      const realSnapshot = (rondaHost.payload.es_impostor ? rondaPlayer : rondaHost).payload.question;

      assert.ok(rondaHost.payload.es_impostor || rondaPlayer.payload.es_impostor);

      impostorClient.close();
      await sleep(50);

      const reconnected = new Client('mode-rejoin-f5');
      await reconnected.connect();
      const snapshot = await joinRoom(
        reconnected,
        sala,
        impostorJoined.payload.nom,
        impostorJoined.payload.id_participant,
        impostorJoined.payload.token
      );

      assert.equal(snapshot.payload.mode, 'impostor');
      assert.equal(snapshot.payload.es_impostor, true);
      assert.equal(snapshot.payload.pregunta.enunciat, null);
      assert.equal(snapshot.payload.pregunta.unitat, null);
      assert.equal(snapshot.payload.pregunta.id_pregunta, null);
      assert.equal(snapshot.payload.pregunta.minimo, realSnapshot.minimo);
      assert.equal(snapshot.payload.pregunta.maximo, realSnapshot.maximo);

      // El host crea la partida nova amb el mateix mode i ho notifica per WS.
      // El impostor podia ser l'host, així que qui envia i qui rep ha de ser
      // el socket que continua obert després de la reconnexió.
      const hostActiu = impostorClient === host ? reconnected : host;
      const playerActiu = impostorClient === player ? reconnected : player;
      const nueva = await crearSala('mode-nueva', 2, { mode: 'impostor' });
      assert.equal(nueva.mode, 'impostor');

      hostActiu.send({ type: 'NEW_GAME', codi_partida: nueva.codi_partida });
      const aviso = await hostActiu.waitFor('NEW_GAME', (m) => m.payload.codi_partida === nueva.codi_partida);
      await playerActiu.waitFor('NEW_GAME', (m) => m.payload.codi_partida === nueva.codi_partida);
      assert.equal(aviso.payload.mode, 'impostor');

      const consultaNueva = await http('GET', `${API}/api/rooms/${nueva.codi_partida}`);
      assert.equal(consultaNueva.body.mode, 'impostor');
      reconnected.close();
    } finally {
      host.close();
      player.close();
    }
  });

  console.log('\n=== RESULTADOS ===\n');
  const ok = results.filter((r) => r.ok).length;
  const skipped = results.filter((r) => r.skipped).length;
  const fail = results.length - ok - skipped;
  console.log(`Total: ${results.length} | OK: ${ok} | FAIL: ${fail} | SKIP: ${skipped}`);

  if (fail > 0) {
    console.log('\nFallos:');
    for (const r of results.filter((item) => !item.ok && !item.skipped)) {
      console.log(`- ${r.name}: ${r.error}`);
    }
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('ERROR FATAL:', error);
  process.exit(1);
});
