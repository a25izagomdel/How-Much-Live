# IDEA PARTY — ampliació independent (proposta i estat d'execució)

> **Estat:** aquest document és la font de veritat de la proposta. El 25/11/2026 s'han executat la
> **Fase 1** (esquelet CommonJS arrancable), la **Fase 2** (sales, token privat, símbols, posicions i
> taulell), la **Fase 3** (pregunta comuna, distàncies `BIGINT`, classificació determinista,
> tirades, tancament de pregunta i adaptador de catàleg `SELECT`) i la **Fase 4** (dau de 6 cares
> generat al servidor, moviment amb *clamp*, efectes des d'un registre JSON, modalitat d'una
> pregunta, *carry-over* de tirades i victòria). La revisió QA va detectar una carrera entre el
> timeout de dau i un `ROLL_DICE` en vol i un doble pas de tancament/obertura; ambdós estan corregits
> i coberts per tests de regresió. El 26/11 s'ha executat la **Fase 5**: client Vue propi amb store,
> socket, sessions i rutes `/idea-party/*`, sense tocar el joc tradicional. La revisió QA posterior
> va trobar dos bloqueants al client (fase de daus inalcançable i navegació atrapada a resultats)
> i el bloqueig extern A1 (sense CORS ni proxy REST no connecta). El 26/11 s'han corregit B1/B2,
> M1–M3 i B3/B4 al client Vue amb aprovació explícita: `potTirar` ja no depèn de `tirant`, la fase
> de daus té prioritat a `rutaActual` i el resum del torn es mostra al taulell, `PLAYER_MOVED` llegeix
> `posicio_to`, la modalitat del torn ve amb `QUESTION_STARTED`, `unirseSala()` té un termini de 10 s i
> la resposta i el dau queden bloquejats de manera optimista. El mateix 26/11, amb aprovació
> explícita, s'ha executat la **Fase 6**: servei a Compose, prefixos `/idea-party/api` i
> `/idea-party/ws` a Nginx/Vite, entrada `idea-party` a l'allowlist del gestor, health-check ampliat
> i build seqüencial al deploy. **A1 queda resolt al codi, però no s'ha desplegat ni verificat en
> producció.** Les dues migracions s'han aplicat al contenidor MySQL local; **no s'han aplicat a
> cap volum desplegat**, però amb la decisió D-20 del 26/11 **s'han afegit a `db-compat.sh`** i un
> desplegament les aplicarà automàticament abans del build (amb verificació de forma). La Fase 4 està
> verificada amb 129/129 tests propis amb `IDEA_E2E=1` (128 pass / 1 skipped a la suite base),
> 22/22 de dades, 20/20 de frontend i 10/10 del gestor; el build del frontend passa, però
> **no hi ha verificació E2E en dues pantalles**.
> Les decisions D-01…D-20 han quedat
> tancades per escrit amb els valors que s'indiquen a §10. La resta del que apareix com a *proposat*
> continua pendent. L'estat d'execució, llista de tasques i proper pas viuen a
> [`IDEA_PARTY_PROGRESS.md`](IDEA_PARTY_PROGRESS.md).

Data: 26 de novembre de 2026 · Fase 6 (infraestructura) implementada al repositori; E2E, catàleg real, volums desplegats i producció pendents · `origin/develop` i `origin/feature/idea-party` a `f465ed6` (push *fast-forward* executat el 26/11); integració a `main` pendent · La revisió 26/11 va registrar 25 incidències com a pendents, no corregides.

## 1. Visió general d'IDEA PARTY

### 1.1 Què és i quin problema resol

IDEA PARTY és un **segon mode de joc** per a HOW MUCH?! LIVE, inspirat en Mario Party: els
jugadors responen preguntes, guanyen tirades de dau segons la seva proximitat a la resposta,
avanßen per un taulell i activan esdeveniments aleatoris.

El mode tradicional (`clasic`, `impostor`, `contrarellotge`) és una competició de **puntuació**
sobre estimacions numèriques: `RESPUESTA.punts`, `posicio`, rànquing SQL i podio. IDEA PARTY
substitueix aquest eix per una competició **espacial**: la recompensa d'una bona resposta no són
punts, sinó una tirada; l'objectiu no és acumular punts, sinó arribar a la darrera casella i
mantenir-s'hi.

Aporta una experiència nova **sense alterar el joc original**: el mode tradicional continua
funcionant exactament igual i pot seguir actiu al mateix temps que IDEA PARTY.

### 1.2 Diferències respecte del mode tradicional

| Aspecte | Mode tradicional | IDEA PARTY (proposat) |
|---|---|---|
| Autoritat | `game-service` (`rooms` Map) | `idea-party-service` (el seu propi `Map`) |
| Recompensa de la resposta | `punts` (3/2/1, +2 per encert) | tirades de dau (1, o 2 amb encert exacte) |
| Objectiu | màxima puntuació en N rondes | arribar a l'última casella i mantenir-hi |
| Estat del joc | `PARTIDA`, `RONDA`, `RESPUESTA` | `IDEA_PARTIDA`, `IDEA_TURNO`, `IDEA_RESPUESTA`, … |
| Transport | `/api` i `/ws` | `/idea-party/api` i `/idea-party/ws` |
| Classificació | `punts` i `posicio` per ronda | posició al taulell i ordre de turn |
| Final de partida | `GAME_FINISH` + `NEW_GAME` a `/ws` | esdeveniments i cicle de vida propis |

### 1.3 Objectius funcionals

1. Seleccionar IDEA PARTY des de la pantalla inicial i des del lobby existent, amb el mateix
   aspecte visual.
2. Crear i unir-s'hi a sales, gestionar participants, *ready* i permisos d'amfitrió al servei nou.
3. Fer una pregunta comuna per torn, calcular distàncies amb precisió i donar dret a tirar els tres
   millors.
4. Generar i validar tirades i moviments **al servidor**; el client només els dibuixa i anima.
5. Resoldre caselles especials mitjançant un registre central d'efectes configurables.
6. Permetre reconnexió amb un token privat i un *snapshot* de l'estat del taulell.
7. Funcionar encara que `game-service` estigui aturat.

### 1.4 Condició de victòria (D-06 tancada i implementada a Fase 4)

Un jugador guanya quan **arriba a la darrera casella del taulell en acabar un torn complet**. El
servidor considera que el torn és complet quan ja no queden tirades pendents dels jugadors que
estaven connectats en tancar la pregunta; els desconnectats no bloquegen l'avanç. Si s'han exhaurit
els torns configurats sense que ningú arribi a la meta, guanya qui té la posició més alta
del taulell. El desempat, tant a la meta com a la classificació final, és determinista per
`id_jugador ASC` (D-02/D-06). `GAME_FINISH` només s'emet en acabar la fase de daus, no en tancar la
pregunta ni en assolir la casella final a mitja fase.

## 2. Arquitectura

### 2.1 Decisió arquitectònica aprovada (25/11)

- **Derivació en client:** la UI del lobby es reutilitza, però la sessió, l'estat i el WebSocket
  d'IDEA PARTY són propis i parlen amb `idea-party-service`. No s'afegeix un quart valor a
  `game-service/src/utils/modes.js`.
- **Microservici independent amb carpeta i contenidor propis:** `idea-party-service/` tindrà el seu
  `package.json`, `Dockerfile`, `Dockerfile.dev`, `src/` i `tests/`.
- **Persistència:** MariaDB compartida (`xampp`), amb **taules noves `IDEA_*`** i un adaptador de
  catàleg de **només lectura** cap a `PREGUNTA`/`CATEGORIA`. No es crea un contenidor de BD nou.
- **Idioma dels documents nous:** català, conservant en espanyol els títols de seguiment exigits.

### 2.2 Diagrama (proposat; ressaltat = nou)

```text
 +-------------------+        +-------------------+        +--------------------+
 |  Unity + UITK     |        |  Vue + Vuetify    |        |  Navegador (dev)   |
 |  (mode tradicional)|       |  Electron         |        |                    |
 +---------+---------+        +---------+---------+        +---------+----------+
           |  /api, /ws                 |  /api, /ws                 |
           +----------------------------+----------------------------+
                                        v
                         +------------------------------+
                         |   Caddy 2 (Caddyfile)        |
                         |  TLS: reverse_proxy          |
                         |  frontend:80                 |
                         +--------------+---------------+
                                        v
                         +------------------------------+
                         |  Nginx (a frontend:80)       |
                         |  /api  /ws  /manager  /      |
                         |  /idea-party/api/*  (NOU)    |
                         |  /idea-party/ws     (NOU)    |
                         +-------+--------------+-------+
                                 |              |
                 +---------------+              +---------------+
                 v                                              v
      +---------------------+                      +-------------------------+
      |   game-service      |                      | idea-party-service  (NOU)|
      | Express + ws :3000  |                      | Express + ws :3100      |
      | sales en memòria    |                      | sales pròpies en memòria|
      +----------+----------+                      +-----------+-------------+
                 |                                             |
                 | mysql2                             mysql2 + adaptador readonly
                 v                                             v
      +--------------------------------------------------------------+
      |                    MariaDB (contenidor xampp)                |
      |  CATEGORIA · PREGUNTA · PARTIDA · PARTICIPANTS · RONDA ·      |
      |  RESPUESTA  |  IDEA_PARTIDA · IDEA_JUGADOR · IDEA_TABLERO ·   |
      |              IDEA_CASILLA · IDEA_TURNO · IDEA_PREGUNTA ·      |
      |              IDEA_RESPUESTA            (7 taules IDEA_*)      |
      +--------------------------------------------------------------+

      +---------------------+        registre + heartbeat (x-manager-password)
      |  service-manager    |<------ game-service  i  idea-party-service
      |  Express :4000      |        allowlist: + entrada «idea-party»
      +---------------------+
```

Les dues línies de servei **no es creuen**: no hi ha importacions, crides REST, WS, models ni
funcions de puntuació compartides. Només comparteixen infraestructura (xarxa de Compose, MariaDB,
Nginx/Vite, gestor i variables d'entorn). Aturar `game-service` no ha d'afectar IDEA PARTY.

### 2.3 Independència obligatòria

`idea-party-service` **no pot**:

- importar `game-service/src/**` ni cap mòdul intern seu;
- cridar `/api/rooms`, `/api/participants`, `/ws` ni cap altre endpoint del joc;
- reutilitzar el `Map rooms`, els models Sequelize, `utils/puntuacio.js`, `utils/modes.js` ni els
  DTO de `game-service`;
- requerir que `game-service` estigui actiu per crear una sala, respondre, tirar o acabar;
- desar el seu estat a `PARTIDA`, `RONDA`, `RESPUESTA` ni `PARTICIPANTS`.

**Pot** compartir: `backend_network`, MariaDB amb taules pròpies, el catàleg de preguntes en lectura,
Nginx/Vite, `service-manager`, `.env_example` i les convencions de CI/deploy.

**Excepció aprovada 26/11 (D-19):** per evitar que el mateix codi de 4 caràcters existeixi a
`PARTIDA` i a `IDEA_PARTIDA`, ambdós serveis adquireixen `GET_LOCK(CONCAT(DATABASE(), ':codi:', ?), 2)`
amb la connexió de la seva transacció i fan **una lectura** de l'altra taula abans d'insertar. És una
excepció limitada a la reserva del codi: cap importació, crida REST/WS, escriptura fora de les taules
pròpies ni dependència de disponibilitat de l'altre servei. El lock es libera amb `RELEASE_LOCK` al
`finally`, després de `commit` o `rollback`. No hi ha DDL ni migració nova; `db-compat.sh` continua
amb les seves migracions (ara set, després de D-20) sense tocar aquest lock.

Evidència del codi actual que motiva la frontera: `game-service/src/utils/modes.js:3-13` (llista
tancada de three modos), `routes.js:137-145` i `355-359` (validació), `websockets.js:640-670`
(`SET_MODE`), `stores/game.js:22,29,100-105,308-317,574-602` (un sol socket i una sola sessió) i
`router/index.js:23-35` (guard que només coneix `game.js`).

### 2.4 Responsabilitats de `idea-party-service` (estructura proposada)

```text
idea-party-service/
├── package.json            # CommonJS, mateixes versions que game-service
├── Dockerfile              # node:24-alpine, npm install --omit=dev, EXPOSE 3100
├── Dockerfile.dev          # npm install, CMD npm run dev (node --watch)
├── src/
│   ├── server.js           # express.json(), router, /health, http, WS, heartbeat, shutdown
│   ├── routes.js           # createRouter() + /health i /health/db
│   ├── websockets.js       # WebSocketServer propi a /idea-party/ws, verifyClient, sales
│   ├── register.js         # POST /services/register + heartbeat + baixa al SIGTERM
│   ├── routes/             # partida, jugador, configuració (controladors static class)
│   ├── controllers/        # safeParse (zod) + enviarError
│   ├── services/           # regles de torn, dau, moviment, efectes, victòria
│   ├── repositories/       # SQL parametrized contra les taules IDEA_*
│   ├── dtos/               # validació d'entrada
│   ├── models/             # Sequelize opcional (mai sync())
│   ├── config/             # database.js, sequelize.js
│   ├── utils/              # pool.js únic, app-error.js, http-error.js, efectes.js
│   ├── catalog/            # adaptador de lectura de PREGUNTA/CATEGORIA (SELECT)
│   └── data/               # configuració dels efectes (probabilitats, paràmetres)
└── tests/                  # node:test, servidor arrencat en procés propi
```

S'han de replicar els patrons existents, no reinventar-los: CommonJS; `routes → controllers →
services → repositories → pool/mysql2`; `AppError(status, message)` i errors 500 opacs; DTO zod amb
`safeParse`; un sol `mysql2/promise` pool amb `supportBigNumbers`/`bigNumberStrings`; SQL
parametritzat; transaccions amb `commit`/`rollback`/`release` al `finally`; `verifyClient` d'Origen;
missatges de client plans i de servidor amb `{ type, payload }`; i **mai** registrar missatges WS
complets (només `type`, `codi_partida`, `id_participant`).

### 2.5 Comunicació REST i WebSocket (propostes)

| Concepte | Valor proposat | Raó |
|---|---|---|
| Prefix HTTP | `/idea-party/api/...` | No xoca amb `/api`, `/ws` ni `/manager` (`frontend/nginx.conf:11-40`) |
| Camí WS | `/idea-party/ws` | Camí diferent de `/ws`; una ruta errònia ha de donar 400 i un `Origin` no permès 403 |
| Port intern | `3100` (sense publicar a l'host) | `game-service` fa servir el 3000; `expose` en lloc de `ports` |
| Nom al gestor | `idea-party` | Compleix `^[a-z0-9][a-z0-9-]{0,31}$` (`service-manager/src/controllers/service.controller.js:9`) |
| Salut | `GET /health` i `GET /health/db` | Reproduïble amb `game-service/src/server.js:18-23` i `routes.js:209-228` |
| Variables | `DB_*`, `PORT`, `NODE_ENV`, `SERVICE_MANAGER_URL`, `SERVICE_MANAGER_PASSWORD`, `SERVICE_NAME`, `SERVICE_URL`, `HEARTBEAT_MS` | Les mateixes que `game-service`, amb valors propis |

### 2.6 Persistència i adaptador de catàleg

La decisió aprovada és **MariaDB compartida amb taules `IDEA_*`**. El servei tindrà el seu propi
pool i les seves pròpies transaccions; no farà transaccions distribuïdes amb `game-service`.

El catàleg de preguntes es llegeix amb un **adaptador propi** (`src/catalog/`) amb un usuari de
**només `SELECT`** sobre `PREGUNTA` i `CATEGORIA`. No s'ha de fer servir `node_user` (teuria
`ALL` sobre `HowMuch.*`, `database/init.sql:38-39`) ni cap client d'administració. L'adaptador:

- no exposa `resposta_correcta` en DTO públics (coherent amb `dtos/pregunta.dto.js:62-68`);
- tracta `BIGINT` com a cadena decimal i converteix amb `BigInt` abans de comparar;
- guarda només l'`id_pregunta` lògic a `IDEA_PREGUNTA`, **sense FK** cap a `PREGUNTA`, per no
  acoblar el cicle de vida dels dos serveis;
- aplica el mateix criteri de categoria comodí (`id_categoria = 8`, «General»).

L'adaptador **sí** és una dependència funcional de dades, però no de `game-service`: llegeix la
taula directament amb el seu propi usuari i SQL.

### 2.7 Integració a Docker, Nginx, gestor i CI (Fase 6 aplicada al repo, pendent de desplegar)

- **Compose:** servei `idea-party-service` segons el patró de `docker-compose.yml`:
  `build: ./idea-party-service` amb `Dockerfile`, `container_name`, `restart: unless-stopped`,
  `env_file: .env`, `expose: ["3100"]`, healthcheck `GET /health` amb `node -e fetch`, xarxa
  `backend_network`, `depends_on: { xampp: service_started, service-manager: service_healthy }` i
  variables de registre. **Sense `ports` cap a l'host i sense muntar `/var/run/docker.sock`.**
- **Nginx:** `location /idea-party/api/` i `location /idea-party/ws/` a
  `frontend/nginx.conf`, amb `Upgrade`/`Connection`, `proxy_read_timeout 3600s` i
  `proxy_buffering off` per al WS; no tocar `/api`, `/ws` ni `/manager`. Com que `nginx.conf`
  s'hornea a `frontend/Dockerfile:11`, cal reconstruir la imatge del frontend al proper deploy.
  Caddy no canvia; la sintaxi s'ha validat amb `nginx -t`.
- **Vite (desenvolupament):** prefixos a `frontend/vite.config.js` amb `target`
  `http://idea-party-service:3100` dins de Compose (o `localhost:3100` fora d'ella).
- **service-manager:** entrada `idea-party` → `idea-party-service` a l'allowlist
  (`src/control/managed-services.js:4-9` o `MANAGED_SERVICES_JSON`) i registrar el servei amb la
  capçalera `x-manager-password`, copiant el patró de `game-service/src/register.js:27-47,67-98`.
  `/health` i `/services` continuen sent públics; el registre no.
- **CI/deploy:** `node --check` i els tests del servei a `.github/workflows/ci.yml`, smoke del seu
  `/health` al job d'integració, `docker-compose build idea-party-service` **seqüencial** a
  `deploy.yml` i check dels dos prefixos a `scripts/health-check.sh`. Sense secrets literals ni
  credencials als logs. Es manté `workflow_run` + aprovació manual de
  `production`.
- **Migracions:** dues migracions idempotents (`2026-11-25_idea_party_fase2.sql` i
  `...fase3.sql`) i esquema reflectit a `database/init.sql`. **D-20 (26/11) les afegeix a
  `db-compat.sh`** després de les cinc clàssiques, amb `|| exit 1` i verificació de forma
  (`scripts/db-compat-check.sql`). Si només fossin a `init.sql`, el CI efímer passaria però el volum
  desplegat no tindria les taules (fals verd); per això s'automatitzen. La migració de dades
  `2026-11-24_rangos_preguntas_descentradas.sql` resta manual (D-20, finestra sense partides).

## 3. Flux d'usuari

Recorregut complet proposat (l'ordre és el que demana l'enunciat):

```text
Inici (Home)
  → selecció de mode: «IDEA PARTY»
  → crear sala o unir-s'hi amb codi
  → derivació en client cap a idea-party-service (NO POST /api/rooms)
  → Lobby existent (UI reutilitzada): jugadors, ready, configuració de l'host
  → Inici del host (START_GAME del servei propi)
  → Taulell (caselles, símbols, posicions)
  → Pregunta comuna del torn
  → Respostes de tothom
  → Classificació per distància (top 3, tirades, encert exacte)
  → Daus (resultat generat pel servidor)
  → Moviment (sincronitzat per a tothom)
  → Efectes (caselles especials)
  → Següent torn
  → Victòria / final de partida → tornada al lobby (cicle propi)
```

### 3.1 Selecció del mode

- **A l'inici (26/11):** `HomeView.vue` mostra el selector **«Joc»** només dins del formulari de
  creació (`mostrarCrear`), amb `HOW MUCH?! LIVE` i `IDEA PARTY`. `crear()` deriva al client del
  servei corresponent sense enviar un `mode` desconegut a `POST /api/rooms` (`routes.js:137-145`).
  En unir-se **no hi ha selector**: `detectarJoc()` (`src/utils/detectarJoc.js`) consulta en paral·lel
  `GET /api/rooms/:codi` i `GET /idea-party/api/rooms/:codi`, normalitza el codi a 4 caràcters i tria
  l'únic servei que respon 200; si ambdós o cap responen, mostra un error clar. La detecció és de
  lectura i no exposa tokens; el `JOIN_ROOM` segueix sent l'autoritat final.
- **Al lobby:** el resumen de configuració i el botó «Editar partida»
  (`LobbyView.vue:141-189,258-263`, `EditGameDialog.vue:231-263`) s'han d'adaptar perquè mostri
  només les opcions compatibles amb Party i amagui les exclusives del mode tradicional. No s'han
  de mostrar opcions incompatibles desactivades en gris: la UI s'adapta al mode.
- **Permís per canviar el mode dins del lobby:** **pendent de confirmar (D-01)**. Proposta: només
  l'amfitrió, amb el token privat del servei propi, i només mentre la partida no ha començat
  (coherent amb `routes.js:329-333` i `websockets.js:649-651`). No donar per implementat.

### 3.2 Configuració del lobby

S'han de mantenir les funcionalitats comunes: codi de sala, llista de jugadors, estat *listo*,
rol d'amfitrió i botó d'inici. S'han d'amagar les opcions exclusives del mode tradicional
(categoria/rondes/temps de vot del quiz) i mostrar les de Party (longitud del taulell,
configuració d'efectes, nombre de torns). El diàleg d'edició actual parla `PUT /api/rooms/:id`
contra `game-service`: per a IDEA PARTY cal un diàleg equivalent però amb la REST pròpia, sense
reutilitzar aquella ruta.

### 3.3 Inici i navegació

Només l'amfitrió pot iniciar, amb el permís verificat **al servidor**. En iniciar, el servei propi
ha de validar el mode de la sala, assignar símbols, inicialitzar posicions i preparar el taulell, i
després difondre l'esdeveniment que porta tots els jugadors a la vista del taulell.

La navegació de la partida tradicional s'ha de conservar (`LobbyView.vue:60-67`,
`QuestionView.vue:31-39,57-66`, `ResultsView.vue:119-145`). IDEA PARTY farà servir els seus propis
esdeveniments i el seu *router guard*, sense entrar a `ROUND_STARTED`, `SUBMIT_ANSWER`,
`ROUND_RESULTS` ni `NEW_GAME` de `game-service`. El guard actual (`router/index.js:23-35`) i
`rutaActual` (`stores/game.js:100-105`) només coneixen el store `game`: cal una decisió explícita
(D-08) sobre si s'afegeixen rutes noves o es reutilitzen les existents amb renderitzat condicional.

### 3.4 Reconexió

El servei propi ha de tenir el seu token privat (generat al servidor, enviat només al propietari i
mai registrat) i un `joined` amb *snapshot*: `estat`, torn, pregunta, símbols, posicions, tirades
pendents, efectes actius i darrer resultat. La sala buida ha de tenir un període de gràcia propi;
els timers s'han de suspendre amb la sala buida i reprendre en reconnectar. Això replica el
comportament de `game-service/src/websockets.js:531-613,1107-1257`, però amb codi propi.

## 4. Mecàniques de joc (Fases 3 i 4 implementades al servei propi)

Les mecàniques d'aquesta secció són codi real a `idea-party-service/`; la seva representació visual
a Vue/Unity i les proves amb partides completes segueixen pendents (Fases 5 i 7).

### 4.1 Preguntes i proximitat

Cada torn comença amb **una pregunta comuna** per a tots els jugadors; tothom ha de respondre.

```text
distancia = | valor_estimat - resposta_correcta |     (BigInt al servidor)
```

- Els **tres jugadors amb menor distància** obtenen una tirada cadascun.
- Si un jugador **acierta exactament** la resposta correcta, obté **dues tirades** (la normal més
  una d'addicional).
- Qui no està entre els tres primers **no avança**.
- **No existeix puntuació tradicional** en aquest mode: no es calculen `punts`, ni `posicio` de
  ronda, ni rànquing de `RESPUESTA`.

**Regla de desempat (D-02, proposada, pendent de confirmar):** ordenar per
`(distancia ASC, id_jugador ASC)`, on `id_jugador` és l'identificador persistent assignat pel
servidor en crear el participant. Així el resultat **no depèn de l'ordre d'arribada dels missatges**
i és reproducible. Els empats comparteixen posició, però cadascú rep la seva tirada si entra entre
els tres primers. Cal decidir si un empat a la tercera posició dona tirada a tots els empatats o
només als tres primers estrictes (D-03).

### 4.2 Daus i moviment

- El **servidor genera** el resultat del dau amb `crypto.randomInt` i **valida** el moviment;
  el frontend només rep el valor, l'animació i la posició resultant.
- El dau és de **6 cares** i el genera sempre el servidor amb `crypto.randomInt` (D-04 tancada);
  el DTO `ROLL_DICE` és `.strict()` i rebutja `valor`, `posicio`, `punts`, `mode`, `token` i
  `id_jugador`.
- El moviment avança `resultat` caselles des de la posició actual; si se supera la casella final,
  el jugador es queda a l'última (*clamp*, D-05 tancada). La posició sempre està dins `[1, longitud]`.
- Tots els participants reben el mateix `DICE_ROLLED` i `PLAYER_MOVED`; el client no pot imposar el
  valor ni la posició. Les posicions s'escriuen a `IDEA_JUGADOR` dins de la transacció, abans del
  *broadcast*, amb el mateix ordre de bloqueig que les altres operacions.
- El torn avança quan ja no queden tirades pendents i s'han resolt els efectes; el servidor és
  l'únic que emet `TURN_STARTED` i `QUESTION_STARTED`. Si el jugador no tirà abans del timeout de
  dau, es tracta com a renúncia: es consumeix el dret sense generar valor ni moviment.

### 4.3 Taulell

- **Casella inicial** (posició 1) i **casella final** (posició `longitud`).
- **Longitud configurable** per sala (proposta: 20 per defecte, D-07).
- **Caselles normals** i **caselles especials**.
- **Posició individual per jugador**, desada a `IDEA_JUGADOR.posicio`; tothom comença a la 1.
- El taulell és independent del banc de preguntes i del cicle de `RONDA` del joc tradicional.
- La representació visual és un component Vue nou (§5), no una taula de dades nova per casella
  visitada llevat que calgui persistir l'estat entre processos.

### 4.4 Caselles especials i efectes

Tots els efectes passen per **un sol mecanisme central** (`src/utils/efectes.js` +
`src/data/efectes.json`): cada casella especial referencia un **codi d'efecte**, i el registre
defineix `tipus`, `paràmetres`, `probabilitat` i `sentit` (positiu/negatiu). No es programa una
lògica diferent per a cada casella.

La disposició es genera al servidor en crear la sala (`SalaService.construirCaselles`): ~25%
aleatori de caselles elegibles `2..N-1`, amb `randomInt` injectable per proves; inici i final mai
són especials. El taulell exposa additivament `codi_efecte` i `sentit` (`positiu|negatiu|null`)
a cada casella; el frontend només mostra un color suau segons el sentiment (verd positiu, vermell
negatiu), sense revelar el nom ni l'efecte abans de caure-hi.

| Codi | Tipus | Sentit | Paràmetres |
|---|---|---|---|
| `avancar_caselles` | `moviment` | positiu | `caselles: 2` |
| `tirada_addicional` | `tirada` | positiu | `tirades: 1` |
| `retrocedir_caselles` | `moviment` | negatiu | `caselles: 2` |
| `retrocedir_altre` | `moviment_altre` | positiu | `caselles: 1`, `objectiu: aleatori` |
| `perdre_tirada` | `tirada` | negatiu | `tirades: 1` |
| `modalitat_desfavorable` | `modalitat` | negatiu | `modalitat: rang_ampliat`, `durada: 1` |

La resolució és **del servidor**: aplica l'efecte de la casella amb límits (`posicio` dins
`[1, longitud]`, tirades no negatives) i difon `EFFECT_APPLIED`. La configuració és editable sense
tocar codi de caselles. Els codis antics `pregunta_extra` i `modalitat_pista`, si apareixen en
caselles persistides, es resolen com a no-op.

### 4.5 Canvi de modalitat de la següent pregunta

- Els efectes poden posar un **marcador de modalitat** a la sala per a la **següent pregunta**.
- Durada tancada (D-09): **una sola pregunta**; es consumeix en iniciar-la i no s'acumula amb un
  altre efecte del mateix tipus (l'últim preval). `modalitat_desfavorable` aplica `rang_ampliat`:
  el servidor eixampla el rang mínim/màxim de forma asimètrica i determinista (BigInt), guarda el
  rang eixamplat al torn i rebutja respostes fora de rang amb `ANSWER_OUT_OF_RANGE`. Els codis
  antics `pregunta_extra` i `modalitat_pista` han estat retirats del catàleg.
- Les modalitats són **pròpies d'IDEA PARTY** (per exemple: pista addicional, rang de resposta
  més estret, pregunta extra, doble tirada). No són els modes `clasic`/`impostor`/`contrarellotge`
  de `game-service`, i **no cal cap adaptació d'aquest servei**.
- El servidor guarda la modalitat activa a `IDEA_TURNO` i l'envia a tothom amb
  `QUESTION_STARTED`; el client no la pot triar.

### 4.6 Símbols dels jugadors

- Assignats pel **servidor a l'inici** de la partida, amb `crypto.randomInt` sobre un conjunt fix.
- **Aleatoris i únics** dins de la partida; es desan a `IDEA_JUGADOR.simbol`.
- **Estables** durant tota la partida (no canvien en reconnectar ni en torn).
- Es mostren al taulell i a la llista de jugadors, però **no substitueixen la identitat real**:
  l'identificador d'autoritat continua sent `id_jugador` / `id_participant` propi del servei.
- Conjunt proposat (D-10): 8 símbols Unicode (`🚀`, `🪐`, `⭐`, `🌙`, `🎲`, `🎯`, `🧠`, `🔥`).

### 4.7 Final i cicle de partida

Quan es compleix la condició de victòria (§1.4), el servidor emet `GAME_FINISH` propi amb el
guanyador, les posicions finals i l'ordre de la classificació del taulell. L'amfitrió pot iniciar
una partida nova amb el seu esdeveniment `NEW_GAME` del servei propi, que porta tothom al lobby
del mateix mode. El mode es conserva entre partides, com fa avui `results` amb `game.mode`
(`stores/game.js:465`).

### 4.8 Casos especials a resoldre abans de programar

| Cas | Proposta | Decisió |
|---|---|---|
| Jugador desconnectat en mig de torn | Conservar la seva resposta i posició; no comptar per tancar si no està connectat | D-11 |
| Sala buida | Període de gràcia propi i suspensió de timers; esborrat si ningú torna | D-11 |
| Host desconnectat | Gràcia i traspàs diferit (patró anàleg a `TEMPS_GRACIA`) | D-11 |
| Empat a la darrera casella | Regla determinista de D-02 | D-02 |
| Tirades acumulades sense usar | Consumir-les en el següent torn separades per una coma; no acumular indefinidament | D-12 |

## 5. Disseny visual: reutilització del sistema existent

**No es crea una identitat visual nova.** La referència és la pantalla actual de HOW MUCH?! LIVE:
ambient espacial, fondus foscos, estrelles, degradats, detalls dorats i panells elegants.

### 5.1 Recursos existents reutilitzables (evidències)

| Recurs | On viu | Reutilització a IDEA PARTY |
|---|---|---|
| Fondo global `.game-background` | `frontend/src/App.vue:8-53` | Apareix a qualsevol ruta nova; no cal crear cap imatge de fons |
| Gradients i estrelles | `frontend/src/assets/estilo.css:645-655`, `:660-717`, `:722-781` | Iguals per al taulell i les preguntes |
| Planetes i nau SVG | `estilo.css:786-904`, `App.vue:38-52` | Decoració de fons; sense duplicar SVG ni PNG |
| Variables de paleta i espaiat | `frontend/src/assets/base.css:6-81` | `--color-*`, `--radius-*`, `--shadow-*`, `--transition-*` per a caselles, dau i fitxes |
| Tema Vuetify fosc i defaults | `frontend/src/main.js:12-30`, `:41-68` | Botons, camps i diàlegs idèntics |
| `.app-bubble` i variantes | `estilo.css:1717-1799` | Contenidor del taulell (`--question`) i de configuració (`--lobby`) |
| `.card`, `.card--dark`, `.caixa-codi`, `.titol` | `estilo.css:40-94` | Panells, codi de sala i títol daurat |
| `.targeta-jugador`, `.avatar-cercle` | `estilo.css:371-423`, `LobbyView.vue:205-235` | Llista de jugadors i fitxes del taulell |
| `Leaderboard.vue`, `TimerBar.vue`, podi | `ResultsView.vue:248-257`, `:188-201` | Classificació del taulell i temporitzador de pregunta |
| Diàlegs propis | `estilo.css:1894-1992`, `EditGameDialog.vue:276-454` | Configuració de la sala Party |
| `v-alert` / `v-snackbar` | `LobbyView.vue:191-200,265-278` | Errors, sense `alert()` (que encara queda a Home i Question) |
| Responsive CSS i `prefers-reduced-motion` | `estilo.css:543-594,1566-1715,1870-1892,2104-2150` | Mateixos breakpoints i respecte a animacions reduïdes |

### 5.2 Components nous permesos

Només els que representing mecàniques específiques d'IDEA PARTY, i construïts amb els tokens anteriors:

- `IdeaBoard.vue`: graella de caselles (normals i especials), amb estil de panell fosc i vora daurada.
- `IdeaToken.vue`: fitxa per jugador, que mostra el seu símbol i la posició.
- `IdeaDice.vue`: dau amb animació de tirada; el valor el dona el servidor.
- `IdeaTurnIndicator.vue`: qui té el torn i quantes tirades li queden.

No s'han de crear nous fons, ni duplicar `public/characters/*.png`, ni afegir tipografies, ni un
logo nou (`frontend/src/assets/logo.svg` és la plantilla de Vue i no s'utilitza). Si es crea una
ruta nova, cal revisar la condició de celebració de `App.vue:55-60`, que avui només mostra cohet,
personatges i confeti a `/question` i `/results`.

## 6. API i WebSockets

### 6.1 El que ja existeix i **no** s'ha de tocar

`game-service`: `POST/GET/PUT /api/rooms`, `/api/participants`, `/api/partidas`,
`/api/partidas/:id/classificacio`, `/api/preguntes`, `/api/health`, `/api/health/db` i el WS `/ws`
amb `JOIN_ROOM`, `ready`, `START_ROUND`, `SUBMIT_ANSWER`, `CLOSE_ROUND`, `NEW_GAME`, `SET_MODE` i
els esdeveniments `joined`, `ROOM_STATE`, `ROUND_STARTED`, … (taules completes a
`03-arquitectura-i-protocol.md`). Cap d'aquests noms es modifica ni s'amplia amb un valor `idea`.

### 6.2 Endpoints REST proposats (prefix `/idea-party/api`)

| Mètode | Ruta | Autorització | Finalitat |
|---|---|---|---|
| `GET` | `/health` | pública | `{ status, service: "idea-party-service" }` |
| `GET` | `/health/db` | pública | `SELECT 1` + comprovació de les taules `IDEA_*` |
| `POST` | `/rooms` | pública | Crea sala + partida + taulell + host; retorna `codi_partida`, `id_participant`, `token` privat i configuració |
| `GET` | `/rooms/:codi` | pública | Estat bàsic de la sala (`estat`, `count`, `hostId`, `mode`) |
| `PUT` | `/rooms/:codi` | capçalera privada de l'host | Edita la configuració mentre és `esperant` |
| `GET` | `/catalog/categories` | pública (adaptador readonly) | Categories disponibles, sense respostes |
| `GET` | `/catalog/preguntes?categoria=` | pública (adaptador readonly) | Preguntes públiques, sense `resposta_correcta` |

**Estat Fase 3:** existeixen `/health` (arrel), `/idea-party/api/health`,
`/idea-party/api/health/db`, `POST /idea-party/api/rooms`, `GET /idea-party/api/rooms/:codi`,
`GET /idea-party/api/catalog/categories` i `GET /idea-party/api/catalog/preguntes?categoria=&limit=&offset=`.
`/idea-party/api/health/db` manté el `SELECT 1` i comprova **les set** taules `IDEA_*`, amb 503 si
alguna falta. L'adaptador de catàleg només llegeix columnes explícites amb l'usuari `SELECT` dedicat
(`CATALOG_DB_*`); `resposta_correcta` no apareix en cap DTO públic i només es llegeix internament per
calcular distàncies. El `PUT /rooms/:codi` segueix sent una proposta diferida.

### 6.3 Missatges WebSocket (`/idea-party/ws`, Fases 1-4)

Convenció heretada: **client → servidor pla**, **servidor → client** amb `{ type, payload }`; camps
en català quan formen part del contracte; cap log amb el missatge complet.

| Direcció | `type` | Payload principal | Autoritat |
|---|---|---|---|
| C→S | `JOIN_ROOM` | `codi_partida`, `nom`, `id_participant?`, `token?` | Servidor valida token i estat |
| C→S | `ready` | `ready: boolean` | Servidor difon l'estat |
| C→S | `START_GAME` | — | Només host, sala `esperant` |
| C→S | `SUBMIT_ANSWER` | `valor_estimat` (cadena BIGINT segura) | Servidor calcula distància i tirades |
| C→S | `ROLL_DICE` | — | Petició; el **servidor** genera el valor |
| C→S | `END_TURN` | — | Només host o automàtic; servidor avança |
| C→S | `NEW_GAME` | — | Proposat; avui respon `MESSAGE_TYPE_ERROR` |
| S→C | `joined` | `snapshot` amb torn, pregunta, símbols, posicions, tirades, efectes | Només al participant |
| S→C | `ROOM_STATE` | `jugadors[]`, `mode`, configuració, `count` | Tota la sala |
| S→C | `GAME_STARTED` | `taulell` (longitud, `caselles[]` amb `numero`, `tipus`, `codi_efecte`, `sentit`), `simbols` | Tota la sala |
| S→C | `QUESTION_STARTED` | `pregunta` pública, `modalitat`, `deadline_vot` | Tota la sala |
| S→C | `ANSWER_RECEIVED` | `accepted: true` | Només a qui respon |
| S→C | `QUESTION_RESULTS` | `resposta_correcta`, `distancies[]`, `top3[]`, `tirades[]` | Tota la sala, en tancar la pregunta |
| S→C | `DICE_ROLLED` | `codi_partida`, `id_jugador`, `valor`, `tirades_restants` | Tota la sala |
| S→C | `PLAYER_MOVED` | `codi_partida`, `id_jugador`, `posicio_from`, `posicio_to` | Tota la sala |
| S→C | `EFFECT_APPLIED` | `codi_partida`, `codi_efecte`, `tipus`, `parametres`, `sentit`, `afectats[]` | Tota la sala |
| S→C | `TURN_STARTED` | `codi_partida`, `num_torn`, `id_jugador` | Tota la sala, una vegada en entrar a daus |
| S→C | `GAME_FINISH` | `codi_partida`, `guanyador`, `classificacio[]`, `num_torn` | Tota la sala, en acabar la fase de daus |
| S→C | `NEXT_QUESTION_IN` | `codi_partida`, `num_torn`, `restant_ms`, `deadline_ms`, `ara_servidor_ms` | **D-16 aprovada 27/11**: s'emet una sola vegada en acabar les tirades, 5 s abans d'obrir la pregunta següent (o `GAME_FINISH` si és l'última); el client només mostra la barra. També s'envia a qui es reconnecta durant la pausa |
| S→C | `GAME_RESET` | `codi_partida` nova | Proposat; no s'emet |
| S→C | `ERROR` | `code`, `message` | Segons cas |

Fase 1 va implementar el path `/idea-party/ws`, el `verifyClient` d'origen i la convenció
`{ type, payload }`. La Fase 2 afegeix `JOIN_ROOM`, `ready`, `START_GAME`, `joined`, `ROOM_STATE`,
`GAME_STARTED` i `ERROR`. La Fase 3 afegeix `SUBMIT_ANSWER` i `END_TURN` (només host) i els esdeveniments
`QUESTION_STARTED`, `ANSWER_RECEIVED` i `QUESTION_RESULTS`, amb camps additivos a `joined` i
`ROOM_STATE` (`torn_actual`, `estat_torn`, `deadline_vot`, `tirades`, `ultims_resultats`). La solució
només surt a `QUESTION_RESULTS`, després del tancament; el tancament és idempotent per host, última
resposta o timeout, amb transició a BD sota `FOR UPDATE` i rollback si falla. La Fase 4 activa
`ROLL_DICE` i els esdeveniments `DICE_ROLLED`, `PLAYER_MOVED`, `EFFECT_APPLIED`, `TURN_STARTED` i
`GAME_FINISH` sense canviar els noms congelats: `QUESTION_RESULTS` obre la fase de daus, el
servidor genera cada dau i emet els moviments/efectes, i només després s'obre el torn següent o
es difon `GAME_FINISH`. `GAME_RESET` i `NEW_GAME` segueixen proposats i no s'han activat. El client
no pot enviar `posicio`, `simbol`, `role`, `valor` del dau, `punts` ni cap resultat calculat.
`TURN_STARTED` indica l'inici de la finestra de daus amb el primer jugador amb tirades pendents
(ordre `id_jugador ASC`), sense donar-li cap dret extra. **D-16 aprovada 27/11**: la pregunta es
tanca automàticament als 60 s o quan han respost tots els connectats; el botó manual de l'host
desapareix del taulell i `END_TURN` segueix acceptat al servidor per compatibilitat. Acabades les
tirades s'emet `NEXT_QUESTION_IN` amb el temps restant del servidor i la transacció que obre el torn
següent espera 5 s. `distancies[]` inclou qui no ha respost amb `haRespost: false`, `posicio` i
`distancia` a `null` i sense `tirades[]`: es queda a la seva casella. El gestor suspèn la pausa si la
sala resta buida i la reprèn amb el temps restant. Cap canvi d'esquema ni de noms de camp.

## 7. Model de dades (7 taules implementades; efectes en JSON, sense `IDEA_EFECTO`)

S'han creat taules noves amb prefix `IDEA_` perquè `PARTIDA`, `PREGUNTA` i `RESPUESTA` ja
existeixen i formen part del contracte. Injecció de dades amb SQL parametritzat; enums en català;
identificadors en `snake_case`. Les set taules estan a `database/init.sql` i a dues migracions manuals
idempotents: `2026-11-25_idea_party_fase2.sql` i `2026-11-25_idea_party_fase3.sql`. **Ambdues s'han
aplicat al contenidor MySQL local (`xampp_container2`), amb còpia de seguretat prèvia, però no a cap
volum desplegat.** D-20 les inclou a `db-compat.sh` (set migracions en total) i afegeix
`scripts/db-compat-check.sql`, que verifica les 7 taules, els 5 `BIGINT`, `rejoin_token` NOT NULL amb
índex únic i les 7 FK internes abans de permetre el build.

| Entitat | Columnes principals | Claus i restriccions |
|---|---|---|
| `IDEA_PARTIDA` | `id_partida`, `codi_partida`, `estat`, `id_categoria`, `longitud_taulell`, `num_torns`, `data_inici` | Fase 2: PK; `codi_partida VARCHAR(4) UNIQUE`; `estat ENUM('esperant','en curs','acabada')`; sense CHECK |
| `IDEA_JUGADOR` | `id_jugador`, `codi_partida`, `nom`, `simbol`, `posicio`, `rejoin_token`, `role` | Fase 2: PK; `UNIQUE (codi_partida, nom)`; `UNIQUE (codi_partida, simbol)` amb `utf8mb4_bin`; `rejoin_token VARCHAR(64) UNIQUE NOT NULL`; `posicio INT DEFAULT 1`; `role ENUM('host','jugador')` |
| `IDEA_TABLERO` | `id_tablero`, `id_partida`, `longitud` | Fase 2: PK; `UNIQUE (id_partida)`; FK interna a `IDEA_PARTIDA`; sense CHECK |
| `IDEA_CASILLA` | `id_casilla`, `id_tablero`, `numero`, `tipus`, `codi_efecte?` | Fase 2: PK; `UNIQUE (id_tablero, numero)`; `tipus ENUM('normal','especial','inici','final')`; FK interna a `IDEA_TABLERO` |
| `IDEA_TURNO` | `id_turno`, `id_partida`, `numero`, `estat`, `id_pregunta`, `modalitat?`, `deadline_vot?` | Fase 3: PK; `UNIQUE (id_partida, numero)`; `estat ENUM('en espera','obert','tancat')`; FK interna a `IDEA_PARTIDA` |
| `IDEA_PREGUNTA` | `id_pregunta_idea`, `id_turno`, `id_pregunta` (lògic), `enunciat`, `resposta_correcta BIGINT`, `unitat`, `minimo BIGINT`, `maximo BIGINT` | Fase 3: PK; `UNIQUE (id_turno)`; **sense FK** a `PREGUNTA`; còpia pública de la pregunta del torn |
| `IDEA_RESPUESTA` | `id_respuesta`, `id_turno`, `id_jugador`, `valor_estimat BIGINT`, `distancia BIGINT` | Fase 3: PK; `UNIQUE (id_turno, id_jugador)`; distància calculada al servidor amb `BigInt` |
| Registre d'efectes (`src/data/efectes.json`) | `codi_efecte`, `tipus`, `parametres`, `probabilitat`, `sentit` | Validat amb zod a `src/utils/efectes.js`; **no és una taula SQL** i no requereix migració. Els 8 codis són únics al fitxer. |

Relacions: `IDEA_PARTIDA 1—N IDEA_JUGADOR`, `1—1 IDEA_TABLERO`, `1—N IDEA_TURNO`;
`IDEA_TABLERO 1—N IDEA_CASILLA`; `IDEA_TURNO 1—1 IDEA_PREGUNTA`, `1—N IDEA_RESPUESTA`;
`IDEA_CASILLA.codi_efecte` és una clau lògica opcional cap al registre JSON (sense FK). El catàleg
`PREGUNTA`/`CATEGORIA` es llegeix sense FK. Les posicions es desaven a `IDEA_JUGADOR.posicio` i la
modalitat de la pregunta a `IDEA_TURNO.modalitat`; no s'han creat taules ni columnes noves a Fase 4.

**Validació i CHECK:** l'esquema actual no té `CHECK` (RAD-1 pendent). Per decisió de Fase 2 les
taules noves `IDEA_*` **no inclouen CHECK**: els rangs es validen als DTO zod del servei i la
barrera SQL es deixarà per a una migració posterior, un cop verificada la versió real de
MariaDB/MySQL. No s'han renombrat ni modificat les taules existents.

**BIGINT (implementat a Fase 3):** `resposta_correcta`, `minimo`, `maximo`, `valor_estimat` i
`distancia` són `BIGINT` al volum local (verificat a `information_schema`). El pool propi té
`supportBigNumbers`/`bigNumberStrings`, `src/utils/bigint.js` només accepta cadenes decimals canòniques
dins del rang signat de 64 bits i **mai fa servir `Number()`** per comparar. JS només és exacte fins a
`2^53`; les comparacions i la classificació fan servir `BigInt`. Els clients hauran de respectar les
cadenes decimals quan arribi la Fase 5 (Unity té `SliderInt` limitat a `int`).

**Ordre de bloqueig:** Fase 3 estén el fix de Fase 2 a
`IDEA_PARTIDA → IDEA_TABLERO → IDEA_CASILLA → IDEA_JUGADOR → IDEA_TURNO → IDEA_RESPUESTA`, amb
`FOR UPDATE` dins del servei i `commit` abans de mutar el `Map`. **Cap transacció distribuïda amb
`game-service`.**

**Què desar i què no:** es desa el que ha de durar entre processos (partida, jugadors, posicions,
torns, respostes i la modalitat escrita a `IDEA_TURNO.modalitat`); viu en memòria el que canvia a
cada segon (sockets, qui ha respost en directe, tirades pendents, dau en curs, efectes aplicats i
temporitzadors). No hi ha taula d'efectes aplicats: Fase 4 només difon `EFFECT_APPLIED` i conserva
l'últim efecte al `Map` de la sala. Aquest criteri replica `docs/04-acces-a-dades.md:95-113`.

## 8. Pla d'implementació

| Fase | Objectiu | Tasques principals | Estat |
|---|---|---|---|
| **0** | Anàlisi i documentació | Revisar repo, arquitectura, lobby, WS, BD, infra i recursos visual; crear aquest document i el de progrés; backlog i decisions pendents | ✅ documentació feta; cap codi |
| **1** | Preparació del microservici | Carpeta `idea-party-service/`, `package.json` CommonJS, `Dockerfile`/`Dockerfile.dev`, `server.js`, `routes.js`, `websockets.js`, `register.js`, pool i `/health` | [x] esquelet arrancable i verificat (6/6), sense joc ni taules `IDEA_*` |
| **2** | Gestió de partides | Crear/unir sales, participants, símbols, posicions, taulell, token i persistència | [x] implementada i verificada (47/47 tests); migració aplicada al MySQL local |
| **3** | Torns i preguntes | Pregunta comuna, distàncies BIGINT, top 3, encert exacte, tirades, desempat, tancament i catàleg readonly | [x] implementada i verificada (77/77 tests); 3 taules noves aplicades al MySQL local |
| **4** | Taulell i moviment | Dau del servidor, posicions, caselles, efectes centralitzats, modalitats, *carry-over* i victòria; correcció de B-1 (`tancarIObrir` en una transacció) | [x] implementada i verificada (119/119 tests); sense DDL ni migració nova |
| **5** | Integració del frontend | Selecció a Home, store i WS propis, sessió independent, rutes `/idea-party/*`, vistes de lobby/taulell/resultats i navegació | [~] implementada, compilada amb `vite build` i amb B1/B2, M1–M3 i B3/B4 corregits al client; D-01/D-08/D-15 tancades; **A1 verificat al proxy, E2E WS automatitzat; dues pantalles pendents** |
| **6** | Infraestructura | Compose, Nginx/Vite, allowlist i registre del gestor, health-check, CI i deploy seqüencial | [~] implementat al repo i validat localment; producció, volums antics i partida en dues pantalles pendents |
| **7** | Proves i estabilització | Partides completes, multijugador, reconnexió, sincronització, efectes, victòria, regressió del mode tradicional i independència | [~] E2E automatitzat amb dos clients WS i MySQL real executat (123/123 amb el gate actiu), també amb `game-service` aturat; D-17 aplicada i coberta per tres casos nous; falten dues pantalles i regresió clàssica neta |

Cada fase s'ha de tancar amb el seu codi, les seves proves i la corresponent actualització de
`IDEA_PARTY_PROGRESS.md`. No es pot marcar res com a completat només perquè estigui documentat.
Qualsevol canvi de codi, infra o esquema requereix una aprovació específica nova.

## 9. Backlog inicial d'IDEA PARTY

| ID | Història d'usuari | Àmbit | Prio. | Depèn de | Estat |
|---|---|---|---|---|---|
| IP-01 | Com a jugador, vull triar IDEA PARTY a l'inici abans de crear sala. | DI | P0 | Fase 1 | [ ] |
| IP-02 | Com a jugador, vull triar IDEA PARTY des del lobby existent sense crear un lobby nou. | DI | P0 | IP-01 | [ ] |
| IP-03 | Com a amfitrió, vull crear una sala IDEA PARTY i rebre el meu token privat. | Servei, DI | P0 | Fase 1 | [ ] |
| IP-04 | Com a jugador, vull unir-me amb codi i veure tothom al lobby. | Servei, DI | P0 | IP-03 | [ ] |
| IP-05 | Com a amfitrió, vull configurar la longitud del taulell i els torns abans de començar. | DI, Servei | P0 | IP-04, D-07 | [ ] |
| IP-06 | Com a amfitrió, vull iniciar la partida i que tothom arribi al taulell. | Servei, DI | P0 | IP-05 | [ ] |
| IP-07 | Com a jugador, vull respondre la pregunta comuna del torn una sola vegada. | Servei, DI | P0 | IP-06 | [ ] |
| IP-08 | Com a jugador, vull veure la distància de tothom i qui té dret a tirada. | Servei, DI | P0 | IP-07, D-02 | [ ] |
| IP-09 | Com a jugador, vull que el servidor generi el dau i animi el meu moviment. | Servei, DI | P0 | IP-08 | [ ] |
| IP-10 | Com a jugador, vull veure les caselles especials i els seus efectes sincronitzats. | Servei, DI | P0 | IP-09 | [ ] |
| IP-11 | Com a jugador, vull un símbol únic i estable que em representi al taulell. | Servei, DI | P0 | IP-06, D-10 | [ ] |
| IP-12 | Com a jugador, vull recuperar la partida després d'un F5 amb la meva posició. | Servei, DI | P0 | IP-04 | [ ] |
| IP-13 | Com a jugador, vull saber qui ha guanyat en arribar a la darrera casella. | Servei, DI | P0 | IP-10, D-06 | [ ] |
| IP-14 | Com a amfitrió, vull tornar al lobby amb una partida nova del mateix mode. | Servei, DI | P1 | IP-13 | [ ] |
| IP-15 | Com a operador, vull registrar i supervisar `idea-party-service` al gestor M9. | M9, Servei | P0 | Fase 6 | [~] |
| IP-16 | Com a jugador, vull que el mode tradicional segueixi funcionant igual. | Servei, DI | P0 | Fase 7 | [ ] |
| IP-17 | Com a jugador, vull que IDEA PARTY funcioni amb `game-service` aturat. | Servei, M9 | P0 | Fase 7 | [ ] |

Fase 5 cobreix la part client d'IP-01 i d'IP-03…IP-13 amb store, WS i vistes propis. IP-02 queda
**descartada per D-01**: no es canvia de mode dins del lobby; per jugar IDEA PARTY es crea una sala
nova des de Home. IP-14 segueix sense implementar perquè el servei no té `NEW_GAME`. IP-15 té
codi i configuració a Fase 6 (`idea-party` a l'allowlist, heartbeat i health-check), però resta
[~] perquè no s'ha validat al desplegament de producció ni amb `MANAGER_PASSWORD` real.

Les històries US-18…US-21 de `05-product-backlog.md` estan marcades com a ❌ en aquell document
mentre `00-auditoria-i-pla.md` i el codi les donen per implementades: és una incoherència
preexistent, **fora de l'abast d'aquesta fase** i no s'ha modificat aquí.

## 10. Decisions pendents

Les decisions D-01, D-08 i D-15 es van tancar abans d'implementar Fase 5 amb l'aprovació explícita
de l'usuari. «Proposta» és una recomanació per a la següent sessió, **no** un comportament
implementat.

| Id. | Decisió | Proposta | Cal confirmar abans de |
|---|---|---|---|
| D-01 | Permís per canviar de mode dins del lobby | **Tancada 26/11**: no es permet; IDEA PARTY es crea des de Home amb el seu propi servei. No s'afegeix `PUT /idea-party/api/rooms/:id` | Fase 5 ✅ |
| D-02 | Regla de desempat | **Tancada 25/11**: `(distancia ASC, id_jugador ASC)` amb comparació `BigInt`; independent de l'ordre de recepció | Fase 3 ✅ |
| D-03 | Empat a la tercera posició | **Tancada 25/11 (opció B), ajustada 27/11**: amb `>=3` jugadors totals avaluats a la ronda, tots els empatats amb la distància del tercer reben tirada; `top3[]` té com a màxim 3 entrades i `tirades[]` és la llista autoritativa. Amb `<3` jugadors totals, només el més proper rep tirada. Desempat distància ASC, `id_jugador` ASC; encert exacte suma +1 tirada (total 2) | Fase 3 ✅ |
| D-04 | Caretes del dau | **Tancada 25/11**: 6 cares, valor generat sempre al servidor amb `crypto.randomInt`; DTO `ROLL_DICE` sense camps | Fase 4 ✅ |
| D-05 | Passar de la casella final | **Tancada 25/11**: *clamp* a l'última casella, posició sempre dins `[1, longitud]` | Fase 4 ✅ |
| D-06 | Definició exacta de «torn complet» per a la victòria | **Tancada 25/11**: acaben les tirades pendents dels jugadors connectats en tancar; els desconnectats no bloquegen; victòria a la meta o, si s'exhaureixen els torns, per posició; desempat `id_jugador ASC` | Fase 4 ✅ |
| D-07 | Longitud del taulell i nombre de torns per defecte | **Tancada 25/11**: 20 caselles i 10 torns per defecte; DTO 2..100 i 1..100 | Fase 2 ✅ |
| D-08 | Rutes Vue noves o renderitzat condicional a les existents | **Tancada 26/11**: rutes pròpies `/idea-party/lobby`, `/idea-party/board` i `/idea-party/results`, store Pinia `ideaParty` independent i guard que no toca `stores/game.js` | Fase 5 ✅ |
| D-09 | Durada i acumulació dels canvis de modalitat | **Tancada 25/11**: una pregunta, l'últim efecte preval, sense acumulació; desada a `IDEA_TURNO.modalitat` | Fase 4 ✅ |
| D-10 | Conjunt de símbols | **Tancada 25/11**: `🚀 🪐 ⭐ 🌙 🎲 🎯 🧠 🔥`; màxim 8 jugadors; `simbol` amb `utf8mb4_bin` perquè `utf8mb4_unicode_ci` considera iguals `🚀` i `🪐` | Fase 2 ✅ |
| D-11 | Desconnexions, sala buida i traspàs d'host | **Tancada 25/11**: gràcia de 60 s per a sala buida i host desconnectat; traspàs al primer jugador connectat si expira; timers cancel·lats en reconnexió i shutdown; validació del successor dins de la transacció i revalidació abans de mutar el `Map` | Fase 2 ✅ |
| D-12 | Tirades no consumides | **Tancada 25/11**: *carry-over* al torn següent amb un esdeveniment `DICE_ROLLED` per tirada i tope de 3 per jugador; les tirades de qui es desconnecta abans de completar el torn es perden | Fase 4 ✅ |
| D-13 | Usuari de BD per a l'adaptador de catàleg | **Tancada 25/11** amb usuari dedicat `idea_catalog` i `CATALOG_DB_*`; **override explícit de l'operador 26/11**: Compose fa servir `DB_USER`/`DB_PASSWORD` de game-service perquè la contrasenya dedicat no estava disponible. L'adaptador continua fent només `SELECT` de columnes concretes i `/catalog` no exposa `resposta_correcta`; cap secret al codi, docs, logs ni xat | Fase 3 ✅ / Fase 6 🟡 |
| D-14 | Incorporar la migració a `db-compat.sh` | **Tancada 25/11** (NO tocar `db-compat.sh`) i **reoberta/implementada 26/11 com a D-20**: automatització aprovada amb verificació de forma | Fase 6 ✅ / D-20 |
| D-15 | Paritat amb Unity i Electron | **Tancada 26/11**: Unity queda fora d'aquesta ampliació; Electron segueix carregant la mateixa SPA per HTTP. `a4da613` ja afegeix el workflow de releases per tags, iconos i ajustos a `electron/`; **la construcció i validació reals de l'instal·lador continuen pendents** | Fase 5 ✅ / Electron 🟡 |
| D-16 | Temporització de pregunta i pausa entre torns | **Aprovada 27/11**: termini de 60 s amb tancament automàtic per timeout o per resposta de tots els connectats; `END_TURN` es manté al servidor per compatibilitat però el botó manual s'elimina del taulell. Acabades les tirades, pausa de 5 s anunciada amb `NEXT_QUESTION_IN` (`restant_ms`, `deadline_ms`, `ara_servidor_ms`) abans d'obrir la pregunta següent; el client només mostra la barra. Qui no respon resta a la casella, apareix a `distancies[]` amb `haRespost: false` i no rep tirada. La pausa se suspèn amb la sala buida i es reprèn amb el restant. Cap DDL ni canvi de REST o de noms d'esdeveniment | Fase 7 🟡 — provada amb relotge fals i E2E previ |
| D-17 | Termini de la pregunta i indicador de respostes | **Tancada 26/11**: el termini de 60 s s'arma en mostrar `QUESTION_STARTED`. Si el timer en memòria es perd amb la sala buida, es força el tancament en reprendre (`tempsRestantVotMs <= 0`) o en rebutjar una resposta tardana amb `TURN_NOT_OPEN` (revalidació del `deadline_vot` dins de la transacció, tolerància d'1 s). Qui no respon roman a `distancies[]` amb `haRespost: false` i no rep tirada nova; el *carry-over* de D-12 es manté. El client IDEA PARTY retira la barra de «han respost», centra l'enunciat, mostra el slider contra el fons fosc i situa el registre a l'esquerra en pantalles amples sense buidar-lo a cada pregunta. **Refinament aprovat 26/11**: s'elimina l'indicador superior «Pregunta/Taulell» (el temporitzador roman dins la targeta), el registre conserva només les 10 últimes entrades i no té barra de desplaçament, i es corregeix el bloqueig «Resposta enviada» en canviar de pregunta (`answered` s'aclar a `QUESTION_STARTED` i el flag local se sincronitza amb `jaHaRespost`). **Segon refinament aprovat 26/11**: el `TimerBar` rep `rebutLocal: performance.now()` (abans `Date.now()`, que congelava la barra en barrejar rellotges), el registre mostra l'autor de cada acció amb el seu color, la capçalera mostra tots els jugadors amb casella/dau/tirades i el marcador de torn queda centrat; la pantalla final adapta el podi del mode clàssic a caselles del taulell. Cap canvi al protocol ni a l'esquema | Fase 7 🟡 |
| D-18 | Sortida de partida i notificacions | **Aprovada 26/11 (variant A)**: les tres pantalles IDEA PARTY comparteixen `sortirSala()`, que tanca el socket, elimina la sessió i mostra un toast de confirmació; el taulell afegeix un botó «Surt» a la capçalera. El store usa el sistema global de toasts per a creació/entrada, resposta, dau, final, errors WS i errors d'enviament, amb `id` estable per evitar duplicats. Com en el mode clàssic en acabar, no s'elimina el participant de BD: el servidor conserva la gràcia de 60 s i el traspàs d'host. **Variant B apuntada, no implementada**: `DELETE /participants/:id` amb `x-rejoin-token` i neteja al `Map` del servidor, només amb sala `esperant` per la FK `RESTRICT` de `IDEA_RESPUESTA` | Fase 7 🟡 |
| D-19 | Selector «Joc», unió automàtica i codis sense col·lisió | **Aprovada i implementada 26/11**: el selector es diu «Joc» i només apareix en crear; en unir-se `detectarJoc()` consulta les dues REST i deriva al joc correcte (error si ambigu o inexistent). Per evitar col·lisions, ambdós serveis reserven el codi amb `GET_LOCK` sobre la BD compartida, comproven l'altra taula amb la mateixa connexió de transacció i reintenten fins a 20 candidats; `RELEASE_LOCK` al `finally`. El codi clàssic es genera a `utils/codi.js` i el definitiu sincronitza la clau del `Map`. Cap DDL, migració ni canvi de contracte REST/WS. **Regressió coneguda i pendent**: la sincronització pot deixar una sala sense clau al `Map` (`routes.js:87-99`); no s'ha corregit ni verificat | Fase 7 🟡 — pendent |
| D-20 | Automatitzar les migracions IDEA a `db-compat.sh` | **Aprovada (opció A) i implementada 26/11**: `db-compat.sh` passa de cinc a set migracions; afegeix `2026-11-25_idea_party_fase2.sql` i `fase3.sql` en aquest ordre i amb `|| exit 1`, i executa `scripts/db-compat-check.sql` (només lectura) que falla si no hi ha 7 taules `IDEA_*`, 5 columnes BIGINT, `rejoin_token` NOT NULL amb índex únic i 7 FK internes. La forma es comprova abans del build per evitar fals verd. **No inclou** `2026-11-24_rangos_preguntas_descentradas.sql`: és una migració de dades manual que exigeix finestra sense partides actives. `CREATE TABLE IF NOT EXISTS` no repara esquemes derivats: la verificació els detecta, no els corregeix | Fase 6 ✅ |

### Pendiente tras revisión 26/11 (registrado, no corregido)

La revisió independent de QA, servei, client Vue i BD va trobar **25 incidències**, totes deixades
apuntades per a una aprovació posterior i **cap corregida en aquesta tanda**. El detall complet amb
`fitxer:línia`, reproducció i estat és a [`IDEA_PARTY_PROGRESS.md`](IDEA_PARTY_PROGRESS.md) →
`## PENDIENTE` → `### Pendiente tras revisión 26/11`. Resum prioritzat:

- **Alta (5):** regressió D-19 del `Map` (`game-service/src/routes.js:87-99`, reproduïda); crash del
  procés per frame WS invàlid (`idea-party-service/src/websockets.js:732-801`, reproduït); fuga de
  missatges interns de MySQL a tots els jugadors (`websockets.js:297-306`, reproduïda); codi en
  minúscules acceptat per REST però rebutjat per WS (`sala.dto.js:12-14`, `websockets.js:405-423`);
  ruta admin amb codi explícit que salta el `GET_LOCK` de D-19 (`partida.controller.js:38-56` →
  `partida.service.js:64-90`).
- **Mitjana (11):** BIGINT convertit amb `Number()` al slider (`IdeaPartyBoardView.vue:223-224,236-238,429-437`);
  timer amb rellotge local en lloc de `ara_servidor_ms`; rejoin que descarta `ultims_resultats` i
  modalitat; sense reconnexió automàtica; `respostaEnviada` bloquejat; `END_TURN` no exposat al
  client; caselles especials inalcanzables i no pintades; `RELEASE_LOCK` fallit retingut al pool;
  migracions IDEA fora de `db-compat.sh`; `/health/db` sense validació de forma; qualsevol
  `ER_DUP_ENTRY` reintentat com a col·lisió de codi.
- **Baixa / deuda (9):** socket obsolet després de rejoin, desbordament BIGINT al ranking clàssic,
  `detectarJoc()` confon xarxa amb sala inexistent, animació de dau global i timers sense netejar,
  navegació redundant en sortir, `Math.random()` al generador clàssic, `NEW_GAME`/`SET_MODE` sense
  implementar, test de detecció fora del gate de CI i documents desactualitzats.

Aquestes incidències **no bloquegen el merge local**, però sí que impedeixen donar Fase 7 per tancada
ni per verificada. D-19 roman «implementada amb regressió coneguda», no «resolta».

## 11. Riscos tècnics

1. **Fals verd de CI i de volum desplegat — mitigat per D-20, no verificat en producció:** les set
   taules són a `init.sql` i les dues migracions s'han comprovat al contenidor local. D-20 les afegeix
   a `db-compat.sh` i `scripts/db-compat-check.sql` verifica la forma abans del build, de manera que
   un desplegament sobre un volum antic ja no necessita aplicar-les a mà. La verificació s'ha provat
   en lectura contra el MySQL local i amb un `docker` fals per comprovar ordre i fail-fast, però
   **cap volum desplegat ni el workflow remot s'han executat aquí**. Si una taula existeix amb forma
   derivada, el check aborta el desplegament: cal corregir-la a mà comparant amb `init.sql`.
2. **Desplegament incomplet:** Fase 6 afegeix `docker-compose build idea-party-service` a la
   seqüència de `deploy.yml`; el codi està preparat, però el workflow remot no s'ha executat aquí.
   Si el build no entra a producció, el servei nou no tindria imatge desplegada.
3. **Doble sessió o doble socket:** resolt a Fase 5 amb `stores/ideaParty.js`, clau
   `howmuch:idea-party-session`, socket propi i un `router.beforeEach` que tria el store segons el
   prefix de la ruta. No s'ha provat encara una partida completa ni la coexistència de dues sessions
   en el mateix navegador més enllà de la lectura del codi i el build.
4. **Fuga del token:** no copiar el token a `localStorage`, logs ni components; el servidor no ha de
   registrar missatges WS complets.
5. **Precisió BIGINT:** resolt al servei amb `src/utils/bigint.js` (cadenes decimals, `BigInt`, sense
   `Number()`); roman el deute dels clients futurs, especialment `SliderInt` de Unity, limitat a `int`.
6. **Col·lisió de prefixos:** `/api`, `/ws` i `/manager` ja estan ocupats; Fase 6 afegeix
   `/idea-party/api/` i `/idea-party/ws` sense tocar els altres. `nginx.conf` està hornejat a la
   imatge i cal reconstruir `frontend` a producció; la configuració local s'ha validat amb
   `nginx -t`, però el contenidor de producció no s'ha reconstruït aquí.
7. **Independència mal entesa:** crear la sala a `game-service` i només el taulell al servei nou
   introdueix una dependència prohibits. La derivació ha de ser completa.
8. **Registre protegit:** Fase 6 afegeix `idea-party` a l'allowlist i envia el heartbeat amb
   `SERVICE_MANAGER_PASSWORD=${MANAGER_PASSWORD}`. Sense `MANAGER_PASSWORD` en producció,
   `POST /services/register` respon 503 i el servei arrenca igualment; cal verificar-ho al gestor
   després del desplegament. El gestor rep la URL DNS interna
   (`http://idea-party-service:3100`), no loopback.
9. **Deuda preexistent fora d'abast:** riscos de l'editor del 25/11, manca de `CHECK`, Unity sense
   validar en Play i Electron sense instal·lador verificat. S'han de registrar, no corregir aquí.

## 12. Criteris d'acceptació i proves previstes

- `node --check` sobre tots els `.js` nous i `npm run build` del frontend després de la Fase 5.
- Proves del servei: sala, unió, token, pregunta, distància, desempat determinista, tirades,
  moviment, efectes, modalitat, símbols, victòria i reconnexió.
- **Prova d'independència:** aturar `game-service` i verificar que crear sala, jugar i acabar una
  partida IDEA PARTY segueix funcionant.
- **Prova de regressió:** el mode tradicional (`clasic`, `impostor`, `contrarellotge`) conserva
  els seus 43 tests d'integració i els 16 de dades sense canvis de contracte.
- Proves amb diversos jugadors, sincronització del mateix dau/moviment/efecte a totes les pantalles
  i física de `db-compat.sh` un cop D-20 ha afegit les dues migracions IDEA i el check d'esquema.
- A Fases 3 i 4 s'han executat realment `node --check`, 119/119 tests del servei, 12/12 de dades,
  10/10 del gestor, comprovació `information_schema` de les set taules al MySQL local i un smoke
  HTTP/WS contra MySQL real: `/health/db` 200, `/catalog/*` sense solució, filtre `categoria` aplicat
  i handshake `/idea-party/ws` 101. Les proves de dau, moviment, efectes i victòria fan servir
  repositoris i generadors falsos en aquell moment; Fase 7 ha afegit després un E2E contra MySQL
  real (vegeu el darrer punt d'aquesta secció). Fase 6 afegeix validació local de Compose i del proxy; el CI remot i el desplegament segueixen sense executar aquí.
- A Fase 5 s'han validat realment els fitxers JS amb `node --input-type=module --check` al contenidor
  `vue_frontend` i `vite build` al mateix contenidor amb sortida a `/tmp/vite-build-check` (1120
  mòduls, sense errors; només l'advertència de *chunk* gran). La regressió del
  joc tradicional amb el fallback de Vite dona **42/43**: l'únic fallo és una dada local, no un
  canvi de contracte (deu preguntes de la categoria comodí tenen `unitat = NULL`). El detall de les
  proves reals està a `IDEA_PARTY_PROGRESS.md`.
- La revisió QA independent de Fase 5 va trobar **B1/B2** (el botó de dau queda deshabilitat i la SPA
  no surt de resultats durant la fase de daus), **M1/M2/M3** (`PLAYER_MOVED`, modalitat i timeout de
  `joined`) i **B3/B4** (doble clic i `jaHaRespost` tardà). L'usuari va aprovar corregir-les el 26/11
  i s'han aplicat només a `frontend/src/stores/ideaParty.js` i
  `frontend/src/views/idea-party/IdeaPartyBoardView.vue`: `potTirar` usa `enviantDau` en lloc de
  `tirant`, `rutaActual` prioritza la fase de daus i el taulell mostra el resum del torn,
  `PLAYER_MOVED` empra `posicio_to`, `modalitatActual` guarda la modalitat de `QUESTION_STARTED`,
  `unirseSala()` expira als 10 s i tanca el socket, i `jaHaRespost` és optimista. Cap canvi al
  protocol WS ni al servei. **A1** (CORS/proxy) queda resolt al codi per Fase 6, sense validar en producció. Fase 5 està compilada i revisada;
  la verificació funcional automatitzada amb dos clients arriba amb l'E2E de Fase 7 (vegeu sota).

- A Fase 6 s'han validat localment `docker compose ... config --quiet`, `node --check`,
  `sh -n scripts/health-check.sh`, `nginx -t`, els tests d'`idea-party-service`, el build del
  frontend, el servei arrencat per Compose i els dos prefixos HTTP/WS al proxy de Vite. El detall
  exacte, inclòs el que no s'ha pogut executar, és a `IDEA_PARTY_PROGRESS.md`.
- A Fase 7 s'ha executat `IDEA_E2E=1 npm --prefix idea-party-service test`: **129/129 amb el gate actiu** (128 pass / 1 skipped a la suite base —un cas omès sense gate— més un E2E de partida completa amb dos clients WS contra MySQL real: rejoin amb token, BIGINT > 2^53, pregunta sense solució fins al tancament, dau/moviment, pausa `NEXT_QUESTION_IN` i `GAME_FINISH`). Els casos de D-17 cobreixen la resposta tardana amb deadline vencut (`TURN_NOT_OPEN`, sense fila desada), la sala buida que expira en reprendre i `tirades[]` sense l'id de qui no va respondre (`haRespost: false`). Sense canvi de protocol ni d'esquema. La regresió clàssica local dona **34/43** per l'entorn del gestor en fail-closed (9 falles amb 503/404); les proves de dades donen **22/22**, les del frontend **20/20** i el gestor **10/10**. La independència s'ha verificat aturant i restaurant `game-service`; falta la partida en dues pantalles i una regresió clàssica neta amb gestor autenticat.
- **Pendents de la revisió 26/11:** abans de donar Fase 7 per tancada cal verificar explícitament la regressió D-19 del `Map` (sala creada sense clau al `rooms`), el crash per frame WS invàlid, la fuga d'errors SQL, la canonicalització del codi de sala, la reserva de codi a la ruta admin, la precisió BIGINT al slider, l'origen del timer, el rejoin, la reconnexió automàtica, `END_TURN`, les caselles especials, `RELEASE_LOCK`, l'esquema de `/health/db` i la col·lisió d'índexs no relacionats amb el codi. No s'han corregit; vegeu la secció de pendents i `IDEA_PARTY_PROGRESS.md`.

## 13. Referències internes

- Estat real i prioritats: [`00-auditoria-i-pla.md`](00-auditoria-i-pla.md) i
  [`README.md`](../README.md).
- Disseny i resources visual: [`02-ux-ui.md`](02-ux-ui.md) i `frontend/src/assets/estilo.css`.
- Protocol del joc actual i per què no s'ha d'ampliar:
  [`03-arquitectura-i-protocol.md`](03-arquitectura-i-protocol.md).
- Esquema i convencions SQL: [`04-acces-a-dades.md`](04-acces-a-dades.md).
- Desplegament, migracions i límits del gate:
  [`06-desplegament-i-operacions.md`](06-desplegament-i-operacions.md).
- Guia de codi i convencions: [`07-codigo-y-tecnologias.md`](07-codigo-y-tecnologias.md).
- Seguiment d'aquesta ampliació: [`IDEA_PARTY_PROGRESS.md`](IDEA_PARTY_PROGRESS.md).
