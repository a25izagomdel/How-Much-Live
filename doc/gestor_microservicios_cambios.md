# Gestor de microservicios: cambios aplicados

**Fecha:** 13 de noviembre de 2026  
**Rama de trabajo:** `feat_gestor-microservicios`  
**Alcance:** integración del `service-manager` como registro de servicios, manteniendo Nginx como único proxy inverso para HTTP y WebSocket.

---

## 1. Decisión de arquitectura

El enunciado pide dos piezas distintas:

- un **proxy inverso (Nginx)** para acceder a la API HTTP y al WebSocket;
- una **herramienta de microservicios** que gestione los servicios desplegados.

Por eso el `service-manager` **no enruta tráfico**. Solo registra servicios y publica su estado. El flujo queda así:

```text
Unity (cliente) ─┐
                 ├─► nginx :8080 ─┬─ /api/*     ─► game-service:3000
Electron/Vue ────┘                 ├─ /ws        ─► game-service:3000
                                   └─ /manager/* ─► service-manager:4000

Unity (app de administración) ── HTTP ──► 127.0.0.1:4000

game-service ── register + heartbeat ──► service-manager
service-manager ── health check ──────► game-service /health
```

### Por qué no se implementó el gestor como gateway

- Nginx ya cumple esa función y es lo que pide el enunciado.
- Un segundo proxy duplicaría responsabilidades.
- El gestor habría pasado a ser un punto único de fallo para el juego.
- El proxy de WebSocket a través de Express requiere manejo manual de `upgrade` y añade fragilidad.

---

## 2. Resumen de cambios por componente

| Componente | Antes | Ahora |
|---|---|---|
| `service-manager` | Registro en memoria sin estado real | Registro con `lastSeen`, `lastCheck`, `online/offline` |
| Registro del servicio | Solo al arrancar | Heartbeat cada 15 s + baja limpia |
| `game-service` | No se daba de baja | `SIGTERM`/`SIGINT` cierra WS y elimina su entrada |
| Nginx | Solo `/api` y `/ws` | También `/manager/` |
| Frontend | `ws://` fijo y rutas `/api` fijas | `API_BASE` y `WS_URL` centralizados |
| Dockerfiles | `npm start` | `node src/...` para recibir señales |
| Compose | Gestor solo interno | Gestor publicado en `127.0.0.1:4000` |

---

## 3. Cambios detallados

### 3.1. `service-manager`

#### `src/registry/service.registry.js`

Cada servicio guarda ahora:

```json
{
  "name": "game",
  "url": "http://game-service:3000",
  "health": "/health",
  "status": "online",
  "registeredAt": "2026-11-13T08:56:22.114Z",
  "lastSeen": "2026-11-13T08:57:22.114Z",
  "lastCheck": "2026-11-13T08:57:28.136Z"
}
```

- `registerService` es idempotente: refresca `lastSeen` sin perder `registeredAt`.
- `setStatus` actualiza `status` y `lastCheck`.
- Se exporta `setStatus` para el comprobador de salud.

#### `src/health/health-checker.js` (nuevo)

- Cada `HEALTH_INTERVAL_MS` (15 s por defecto) hace `GET {url}{health}`.
- Timeout por petición: `HEALTH_TIMEOUT_MS` (2 s por defecto).
- Marca `online` si responde 2xx; `offline` en cualquier otro caso.
- Evita solapar ciclos con un flag `ejecutando`.

#### `src/controllers/service.controller.js`

Validación añadida antes de registrar:

- `name`: `/^[a-z0-9][a-z0-9-]{0,31}$/`.
- `url`: debe parsear con `new URL` y usar `http:` o `https:`.

Respuestas:

| Caso | Código | Cuerpo |
|---|---|---|
| Datos correctos | 201 | `{ message, service }` |
| Falta nombre o URL | 400 | `{ error: "Nombre y URL obligatorios" }` |
| Nombre inválido | 400 | `{ error: "Nombre inválido..." }` |
| URL inválida | 400 | `{ error: "URL inválida..." }` |

#### `src/index.js`

- Arranca el health checker al escuchar.
- 404 en JSON para cualquier ruta desconocida.
- Manejador de errores que responde JSON.
- CORS opcional mediante `CORS_ORIGIN` (no se activa por defecto).
- Cierre limpio con `SIGTERM`/`SIGINT`.

#### `dockerfile`

```dockerfile
CMD ["node", "src/index.js"]
```

Con `npm start`, Docker envía la señal a `npm` y no siempre llega a Node. Con `node` directo, el apagado limpio funciona.

#### `.dockerignore` (nuevo)

Evita enviar `node_modules`, `.env` y `.git` al contexto de build.

---

### 3.2. `game-service`

#### `src/register.js`

Reescrito para soportar ciclo de vida completo:

- `registerService()`: `POST /services/register` con timeout.
- `startHeartbeat()`: registro inmediato + intervalo de `HEARTBEAT_MS`.
- `stopHeartbeat()`: cancela el intervalo.
- `deregisterService()`: `DELETE /services/{SERVICE_NAME}`.

Solo escribe en el log cuando cambia el estado (`online`, `error`, `disabled`), para no llenar la salida cada 15 s.

Variables:

| Variable | Por defecto | Función |
|---|---|---|
| `SERVICE_MANAGER_URL` | — | URL del gestor; si falta, el registro se desactiva |
| `SERVICE_NAME` | `game` | Nombre registrado |
| `SERVICE_URL` | `http://game-service:${PORT}` | URL interna anunciada |
| `SERVICE_HEALTH` | `/health` | Ruta de salud |
| `HEARTBEAT_MS` | `15000` | Intervalo de re-registro |
| `REGISTER_TIMEOUT_MS` | `3000` | Timeout del registro |

#### `src/server.js`

- Captura el `WebSocketServer` que devuelve `connect()`.
- Arranca el heartbeat tras `listen`.
- En `SIGTERM`/`SIGINT`:
  1. detiene el heartbeat;
  2. cierra los clientes WebSocket con código `1001`;
  3. elimina su entrada del gestor;
  4. cierra el servidor;
  5. fuerza salida a los 5 s si algo se bloquea.

#### `Dockerfile`

```dockerfile
CMD ["node", "src/server.js"]
```

---

### 3.3. Frontend

#### `src/config.js` (nuevo)

```js
export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')
export const WS_URL = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`
```

- `API_BASE` hace que `VITE_API_BASE_URL` (ya presente en `frontend/Dockerfile`) se use de verdad.
- `WS_URL` deriva `ws`/`wss` del protocolo de la página, por lo que funciona también con HTTPS.

#### `src/stores/game.js` y `src/views/HomeView.vue`

Sustituidas las rutas fijas:

- `fetch('/api/rooms')` → `fetch(`${API_BASE}/rooms`)`
- `fetch('/api/preguntes')` → `fetch(`${API_BASE}/preguntes`)`
- `fetch('/api/categoria')` → `fetch(`${API_BASE}/categoria`)`
- `new WebSocket(...)` → `new WebSocket(WS_URL)`

---

### 3.4. Nginx

`frontend/nginx.conf` incorpora:

```nginx
location /manager/ {
    proxy_pass http://service-manager:4000/;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

El `/` final de `proxy_pass` hace que `/manager/services` llegue al gestor como `/services`.

En `/ws` se añadieron:

- `X-Real-IP` y `X-Forwarded-For`;
- `proxy_send_timeout 3600s`;
- `proxy_buffering off`.

---

### 3.5. Docker Compose

`docker-compose.yml`:

- `service-manager`:
  - publica `127.0.0.1:4000:4000` para la app Unity de administración;
  - añade `HEALTH_INTERVAL_MS` y `HEALTH_TIMEOUT_MS`;
  - deja `CORS_ORIGIN` comentado.
- `game-service`:
  - añade `SERVICE_NAME`, `SERVICE_URL` y `HEARTBEAT_MS`;
  - añade `healthcheck` contra `/health`.
- `frontend`:
  - `depends_on` incluye `service-manager`.

`game-service` sigue sin publicar el puerto 3000: solo Nginx lo alcanza.

---

## 4. API del gestor

| Método | Ruta | Función |
|---|---|---|
| `POST` | `/services/register` | Registra o refresca un servicio |
| `GET` | `/services` | Lista todos los servicios con estado |
| `GET` | `/services/:name` | Consulta un servicio |
| `DELETE` | `/services/:name` | Elimina un servicio |
| `GET` | `/health` | Salud del propio gestor |

Ejemplo de registro:

```bash
curl -X POST http://127.0.0.1:4000/services/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"game","url":"http://game-service:3000","health":"/health"}'
```

Ejemplo de consulta:

```bash
curl http://127.0.0.1:4000/services/game
# o a través de Nginx, sin CORS:
curl http://localhost:8080/manager/services/game
```

---

## 5. Verificación realizada

| Prueba | Resultado |
|---|---|
| `node --check` de todos los módulos | Correcto |
| `npm run build` del frontend | Correcto |
| `docker compose build` | Correcto |
| `docker compose down` + `up -d` | Correcto |
| `game_service` y `service_manager` | `healthy` |
| `GET /health` y `GET /api/categoria` vía Nginx | 200 |
| `GET /services/game` | `online` con `lastSeen` |
| Crear sala vía `/api/rooms` | Correcto |
| WebSocket por `ws://localhost:8080/ws` | `joined` como host |
| `kill -9` del juego | Pasa a `offline` |
| Reinicio del juego | Vuelve a `online` |
| Reinicio del gestor | El heartbeat repuebla el registro en ~15 s |
| `stop` limpio del juego | Entrada eliminada del gestor |
| Suite de integración (23 pruebas) | 23/23 en dev (`:5173`) y en nginx (`:18080`) |

---

## 5.1. Pruebas de integración automatizadas

Las pruebas de integración viven en el propio repositorio:

```text
game-service/
├── tests/
│   └── microservices.test.js   # 23 pruebas de gestor + API + WebSocket
└── package.json                # script "test"
```

Se ejecutan con el stack levantado:

```bash
cd game-service
npm test
```

Por defecto apuntan al despliegue de producción (`http://localhost:8080`). Para probar otro entorno se sobreescriben con variables de entorno:

| Variable | Por defecto | Función |
|---|---|---|
| `API_BASE_TEST` | `http://localhost:8080` | Base de la API HTTP del juego |
| `MANAGER_VIA_NGINX` | `http://localhost:8080/manager` | Gestor a través del proxy |
| `WS_URL_TEST` | `ws://localhost:8080/ws` | Endpoint WebSocket |

El gestor se consulta además directamente en `http://127.0.0.1:4000` (puerto publicado).

Ejemplos:

```bash
# Stack de desarrollo (Vite en :5173)
cd game-service
API_BASE_TEST=http://localhost:5173 \
MANAGER_VIA_NGINX=http://localhost:5173/manager \
WS_URL_TEST=ws://localhost:5173/ws \
npm test

# Stack de producción (nginx en :8080)
npm test
```

### Cobertura

| Bloque | Nº | Qué comprueba |
|---|---|---|
| Gestor | 12 | `/health`; `/services` con `game` `online`; campos `url`, `health`, `status`, `registeredAt`, `lastSeen`, `lastCheck`; `/manager/...` vía proxy; 404 JSON; validación de `name`/`url`; registro idempotente + `DELETE`; health checker marca `offline` un servicio inalcanzable; el heartbeat avanza `lastSeen` |
| API HTTP | 6 | `/api/health`, `/api/preguntes` (sin `answer`), `/api/categoria` (categoría 8); alta de sala sin `nom` → 400; alta válida → 201 con sus rondas; `GET /api/rooms/:id` existente → 200 y desconocida → 404 |
| WebSocket | 5 | Partida completa (join, `ready`, `ROUND_STARTED`, errores `NOT_HOST`/`TYPE_NUM`/`MIN_MAX`/`ALREADY_ANSWERED`, `VOTE_PROGRESS`, `ROUND_RESULTS` y `GAME_FINISH`); aislamiento entre salas; `ROOM_STATE` al desconectar; `ROOM_NOT_FOUND`/`MESSAGE_TYPE_ERROR`; `PARTICIPANT_MISMATCH` |

### Nota sobre los datos de prueba

Las pruebas crean salas y partidas reales en MySQL (nombres como `api-test`, `ws-host`, `iso-a`, `mismatch-1`…). Para dejarlas limpias hay que borrarlas en orden seguro de claves foráneas (`RESPUESTA` → `PARTICIPANTS`/`RONDA` → `PARTIDA`). Tras la limpieza se reinició `game-service` para vaciar también el estado en memoria de las salas.

---

## 6. Cómo probarlo

```bash
# 1. Levantar el stack
docker compose down          # sin -v para conservar xampp_mysql
docker compose up -d --build
docker compose ps

# 2. Comprobar el gestor
curl http://127.0.0.1:4000/health
curl http://127.0.0.1:4000/services/game
curl http://localhost:8080/manager/services/game

# 3. Comprobar la API a través de Nginx
curl -i http://localhost:8080/api/preguntes

# 4. Comprobar el WebSocket
websocat ws://localhost:8080/ws
# enviar: {"type":"JOIN_ROOM","codi_partida":"XXXX","nom":"prueba"}

# 5. Jugar
# abrir http://localhost:8080 en dos pestañas
```

---

## 7. Limitaciones conocidas

1. **Nginx cachea el DNS del upstream.** Si `game-service` se recrea con otra IP, Nginx puede seguir apuntando a la anterior. Mitigación: `docker compose restart frontend` o configurar `resolver 127.0.0.11 valid=10s`.
2. **El registro es en memoria.** Si se reinicia el gestor, tarda hasta un heartbeat (15 s) en repoblarse.
3. **No hay persistencia del registro.** Para el alcance del proyecto es suficiente; un registro persistente requeriría base de datos o un almacén externo.
4. **El gestor no arranca/para contenedores.** La app Unity de administración solo consulta el registro. Gestionar el ciclo de vida de contenedores requeriría acceso al socket de Docker y queda fuera de este cambio.
5. **Solo hay un microservicio de backend** (`game-service`). El enunciado pide microservicios en plural; dividir, por ejemplo, un `questions-service`, sería una fase posterior.

---

## 8. Archivos modificados y creados

**Modificados**

- `docker-compose.yml`
- `frontend/nginx.conf`
- `frontend/vite.config.js`
- `frontend/src/stores/game.js`
- `frontend/src/views/HomeView.vue`
- `game-service/Dockerfile`
- `game-service/package.json`
- `game-service/src/register.js`
- `game-service/src/server.js`
- `service-manager/dockerfile`
- `service-manager/src/controllers/service.controller.js`
- `service-manager/src/index.js`
- `service-manager/src/registry/service.registry.js`
- `.gitignore`
- `README.md`

**Creados**

- `service-manager/src/health/health-checker.js`
- `service-manager/.dockerignore`
- `frontend/src/config.js`
- `game-service/tests/microservices.test.js`
- `doc/gestor_microservicios_cambios.md` (este documento)
