# Desplegament i operacions

## 1. Com es desplega

El desplegament ja **no** el dispara directament un `push`. Un `push` a `main` (o a `develop`)
executa `.github/workflows/ci.yml`; quan aquest acaba amb èxit a `main`, `.github/workflows/deploy.yml`
s'hi enganxa amb `workflow_run`, espera l'aprovació de l'entorn `production` i entra per SSH al
servidor per executar:

```bash
cd "$DEPLOY_PATH"
git sparse-checkout set --no-cone '/*' '!/Unity/'
git fetch origin main
git checkout "$HEAD_SHA"
sh scripts/db-compat.sh
# Builds seqüencials: el frontend npm install pot morir per OOM si es
# construeixen les quatre imatges en paral·lel (exit 137).
docker-compose build game-service
docker-compose build service-manager
docker-compose build frontend
docker-compose up -d --no-build
sh scripts/health-check.sh
```

Què implica:

| Pas | Motiu / conseqüència |
|---|---|
| `git sparse-checkout set --no-cone '/*' '!/Unity/'` | Configura el working tree del servidor per excloure `Unity/`: el client d'escriptori es versiona a `develop`/`main`, però no s'ha de desplegar. És idempotent i s'executa abans del `fetch`/`checkout` perquè la primera vegada el servidor encara no té res descarregat. La resta de fitxers (i els build de Docker) no canvien: cap Dockerfile fa servir `Unity/` com a context |
| `git fetch origin main` + `git checkout "$HEAD_SHA"` | Desplega exactament el SHA que va passar el CI (`workflow_run.head_sha`), no un `main` mòbil que pot haver canviat mentre esperava l'aprovació. El checkout deixa el HEAD separat; els propers deploys fan fetch i checkout d'un altre SHA. Comprova `git status` si el directori té canvis locals |
| `db-compat.sh` | Aplica les set migracions idempotents vigents, en ordre i amb fail-fast: `2026-11-17_rejoin_token.sql` (columna, `UUID()`, `NOT NULL`, índex únic), `2026-11-17_bigint_preguntas.sql` (`PREGUNTA` a `BIGINT`), `2026-11-19_pregunta_imagen.sql` (`imagen_*`), `2026-11-22_pregunta_duplicados_unique.sql` (`UNIQUE (enunciat, id_categoria)`), `2026-11-22_respuesta_valor_bigint.sql` (`RESPUESTA.valor_estimat` a `BIGINT`), `2026-11-25_idea_party_fase2.sql` i `2026-11-25_idea_party_fase3.sql` (taules `IDEA_*`). Després executa `scripts/db-compat-check.sql`, de només lectura, que verifica la forma de l'esquema IDEA i aborta abans del build si no coincideix. És l'**única** migració automàtica; si el contenidor no existeix no fa res. Si alguna falla, el job falla i **no** es reconstrueix el stack |
| `build <servei>` (un a un) + `up -d --no-build` | Reconstrueix les imatges seqüencialment i recrea els contenidors sense tornar-les a construir. Evita el pic de memòria de `up -d --build`, que construeix les quatre imatges en paral·lel i pot fer que el `npm install` del frontend acabi amb exit 137 (OOM) en una VM petita. Els serveis estan caiguts o servint la versió vella mentre dura la construcció |
| `health-check.sh` | Comprova amb reintents (30 × 2 s per endpoint) `/api/health` (inclòs `adminConfigured:true`), `/api/health/db` (`SELECT 1`), `/idea-party/api/health` i `/idea-party/api/health/db` (7 taules `IDEA_*`), `/health` (directe del gestor), `/manager/health` (via Nginx) i els handshake `/ws` i `/idea-party/ws` (HTTP 101) amb un `Origin` permès. Si alguna falla, el job de deploy falla explícitament; no llegeix `.env` ni secrets |

Per comprovar la exclusió al servidor: `git -C "$DEPLOY_PATH" sparse-checkout list` ha de mostrar
`/*` i `!/Unity/`. Per tornar a materialitzar el directori en un entorn que no sigui producció:
`git -C "$DEPLOY_PATH" sparse-checkout disable`.

Més enllà d'aquest pas de compatibilitat, el workflow **no** aplica altres migracions. Les de
`database/migrations/` que no siguin les set vigents (les històriques del 15/11 i la de rangos del
24/11, que requereix finestra sense partides) s'han d'aplicar a mà (vegeu §3). La verificació
automàtica posterior la fa `scripts/health-check.sh` (§6) i la verificació funcional segueix sent
manual (§6); les proves les executa el workflow de CI (vegeu §1.1).

> **Nota històrica.** Entre el 13 i el 15 de novembre el workflow va portar migracions automàtiques,
> `--ff-only`, aturada prèvia del servei i un `healthcheck.sh`. Tot això es va revertir amb la resta
> dels canvis funcionals; si es vol recuperar, és al commit `ce18650`. El `db-compat.sh` actual és
> hereu del pas de compatibilitat que es va afegir després del revert: primer feia nullable la
> columna perquè el codi sense token pogués inserir, i des del 17/11 aplica la migració definitiva
> perquè el codi sempre desa el token.

### 1.1 CI i gate de desplegament

| Workflow | Quan corre | Què fa |
|---|---|---|
| `.github/workflows/ci.yml` (`name: CI`) | `push` i `pull_request` a `main` i `develop` | Node 24.12; `node --check` de tots els `.js` de serveis i tests (inclòs `service-manager/tests`), `npm run build` del frontend, `npm --prefix service-manager test` (gestor amb un Docker fals, sense Docker real) i un job d'integració amb MySQL 8 efímer, `service-manager` i `game-service` en marxa, que executa `npm test` (43 proves d'integració), 12 proves unitàries i 4 de REST (`DADES_INTEGRATION=1`) |
| `.github/workflows/deploy.yml` | `workflow_run` del workflow `CI` quan acaba | Només si `conclusion == success`, `event == push` i `head_branch == main`; `environment: production`, `concurrency: production-deploy` (sense cancel·lar en curs) i `timeout-minutes: 20`; SSH, `db-compat.sh` + check d'esquema, builds seqüencials de les quatre imatges i `health-check.sh` |

El job de deploy té `environment: production` i la URL del lloc és literal
`https://grup2howmuch.dam.inspedralbes.cat`. **No s'hi pot fer servir `secrets.PRODUCTION_URL`**:
el context `secrets` no és vàlid a `environment.url` i GitHub rebutja el workflow sencer amb
`Unrecognized named-value: 'secrets'` (llavors no es crea cap run de deploy). Si cal personalitzar
la URL, feu servir el context `vars` o una cadena literal. **L'aprovació manual s'ha de configurar a
GitHub → Settings → Environments → production → Required reviewers**: el YAML declara l'entorn però
no pot forçar revisors; si no n'hi ha cap configurat, el desplegament pot continuar sense aprovació.
Si un `push` a `main` falla a CI, no hi ha desplegament.

El recompte actual de `game-service/tests/microservices.test.js` és **43 `await test(`**
(integració, amb MySQL i els serveis en marxa). Les passes documentades són **38/38 OK** els dies
18/11 i 22/11 (amb 38 proves) i **43/43 OK** el 23/11 amb el tercer mode; la combinació de 43
proves d'integració més les 10 del gestor després d'aquesta fusió encara no s'ha reexecutat en aquest
entorn, i el CI és qui l'ha d'executar. A banda, `dades.test.js`
té 12 proves unitàries i 4 de REST (**16/16** amb `DADES_INTEGRATION=1`); el gestor aporta a més
les seves proves amb un Docker fals (`npm --prefix service-manager test`). Això no substitueix la
validació de CI, producció ni Unity Play.

## 2. Requisits previs del servidor

- Directori de desplegament amb el repositori en `main` i **net** (`git status` buit).
- `.env` propi (no versionat) amb `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`,
  `DB_PASSWORD`, `NODE_ENV=production` i **`MANAGER_PASSWORD`** (obligatori en producció per al
  pla de control; vegeu §2.1). `.env_example` només en té la línia comentada, sense valor.
- Variables opcionals del servei de joc: `WS_ALLOWED_ORIGINS` (llista d'orígens permesos al
  handshake `/ws`, separats per comes; per defecte s'accepten origen absent i mateix *hostname*; el
  loopback només s'accepta automàticament si `NODE_ENV !== 'production'`) i `VOTE_TIMEOUT_MS`
  (timeout de votació en ms; per defecte 60000). El temporitzador és en memòria: si el procés es
  reinicia, es perd.
- Base de dades inicialitzada alguna vegada:
  `docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/init.sql`.
- Docker i Docker Compose disponibles per a l'usuari SSH.

### 2.1 Pla de control del gestor (M9)

`service-manager` ja no és només un registre en memòria: afegeix un **pla de control REST** sobre
el socket de Docker. El gestor executa el **CLI de Docker** (`docker-cli`, instal·lat a la imatge a
partir del paquet oficial d'Alpine). `docker-compose.yml` munta
`${DOCKER_HOST_SOCKET:-/var/run/docker.sock}` en `/var/run/docker.sock` **només** en aquest servei,
sense `privileged`, sense publicar cap port nou (segueix a `127.0.0.1:4000` i al proxy `/manager`)
i amb el contenidor del socket protegit per password i allowlist. En Docker **rootless** cal definir
`DOCKER_HOST_SOCKET` al `.env` amb la ruta real de l'usuari (per exemple
`/run/user/1000/docker.sock`); si no, el muntatge crea un directori buit i les ordres responen
"Docker no disponible". MySQL, el panell XAMPP i el socket **no** s'exposen a Internet. No muntar
el socket a `game-service`, al frontend ni al stack de demo.

| Variable | Paper |
|---|---|
| `MANAGER_PASSWORD` (obligatòria en producció) | Clau del pla de control. S'envia com a capçalera `x-manager-password` a les peticions de control i també a `POST /services/register` i `DELETE /services/:name`. El mateix valor es passa a `game-service` com a `SERVICE_MANAGER_PASSWORD` per al seu heartbeat. Si falta amb `NODE_ENV=production`, aquestes rutes responen 503 (fallada tancada); `GET /health`, `GET /services` i `GET /manager/health` es mantenen públics. Fora de producció hi ha un *fallback* obert per al desenvolupament i la CI |
| `MANAGED_SERVICES_JSON` | Allowlist JSON dels contenidors que el gestor pot manipular. Només aquests noms són acceptats per `start`/`stop`/`restart`/`status`/`logs`/`alerts`; qualsevol altre és rebutjat |
| `DOCKER_HOST_SOCKET` | Ruta del socket a l'host muntada al gestor. Per defecte `/var/run/docker.sock`; en rootless, `/run/user/<uid>/docker.sock` |
| `DOCKER_COMMAND_TIMEOUT_MS` | Timeout opcional de les ordres Docker (per defecte 5000 ms, dins del rang 5000–60000) |
| `LOG_TAIL_LINES` | Nombre opcional d'últimes línies retornades per `logs` (per defecte 30, màxim 1000) |

Endpoints de control (sota el prefix `/manager` quan s'hi accedeix des del navegador):

| Mètode | Ruta | Acció |
|---|---|---|
| `POST` | `/services/:name/start` | Arrenca el contenidor de l'allowlist |
| `POST` | `/services/:name/stop` | L'atura |
| `POST` | `/services/:name/restart` | El reinicia |
| `GET` | `/services/:name/status` | Estat del contenidor |
| `GET` | `/services/:name/logs` | Últimes `LOG_TAIL_LINES` línies |
| `GET` | `/services/:name/alerts` | Alertes del servei |

Totes exigeixen la capçalera `x-manager-password` i un `:name` present a l'allowlist; el registre i
la baixa (`POST /services/register`, `DELETE /services/:name`) també la exigeixen. `GET /health`,
`GET /services`, `GET /manager/health` continuen sent públics; de tots els endpoints del gestor,
aquests són els únics que `scripts/health-check.sh` comprova (variants directa i via `/manager` de
`/health`): el script
**no** envia la password ni cap credencial. Tampoc s'ha de registrar la capçalera en logs.

El Compose base defineix `NODE_ENV=production` al gestor, així que cal `MANAGER_PASSWORD` també en el
stack de desenvolupament que l'hereta; si no, `game-service` no pot registrar-s'hi. La CI no defineix
`NODE_ENV` i fa servir el *fallback* de desenvolupament, sense secrets de producció.

Les operacions de control s'han de fer amb `curl` des del servidor o des de l'app admin; no formen
part del protocol del joc.

L'app admin integrada amb aquesta REST és el client Unity de `Unity/node_docker/unity` (`unity/`,
Unity `6000.6.0f1`): `UnityWebRequest`, configuració a `Assets/Resources/ServiceManagerConfig.asset`
i interfície a `Assets/UI/menu.uxml`. El seu `servidor.js` de demostració i l'adaptació antiga de
`Unity/My project/Assets/Admin/NodeDocker/` són referència històrica: no s'han d'arrencar contra el
Docker de producció ni substituir `service-manager/`.

> **Advertiment de seguretat.** El socket de Docker equival a root de l'host. La password,
> l'allowlist i el fet de no publicar el port redueixen el risc, però qualsevol persona amb la clau
> pot controlar els contenidors autoritzats. Canvia la clau si ha pogut quedar exposada i no passis
> secrets a `scripts/health-check.sh`.

## 3. Migracions

- Viuen a `database/migrations/` i s'ordenen pel nom: `YYYY-MM-DD_descripcio.sql`.
- **No s'apliquen automàticament**, amb una excepció: `scripts/db-compat.sh` executa, en ordre i amb
  fail-fast, `2026-11-17_rejoin_token.sql`, `2026-11-17_bigint_preguntas.sql`,
  `2026-11-19_pregunta_imagen.sql`, `2026-11-22_pregunta_duplicados_unique.sql` i
  `2026-11-22_respuesta_valor_bigint.sql` a cada desplegament. La resta es llancen a mà contra el
  contenidor de MySQL.
- **Han de ser idempotents** igualment: consulten `information_schema` abans de fer DDL i es poden
  executar una vegada i una altra sense efecte.
- Aplicar-les:

  ```bash
  docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/FITXER.sql
  ```

- `database/init.sql` només s'executa en un volum nou. Un contenidor XAMPP ja creat
  **no** el torna a llegir encara que estigui muntat a `/docker-entrypoint-initdb.d`.

### 3.1 Migracions presents

| Fitxer | Què fa | Quan s'aplica |
|---|---|---|
| `2026-11-17_rejoin_token.sql` | Afegeix `PARTICIPANTS.rejoin_token`, omple les files antigues amb `UUID()`, la deixa `NOT NULL` i crea l'índex únic | **Automàticament** a cada desplegament, via `scripts/db-compat.sh`. Idempotent i sense efecte si ja hi és |
| `2026-11-17_bigint_preguntas.sql` | Passa `PREGUNTA.resposta_correcta`, `minimo` i `maximo` a `BIGINT` | **Automàticament** a cada desplegament, via `db-compat.sh`, després de la del token. Idempotent i sense efecte si ja hi és |
| `2026-11-19_pregunta_imagen.sql` | Afegeix `PREGUNTA.imagen_url`, `imagen_keyword` i `imagen_alt`, i omple els metadats de les 15 preguntes inicials | **Automàticament** a cada desplegament, via `db-compat.sh`, en tercer lloc. Idempotent i sense efecte si ja hi és; la imatge final la resol Unsplash de forma opcional |
| `2026-11-22_pregunta_duplicados_unique.sql` | Reassigna les `RONDA` de duplicats exactes i afegeix `UNIQUE (enunciat(190), id_categoria)` per evitar preguntes repetides en importar | **Automàticament** a cada desplegament, via `db-compat.sh`, en quart lloc. Idempotent; no esborra files alienes i aborta si hi ha col·lisions de prefix |
| `2026-11-22_respuesta_valor_bigint.sql` | Passa `RESPUESTA.valor_estimat` de `INT` a `BIGINT` | **Automàticament** a cada desplegament, via `db-compat.sh`, en cinquè lloc. Idempotent i sense efecte si ja hi és |
| `2026-11-25_idea_party_fase2.sql` | Crea `IDEA_PARTIDA`, `IDEA_JUGADOR`, `IDEA_TABLERO` i `IDEA_CASILLA` amb `IF NOT EXISTS` | **Automàticament** via `db-compat.sh`, en sisè lloc (D-20). No repara taules existents amb forma derivada: ho detecta `db-compat-check.sql` |
| `2026-11-25_idea_party_fase3.sql` | Crea `IDEA_TURNO`, `IDEA_PREGUNTA` i `IDEA_RESPUESTA` amb `IF NOT EXISTS` | **Automàticament** via `db-compat.sh`, en setè i darrer lloc (D-20). Depèn de Fase 2 per les FK |
| `2026-11-24_rangos_preguntas_descentradas.sql` | Descentra els rangs de les preguntes 16-499: manté `resposta_correcta` i mou `minimo`/`maximo` (id parell ~25 %, imparell ~75 %) | **Manual**; no l'aplica `db-compat.sh` perquè és un canvi de dades, no d'esquema (D-20 no l'afegeix al desplegament). Idempotent i amb guarda per enunciat i valors antics |
| `2026-11-15_compat_rejoin_token_nullable.sql` | Fa nullable `PARTICIPANTS.rejoin_token`; no elimina res | Històric. Ja **no** s'aplica automàticament; el substitueix la migració del 17/11 |
| `2026-11-15_rollback_rejoin_token.sql` | Elimina `PARTICIPANTS.rejoin_token` i el seu índex únic i torna `RESPUESTA.id_participant` a `RESTRICT` | Manual i opcional, **incompatible** amb el codi actual: el deixaria sense poder desar el token |

La migració de rangs del 24/11 és de dades i **no** entra a `db-compat.sh`: s'ha de llançar a mà,
en una finestra sense sales actives (una ronda oberta té el rang a memòria). No sobrescriu les
preguntes editades per un administrador perquè la guarda comprova enunciat i valors antics, i una
segona execució no fa res.

Per a un volum antic, `db-compat.sh` aplica les set migracions vigents en ordre i després verifica
la forma de l'esquema IDEA amb `scripts/db-compat-check.sql`; no cal executar-les a mà.
Si cal llançar alguna manualment (diagnòstic, per exemple):

```bash
docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root \
  < database/migrations/2026-11-17_bigint_preguntas.sql
```

Gràcies al `db-compat.sh`, l'ordre entre desplegar i migrar les set migracions vigents ja no
importa. Si
el job falla a `db-compat.sh`, el stack **no** es reconstrueix: arregla el MySQL i torna a llançar el
desplegament, o aplica el fitxer a mà:

```bash
docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root \
  < database/migrations/2026-11-17_rejoin_token.sql
```

Si vols l'esquema exactament igual que `init.sql`, no cal fer res més: `init.sql` ja inclou la
columna `NOT NULL` amb índex únic. No llancis el rollback del 15/11 mentre el codi actual estigui
desplegat.

## 4. Recrear la base de dades (entorn de prova)

Aquest entorn és de demostració i les dades no són importants. Si el esquema ha derivat
o una migració falla, és més ràpid recrear-lo que depurar-lo:

```bash
cd "$DEPLOY_PATH"
docker compose exec -T xampp /opt/lampp/bin/mysql -u root -e "DROP DATABASE IF EXISTS HowMuch;"
docker compose exec -T xampp /opt/lampp/bin/mysql -u root < database/init.sql
docker compose up -d
```

Conseqüències: es perden partides, participants i respostes. Les sales actives viuen a la
memòria de `game-service`, així que els jugadors connectats no cauen, però les partides en
curs queden sense files a la BD. No fer-ho amb gent jugant.

## 5. Rollback

| Escenari | Acció |
|---|---|
| El deploy falla durant el `build` o el `up` | `docker compose up -d` al servidor arrenca amb les imatges anteriors si encara existeixen; si no, cal tornar a construir des del commit anterior |
| El deploy falla a `db-compat.sh` o al check d'esquema | El stack **no** s'ha reconstruït i el codi vell continua servint. Arreglar MySQL (`docker start xampp_container2`, comprovar que root no demana contrasenya); si és el check de forma, comparar la definició real de les taules `IDEA_*` amb `init.sql` i corregir-la a mà, i tornar a llançar el workflow |
| Cal tornar a una versió anterior del codi | `git revert` (o `git reset` sobre `main`) i deixar que el workflow desplegui. Revisa si la reversió toca `database/init.sql`; les set migracions vigents no es desfan soles |
| Host desconnectat i sala bloquejada | El codi actual transfereix el rol al primer jugador connectat al cap de 60 s (`TEMPS_GRACIA`). Si l'host original torna abans, conserva el rol. No cal cap acció manual |
| Vols l'esquema igual que `init.sql` | No executis cap rollback: `init.sql` ja inclou el token, els `BIGINT`, les columnes d'imatge, l'índex únic de pregunta i les set taules `IDEA_*`. En un volum antic aplica les set migracions vigents (§3.1); el rollback del 15/11 és incompatible amb el codi actual |

Regla: **les migracions no s'esborren mai**; es corregeixen amb una de nova.

## 6. Verificació després del deploy

El workflow ja executarà `sh scripts/health-check.sh` al servidor (§1); les ordres següents són la
comprovació manual equivalent i ampliada:

```bash
sh scripts/health-check.sh                       # /api, /idea-party/api, /health, /manager/health i /ws (101)

curl -fsS http://127.0.0.1:8080/api/health      # { ok: true, rooms: N }
curl -fsS http://127.0.0.1:8080/manager/health
# El WebSocket ha de respondre 101
curl -isS -o /dev/null -w '%{http_code}\n' \
  -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' \
  http://127.0.0.1:8080/ws
```

En producció, Caddy termina TLS (`Caddyfile`, `reverse_proxy frontend:80`) i Nginx, dins del
contenidor `frontend`, és qui publica `/api`, `/ws` i `/manager`. El `health-check.sh` envia un
`Origin` permès (`http://127.0.0.1:8080`, el mateix *hostname* de l'Host) al handshake `/ws` per
exercitar la verificació del servidor; no canviar aquest `Origin` ni la lògica de reintents sense
revisar el script. Les rutes de control del gestor (§2.1) no es comproven aquí perquè exigeixen
`x-manager-password`: s'han de provar a mà amb la clau del servidor, sense deixar-la als logs.

`/api/health` no toca la BD: que respongui `ok` no garanteix que l'esquema o el `.env` siguin
correctes. Per comprovar-ho, crea una sala o mira els logs de `game-service`.

Si el gestor contra el qual es proven les integracions té `MANAGER_PASSWORD` (per exemple la stack
de desenvolupament amb `NODE_ENV=production`), cal dir-li a la suite on és i quina clau de prova ha
d'enviar a `POST/DELETE /services`:

```bash
MANAGER_TEST_URL=http://127.0.0.1:4000 \
MANAGER_TEST_PASSWORD=<clau_de_prova> \
API_BASE_TEST=http://localhost:5173 \
WS_URL_TEST=ws://localhost:5173/ws \
MANAGER_VIA_NGINX=http://localhost:5173/manager \
npm --prefix game-service test
```

`MANAGER_TEST_PASSWORD` ha de ser el mateix valor que el `MANAGER_PASSWORD` del gestor; no és una
clau arbitrària. Sense `MANAGER_TEST_URL`/`MANAGER_TEST_PASSWORD` el comportament és l'habitual (el
gestor obert del CI), així que el workflow no necessita cap canvi. No desis aquest valor a scripts
versionats ni a logs.

Comprovacions manuals:

1. Crear una sala des del navegador i veure el codi.
2. Al lobby, comprovar que el resum mostra categoria, rondes, mode, aforament i temps, i que només
   l'host veu actiu «Editar partida». Canviar els valors, verificar que tots els clients reben el
   `ROOM_STATE` nou i que les rondes es regeneren abans d'iniciar.
3. Entrar-hi des d'una segona finestra o des del client Unity (`Unity/My project/`, amb
   `NetworkConfig.asset` en `Local` i validat prèviament a Unity Hub).
4. Jugar una ronda completa i comprovar que la classificació coincideix a les dues pantalles.
5. Recarregar (F5) una finestra enmig de la ronda: ha de tornar a la mateixa partida, amb la
   pregunta i, si ja havia respost, el botó desactivat. Tancar la pestanya i tornar a obrir-la ha
   de portar a l'inici sense sessió.
6. Fer F5 a la finestra de l'host amb un altre jugador connectat: l'host ha de recuperar el rol
   immediatament. Si no torna en 60 s, el rol passa al primer jugador connectat i apareix un
   `ROOM_STATE` nou amb el `role` actualitzat.
7. Sortir del lobby i confirmar que el `DELETE` del participant funciona. A la pantalla final no
   s'esborra: `ResultsView` només neteja l'estat local.

## 7. Stack de demostració en paral·lel (opcional)

Per provar una versió abans de fusionar-la a `main` sense tocar el stack viu, es pot
muntar un segon stack en un directori germà. No s'ha de versionar.

`docker-compose.demo.yml` (al directori de demo, no al repositori):

```yaml
services:
  xampp:
    image: tomsik68/xampp:8
    container_name: xampp_demo
    volumes: ["howmuch_demo_mysql:/opt/lampp/var/mysql"]
    networks: [demo_network]
  service-manager:
    build: ./service-manager
    container_name: sm_demo
    environment: { PORT: 4000 }
    networks: [demo_network]
  game-service:
    build: ./game-service
    container_name: gs_demo
    env_file: [.env]
    environment:
      SERVICE_MANAGER_URL: http://service-manager:4000
      SERVICE_NAME: game-demo
    depends_on: [xampp, service-manager]
    networks: [demo_network]
  frontend:
    build: { context: ./frontend, args: { VITE_API_BASE_URL: /api } }
    container_name: fe_demo
    ports: ["127.0.0.1:8082:80"]   # només local: s'hi accedeix per túnel SSH
    depends_on: [game-service, service-manager]
    networks: [demo_network]
volumes:
  howmuch_demo_mysql: { name: howmuch_demo_mysql }
networks:
  demo_network: { driver: bridge }
```

Detalls que eviten desastres:

- Noms de contenidor i volum **distints** de producció.
- **No** muntar `/var/run/docker.sock` al stack de demo ni arrencar el servidor de
  `Unity/node_docker/` contra el Docker de producció: és una demo independent sense autenticació.
- **No** publica 3306, 4000 ni 8081; només `127.0.0.1:8082`, que no és accesible des de fora.
- `COMPOSE_FILE=docker-compose.demo.yml` dins del `.env` del directori, perquè un
  `docker compose up` executat per error no arrenqui el `docker-compose.yml` de producció.
- El `.env` apunta a `DB_HOST=xampp_demo` o al nom del servei.

Accés des del teu equip:

```bash
ssh -L 8082:127.0.0.1:8082 usuari@host
# http://localhost:8082
```

Suite d'integració contra el stack de demo (el gestor de la demo no té password, però no escolta al
port 4000 de l'host; cal dir-li a la suite que el busqui a través del proxy `:8082`):

```bash
MANAGER_TEST_URL=http://localhost:8082/manager \
API_BASE_TEST=http://localhost:8082 \
WS_URL_TEST=ws://localhost:8082/ws \
MANAGER_VIA_NGINX=http://localhost:8082/manager \
npm test
```

Aturada i neteja:

```bash
docker compose -f docker-compose.demo.yml down
# El volum es conserva; per esborrar-lo: docker volume rm howmuch_demo_mysql
```

## 8. Client Electron

El client d'escriptori viu a `electron/` i reutilitza la SPA de `frontend/`: `main.js` fa
`win.loadURL(APP_URL)`, on `APP_URL` és `process.env.HOW_MUCH_URL` o, si no hi ha la variable,
`https://grup2howmuch.dam.inspedralbes.cat`. No cal recompilar Vue ni copiar `dist`: el renderer
carrega el mateix origen HTTP que ja serveix Vite (desenvolupament) o Nginx/Caddy (producció),
així `/api`, `/ws`, `createWebHistory` i `sessionStorage` funcionen igual que al navegador.

### Desenvolupament

```bash
cd electron
npm install
HOW_MUCH_URL=http://localhost:5173 npm start   # requereix el stack dev en marxa a :5173
```

### Build local

```bash
# Frontend (validació opcional, Electron no l'empqueta)
cd frontend
npm install
npm run build

# Electron: executar a la plataforma corresponent
cd ../electron
npm install
npm run package        # paquet sense instal·lador
npm run make:linux     # Linux: ZIP + DEB
npm run make:win32     # Windows: Squirrel setup + ZIP
npm run make:darwin    # macOS: DMG + ZIP
```

`HOW_MUCH_URL` es llegeix a l'arrencada, no en compilar amb `npm run make`. Amb HTTPS,
`config.js` genera `wss://.../ws`; Caddy fa `reverse_proxy frontend:80` i Nginx proxya `/ws` a
`game-service`. És mateix origen, per això no cal CORS ni `WS_ALLOWED_ORIGINS`.

### Publicació automàtica (GitHub Releases)

El workflow `.github/workflows/release-electron.yml` publica instal·ladors quan es crea un tag
`vX.Y.Z`. No s'executa en PR ni en push normal, i no toca `deploy.yml` ni el deploy web.

Procediment:

```bash
# 1) Situa't a la branca adequada i actualitza
git checkout main
git pull origin main

# 2) Actualitza la versió a electron/package.json (ha de coincidir amb el tag)
#    Exemple: "version": "1.0.1"

# 3) Valida en local
cd frontend && npm install && npm run build
cd ../electron && npm install && node --check main.js && node --check forge.config.js

# 4) Commit dels canvis de versió (només si l'equip ho demana explícitament)
# git add electron/package.json
# git commit -m "chore(electron): bump version to 1.0.1"

# 5) Crea i puja el tag
git tag v1.0.1
git push origin v1.0.1
```

GitHub Actions compilarà la matriu Linux/Windows/macOS, recollirà artefactes i crearà o
actualitzarà la Release `v1.0.1`.

### On descarregar

```text
GitHub → Repository → Releases → Latest → Assets
```

### Limitacions

- **Signatura Windows/macOS**: no hi ha certificats configurats. Cal afegir secrets i cablejar-los
  a `forge.config.js`/workflow abans d'habilitar signatura/notarització.
- **macOS**: DMG es genera en runner macOS; sense notarització Gatekeeper pot mostrar avisos.
- **AppImage**: no inclòs per defecte perquè Electron Forge 8 no porta maker oficial; es pot afegir
  `@reforged/maker-appimage` si s'aprova la dependència addicional.
- **Icona**: s'inclou `electron/assets/icon.png` i `icon.ico`; el `.icns` es genera al runner macOS.
  L'icona actual és un placeholder derivat de `frontend/public/favicon.png` (64x64) i convé
  substituir-la per un asset de més resolució abans d'una release pública.
- **Electron carrega URL remota**: `HOW_MUCH_URL` és d'execució, no de compilació. El client
  depèn del stack web desplegat.

## 9. Problemes habituals

| Símptoma | Causa | Solució |
|---|---|---|
| `git fetch`/`git checkout "$HEAD_SHA"` falla | Canvis locals al servidor o el SHA ja no és al remot | `git status` al directori i reconciliar a mà; comprova que el SHA prové del CI; després torna a llançar el workflow |
| `Unity/` apareix al directori de desplegament | sparse-checkout no configurat o desactivat a mà | El workflow el reaplica a cada deploy; per forçar-ho: `git -C "$DEPLOY_PATH" sparse-checkout set --no-cone '/*' '!/Unity/'` |
| `Unknown column 'rejoin_token'` | Codi actual amb un esquema anterior al 17/11 | El desplegament ho arregla sol amb `scripts/db-compat.sh`; si el job ha fallat, llançar `sh scripts/db-compat.sh` al servidor o el fitxer de §3.1 a mà |
| `Field 'rejoin_token' doesn't have a default value` | Codi vell (post-revert) sobre un volum amb la columna `NOT NULL` | Desplegar el codi actual, que sempre genera el token, o aplicar la migració del 17/11 |
| `Cannot delete or update a parent row` en sortir del lobby | La FK `RESPUESTA.id_participant` és `RESTRICT` i el jugador ja ha respost | Comportament esperat: cal decidir si es torna a `ON DELETE CASCADE` o si el frontend deixa d'esborrar el participant |
| `/api/health` 502 | `game-service` no arrenca | `docker compose logs --tail=100 game-service` |
| `/api/health` respon `ok` però no es pot crear sala | `.env`, xampp aturat o esquema absent (l'endpoint no mira la BD) | `docker compose ps xampp`, revisar `DB_*` a `.env` i `docker compose logs game-service` |
| WebSocket no connecta darrere del proxy | Falten capçaleres `Upgrade`/`Connection` | Revisar `frontend/nginx.conf` |
| Handshake `/ws` respon 403 | `verifyClient` rebutja l'`Origin`: no és el mateix *hostname* ni està a `WS_ALLOWED_ORIGINS`; en producció el loopback ja no s'accepta automàticament | Afegir l'origen a `WS_ALLOWED_ORIGINS` (separat per comes) i reiniciar `game-service`; els clients sense `Origin` s'accepten |
| `health-check.sh` falla però els contenidors estan up | Servei no preparat, proxy mal configurat o `/ws` no respon 101 | Revisar `docker compose ps`, `docker compose logs --tail=100 <servici>` i les capçaleres de `frontend/nginx.conf`; el job de deploy ha fallat i cal corregir-ho abans de tornar-ho a llançar |
| La ronda no es tanca amb jugadors que no responen | `VOTE_TIMEOUT_MS` massa alt o sala sense sockets (el timer s'atura) | Comprovar el valor de la variable; si la sala està buida, en reconnectar es reprèn només el temps restant del termini. `CLOSE_ROUND` permet tancar-la manualment sent host |
| Nginx apunta a una IP vella de `game-service` | Nginx resol el DNS en arrencar | `docker compose restart frontend` |
| Una ruta de control del gestor respon 401 o 503 | 401: `x-manager-password` absent o incorrecta; 503: `MANAGER_PASSWORD` no definida amb `NODE_ENV=production` | Defineix la clau al `.env` del servidor, reconstrueix el stack i torna a provar; `/health` continua sent públic |
| El gestor no pot arrencar/aturar contenidors ("Docker no disponible") | El socket muntat no existeix a l'host (típic en rootless) o el nom no és a `MANAGED_SERVICES_JSON` | Defineix `DOCKER_HOST_SOCKET` amb la ruta real del socket, recrea `service-manager` i comprova l'allowlist; no afegeixis el socket a altres serveis |
| `logs` no retorna prou línies o les ordres Docker expiren | `LOG_TAIL_LINES` / `DOCKER_COMMAND_TIMEOUT_MS` massa ajustats | Revisa aquestes variables opcionals al `.env` i reinicia el gestor |
| Electron mostra `Failed to fetch` en crear sala | La finestra s'ha obert amb `loadFile`/`file://` o apunta a un origen sense stack | Comprovar que `main.js` fa `loadURL(APP_URL)` i que `HOW_MUCH_URL` sigui assolible: `http://localhost:5173` en dev, la URL HTTPS en producció |
| Electron no connecta el WebSocket | `APP_URL` i `WS_URL` no comparteixen hostname o el stack no és accessible | Fer servir sempre la mateixa URL a `HOW_MUCH_URL`; no barrejar `localhost` amb `127.0.0.1` en producció; revisar Caddy/Nginx i `scripts/health-check.sh` |
| L'executable obre `localhost:5173` en un altre equip | El valor per defecte de `main.js` és local i la variable no s'ha posat a l'arrencada | Posar la URL de producció com a valor per defecte o en un accés directe que defineixi `HOW_MUCH_URL` |

## 10. IDEA PARTY: infraestructura de Fase 6 aplicada (pendent de desplegar)

Fase 6 s'ha aplicat al repositori, però **no s'ha desplegat a producció**. El servei ja no depèn
del contenidor manual que es va crear per a proves: `docker-compose.yml` el defineix i Compose el
gestiona. `frontend/vite.config.js` i `frontend/src/config.js` feien servir els prefixos relatius
des de Fase 5; Fase 6 completa la part de servidor i de desplegament.

- **Contenidor:** `idea-party-service` amb `build: ./idea-party-service`, port intern `3100` amb
  `expose` (sense publicar a l'host), `env_file: .env`, xarxa `backend_network`, healthcheck propi i
  `depends_on` de XAMPP i gestor. **No munta `/var/run/docker.sock`**. El override de dev usa
  `Dockerfile.dev` i muntura `src/`.
- **Proxy:** `/idea-party/api/` i `/idea-party/ws` publicats a Nginx amb `Upgrade`, `Connection`,
  `proxy_read_timeout 3600s` i `proxy_buffering off`; Vite conserva els seus `target` propis. Caddy
  continua enviant tot a `frontend:80`. `/api`, `/ws` i `/manager` no s'han tocat. Com que
  `nginx.conf` s'hornea a la imatge, el proper deploy ha de reconstruir `frontend`; aquí només s'ha
  validat la sintaxi amb `nginx -t`.
- **Gestor:** `idea-party` és a l'allowlist per defecte (`idea-party-service`) i el servei envia el
  heartbeat amb `SERVICE_MANAGER_PASSWORD=${MANAGER_PASSWORD}`. Sense `MANAGER_PASSWORD` a
  producció el registre falla tancat i cal verificar `/manager/services/idea-party` després del
  desplegament.
- **CI/deploy:** el job de build ja feia `node --check` i els tests del servei; Fase 6 afegeix un
  smoke de `/idea-party/api/health` al job d'integració amb MySQL efímer (sense secret de catàleg).
  `deploy.yml` afegeix `docker-compose build idea-party-service` a la seqüència seqüencial i
  `scripts/health-check.sh` comprova `/idea-party/api/health`, `/idea-party/api/health/db` i el
  handshake `/idea-party/ws`. El workflow continua amb `workflow_run`, aprovació manual de
  `production` i SHA exacte; no s'ha executat des d'aquesta sessió.
- **Base de dades:** les set taules `IDEA_*` són a `init.sql` i les dues migracions s'han aplicat
  només al MySQL local. **D-20 (26/11) ha afegit ambdues a `db-compat.sh`** (set migracions en
  total) i `scripts/db-compat-check.sql` verifica la forma abans del build. El check s'ha provat
  en lectura contra el MySQL local i amb un `docker` fals per a l'ordre i el fail-fast; **cap
  desplegament remot ni volum desplegat s'han executat aquí**. Si una taula existeix amb forma
  derivada, el check aborta: cal corregir-la comparant amb `init.sql`.
- **Verificació local feta:** sintaxi de Compose, `node --check`, `sh -n`, `nginx -t`, tests del
  servei, build del frontend i smoke HTTP/WS contra el servei gestionat per Compose al proxy de
  Vite. Queden pendents el CI remot, el desplegament, la partida completa en dues pantalles i la
  regressió amb `game-service` aturat.

Pla detallat a [`IDEA_PARTY.md`](IDEA_PARTY.md) §8 i estat a
[`IDEA_PARTY_PROGRESS.md`](IDEA_PARTY_PROGRESS.md).
