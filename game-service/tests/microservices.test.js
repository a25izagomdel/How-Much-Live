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

async function crearSala(nom, numRondas = 1, idCategoria = 8) {
  const res = await http('POST', `${API}/api/rooms`, {
    nom,
    id_categoria: idCategoria,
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

  // Espera només missatges futurs. Cal per a les proves de desconnexió:
  // waitFor() pot retornar un ROOM_STATE antic amb el mateix count.
  waitForNext(type, predicate = () => true, timeout = 8000) {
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

  // Tanca de cop, sense handshake: per a desconnexions simultànies.
  terminate() {
    if (this.ws) this.ws.terminate();
  }
}

async function joinRoom(client, sala, nom, idParticipant = null, token = null) {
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
    assert.equal(typeof sala.token, 'string');
    assert.ok(sala.token.length > 0);
    assert.equal(sala.partida.rondes.length, 2);
    const ids = sala.partida.rondes.map((ronda) => ronda.id_pregunta);
    assert.equal(new Set(ids).size, ids.length, 'no debe repetir preguntas');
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
        id_participant: sala2.id_participant,
        token: sala2.token
      });
      await cliente.waitFor('ERROR', (m) => m.payload.code === 'PARTICIPANT_MISMATCH');
    } finally {
      cliente.close();
    }
  });

  await test('DELETE participant amb respostes → 200 i cascade', async () => {
    const sala = await crearSala('del-answers', 1);
    const host = new Client('del-host');
    const player = new Client('del-player');

    try {
      await host.connect();
      await player.connect();

      await joinRoom(host, sala, 'del-host', sala.id_participant, sala.token);
      const joinedPlayer = await joinRoom(player, sala, 'del-player');
      await host.waitForNext('ROOM_STATE', (m) => m.payload.count === 2);

      host.send({ type: 'ready', ready: true });
      player.send({ type: 'ready', ready: true });

      const inicio = await host.waitFor('ROUND_STARTED');
      const { minimo, maximo } = inicio.payload.question;
      const valor = Math.round((minimo + maximo) / 2);

      player.send({ type: 'SUBMIT_ANSWER', valor_estimat: valor });
      await player.waitFor('ANSWER_RECEIVED');

      // Tanquem el socket abans d'esborrar: l'escenari real de la UI.
      player.close();
      await host.waitForNext('ROOM_STATE', (m) => m.payload.count === 1);

      const id = joinedPlayer.payload.id_participant;

      const before = await http('GET', `${API}/api/respostes?id_participant=${id}`);
      assert.equal(before.status, 200);
      assert.equal(before.body.length, 1, 'la resposta hauria d existir abans de l esborrat');

      const del = await http('DELETE', `${API}/api/participants/${id}`);
      assert.equal(del.status, 200, `DELETE participant: HTTP ${del.status}`);

      const after = await http('GET', `${API}/api/respostes?id_participant=${id}`);
      assert.equal(after.status, 200);
      assert.equal(after.body.length, 0, 'les respostes no s han esborrat en cascada');

      const gone = await http('GET', `${API}/api/participants/${id}`);
      assert.equal(gone.status, 404);
    } finally {
      host.close();
      player.close();
    }
  });

  await test('carrera: desconnexió mentre es desa la resposta', async () => {
    for (let i = 0; i < 5; i++) {
      const sala = await crearSala(`race-${i}`, 1);
      const host = new Client(`race-host-${i}`);
      const player = new Client(`race-player-${i}`);
      let back = null;

      try {
        await host.connect();
        await player.connect();

        await joinRoom(host, sala, `race-host-${i}`, sala.id_participant, sala.token);
        const joinedPlayer = await joinRoom(player, sala, `race-player-${i}`);
        await host.waitForNext('ROOM_STATE', (m) => m.payload.count === 2);

        host.send({ type: 'ready', ready: true });
        player.send({ type: 'ready', ready: true });

        const inicio = await host.waitFor('ROUND_STARTED');
        const { minimo, maximo } = inicio.payload.question;
        const valor = Math.round((minimo + maximo) / 2);

        // Respon i tanca de seguida: el close pot arribar mentre el
        // servidor encara espera l'INSERT de la resposta.
        player.send({ type: 'SUBMIT_ANSWER', valor_estimat: valor });
        player.close();

        await sleep(400);
        assert.equal(
          host.count('ROUND_RESULTS'),
          0,
          `iteració ${i}: la ronda s ha tancat abans que respongués el host`
        );

        // La resposta ha de quedar a la BD encara que el socket tanqui.
        let persistida = [];
        for (let intent = 0; intent < 20; intent++) {
          const res = await http(
            'GET',
            `${API}/api/respostes?id_participant=${joinedPlayer.payload.id_participant}`
          );
          assert.equal(res.status, 200);
          persistida = res.body;
          if (persistida.length > 0) break;
          await sleep(100);
        }
        assert.equal(
          persistida.length,
          1,
          `iteració ${i}: la resposta no s ha desat després de la desconnexió`
        );

        // Reconnecta amb token: recupera la resposta i la ronda tanca
        // quan respon el host, una sola vegada.
        back = new Client(`race-back-${i}`);
        await back.connect();
        const rejoined = await joinRoom(
          back,
          sala,
          `race-player-${i}`,
          joinedPlayer.payload.id_participant,
          joinedPlayer.payload.token
        );
        assert.equal(rejoined.payload.role, 'player');
        assert.equal(typeof rejoined.payload.punts, 'number');

        host.send({ type: 'SUBMIT_ANSWER', valor_estimat: valor });
        const resultados = await host.waitForNext('ROUND_RESULTS');
        assert.equal(resultados.payload.results.length, 2, `iteració ${i}: resultats incomplets`);
        assert.equal(host.count('ROUND_RESULTS'), 1, `iteració ${i}: ronda tancada més d un cop`);
      } finally {
        host.close();
        player.close();
        if (back) back.close();
      }
    }
  });

  await test('NEW_GAME: el no-host conserva credencials i pot fer F5', async () => {
    const salaA = await crearSala('ng-old', 1);
    const salaB = await crearSala('ng-new', 1);

    const hostA = new Client('ng-host');
    const playerA = new Client('ng-player');
    let hostB = null;
    let playerB = null;
    let playerF5 = null;
    let hostF5 = null;

    try {
      await hostA.connect();
      await playerA.connect();

      await joinRoom(hostA, salaA, 'ng-host', salaA.id_participant, salaA.token);
      await joinRoom(playerA, salaA, 'ng-player');
      await hostA.waitForNext('ROOM_STATE', (m) => m.payload.count === 2);

      hostA.send({ type: 'NEW_GAME', codi_partida: salaB.codi_partida });

      const ngHost = await hostA.waitForNext('NEW_GAME');
      const ngPlayer = await playerA.waitForNext('NEW_GAME');

      assert.equal(ngHost.payload.codi_partida, salaB.codi_partida);
      assert.equal(ngHost.payload.id_participant_host, salaB.id_participant);
      assert.equal(ngHost.payload.token, salaB.token);

      // El no-host no ha de veure mai el token del host.
      assert.equal(ngPlayer.payload.id_participant_host, null);
      assert.equal(ngPlayer.payload.token, null);

      // El host es reconnecta a la sala nova amb id + token.
      hostA.close();
      hostB = new Client('ng-host-b');
      await hostB.connect();
      const joinedHostB = await joinRoom(
        hostB,
        salaB,
        'ng-host',
        ngHost.payload.id_participant_host,
        ngHost.payload.token
      );
      assert.equal(joinedHostB.payload.role, 'host');
      assert.equal(joinedHostB.payload.codi_partida, salaB.codi_partida);

      // El no-host entra a la sala nova i rep el SEU token.
      playerA.close();
      playerB = new Client('ng-player-b');
      await playerB.connect();
      const joinedPlayerB = await joinRoom(playerB, salaB, 'ng-player');
      assert.equal(joinedPlayerB.payload.role, 'player');
      assert.equal(typeof joinedPlayerB.payload.token, 'string');
      assert.ok(joinedPlayerB.payload.token.length > 0);
      assert.notEqual(joinedPlayerB.payload.token, ngHost.payload.token);

      // F5 del no-host: id + token propi.
      const idB = joinedPlayerB.payload.id_participant;
      const tokenB = joinedPlayerB.payload.token;
      playerB.close();
      playerF5 = new Client('ng-player-f5');
      await playerF5.connect();
      const joinedF5 = await joinRoom(playerF5, salaB, 'ng-player', idB, tokenB);
      assert.equal(joinedF5.payload.id_participant, idB);
      assert.equal(joinedF5.payload.role, 'player');
      assert.equal(joinedF5.payload.codi_partida, salaB.codi_partida);

      // F5 del host: recupera la mateixa sessió. Com que el no-host ha
      // quedat connectat, el rol s'ha transferit i torna com a player:
      // l'antic host no ha de recuperar el rol automàticament.
      hostB.close();
      const stTransfer = await playerF5.waitForNext(
        'ROOM_STATE',
        (m) => m.payload.count === 1
      );
      assert.equal(stTransfer.payload.jugadors[0].role, 'host');

      hostF5 = new Client('ng-host-f5');
      await hostF5.connect();
      const joinedHostF5 = await joinRoom(
        hostF5,
        salaB,
        'ng-host',
        joinedHostB.payload.id_participant,
        joinedHostB.payload.token
      );
      assert.equal(joinedHostF5.payload.id_participant, joinedHostB.payload.id_participant);
      assert.equal(joinedHostF5.payload.codi_partida, salaB.codi_partida);
      assert.equal(joinedHostF5.payload.role, 'player');
    } finally {
      hostA.close();
      playerA.close();
      if (hostB) hostB.close();
      if (playerB) playerB.close();
      if (playerF5) playerF5.close();
      if (hostF5) hostF5.close();
    }
  });

  await test('POST /api/rooms amb més rondes que preguntes → 400', async () => {
    const categories = await http('GET', `${API}/api/categoria`);
    assert.equal(categories.status, 200);

    const escassa = categories.body.find(
      (categoria) =>
        categoria.id_categoria !== 8 &&
        categoria.num_preguntes > 0 &&
        categoria.num_preguntes < 5
    );
    assert.ok(escassa, 'cal una categoria amb menys de 5 preguntes');

    const res = await http('POST', `${API}/api/rooms`, {
      nom: 'too-many-rounds',
      id_categoria: escassa.id_categoria,
      num_rondas: escassa.num_preguntes + 1,
      num_participants: 5
    });
    assert.equal(res.status, 400);
    assert.ok(res.body.error, 'ha de retornar un missatge clar');
    assert.match(res.body.error, /preguntes disponibles/i);

    const general = await http('POST', `${API}/api/rooms`, {
      nom: 'too-many-general',
      id_categoria: 8,
      num_rondas: 999,
      num_participants: 5
    });
    assert.equal(general.status, 400);
  });

  await test('tots abandonen durant el temporitzador → res pendent', async () => {
    const sala = await crearSala('timer-exit', 2);
    const host = new Client('timer-host');
    const player = new Client('timer-player');

    try {
      await host.connect();
      await player.connect();

      await joinRoom(host, sala, 'timer-host', sala.id_participant, sala.token);
      await joinRoom(player, sala, 'timer-player');
      await host.waitForNext('ROOM_STATE', (m) => m.payload.count === 2);

      host.send({ type: 'ready', ready: true });
      player.send({ type: 'ready', ready: true });

      const inicio = await host.waitFor('ROUND_STARTED');
      const { minimo, maximo } = inicio.payload.question;
      const valor = Math.round((minimo + maximo) / 2);

      host.send({ type: 'SUBMIT_ANSWER', valor_estimat: valor });
      player.send({ type: 'SUBMIT_ANSWER', valor_estimat: valor });

      await host.waitForNext('ROUND_RESULTS');

      // Queden 8 s de temporitzador: tots dos marxen dins la finestra.
      host.close();
      player.close();

      await sleep(9000);

      const room = await http('GET', `${API}/api/rooms/${sala.codi_partida}`);
      assert.equal(room.status, 404, 'la sala no s hauria d executar després de buidar-se');

      const partida = await http('GET', `${API}/api/partidas/${sala.partida.id_partida}`);
      assert.equal(partida.status, 200);
      assert.equal(partida.body.estat, 'acabada');

      const rondes = await http('GET', `${API}/api/rondes?codi_partida=${sala.codi_partida}`);
      assert.equal(rondes.status, 200);
      assert.ok(
        rondes.body.every((ronda) => ronda.estat !== 'oberta'),
        'no hi ha d haver cap ronda oberta després del temporitzador'
      );

      const health = await http('GET', `${API}/api/health`);
      assert.equal(health.status, 200);
      assert.ok(Number.isInteger(health.body.rooms));

      // El servei segueix operatiu: es pot crear una sala nova.
      const nova = await crearSala('timer-after', 1);
      assert.equal(nova.codi_partida.length, 4);
    } finally {
      host.close();
      player.close();
    }
  });

  await test('transferència de host amb 3 jugadors', async () => {
    // Cadena seqüencial: host → jugador → jugador, i el host original
    // torna com a player.
    for (let i = 0; i < 3; i++) {
      const sala = await crearSala(`host3-${i}`, 1);
      const c1 = new Client(`host3-${i}-a`);
      const c2 = new Client(`host3-${i}-b`);
      const c3 = new Client(`host3-${i}-c`);
      let back = null;

      try {
        await c1.connect();
        await c2.connect();
        await c3.connect();

        const j1 = await joinRoom(c1, sala, `host3-${i}-a`, sala.id_participant, sala.token);
        const j2 = await joinRoom(c2, sala, `host3-${i}-b`);
        const j3 = await joinRoom(c3, sala, `host3-${i}-c`);
        await c1.waitForNext('ROOM_STATE', (m) => m.payload.count === 3);

        const perPlayer = new Map([
          [j1.payload.playerId, c1],
          [j2.payload.playerId, c2],
          [j3.payload.playerId, c3]
        ]);

        // Marxa el host original.
        c1.close();
        const st2 = await c2.waitForNext('ROOM_STATE', (m) => m.payload.count === 2);
        const hosts2 = st2.payload.jugadors.filter((j) => j.role === 'host');
        assert.equal(hosts2.length, 1, `iteració ${i}: ha d haver exactament un host`);
        assert.notEqual(hosts2[0].playerId, j1.payload.playerId);

        const nouHostClient = perPlayer.get(hosts2[0].playerId);
        const resta = nouHostClient === c2 ? c3 : c2;
        assert.ok(nouHostClient && resta);

        // Marxa el host nou: l últim ha d heredar el rol.
        nouHostClient.close();
        const st1 = await resta.waitForNext('ROOM_STATE', (m) => m.payload.count === 1);
        assert.equal(st1.payload.jugadors[0].role, 'host');

        // El host original torna: entra com a player.
        back = new Client(`host3-${i}-back`);
        await back.connect();
        const rejoined = await joinRoom(
          back,
          sala,
          `host3-${i}-a`,
          j1.payload.id_participant,
          j1.payload.token
        );
        assert.equal(rejoined.payload.role, 'player');

        const st2b = await resta.waitForNext('ROOM_STATE', (m) => m.payload.count === 2);
        const jo = st2b.payload.jugadors.find((j) => j.playerId === rejoined.payload.playerId);
        assert.equal(jo.role, 'player');
        assert.equal(st2b.payload.jugadors.filter((j) => j.role === 'host').length, 1);
      } finally {
        c1.close();
        c2.close();
        c3.close();
        if (back) back.close();
      }
    }

    // Desconnexions simultànies: host + un jugador alhora.
    for (let i = 0; i < 3; i++) {
      const sala = await crearSala(`host3-sim-${i}`, 1);
      const c1 = new Client(`host3-sim-${i}-a`);
      const c2 = new Client(`host3-sim-${i}-b`);
      const c3 = new Client(`host3-sim-${i}-c`);

      try {
        await c1.connect();
        await c2.connect();
        await c3.connect();

        await joinRoom(c1, sala, `host3-sim-${i}-a`, sala.id_participant, sala.token);
        const j2 = await joinRoom(c2, sala, `host3-sim-${i}-b`);
        const j3 = await joinRoom(c3, sala, `host3-sim-${i}-c`);
        await c1.waitForNext('ROOM_STATE', (m) => m.payload.count === 3);

        c1.terminate();
        c2.terminate();

        const st = await c3.waitForNext('ROOM_STATE', (m) => m.payload.count === 1);
        assert.equal(st.payload.jugadors.length, 1);
        assert.equal(st.payload.jugadors[0].playerId, j3.payload.playerId);
        assert.equal(st.payload.jugadors[0].role, 'host');
        assert.notEqual(j2.payload.playerId, j3.payload.playerId);
      } finally {
        c1.terminate();
        c2.terminate();
        c3.terminate();
      }
    }

    // Transferència a mig partida: el nou host passa el filtre de rol,
    // i l antic host no el recupera en tornar.
    const sala = await crearSala('host3-mid', 1);
    const host = new Client('host3-mid-host');
    const player = new Client('host3-mid-player');
    let back = null;

    try {
      await host.connect();
      await player.connect();

      await joinRoom(host, sala, 'host3-mid-host', sala.id_participant, sala.token);
      await joinRoom(player, sala, 'host3-mid-player');
      await host.waitForNext('ROOM_STATE', (m) => m.payload.count === 2);

      host.send({ type: 'ready', ready: true });
      player.send({ type: 'ready', ready: true });
      await host.waitFor('ROUND_STARTED');

      host.close();
      const st = await player.waitForNext('ROOM_STATE', (m) => m.payload.count === 1);
      assert.equal(st.payload.jugadors[0].role, 'host');

      // Si fos player rebria NOT_HOST; com que és host, xoca amb l estat.
      player.send({ type: 'START_ROUND' });
      const errorHost = await player.waitForNext(
        'ERROR',
        (m) => m.payload.code === 'GAME_INIT' || m.payload.code === 'NOT_HOST'
      );
      assert.equal(errorHost.payload.code, 'GAME_INIT');

      back = new Client('host3-mid-back');
      await back.connect();
      const rejoined = await joinRoom(
        back,
        sala,
        'host3-mid-host',
        sala.id_participant,
        sala.token
      );
      assert.equal(rejoined.payload.role, 'player');

      back.send({ type: 'START_ROUND' });
      await back.waitForNext('ERROR', (m) => m.payload.code === 'NOT_HOST');
    } finally {
      host.close();
      player.close();
      if (back) back.close();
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
