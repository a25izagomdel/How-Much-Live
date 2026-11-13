# AGENTS.md

Multiplayer numeric-estimation quiz ("How Much Live"): Vue 3 SPA, an Express + WebSocket game service, MySQL, and a small service registry. UI text, comments, and many identifiers are Catalan/Spanish — keep the language of the file you edit.

## Read the tree, not the README

The working tree is mid-refactor on branch `feat_gestor-microservicios`:

- `backend/` is deleted; its replacement is `game-service/`, and `service-manager/` is new. Both are currently untracked — check `git status` before assuming they exist in history.
- `README.md`, `doc/guia_docker_desarrollo_produccion.md`, and both compose files still reference `./backend`.
- `docker-compose.yml` cannot build right now (`context: ./backend` does not exist). When fixing it, point the build context at `./game-service` but **keep the Compose service name `backend`**: Vite and nginx proxy to `http://backend:3000`.
- `service-manager/` is not in Compose yet.
- `.github/workflows/deploy.yml` is the only CI: on push to `main` it SSHes to the server and runs `git pull` + `docker-compose up -d --build`. There are no CI tests.

| Path | Role / entrypoint |
|---|---|
| `frontend/` | Vue 3 + Vite + Vuetify + Pinia SPA. Entrypoint `src/main.js`; routes in `src/router/index.js`; all server/WebSocket integration in `src/stores/game.js`. |
| `game-service/` | Realtime game API + WS server. Entrypoint `src/server.js`, HTTP routes in `src/routes.js`, game flow in `src/websockets.js`. CommonJS. |
| `service-manager/` | In-memory service registry. Entrypoint `src/index.js`, HTTP on port 4000. CommonJS. |
| `database/` | MySQL schema and seed data. `init.sql` is the source of truth. |
| `prueba/` | Legacy DB diagnostic scripts, outside the app; not runnable as-is. |

## Commands

Each subproject is its own npm project — run `npm install` inside it, not at the repo root (the root `package.json` only has a stray `zod` dependency).

```bash
# Frontend dev server (http://localhost:5173)
cd frontend && npm install && npm run dev
npm run build   # production output in frontend/dist

# Game service (no dotenv: export env vars)
cd game-service && npm install
DB_HOST=127.0.0.1 DB_PORT=3306 DB_NAME=HowMuch DB_USER=node_user DB_PASSWORD=node_pass PORT=3000 npm start
# npm run dev == node --watch src/server.js

# Service registry
cd service-manager && npm start   # PORT defaults to 4000
```

Docker (after the compose context is fixed):

```bash
docker compose up -d --build                                                   # prod, frontend on :8080
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build   # dev, frontend on :5173
```

Never run `docker compose down -v` unless you intend to delete the `xampp_mysql` volume and all data.

## Database and env

Initialize MySQL manually — the `tomsik68/xampp` image ignores `/docker-entrypoint-initdb.d` even though Compose mounts `init.sql` there:

```bash
docker compose up -d xampp
docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/init.sql
```

- `database/init.sql` creates DB `HowMuch`, users `node_user` / `node_pass`, six tables, categories, and seed questions.
- `.env_example` does **not** match it: it uses `projecte` / `projecte_user` and has `NODE_ENV=productionsa`. Use `HowMuch` / `node_user` / `node_pass`; never commit `.env`.
- `DB_HOST=xampp_container` inside Compose; `DB_HOST=127.0.0.1` when running `game-service` on the host (MySQL is published on `127.0.0.1:3306`).
- Ignore `database/datos_prueba.sql`: it uses stale columns (`num_ronda_total`, `num_ronda`) that do not exist in the current schema.
- Category `8` ("General") is a wildcard: any question is valid. Game states are Catalan enums: partida `esperant|en curs|acabada`, ronda `en espera|oberta|tancada`.
- Rebuild images after changing `package.json` / lockfiles; dev mode only bind-mounts `frontend/` and `game-service/src`.

## Architecture notes

- `game-service` layering: `routes/` → `controllers/` (zod DTO `safeParse`, errors via `enviarError`) → `services/` (transactions and rules) → `repositories/` (raw SQL through the single pool in `utils/pool.js`) → MySQL. Follow this shape for new endpoints.
- The in-memory `rooms` Map is authoritative for live room state; important steps are persisted on create/join/round-open/answer/round-close. Rooms disappear when the last socket leaves, and all state is lost if the process restarts.
- `POST /api/rooms` atomically creates `PARTIDA` + `RONDA` rows + host `PARTICIPANT`, returning a 4-character `codi_partida` and the host `id_participant`. The host reconnects with that id in `JOIN_ROOM`; other players are inserted on join. Max players and unique `(codi_partida, nom)` are enforced in the DB/service layer.
- A round closes when every currently-connected player has answered; results automatically advance after 8 seconds (`TEMPS_RESULTATS` in `src/websockets.js`).
- Scoring (`game-service/src/utils/puntuacio.js`): rank by absolute distance from `resposta_correcta`; 3/2/1 points for 1st/2nd/3rd; exact answer +2; ties share position and points.
- `/api/preguntes` serves static `game-service/src/data/questions.json` (answer stripped), but actual rounds select random rows from the MySQL `PREGUNTA` table. To change playable questions, update `database/init.sql`, not that JSON.
- WebSocket protocol: client sends `JOIN_ROOM`, `ready`/`READY`, `START_ROUND`, `SUBMIT_ANSWER`, `NEW_GAME`; server sends `joined`, `ROOM_STATE`, `ROUND_STARTED`, `ANSWER_RECEIVED`, `VOTE_PROGRESS`, `ROUND_RESULTS`, `GAME_FINISH`, `NEW_GAME`, `ERROR`. Payload fields are Catalan (`codi_partida`, `punts`, `valor_estimat`).
- Frontend uses relative `/api/...` fetches and `ws://${location.host}/ws`. This requires the Vite/nginx proxy; outside Compose, change both proxy targets in `frontend/vite.config.js` from `backend:3000` to `localhost:3000`.
- Navigation is event-driven: watchers in `LobbyView`, `QuestionView`, and `ResultsView` change routes when `preguntaActual` / `resultadosRonda` change. There are no route guards or persisted state; refreshing mid-game loses the socket and room.
- `service-manager` exposes `POST /services/register`, `GET /services`, `GET /services/:name`, `DELETE /services/:name`, and `GET /health`. `game-service` registers on startup if `SERVICE_MANAGER_URL` is set and advertises `http://game-service:<port>`.

## Conventions

- CommonJS in `game-service` / `service-manager`; ESM + Vue SFCs in `frontend`. Do not add `"type": "module"` to the services.
- Database identifiers (`PARTICIPANTS`, `RESPUESTA`, `punts`, `enunciat`, `valor_estimat`, …) and enum strings are part of the API/SQL contract — do not "fix" or rename them.
- Services throw `AppError(status, message)`; `utils/http-error.js` also maps MySQL error codes to HTTP statuses. Controllers are static classes.
- There is no test runner, linter, formatter, or typecheck config. Do not claim tests pass. Verify with `npm run build` for the frontend and `node --check <file>` or `node -e "require('./src/routes.js')"` for service modules; full verification requires MySQL plus both servers and two browser tabs (host/player).

## Known breakages in the current tree

- `game-service/src/server.js` calls `server.listen()` twice; `npm start` crashes immediately with `ERR_SERVER_ALREADY_LISTEN`.
- `service-manager/src/routes/service.routes.js` requires `../controllers/service.controller`, but the directory is `controller/` (singular), so the service cannot start.
- All Dockerfiles use `npm ci`, but lockfiles are gitignored/untracked (`frontend/package-lock.json` via root `.gitignore`, `game-service/package-lock.json` via its own `.gitignore`). Fresh clones and the deploy build fail until lockfiles are committed or `npm install` is used.
- `game-service/src/register.js` advertises port 3001 when `PORT` is unset, while the server defaults to 3000; set `PORT` explicitly.
- `frontend/src/stores/game.js` hardcodes `ws://`, so WebSockets break behind HTTPS.
- `service-manager/dockerfile` is lowercase; Compose will not find it unless `dockerfile:` names it explicitly.
