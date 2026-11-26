# AGENTS.md

Multiplayer numeric-estimation quiz ("HOW MUCH?! LIVE"). Mandatory scope is wider than what
currently exists: two desktop clients (Vue 3 + Vuetify + Pinia packaged with **Electron**, and
**Unity + UI Toolkit**), a Node.js/Express game service with native `ws`, a microservice manager,
MariaDB, Docker Compose + Nginx, and a persistence layer split between raw `mysql2` and
**Sequelize**. UI text, comments, and many identifiers are Catalan/Spanish — keep the language of
the file you edit.

## Read the tree, not the README

- Source of truth for scope and state: `docs/00-auditoria-i-pla.md` (dated 22 November 2026).
  The M9/Unity work is committed on `feature/m9-control-plane-unity-admin` (integration `12f184c`).
  `develop` then integrated remote Electron, admin CRUD and `contrarellotge`; local `main` was
  intentionally left at `65c72b5` and was not pushed. The old `e27a054` / `cdc3ca5` references in
  historical notes are stale.
  The 13 November work was reverted on 15 November (`86cce07`) and then reimplemented on
  17 November: reconnection with a private token (`PARTICIPANTS.rejoin_token`), `sessionStorage`,
  `router.beforeEach`, the snapshot on `joined` and the 60 s room grace period are **committed on
  `develop`**, not pending in a working tree. The 22 November phase 1+2 adds question-image
  metadata, BIGINT-safe answers, SQL classification, an admin token for every question write and
  hardening of the REST/WS/health surface.
- The microservices refactor is applied: `backend/` was replaced by `game-service/`, and
  `service-manager/` adds the service registry.
- `docs/` holds the project deliverables (vision, UX/UI, architecture and protocol, data access,
  backlog) plus the audit and roadmap in `docs/00-auditoria-i-pla.md`. `doc/` holds older
  operational docs (Docker guide, service-manager notes, Penpot wireframes, DB screenshots).
- `.github/workflows/ci.yml` runs `node --check`, the frontend build, the 10 service-manager tests
  (fake Docker, no real daemon), the 43 integration tests, the 12 data-layer unit tests and 4 REST
  data tests (`DADES_INTEGRATION=1`, 16/16 in total) with an ephemeral MySQL 8 for pushes/PRs to
  `main`/`develop`; where a stack is available it also smoke-checks the nginx proxy. `.github/workflows/deploy.yml` is triggered by `workflow_run` after a successful CI
  push to `main`, requires manual `production` approval and checks out the **exact**
  `workflow_run.head_sha` on the server instead of a moving `main`. It keeps `Unity/` out of the
  production working tree with `sparse-checkout`, runs `scripts/db-compat.sh`, builds the stack
  sequentially (parallel builds can hit OOM) and ends with `scripts/health-check.sh`. `db-compat.sh` is the single exception to "migrations are
  manual": it applies **seven** idempotent migrations in order and fail-fast —
  `2026-11-17_rejoin_token.sql`, `2026-11-17_bigint_preguntas.sql`,
  `2026-11-19_pregunta_imagen.sql`, `2026-11-22_pregunta_duplicados_unique.sql`,
  `2026-11-22_respuesta_valor_bigint.sql`, `2026-11-25_idea_party_fase2.sql` and
  `2026-11-25_idea_party_fase3.sql` (D-20). Old volumes reach the same schema as `init.sql`, which
  already contains all seven changes. It then runs the read-only `scripts/db-compat-check.sql` to
  assert the IDEA_* shape (7 tables, 5 BIGINT columns, `rejoin_token` NOT NULL + unique, 7 internal
  FKs) before allowing the build. It applies nothing else and runs no tests. The
  `2026-11-24_rangos_preguntas_descentradas.sql` data migration remains manual (requires a window
  with no active games).

| Path | Role / entrypoint |
|---|---|
| `frontend/` | Vue 3 + Vite + Vuetify + Pinia SPA. Entrypoint `src/main.js`; routes in `src/router/index.js`; all server/WebSocket integration in `src/stores/game.js`. |
| `game-service/` | Realtime game API + WS server. Entrypoint `src/server.js`, HTTP routes in `src/routes.js`, game flow in `src/websockets.js`. CommonJS. |
| `service-manager/` | In-memory service registry + health checks and an authenticated control plane. Entrypoint `src/index.js`, HTTP on port 4000. CommonJS. `x-manager-password` (fail-closed in production), container allowlist, `start`/`stop`/`restart`/`status`/`logs`/`alerts`; `/var/run/docker.sock` is mounted **only** here. `/health` stays public. |
| `database/` | MySQL schema, seed data and migrations. `init.sql` is the source of truth. |
| `scripts/` | `db-compat.sh` (seven idempotent migrations + `db-compat-check.sql` shape gate, run by the deploy workflow) and `health-check.sh` (post-deploy checks, including `/api/health/db` and an allowed `Origin` in the WS handshake). |
| `docs/` | Kick-off deliverables and project audit/roadmap. |
| `doc/` | Pre-existing operational docs, Penpot wireframes and DB diagrams. |
| `Unity/My project/` | Unity 6.3 LTS (**`6000.3.28f1`**, see `ProjectSettings/ProjectVersion.txt`) + UI Toolkit client (`Assets/UI/` 4 screens, 4 components, 5 USS files) + full C# client (`Assets/Scripts/` with `UnityWebRequest`, `NativeWebSocket`, `GameManager`, `GameState`, screen controllers) + `GameApp` wired in `Assets/Scenes/SampleScene.unity` and `Assets/UI/NetworkConfig.asset`. Needs manual Play verification inside Unity Hub `6000.3.28f1`. Setup and UXML/protocol mapping in `Assets/UI/README.md`. `Library/`, `Temp/`, `Logs/`, `UserSettings/` and generated `.slnx`/`.csproj` are gitignored (`.gitignore`, Unity block). |
| `Unity/node_docker/` | Copy of external repo `Draco544/node_docker` at fixed SHA `4110f940` and the integrated admin Unity app (`unity/`, Unity `6000.6.0f1`). Its C# client uses `UnityWebRequest` REST against `/manager` with a runtime `x-manager-password`; config in `Assets/Resources/ServiceManagerConfig.asset`, UI in `Assets/UI/menu.uxml`. The demo `servidor.js` (`{servei, accio}`) is historical reference only, never started against production Docker. Needs manual Play verification. |
| `electron/` | Electron Forge wrapper (`main.js`, `forge.config.js`, `package.json`). Loads the existing Vue SPA over HTTP with `win.loadURL(APP_URL)`; `HOW_MUCH_URL` selects the origin (`:5173` in dev, deployed HTTPS URL in production). No Vue/protocol changes. Icon asset and installer packaging still pending. |
| `prueba/` | Legacy DB diagnostic scripts, outside the app; not runnable as-is. |

## Commands

Each subproject is its own npm project — run `npm install` inside it, not at the repo root (the
root `package.json` only has a stray `zod` dependency).

```bash
# Frontend dev server (http://localhost:5173)
cd frontend && npm install && npm run dev
npm run build   # production output in frontend/dist

# Game service (no dotenv: export env vars)
cd game-service && npm install
DB_HOST=127.0.0.1 DB_PORT=3306 DB_NAME=HowMuch DB_USER=node_user DB_PASSWORD=node_pass PORT=3000 npm start
# ADMIN_TOKEN=<secret> enables question admin writes; without it only the development fallback applies
# npm run dev == node --watch src/server.js

# Service registry + control plane
cd service-manager && npm start   # PORT defaults to 4000; MANAGER_PASSWORD required in production
npm --prefix service-manager test # 10 unit/contract tests with a fake docker on PATH

# Integration tests (need MySQL + the running stack)
cd game-service
npm test          # 43 integration tests; defaults to API_BASE_TEST=http://localhost:8080
npm run test:dades # 12 data-layer unit tests (no DB); DADES_INTEGRATION=1 adds 4 REST cases (16/16 total)
# If :8080 is not serving, use the Vite proxy:
API_BASE_TEST=http://localhost:5173 WS_URL_TEST=ws://localhost:5173/ws \
MANAGER_VIA_NGINX=http://localhost:5173/manager npm test
```

Docker:

```bash
docker compose up -d --build                                                   # prod, frontend on :8080
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build   # dev, frontend on :5173
```

Never run `docker compose down -v` unless you intend to delete the `xampp_mysql` volume and all data.

## Database and env

Initialize MySQL manually — the `tomsik68/xampp` image ignores `/docker-entrypoint-initdb.d` even
though Compose mounts `init.sql` there:

```bash
docker compose up -d xampp
docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/init.sql
```

- `database/init.sql` creates DB `HowMuch`, users `node_user` / `node_pass`, six tables (no `CHECK`
  constraints), categories, and 15 seed questions, plus the seven IDEA_* tables. All seven deploy
  migrations are already folded into it: rejoin token, `BIGINT` questions, image metadata, unique
  question titles, `BIGINT` answers (`PREGUNTA.resposta_correcta`, `minimo`, `maximo` **and**
  `RESPUESTA.valor_estimat`) and the IDEA PARTY Fase 2 and Fase 3 tables.
- `.env_example` matches `init.sql` (`HowMuch` / `node_user` / `node_pass`, `NODE_ENV=production`).
  Never commit `.env`.
- `database/init.sql` only runs on a fresh volume; a running `xampp_mysql` never re-reads it. They
  are fixed automatically on every deploy by `scripts/db-compat.sh`, which applies these seven
  idempotent migrations in order and fail-fast: `2026-11-17_rejoin_token.sql` (column, `UUID()`
  backfill, `NOT NULL`, unique index), `2026-11-17_bigint_preguntas.sql` (`PREGUNTA` answers to
  `BIGINT`), `2026-11-19_pregunta_imagen.sql` (`imagen_*` metadata),
  `2026-11-22_pregunta_duplicados_unique.sql` (unique question title per category),
  `2026-11-22_respuesta_valor_bigint.sql` (`RESPUESTA.valor_estimat` to `BIGINT`),
  `2026-11-25_idea_party_fase2.sql` and `2026-11-25_idea_party_fase3.sql` (IDEA_* tables). Do **not**
  apply `2026-11-15_rollback_rejoin_token.sql` while this code is deployed. All seven can also be
  run by hand if needed. `2026-11-24_rangos_preguntas_descentradas.sql` is a separate **manual** data
  migration that requires a window with no active games.
- `DB_HOST=xampp_container` inside Compose; `DB_HOST=127.0.0.1` when running `game-service` on the
  host (MySQL is published on `127.0.0.1:3306`).
- `MANAGER_PASSWORD` (commented in `.env_example`) is required in production for the manager's
  control routes and is passed to `game-service` as `SERVICE_MANAGER_PASSWORD` for its heartbeat.
  `MANAGED_SERVICES_JSON`, `DOCKER_COMMAND_TIMEOUT_MS` and `LOG_TAIL_LINES` tune the allowlist and
  the Docker commands. Never put the password in Unity assets, CI logs or `health-check.sh`.
- Ignore `database/datos_prueba.sql` (stale columns `num_ronda_total`, `num_ronda`) and
  `database/script_BBDD.sql` (older duplicate schema). Only `init.sql` is runnable; `migrations/`
  holds manual, historical scripts.
- `database/preguntas.sql` is an **optional** seed of extra questions (IDs 16–499, no General
  category). It uses `INSERT IGNORE`, is not applied by the deploy, and no longer alters the schema:
  every answer and range is an integer compatible with the `BIGINT` columns from `init.sql`.
  Fractional values were rounded to the nearest integer; the two sub-unit questions (IDs 269 and
  284) are now expressed in millilitres.
- Category `8` ("General") is a wildcard: any question is valid. Game states are Catalan enums:
  partida `esperant|en curs|acabada`, ronda `en espera|oberta|tancada`.
- Rebuild images after changing `package.json`; dev mode only bind-mounts `frontend/` and
  `game-service/src`.

## Architecture notes

- `game-service` layering: `routes/` → `controllers/` (zod DTO `safeParse`, errors via
  `enviarError`) → `services/` (transactions and rules) → `repositories/` (raw SQL through the
  single pool in `utils/pool.js`) → MySQL. Follow this shape for new endpoints.
- The in-memory `rooms` Map is authoritative for live room state; important steps are persisted on
  create/join/round-open/answer/round-close. When the last socket leaves, the room survives
  `TEMPS_GRACIA` (60 s) before being deleted, so an F5 can reconnect; all state is still lost if the
  process restarts.
- `POST /api/rooms` atomically creates `PARTIDA` + `RONDA` rows + host `PARTICIPANT`, returning a
  4-character `codi_partida`, the host `id_participant` and its `token`. `JOIN_ROOM` with an
  `id_participant` requires that private `token` (server-generated `crypto.randomUUID()`, stored in
  `PARTICIPANTS.rejoin_token`, never accepted from the client and never exposed by participant
  `GET`s). Joining by name only creates a new participant while the room is `esperant`; if the name
  already exists, it returns `NAME_IN_USE` instead of reusing the row.
- If the host disconnects, `onClose` starts a 60 s (`TEMPS_GRACIA`) timer. If the original host
  rejoins with its token first, `onJoin` cancels the timer and keeps the role; otherwise
  `transferirHost()` gives the role to the first connected player and broadcasts a new
  `ROOM_STATE` with the updated `role`. During that 60 s window no new round can be started.
  The F5-inside-the-grace case is covered by a test; the full transfer is manual.
- Each room selects questions without repetition: `partida.service.js` fetches the category's
  question IDs, shuffles them, and fails with HTTP 400 if the category has fewer questions than
  requested rounds.
- A round closes when every currently-connected player has answered, when the host sends
  `CLOSE_ROUND`, or when `VOTE_TIMEOUT_MS` (60 s by default, in-memory timer) expires; all three
  go through `RondaService.tancar()`. Results advance after 8 seconds (`TEMPS_RESULTATS` in
  `src/websockets.js`). Both timers pause while the room is empty and resume on reconnect.
- On rejoin, `joined` carries a snapshot (`estat`, `ronda`, `num_rondas`, `pregunta`, `jaHaRespost`,
  `resultats`, `classificacioFinal`). Points and the open-round answer are rebuilt from the DB
  (`sumPuntsByParticipant` / `findByParticipantIRonda`), excluding the still-open round so points are
  not counted twice.
- Scoring (`game-service/src/utils/puntuacio.js`): rank by absolute distance from
  `resposta_correcta`; 3/2/1 points for 1st/2nd/3rd; exact answer +2; ties share position and points.
- Public question GETs (`/api/preguntes`, `/api/preguntas`) never expose `resposta_correcta`.
  Every question write (CRUD and JSON/CSV import/export) requires the `x-admin-token` header; its
  value comes from `ADMIN_TOKEN`. In development only, `dev-admin-token` is accepted when the env
  var is unset; in production without `ADMIN_TOKEN` all admin operations fail closed.
  `GET /api/health` reports `adminConfigured`; `GET /api/health/db` runs `SELECT 1`.
- `/api/preguntes` serves static `game-service/src/data/questions.json` (answer stripped), but
  actual rounds select random rows from the MySQL `PREGUNTA` table. To change playable questions,
  update `database/init.sql` or use the admin-protected JSON/CSV import (RAD-5), not that JSON.
- WebSocket protocol: **client → server messages are flat** (`{ type, codi_partida, ... }`); only
  **server → client** uses the `{ type, payload }` envelope. Client sends `JOIN_ROOM` (with
  `id_participant` + `token` when rejoining), `ready`/`READY`, `START_ROUND`, `SUBMIT_ANSWER`,
  `CLOSE_ROUND`, `NEW_GAME`; a wrong WS path gets HTTP 400 and a disallowed `Origin` gets 403.
  Server sends `joined`, `ROOM_STATE`
  (with `answered`), `ROUND_STARTED`, `ANSWER_RECEIVED`, `VOTE_PROGRESS`, `ROUND_RESULTS`,
  `GAME_FINISH`, `NEW_GAME`, `ERROR`. Payload fields are Catalan (`codi_partida`, `punts`,
  `valor_estimat`). Full tables in `docs/03-arquitectura-i-protocol.md`. The Unity client follows the
  same contract: `JoinedPayload` stores the token and `GameSocketService.UnirSeAsync` resends it on
  reconnection; `SliderInt` is still limited to `int` even though the DTOs use `long` for `BIGINT`.
- Frontend uses relative `/api/...` fetches and a protocol-aware `WS_URL` (`ws:`/`wss:`) from
  `src/config.js`. This requires the Vite/nginx proxy; outside Compose, change the proxy targets in
  `frontend/vite.config.js` from `game-service:3000` to `localhost:3000` (and `service-manager:4000`
  to `localhost:4000`).
- Navigation is event-driven: watchers in `LobbyView`, `QuestionView`, and `ResultsView` change
  routes when `preguntaActual` / `resultadosRonda` change. `router.beforeEach` calls
  `restaurarSession()`: the session (`codi_partida`, `nom`, `id_participant`, `rejoin_token`) lives
  in `sessionStorage` (`howmuch:session`), so F5 and in-app navigation keep the player, but closing
  the tab does not. Home stays reachable and offers “Tornar a la partida”. Refreshing still loses the
  socket if the process restarted, because rooms are in memory.
- `service-manager` exposes `POST /services/register`, `GET /services`, `GET /services/:name`,
  `DELETE /services/:name`, and `GET /health`. `game-service` registers on startup if
  `SERVICE_MANAGER_URL` is set and advertises `http://game-service:<port>`.

## Mandatory scope vs. current state

Do not claim any of the ❌ rows exists. Source of truth: `docs/00-auditoria-i-pla.md`.

| Requirement | State |
|---|---|
| DI — Vue + Vuetify + Pinia | 🟡 Works; mixed hand-written CSS/HTML, no transitions, `alert()` for errors |
| DI — Electron | 🟡 Wrapper in `electron/` loads the SPA via HTTP (`HOW_MUCH_URL`, default `http://localhost:5173`); no Vue/protocol changes. Icon and installer validation pending |
| Unity + UI Toolkit | 🟡 UI Toolkit + C# HTTP/WS client (`NativeWebSocket`) + `SampleScene.unity` wired; pending manual Play verification in Unity Hub `6000.3.28f1` |
| M9 — REST + native WS | 🟡 Works; host `CLOSE_ROUND`, `VOTE_TIMEOUT_MS`, `FOR UPDATE` and token header implemented |
| M9 — Microservices | 🟡 Only one business service (`game-service`) |
| M9 — Manager tool (password, start/stop, logs, alerts) | 🟡 Implemented in `service-manager/` (REST control plane, allowlist, socket only in manager); production and Unity Play validation pending |
| RAD-1 — ER + `schema.sql` + `dades-inicials.sql` + `CHECK` | 🟡 Schema exists as `init.sql`; no `CHECK`, non-canonical filenames |
| RAD-2 — Sequelize models/CRUD/validations/association | 🟡 Models/CRUD/DTOs/1-N association on `game-service`, no `sync()`; transactional category delete |
| RAD-3 — `mysql2` game + SQL ranking | 🟡 Live ranking in memory; `GET /api/partidas/:id/classificacio` uses `JOIN`/`SUM`/`GROUP BY`, on demand (not persisted) |
| RAD-4 — Three transactional operations | ✅ `FOR UPDATE` on join, answer and round close; lock order `RONDA → PARTIDA → RESPUESTA` |
| RAD-5 — `fs.promises` JSON/CSV import + `validarPregunta()` + JSON/CSV export | 🟡 Implemented on `game-service` with transaction, unique constraint, BIGINT-safe values and per-row errors; admin token required |
| RAD-6 — Data layer separated, typed errors | ✅ With dead leftovers (`utils/db.js`, `utils/errors.js`, `diagnostic.js`) |
| Docker Compose + Nginx + deploy | 🟡 CI runs 43 integration + 16 data + 10 manager tests with a gate on deploy; production URL, control plane and Unity Play still need manual verification |
| Kick-off docs (vision, UX, architecture, data, backlog) | ✅ Now in `docs/` |

## Known gaps and bugs

1. **~~Round can stall forever~~ → resolved.** It closes when everyone answers, via host
   `CLOSE_ROUND`, or via the `VOTE_TIMEOUT_MS` timer; all three go through `finalitzarRonda()`.
2. **~~Answer race (RAD-4)~~ → resolved.** Answering and closing lock `RONDA` with `FOR UPDATE`
   and follow the `RONDA → PARTIDA → RESPUESTA` order.
3. **~~REST join bypasses the game state~~ → resolved.** `POST /api/participants` checks
   `estat === 'esperant'` under `FOR UPDATE` and no longer returns the token.
4. **~~Results lack distance and chart~~ → resolved.** `ROUND_RESULTS` sends `distancia` and
   `ResultsView.vue` paints distance bars plus `puntsRonda` in the leaderboard.
5. **~~No SQL ranking~~ → resolved.** `GET /api/partidas/:id/classificacio` computes the
   classification with `JOIN`/`SUM`/`GROUP BY` on demand; it is not persisted as a table, and the
   live WS ranking still uses the in-memory `rooms` state.
6. **No `CHECK` constraints** (`num_rondas > 0`, `minimo <= maximo`, `posicio >= 0`, …).
7. **Manager control plane pending validation.** Password, start/stop/restart/status, logs, alerts,
   allowlist and Docker socket now exist, but production and Unity Play are unverified; without
   `MANAGER_PASSWORD` in production the manager fails closed and `game-service` cannot register.
8. **~~The tests do not run in CI~~ → resolved.** `ci.yml` runs 43 integration, 12 unit, 4 REST
   and 10 manager tests with fake Docker; documented integration runs were 38/38 (when there were
   38) and 43/43 on 23/11 after the third mode. The manager tests use a fake `docker` on `PATH`
   and need no real daemon.
   The integration job uses an ephemeral MySQL 8 (plus an nginx proxy smoke where possible) and gates
   `deploy.yml`, which checks out `workflow_run.head_sha` and ends with `scripts/health-check.sh`.
   The health script now checks `/api/health` (`adminConfigured`), `/api/health/db` (`SELECT 1`),
   `/manager/health` and sends an allowed `Origin` in the WS handshake. Production CI/secrets and
   the Unity Play run still need manual verification; re-running the full suite after this phase
   is pending registration.
9. **Deferred host transfer has a 60 s window.** A disconnecting host keeps the role if it rejoins
   with its token inside `TEMPS_GRACIA`; only after that interval does the role move to the first
   connected player. Until then no new round can be started. The full 60 s handover is only verified
   manually (the test covers the F5-inside-the-grace case).

## Conventions

- CommonJS in `game-service` / `service-manager`; ESM + Vue SFCs in `frontend`. Do not add
  `"type": "module"` to the services.
- Database identifiers (`PARTICIPANTS`, `RESPUESTA`, `punts`, `enunciat`, `valor_estimat`, …) and
  enum strings are part of the API/SQL contract — do not "fix" or rename them.
- Services throw `AppError(status, message)`; `utils/http-error.js` also maps MySQL error codes to
  HTTP statuses. Controllers are static classes.
- **Never log full WebSocket messages.** `JOIN_ROOM` carries `id_participant` and the private
  `token`; log only `type`, `codi_partida`, and `id_participant` (see `websockets.js`).
- Tests: `game-service/tests/microservices.test.js` (43 integration tests, `npm test`),
  `game-service/tests/dades.test.js` (12 data-layer unit tests, `npm run test:dades`, 12/12; 4 REST
  cases gated by `DADES_INTEGRATION=1`, 16/16 in total) and `service-manager/tests/control.test.js`
  (10 tests with a fake Docker, `npm --prefix service-manager test`, 10/10 on 24/11). All run in
  `ci.yml`. Last fully documented integration run on 22/11: 38/38 (when there were 38) and 16/16
  data tests with the five migrations applied locally; the 43-test suite was recorded at 43/43 on
  23/11, but the combined 43 + 10 suite has no recorded full run here after this merge. There is no linter,
  formatter, or typecheck config. Verify frontend changes with
  `npm run build`, service modules with `node --check <file>` or
  `node -e "require('./src/routes.js')"`. Full game verification needs MySQL, both services, and
  two browser tabs (host/player). Unity still needs Play verification in Unity Hub `6000.3.28f1`; Electron can be started against the local stack, but its installer/icon have not been validated here.
- Keep `docs/` in sync when behaviour or scope changes; it is a graded deliverable.

## Current constraints

- Rooms live in the in-memory `rooms` Map; a process restart loses every room even though `PARTIDA`
  rows remain. There is no persistence of live room state. An empty room only lives 60 s more.
- Categories with fewer questions than requested rounds are rejected with HTTP 400. Art, Esports,
  and Entertainment currently have only one question each; General has 15.
- `/api/preguntes` is static `src/data/questions.json`; rounds still read `PREGUNTA` rows from
  MySQL. Update `database/init.sql` for playable questions.
- The `RESPUESTA.id_participant` FK is `RESTRICT` (no cascade), so `DELETE /api/participants/:id`
  fails once that participant has answered something. The frontend calls that DELETE only when
  leaving the lobby; `ResultsView` just calls `reset()` and does not delete the participant.
- Dockerfiles use `npm install` (not `npm ci`), so fresh clones build without committed lockfiles.
- Migrations are **manual** (`docker exec -i xampp_container2 ...`), with one exception:
  `scripts/db-compat.sh` runs on every deploy and applies, in order and fail-fast, the seven
  idempotent migrations `2026-11-17_rejoin_token.sql`, `2026-11-17_bigint_preguntas.sql`,
  `2026-11-19_pregunta_imagen.sql`, `2026-11-22_pregunta_duplicados_unique.sql`,
  `2026-11-22_respuesta_valor_bigint.sql`, `2026-11-25_idea_party_fase2.sql` and
  `2026-11-25_idea_party_fase3.sql`, followed by the read-only `scripts/db-compat-check.sql` shape
  gate. Anything added to `database/migrations/` must be idempotent anyway. `init.sql` only runs on
  a fresh volume;
  a running XAMPP container never re-reads it. The deployment runbook (reset, rollback, demo stack)
  is `docs/06-desplegament-i-operacions.md`.
- `service-manager/dockerfile` is lowercase; Compose names it explicitly via `dockerfile: dockerfile`.
- Leftovers still tracked/present: empty `backend/`, `prueba/`, `game-service/src/utils/db.js`,
  `game-service/src/utils/errors.js`, `game-service/src/diagnostic.js`, and unused Vue starter
  components under `frontend/src/components/`.
- The Docker socket is mounted **only** in `service-manager` via
  `${DOCKER_HOST_SOCKET:-/var/run/docker.sock}`; rootless hosts must set the real path in `.env`.
  Treat it as root-equivalent: it is protected by `x-manager-password` and a container allowlist,
  and production requires `MANAGER_PASSWORD`.
