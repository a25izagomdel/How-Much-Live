# GRUP 2

## 1. Informació del grup

- **Nom del grup:** grup2
- **Projecte:** how much
- **Integrants:**
  - Izan Gomez
  - Erik Calvo
  - Jiashan Ye
  - David Quispe
  - Adrià Urbina

## 2. Descripció del projecte

**HOW MUCH?! LIVE** és un joc de preguntes per a diversos jugadors en temps real, desenvolupat com a part del projecte de TR1-DAM.

Cada ronda planteja una pregunta amb resposta numèrica (per exemple, quants quilòmetres mesura l'equador). Tots els jugadors responen alhora amb la seva estimació i el servidor puntua segons la proximitat a la resposta correcta. L'objectiu és oferir partides ràpides dins de sales, amb progrés de votació en directe, classificació per ronda i resultat final.

L'abast del projecte inclou **dues aplicacions client** (Unity amb UI Toolkit i Vue + Vuetify + Pinia empaquetada amb Electron) connectades al mateix servidor, un backend en microserveis desplegat amb Docker i Nginx, i una eina de gestió dels microserveis.

## 3. Estat actual del desenvolupament

**Estat:** En desenvolupament. El joc web funciona de cap a cap, amb reconnexió per token, traspàs d'amfitrió diferit, tancament manual i per timeout de la ronda, `FOR UPDATE` a la resposta i CI amb gate de desplegament; el client Unity ja està al repositori (pendent de validar en Play) i Electron ja existeix a `electron/`, on obre la mateixa SPA des d'un origen HTTP. Encara falta l'eina de gestió M9. Les 38 proves d'integració es van executar el 18/11 (**38/38 OK**); les proves de dades s'han reexecutat el 22/11 amb les cinc migracions aplicades (**12/12** unitàries i **16/16** amb `DADES_INTEGRATION=1`). La suite d'integració s'ha reexecutat el 22/11 amb la tanda integrada: **38/38 OK**.

| Component | Estat |
|---|---|
| Aplicació web (Vue 3 + Vuetify + Pinia) | ✅ Funcional: crear/entrar a sala, lobby, rondes, votació en directe, resultats i classificació. Reconnexió amb token i restauració després d'un F5: fetes (17/11); traspàs d'host als 60 s si l'original no torna |
| Aplicació Electron | 🟡 Client a `electron/` amb Electron Forge: obre la SPA existent amb `win.loadURL(APP_URL)` i `HOW_MUCH_URL` per apuntar a producció. Pendent d'afegir el fitxer d'icona i validar l'instal·lador |
| Aplicació Unity + UI Toolkit | 🟡 Client implementat a `Unity/My project/` (Unity 6.3 LTS `6000.3.28f1`): UI Toolkit + capa HTTP (`UnityWebRequest`) + WebSocket (`NativeWebSocket`), controladors i escena configurada; pendent de provar en Play dins d'Unity Hub |
| Servidor (Express + `ws`) | ✅ Funcional: `/ws` amb verificació d'Origen, `CLOSE_ROUND` (només host), timeout `VOTE_TIMEOUT_MS` (60 s per defecte, timer en memòria) i transaccions amb `FOR UPDATE`. Classificació SQL disponible a `GET /api/partidas/:id/classificacio` |
| Gestor de microserveis | 🟡 Registre i salut; falten password, start/stop, logs i alertes |
| Base de dades | 🟡 Esquema operatiu amb capa Sequelize (RAD-2), importació/exportació JSON/CSV (RAD-5) i classificació SQL; falten restriccions `CHECK` |
| Desplegament Docker + Nginx + Caddy | ✅ Caddy termina TLS i Nginx proxya `/api`, `/ws` i `/manager`; `ci.yml` + `deploy.yml` amb gate i `health-check.sh`, URL amb fallback |
| Documentació tècnica | 🟡 En curs a [`docs/`](docs/) i [`doc/`](doc/) |
| Proves | 🟡 38 proves d'integració (**38/38 OK** el 22/11 amb la tanda fase 1+2; abans, 37/38 en una passada perquè el manager dins de Docker no podia sondejar la instància local del host), 12 proves unitàries (`npm run test:dades`, **12/12 OK**) i 4 proves REST amb `DADES_INTEGRATION=1` (**16/16** en total; importació JSON/CSV, exportacions, classificació SQL i ocultació de respostes) |

### 3.1. Compliment de l'enunciat

| Bloc | Estat |
|---|---|
| DI — Vue + Vuetify + Pinia | 🟡 Falten animacions i missatges d'error no bloquejants; els resultats ja mostren diferència/gràfic |
| DI — Electron | 🟡 Embolcalla el frontend sense duplicar-lo ni canviar el protocol: en local carrega `http://localhost:5173` i en producció la URL configurada amb `HOW_MUCH_URL` |
| Unity + UI Toolkit | 🟡 UI Toolkit + scripts C# (HTTP/WebSocket, `GameManager`, controladors) i `SampleScene.unity` configurada; pendent de validar en Play amb Unity Hub |
| M9 — API REST + WebSocket | ✅ `CLOSE_ROUND`, timeout, Origin, errors opacs; l'alta REST valida l'estat i no exposa token |
| M9 — Microserveis | 🟡 Només un servei de negoci |
| M9 — Eina de gestió | ❌ |
| RAD-1 — Model i scripts | 🟡 Sense `CHECK` i amb noms no canònics |
| RAD-2 — Sequelize | 🟡 Models/CRUD/validacions/associació a `game-service/`, sense `sync()` |
| RAD-3 — Joc amb mysql2 | 🟡 Classificació en directe en memòria i consulta SQL amb endpoint REST |
| RAD-4 — Transaccions | ✅ `FOR UPDATE` a `RONDA` en respondre i tancar; ordre `RONDA → PARTIDA → RESPUESTA` |
| RAD-5 — Fitxers JSON/CSV | 🟡 Importació atòmica JSON/CSV i exportació JSON/CSV, amb `x-admin-token`; proves REST executades al CI i en local (16/16) |
| RAD-6 — Capa de dades | ✅ |
| Docker + Nginx + desplegament | ✅ CI amb 38 proves, gate per `workflow_run` i health-check post-deploy |

L'anàlisi detallada, els errors coneguts i el pla de treball per blocs són a
[`docs/00-auditoria-i-pla.md`](docs/00-auditoria-i-pla.md). La resta d'entregables
(visió, UX/UI, arquitectura i protocol, accés a dades i backlog) són a [`docs/`](docs/README.md).

## 4. Instruccions d'execució

### 4.1. Aplicació web (Vue 3 + Vite)

**Requisits:** Node.js `^22.18.0` o `>=24.12.0` i npm.

1. `cd frontend`
2. `npm install`
3. `npm run dev` → `http://localhost:5173`

Build de producció: `npm run build` (sortida a `frontend/dist`).

> El proxy de Vite apunta a `http://game-service:3000`, un nom que només resol dins la xarxa de Docker Compose. Per executar el frontend fora de Docker, canvia els `target` de `/api`, `/ws` i `/manager` a `http://localhost:3000`, `ws://localhost:3000` i `http://localhost:4000`.

### 4.2. Servei de joc (Node.js + Express + WebSocket)

**Requisits:** Node.js 22+ i una instància MySQL accessible.

1. `cd game-service`
2. `npm install`
3. Exporta les variables d'entorn (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `PORT`). El projecte no fa servir dotenv.
4. `npm run dev` (o `npm start`)

El servidor escolta a `PORT` (3000 per defecte), exposa `/api/...` i `/health`, i accepta WebSockets a `/ws`.

Proves d'integració (cal el stack en marxa i MySQL):

```bash
cd game-service
npm test    # 38 proves de gestor + API HTTP + WebSocket (cal el stack en marxa)
```

Per defecte apunten a `http://localhost:8080`. Si el stack de desenvolupament no publica el 8080, sobreescriu-los:

```bash
API_BASE_TEST=http://localhost:5173 \
WS_URL_TEST=ws://localhost:5173/ws \
MANAGER_VIA_NGINX=http://localhost:5173/manager \
npm test
```

Detalls a `doc/gestor_microservicios_cambios.md`.

Variables opcionals per al registre al gestor:

| Variable | Per defecte | Funció |
|---|---|---|
| `SERVICE_MANAGER_URL` | — | URL del gestor; si no s'informa, el registre es desactiva |
| `SERVICE_NAME` | `game` | Nom amb què es registra el servei |
| `SERVICE_URL` | `http://game-service:${PORT}` | URL interna que anuncia el servei |
| `SERVICE_HEALTH` | `/health` | Ruta de salut |
| `HEARTBEAT_MS` | `15000` | Interval de re-registre |
| `WS_ALLOWED_ORIGINS` | — | Origens extra permesos al handshake `/ws`, separats per comes; també s'accepten origen absent i mateix hostname. Loopback (`localhost`, `127.0.0.1`, `::1`) només s'accepta automàticament si `NODE_ENV !== 'production'`; en producció cal same-host o llistar-ho aquí |
| `VOTE_TIMEOUT_MS` | `60000` | Timeout de votació en ms per als modes `clasic` i `impostor`; el temporitzador és en memòria (no sobreviu a un reinici) |
| `CONTRARELLOTGE_TIMEOUT_MS` | `8000` | Termini de cada pregunta en ms al mode `contrarellotge`; també en memòria. El client rep el valor a `durada_vot_ms` |

### 4.3. Gestor de microserveis

1. `cd service-manager`
2. `npm install`
3. `npm start` → `http://localhost:4000`

Variables opcionals:

| Variable | Per defecte | Funció |
|---|---|---|
| `PORT` | `4000` | Port del gestor |
| `HEALTH_INTERVAL_MS` | `15000` | Interval de comprovació de salut |
| `HEALTH_TIMEOUT_MS` | `2000` | Timeout de cada comprovació |
| `CORS_ORIGIN` | — | Activa CORS per a un origen concret |

API del gestor:

| Mètode | Ruta | Funció |
|---|---|---|
| `POST` | `/services/register` | Registra o refresca un servei (`name`, `url`, `health`) |
| `GET` | `/services` | Llista tots els serveis amb `status` i `lastSeen` |
| `GET` | `/services/:name` | Consulta un servei |
| `DELETE` | `/services/:name` | Elimina un servei |
| `GET` | `/health` | Salut del propi gestor |

El gestor és un **registre**, no un proxy: no enruta el tràfic del joc. Caddy termina TLS i fa
`reverse_proxy frontend:80`; Nginx, dins del contenidor `frontend`, és l'únic proxy d'aplicació
(`/api`, `/ws`, `/manager`).

Pendent per complir M9: autenticació per password, arrencada/aturada de serveis, consulta de logs i alertes d'error (vegeu [`docs/00-auditoria-i-pla.md`](docs/00-auditoria-i-pla.md), bloc C).

### 4.4. Aplicació Unity (implementat, pendent de validació a Unity Hub)

Projecte a `Unity/My project/`, creat amb **Unity 6.3 LTS (`6000.3.28f1`)**; la versió exacta és
a `Unity/My project/ProjectSettings/ProjectVersion.txt`. Inclou:

- **Interfície UI Toolkit (`Assets/UI/`)**: quatre pantalles (`AccessScreen`, `LobbyScreen`,
  `QuestionScreen`, `ResultsScreen`), quatre components reutilitzables i fulls USS.
- **Lògica i comunicació (`Assets/Scripts/`)**: configuració centralitzada (`NetworkConfig`),
  HTTP (`HttpClient` + `GameApiService`), WebSocket (`WebSocketClient` amb `NativeWebSocket` +
  `GameSocketService`, amb token de reconnexió), estat i navegació (`GameState`, `GameManager`,
  `ScreenManager`) i controladors per pantalla.
- **Escena preparada (`Assets/Scenes/SampleScene.unity`)**: GameObject `GameApp` amb `UIDocument`,
  `WebSocketClient`, `GameManager` i `Assets/UI/NetworkConfig.asset` enllaçats.

Per obrir-lo: Unity Hub → `Add project from disk` → seleccionar `Unity/My project`, obrir
`Assets/Scenes/SampleScene.unity`, revisar l'entorn a `Assets/UI/NetworkConfig.asset` (`Local` o
`Remot`) i prémer `Play`. Les instruccions detallades, dependències, taula UXML → endpoints i
limitacions del backend són a [`Unity/My project/Assets/UI/README.md`](Unity/My%20project/Assets/UI/README.md);
el disseny, a [`docs/02-ux-ui.md`](docs/02-ux-ui.md).

Carpetes com `Library/`, `Temp/`, `Logs/` i `UserSettings/` estan al `.gitignore` (es regeneren
soles), i només es versionen `Assets/`, `Packages/` i `ProjectSettings/`.

### 4.5. Aplicació Electron

El client d'escriptori és a `electron/` i no duplica la interfície: obre la SPA de `frontend/`
servida per Vite (desenvolupament) o per Nginx/Caddy (producció) amb `win.loadURL(APP_URL)`.
Així `/api`, `/ws` i `sessionStorage` es comporten igual que al navegador; no cal modificar Vue
ni desactivar `webSecurity`.

```bash
cd electron
npm install
npm start                                                             # stack dev, :5173
HOW_MUCH_URL=https://grup2howmuch.dam.inspedralbes.cat npm start      # producció
```

`HOW_MUCH_URL` es llegeix a l'arrencada de l'app, no en compilar l'instal·lador: per a un usuari
que obre l'executable directament cal posar la URL de producció com a valor per defecte o en un
accés directe. `npm run package` i `npm run make` generen l'artifat amb Electron Forge; només
s'ha configurat `maker-zip` per a `darwin`/`win32`, i el fitxer `electron/assets/icon.png` que
referencia `main.js` encara s'ha d'afegir.

## 5. Desplegament del servidor amb Docker Compose

**Requisits:** Docker i Docker Compose.

1. Clonar el repositori:

   ```bash
   git clone https://github.com/inspedralbes/tr1-dam-equip2.git
   cd tr1-dam-equip2
   ```

2. Configurar les variables d'entorn:

   ```bash
   cp .env_example .env
   ```

   `.env_example` ja porta els valors que crea `database/init.sql` (`HowMuch` / `node_user` / `node_pass`). Si canvies la BD o l'usuari, fes que `.env` coincideixi.

3. Inicialitzar la base de dades. La imatge XAMPP no executa automàticament `/docker-entrypoint-initdb.d`:

   ```bash
   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/init.sql
   ```

   Si el volum `xampp_mysql` és antic, el desplegament aplica automàticament les cinc migracions
   idempotents vigents mitjançant `scripts/db-compat.sh`, en aquest ordre i amb fail-fast. També les
   pots llançar a mà si cal:

   ```bash
   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/2026-11-17_rejoin_token.sql
   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/2026-11-17_bigint_preguntas.sql
   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/2026-11-19_pregunta_imagen.sql
   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/2026-11-22_pregunta_duplicados_unique.sql
   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/2026-11-22_respuesta_valor_bigint.sql
   ```

   No apliquis `2026-11-15_rollback_rejoin_token.sql` amb aquest codi: el deixaria sense columna on
   desar el token.

4. Iniciar els serveis:

   ```bash
   docker compose up -d --build
   docker compose ps
   ```

**Desplegament amb gate.** Un `push` a `main` (o a `develop`) executa
`.github/workflows/ci.yml` (`node --check`, build del frontend, 38 proves d'integració i 12 proves unitàries + 4 de REST amb MySQL 8 efímer).
`.github/workflows/deploy.yml` **no** escolta `push` directe: s'enganxa amb `workflow_run` quan CI
acaba amb èxit, només si l'esdeveniment és `push` i la branca és `main`. Té `environment: production`,
`concurrency`, `timeout-minutes` i requereix aprovació manual configurada com a *Required reviewers*
a GitHub → Settings → Environments → production (el YAML no la força). L'ordre SSH és:

```bash
cd "$DEPLOY_PATH" && git sparse-checkout set --no-cone '/*' '!/Unity/' \
  && git fetch origin main && git checkout "$HEAD_SHA" \
  && sh scripts/db-compat.sh \
  && docker-compose up -d --build && sh scripts/health-check.sh
```

El `sparse-checkout` exclou `Unity/` (client d'escriptori) del working tree del servidor: es
versiona, però no es desplega. El `checkout` utilitza el SHA exacte `workflow_run.head_sha` auditat
pel CI, no un `main` mòbil. `db-compat.sh` és l'única migració automàtica: aplica, en ordre i amb
fail-fast, cinc migracions idempotents (token, `BIGINT` de `PREGUNTA`, imatges, `UNIQUE` de pregunta
per categoria i `BIGINT` de `RESPUESTA`). El codi actual sempre desa el token i els volums antics
arriben a l'esquema de `init.sql`; la resta de fitxers de `database/migrations/` són històrics.
`health-check.sh` verifica `/api/health` (`adminConfigured`), `/api/health/db` (`SELECT 1`),
`/health`, `/manager/health` i el handshake `/ws` (101) amb un `Origin` permès i reintents; si
falla, el desplegament falla. Les 38 proves s'han executat el 18/11 i de nou el 22/11 en el stack de
desenvolupament local amb **38/38 OK**; el CI les executa amb MySQL 8 efímer. Detalls, rollback i
recreació de la BD a
[`docs/06-desplegament-i-operacions.md`](docs/06-desplegament-i-operacions.md).

**Adreces en producció:** entrypoint públic amb Caddy (TLS) a
`https://grup2howmuch.dam.inspedralbes.cat` (fallback de la URL del workflow; es pot substituir amb
el secret `PRODUCTION_URL`); en local, frontend a `http://localhost:8080`, gestor de microserveis a
`http://127.0.0.1:4000`, MySQL a `127.0.0.1:3306`, panell XAMPP a `http://localhost:8081`. El servei
de joc no publica el port 3000: Caddy termina TLS i fa `reverse_proxy frontend:80`, i Nginx (dins
del contenidor `frontend`) és qui proxya `/api`, `/ws` i `/manager`.

Nginx enruta:

| Ruta pública | Destí |
|---|---|
| `/api/...` | `http://game-service:3000/api/...` |
| `/ws` | `ws://game-service:3000/ws` |
| `/manager/...` | `http://service-manager:4000/...` |
| `/` | build estàtic del frontend |

`game-service` s'auto-registra al gestor en arrencar i reenvia el registre cada 15 s. El gestor comprova la salut de cada servei registrat i actualitza `status` (`online`/`offline`) i `lastSeen`. En aturar-se netament, `game-service` elimina la seva entrada del gestor.

**Desenvolupament amb hot reload:**

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
```

Frontend a `http://localhost:5173`.

**Aturar els serveis:**

```bash
docker compose down
```

No usis `docker compose down -v` si vols conservar el volum `xampp_mysql`.

## 6. Adreces del projecte

| Recurs | Adreça |
|---|---|
| Repositori Git | https://github.com/inspedralbes/tr1-dam-equip2 |
| Servidor desplegat | `https://grup2howmuch.dam.inspedralbes.cat` (fallback; configurable amb `PRODUCTION_URL`) |
| Documentació tècnica | [`docs/`](docs/README.md) i [`doc/`](doc/) |
| Documentació API | [`docs/03-arquitectura-i-protocol.md`](docs/03-arquitectura-i-protocol.md) |
| Backlog | [`docs/05-product-backlog.md`](docs/05-product-backlog.md) |

## 7. Prototips i wireframes

- **Prototip Penpot:** https://design.penpot.app/?screen=viewer&file-id=542abcb8-15f9-80f7-8008-e218ff318ec5&page-id=542abcb8-15f9-80f7-8008-e218ff318ec6&section=interactions&frame-id=3cf2c47a-ca39-80a0-8008-e21e23cfe49d&index=10
- **Exportació dels dissenys:** `doc/WireFrame.penpot`
- **Wireframes i flux d'usuari:** [`docs/02-ux-ui.md`](docs/02-ux-ui.md)
- **Captures i esquema de BBDD:** `doc/`

## 8. Estructura del repositori

```text
tr1-dam-equip2/
├── game-service/         # API HTTP + WebSocket (Express, ws)
│   ├── Dockerfile
│   ├── Dockerfile.dev
│   └── tests/            # 38 proves d'integració (npm test)
├── service-manager/      # Registre de microserveis (Express)
│   └── dockerfile
├── frontend/             # Client web Vue 3 + Vite + Vuetify + Pinia
│   ├── Dockerfile
│   └── Dockerfile.dev
├── electron/             # Client d'escriptori: obre la mateixa SPA per HTTP
│   ├── main.js
│   ├── forge.config.js
│   └── package.json
├── database/             # Esquema, migracions i dades de prova (MySQL)
├── Unity/My project/     # Client Unity 6.3 LTS (6000.3.28f1) + UI Toolkit
├── docs/                 # Entregables del projecte i auditoria
├── doc/                  # Guies operatives, wireframes i esquema de BBDD
├── prueba/               # Scripts de prova antics (fora de l'aplicació)
├── docker-compose.yml
├── docker-compose.dev.yml
├── Caddyfile                 # TLS i reverse_proxy a frontend:80
├── scripts/                  # db-compat.sh i health-check.sh
├── .github/workflows/        # ci.yml i deploy.yml (workflow_run)
├── .env_example
└── README.md
```

El client Unity + UI Toolkit és a `Unity/My project/` i tots dos clients consumeixen el mateix
protocol WebSocket documentat a
[`docs/03-arquitectura-i-protocol.md`](docs/03-arquitectura-i-protocol.md).

---

**Projecte desenvolupat per:** grup2  
**Curs acadèmic:** 2026-2027  
**Última actualització:** Novembre de 2026
