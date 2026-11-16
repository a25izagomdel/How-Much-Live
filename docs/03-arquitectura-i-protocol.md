# Arquitectura i protocol de comunicació

## 1. Diagrama del sistema

```text
+-------------------+        +-------------------+        +--------------------+
|  Unity + UITK     |        |  Vue + Vuetify    |        |  Navegador (dev)   |
|  (escriptori)     |        |  + Electron       |        |                    |
+---------+---------+        +---------+---------+        +---------+----------+
          |  HTTPS/WS                  |  HTTPS/WS                  |
          +----------------------------+----------------------------+
                                       v
                        +------------------------------+
                        |   Nginx (proxy invers)       |
                        |  /api/*  /ws  /manager/*  /  |
                        +--------------+---------------+
                                       |
                +----------------------+----------------------+
                v                                             v
     +---------------------+                      +---------------------+
     |   game-service      |  registra + heartbeat|  service-manager    |
     |  Express + ws :3000 |<-------------------->|  Express :4000      |
     |  sales en memòria   |                      |  registre + salut   |
     +----------+----------+                      +----------+----------+
                |                                            |
                | mysql2 (pool únic)                         | HTTP health
                v                                            v
     +--------------------------------------------------------------+
     |                    MariaDB (contenidor xampp)                |
     |  CATEGORIA · PREGUNTA · PARTIDA · PARTICIPANTS · RONDA ·      |
     |  RESPUESTA                                                    |
     +--------------------------------------------------------------+
```

Components:

- **frontend/**: SPA Vue 3 + Vite + Vuetify + Pinia. Tot el contacte amb el servidor
  (fetch + WebSocket) és a `src/stores/game.js`. L'Electron previst l'embolcalla sense canvis.
- **game-service/**: API REST + servidor WS natiu (`ws`). CommonJS. Capes
  `routes → controllers → services → repositories → MySQL`.
- **service-manager/**: registre en memòria de serveis amb comprovació de salut periòdica.
- **database/**: esquema i dades inicials. `init.sql` és la font de veritat.
- **Nginx**: únic proxy invers; publica el build del frontend i enruta `/api`, `/ws` i `/manager`.

## 2. Protocol WebSocket

Endpoint: `/ws`. Cada missatge és un JSON `{ "type": string, "payload": object }`. Els noms de
camps són en català quan formen part del contracte de dades (`codi_partida`, `punts`,
`valor_estimat`).

### 2.1 Client → servidor

| Tipus | Payload | Qui pot | Notes |
|---|---|---|---|
| `JOIN_ROOM` | `codi_partida`, `nom`, `id_participant?` | Tothom | Amb `id_participant` reprèn aquell participant; sense, alta o reapaprofitament pel nom, només si la partida és `esperant` |
| `ready` / `READY` | `ready: boolean` | Jugadors | Marca *listo* al lobby |
| `START_ROUND` | — | Amfitrió | Inicia la partida si és `esperant` |
| `SUBMIT_ANSWER` | `valor_estimat: number` | Jugadors | Enter dins de `[minimo, maximo]`; una sola vegada per ronda |
| `NEW_GAME` | `codi_partida` (sala nova) | Amfitrió | Redirigeix tots els jugadors de la sala anterior |
| `CLOSE_ROUND` | — | Amfitrió | **Pendent.** Tanca la ronda oberta abans que tothom respongui |

### 2.2 Servidor → client

| Tipus | Payload | Destinatari |
|---|---|---|
| `joined` | `playerId`, `id_participant`, `nom`, `codi_partida`, `role`, `punts`, `listo` | Només al participant que entra |
| `ROOM_STATE` | `codi_partida`, `count`, `jugadors[{playerId, id_participant, nom, role, listo, punts}]` | Tota la sala |
| `ROUND_STARTED` | `nombre_ronda`, `num_rondas`, `question{id_pregunta, enunciat, minimo, maximo, unitat}` | Tota la sala |
| `ANSWER_RECEIVED` | `accepted: true` | Només a qui respon |
| `VOTE_PROGRESS` | `answered`, `total` | Tota la sala (sense valors) |
| `ROUND_RESULTS` | `id_ronda`, `nombre_ronda`, `enunciat`, `resposta_correcta`, `unitat`, `results[{playerId, id_participant, nom, valor_estimat, punts, posicio, total}]`, `classificacio[{posicio, playerId, id_participant, nom, punts}]` | Tota la sala |
| `GAME_FINISH` | `classificacio[...]` | Tota la sala |
| `NEW_GAME` | `codi_partida`, `id_participant_host` | Tota la sala; `id_participant_host` només amb valor per a l'amfitrió |
| `ERROR` | `code`, `message` | Només a qui ha provocat l'error |

`ROUND_RESULTS` encara **no** inclou la distància; el frontend l'ha de rebre com a `distancia`
per poder mostrar-la i dibuixar el gràfic (vegeu `00-auditoria-i-pla.md` §3.4).

### 2.3 Codis d'error

| Codi | Significat |
|---|---|
| `ERROR_JSON` / `MESSAGE_TYPE_ERROR` | Missatge mal format o tipus desconegut |
| `ROOM_NOT_FOUND` / `GAME_FINISHED` | La sala no existeix o ja ha acabat |
| `ROOM_ALREADY_JOIN` | El socket ja és dins una sala |
| `NAME_REQUIRED` / `NAME_IN_USE` | Cal nom / el nom ja és a la sala |
| `PARTICIPANT_MISMATCH` | L'`id_participant` no pertany a aquesta sala |
| `PARTICIPANT_NOT_FOUND` / `JOIN_ERROR` | El participant ja no existeix / error en alta |
| `GAME_STARTED` / `GAME_INIT` | La partida ja ha començat |
| `MUST_ROOM` / `NOT_IN_ROOM` / `NOT_HOST` | Cal ser en una sala / ser l'amfitrió |
| `ROUND_NOT_ACTIVE` / `ALREADY_ANSWERED` | No hi ha ronda oberta / ja s'ha respost |
| `TYPE_NUM` / `MIN_MAX` / `ANSWER_ERROR` | Valor no numèric / fora de rang / error en desar |
| `EMPTY_QUESTION` / `NEW_ROOM_NOT_FOUND` | Categoria sense preguntes / sala nova inexistent |
| `SERVER_ERROR` | Error inesperat al servidor |

No hi ha codis de token (`TOKEN_REQUIRED`, `INVALID_TOKEN`): es van retirar amb la reversió.

## 3. Màquina d'estats

### 3.1 Partida (`PARTIDA.estat`)

```text
        crearPartida                START_ROUND
  --[*]------------> esperant ------------------> en curs
                        ^                            |
                        |                            | última ronda / tots surten
                        | NEW_GAME (sala nova)       v
                        +----------------------- acabada
```

| Estat | Es pot unir algú nou? | Es poden respondre preguntes? | Es pot iniciar ronda? |
|---|---|---|---|
| `esperant` | Sí | No | Sí (només l'amfitrió) |
| `en curs` | Només reprenent un `id_participant` existent | Sí, si la ronda és `oberta` | No |
| `acabada` | No | No | No (cal crear sala nova) |

### 3.2 Ronda (`RONDA.estat`)

```text
  en espera --(obre ronda)--> oberta --(tothom / host / timeout)--> tancada
```

En tancar la ronda, el servidor calcula posició i punts de totes les respostes dins d'una
transacció i després emet `ROUND_RESULTS`. Vuit segons més tard obre la ronda següent
(`TEMPS_RESULTATS` a `websockets.js`).

## 4. API REST

Base dins del contenidor: `http://game-service:3000/api`. Des de fora de Compose, el frontend
necessita el proxy de Vite o Nginx.

| Mètode | Ruta | Funció |
|---|---|---|
| `GET` | `/api/health` | Salut del servei i nombre de sales en memòria (`{ ok, rooms }`); **no** comprova la BD |
| `GET` | `/api/categoria` | Categories (`id_categoria`, `nom_categoria`) |
| `GET` | `/api/preguntes` | Preguntes estàtiques sense resposta (JSON de `src/data/questions.json`) |
| `POST` | `/api/rooms` | Crea sala + partida + rondes + amfitrió; retorna codi i `id_participant` |
| `GET` | `/api/rooms/:codi` | Estat bàsic de la sala (`estat`, `count`, `hostId`) |
| `GET/POST` | `/api/partidas` | Llistat / creació de partides |
| `GET/DELETE` | `/api/partidas/:id` | Consulta / esborrat |
| `PATCH` | `/api/partidas/:id/estat` | Canvi d'estat |
| `GET/POST` | `/api/rondes` | Llistat / creació de rondes |
| `GET/DELETE` | `/api/rondes/:id` | Consulta / esborrat |
| `PATCH` | `/api/rondes/:id/estat` | Obrir o tancar (recalcula posició i punts) |
| `POST` | `/api/rondes/:id/calcular` | Recalcula puntuacions |
| `GET/POST` | `/api/participants` | Llistat / alta (**pendent** de comprovar `estat === 'esperant'`) |
| `GET/PATCH/DELETE` | `/api/participants/:id` | Consulta / edició / baixa |
| `GET/POST` | `/api/respostes` | Llistat / alta de respostes |
| `GET/PATCH/DELETE` | `/api/respostes/:id` | Consulta / edició / esborrat |

Gestor (via Nginx a `/manager/...` o directe al port 4000):

| Mètode | Ruta | Funció |
|---|---|---|
| `POST` | `/services/register` | Registra o refresca un servei |
| `GET` | `/services` | Llista serveis amb `status` i `lastSeen` |
| `GET` | `/services/:name` | Consulta un servei |
| `DELETE` | `/services/:name` | Elimina un servei |
| `GET` | `/health` | Salut del propi gestor |

Pendent (bloc C): `POST /services/:name/start`, `POST /services/:name/stop`,
`GET /services/:name/logs` i autenticació per password.

## 5. Decisions d'arquitectura

- **Una sola font de veritat en memòria per sala.** El `Map rooms` és autoritatiu per a
  connexions, qui ha respost i estat de ronda; la BD desa el que ha de durar (preguntes,
  partides, respostes i punts). Reiniciar `game-service` perd les sales vives.
- **El servidor no envia mai `resposta_correcta` abans de tancar la ronda.** Ni el REST ni el
  WS l'exposen durant la votació.
- **No hi ha token de reconnexió.** `JOIN_ROOM` amb un `id_participant` és suficient per reprendre
  un participant, cosa que permet suplantar-lo. Els logs registren només `type`, `codi_partida` i
  `id_participant` per no escampar aquest identificador.
- **Nginx és l'únic proxy.** El gestor no enruta tràfic de joc; només registra i supervisa.
