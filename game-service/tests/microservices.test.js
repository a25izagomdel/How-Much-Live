const assert = require('node:assert/strict');
const WebSocket = require('ws');

const API = process.env.API_BASE_TEST || 'http://localhost:8080';
const MANAGER = 'http://127.0.0.1:4000';
const MANAGER_VIA_NGINX = process.env.MANAGER_VIA_NGINX || 'http://localhost:8080/manager';
const WS_URL = process.env.WS_URL_TEST || 'ws://localhost:8080/ws';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const results = [];

async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error: error.message });
    console.log(`FAIL  ${name} → ${error.message}`);
  }
}

async function http(method, url, body) {
  const options = { method, headers: {} };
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

async function crearSala(nom, numRondas = 1) {
  const res = await http('POST', `${API}/api/rooms`, {
    nom,
    id_categoria: 8,
    num_rondas: numRondas,
    num_participants: 5
  });
  assert.equal(res.status, 201, `crear sala: HTTP ${res.status}`);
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

async function joinRoom(client, sala, nom, idParticipant) {
  client.send({
    type: 'JOIN_ROOM',
    codi_partida: sala.codi_partida,
    nom,
    id_participant: idParticipant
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
    const res = await http('POST', `${MANAGER}/services/register`, { url: 'http://x' });
    assert.equal(res.status, 400);
    assert.ok(res.body.error);
  });

  await test('POST register con name inválido → 400', async () => {
    const res = await http('POST', `${MANAGER}/services/register`, {
      name: 'MAL Nombre',
      url: 'http://game-service:3000'
    });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /Nombre inválido/);
  });

  await test('POST register con url inválida → 400', async () => {
    const res = await http('POST', `${MANAGER}/services/register`, {
      name: 'test-url',
      url: 'ftp://game-service'
    });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /URL inválida/);
  });

  await test('POST register válido, idempotente y DELETE', async () => {
    const nombre = `test-temp-${Date.now().toString(36)}`;

    const primero = await http('POST', `${MANAGER}/services/register`, {
      name: nombre,
      url: 'http://game-service:3000',
      health: '/health'
    });
    assert.equal(primero.status, 201);
    assert.equal(primero.body.service.status, 'online');

    await sleep(200);
    const segundo = await http('POST', `${MANAGER}/services/register`, {
      name: nombre,
      url: 'http://game-service:3000',
      health: '/health'
    });
    assert.equal(segundo.status, 201);
    assert.equal(
      segundo.body.service.registeredAt,
      primero.body.service.registeredAt,
      'registeredAt no debería cambiar'
    );
    assert.notEqual(segundo.body.service.lastSeen, primero.body.service.lastSeen);

    const consulta = await http('GET', `${MANAGER}/services/${nombre}`);
    assert.equal(consulta.status, 200);

    const borrado = await http('DELETE', `${MANAGER}/services/${nombre}`);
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
    });
    assert.equal(registro.status, 201);

    await http('GET', `${MANAGER}/services/game`);
    await sleep(16000);

    const res = await http('GET', `${MANAGER}/services/${nombre}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'offline');

    await http('DELETE', `${MANAGER}/services/${nombre}`);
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

      const joinedHost = await joinRoom(host, sala, 'ws-host', sala.id_participant);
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

      const resultadosHost = await host.waitFor('ROUND_RESULTS');
      const resultadosPlayer = await player.waitFor('ROUND_RESULTS');
      assert.equal(resultadosHost.payload.results.length, 2);
      assert.equal(resultadosHost.payload.id_ronda, resultadosPlayer.payload.id_ronda);
      assert.ok('resposta_correcta' in resultadosHost.payload);
      assert.equal(resultadosHost.payload.classificacio.length, 2);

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

      await joinRoom(clientA, salaA, 'iso-a-host', salaA.id_participant);
      await joinRoom(clientB, salaB, 'iso-b-host', salaB.id_participant);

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

      await joinRoom(host, sala, 'disc-host', sala.id_participant);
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
      await joinRoom(cliente, sala, 'ws-errors', sala.id_participant);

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

  console.log('\n=== RESULTADOS ===\n');
  const ok = results.filter((r) => r.ok).length;
  const fail = results.length - ok;
  console.log(`Total: ${results.length} | OK: ${ok} | FAIL: ${fail}`);

  if (fail > 0) {
    console.log('\nFallos:');
    for (const r of results.filter((item) => !item.ok)) {
      console.log(`- ${r.name}: ${r.error}`);
    }
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('ERROR FATAL:', error);
  process.exit(1);
});
