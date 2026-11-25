# IDEA PARTY — ampliació independent (proposta de Fase 0)

> **Estat:** aquest document és la font de veritat de la proposta, **no** d'una funcionalitat
> implementada. El 25/11/2026 no hi ha cap línia de codi, contenidor, taula, ruta ni esdeveniment
> d'IDEA PARTY al repositori. Tot el que aquí apareix com a *proposat* és una decisió de disseny
> pendent d'implementar i verificar. L'estat d'execució, llista de tasques i proper pas viuen a
> [`IDEA_PARTY_PROGRESS.md`](IDEA_PARTY_PROGRESS.md).

Data: 25 de novembre de 2026 · Fase 0 (anàlisi i documentació) · Branch de treball: `develop` @ `29159bb`.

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

### 1.4 Condició de victòria (proposta; vegeu decisions pendents D-06)

Un jugador guanya quan **arriba a la darrera casella del taulell i continua sent l'únic jugador
en aquesta casella en acabar un torn complet**. S'entén com a proposta de «torn complet» que tots
els jugadors connectats han respost la pregunta del torn i han fet la seva tirada (si n'hi tenien
dret). Si dos jugadors arriben a la darrera casella en el mateix torn, el desempat es resoldrà amb
la regla determinista de D-02. Aquesta definició **no està tancada**: cal confirmar-la abans de
programar el càlcul de guanyador.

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
      |              IDEA_RESPUESTA · IDEA_EFECTO          (NOU)      |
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

### 2.7 Integració a Docker, Nginx, gestor i CI (plan, no executat)

- **Compose:** afegir un servei `idea-party-service` segons el patró de `docker-compose.yml:60-95`:
  `build: ./idea-party-service` amb `Dockerfile`, `container_name`, `restart: unless-stopped`,
  `env_file: .env`, `expose: ["3100"]`, healthcheck `GET /health` amb `node -e fetch`, xarxa
  `backend_network`, `depends_on: { xampp: service_started, service-manager: service_healthy }` i
  variables de registre. **Sense `ports` cap a l'host i sense muntar `/var/run/docker.sock`.**
- **Nginx:** afegir `location /idea-party/api/` i `location /idea-party/ws/` a
  `frontend/nginx.conf`, amb `Upgrade`/`Connection`, `proxy_read_timeout 3600s` i
  `proxy_buffering off` per al WS; no tocar `/api`, `/ws` ni `/manager`. Com que `nginx.conf`
  s'hornea a `frontend/Dockerfile:11`, cal reconstruir la imatge del frontend. Caddy no canvia.
- **Vite (desenvolupament):** replicar els prefixos a `frontend/vite.config.js:12-28` amb `target`
  `http://idea-party-service:3100` dins de Compose (o `localhost:3100` fora d'ella).
- **service-manager:** afegir l'entrada `idea-party` → `idea_party_service` a l'allowlist
  (`src/control/managed-services.js:4-9` o `MANAGED_SERVICES_JSON`) i registrar el servei amb la
  capçalera `x-manager-password`, copiant el patró de `game-service/src/register.js:27-47,67-98`.
  `/health` i `/services` continuen sent públics; el registre no.
- **CI/deploy:** afegir `node --check` i els tests del servei a `.github/workflows/ci.yml:44-65`, un
  smoke del seu `/health` al job d'integració, un `docker-compose build idea-party-service`
  **seqüencial** a `deploy.yml:100` i un check del nou prefix a `scripts/health-check.sh`. Sense
  secretals literals ni credencials als logs. Es manté `workflow_run` + aprovació manual de
  `production`.
- **Migracions:** crear una migració nova idempotent (`YYYY-MM-DD_idea_party.sql`) i reflectir
  l'esquema a `database/init.sql`. **No afegir-la a `db-compat.sh` sense aprovació explícita**:
  avui només hi ha les cinc migracions vigents (`scripts/db-compat.sh:40-47`). Si es posa només a
  `init.sql`, el CI efímer passaria però el volum desplegat no tindria les taules (fals verd).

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

- **A l'inici:** `HomeView.vue:24-29` té els tres modos actuals i `:172-179` el selector. S'hi afegeix
  l'opció IDEA PARTY; en seleccionar-la, l'acció `crear()` (`HomeView.vue:90-106`) ha de derivar cap
  al client del servei nou, no enviar un `mode` desconegut a `POST /api/rooms` (el servidor el
  rebutjaria amb 400, `routes.js:137-145`).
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

## 4. Mecàniques de joc (proposades; cap implementada)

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
- El dau proposat és de 6 cares (D-04, pendent de confirmar).
- El moviment proposat: avançar `resultat` caselles des de la posició actual; si se supera la
  casella final, el jugador es queda a l'última (*clamp*). Alternativa a decidir: rebotar enrere
  (D-05).
- Tots els participants reben el mateix `DICE_ROLLED` i `PLAYER_MOVED`; cap client pot enviar el
  valor del dau ni la posició desitjada.
- El torn avança quan acaba la tirada i s'han resolt els efectes; el servidor és l'únic que emet
  l'esdeveniment de torn següent.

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
defineix `tipus`, `paràmetres`, `probabilitat` i `sentit` (positiu/negatiu). No es programmers una
lògica diferent per a cada casella.

| Efecte proposat | Sentit | Paràmetres |
|---|---|---|
| Avançar caselles addicionals | positiu | `caselles: 1..3` |
| Obtenir una tirada addicional | positiu | `tirades: 1` |
| Conseguir una pregunta extra | positiu | `preguntes: 1` |
| Modificar la modalitat de la següent pregunta | positiu | `modalitat` (vegeu 4.5) |
| Retrocedir caselles | negatiu | `caselles: 1..3` |
| Fer retrocedir un altre jugador | negatiu | `caselles`, `objectiu: aleatori\|líder` |
| Perdre una oportunitat de tirada | negatiu | `tirades: 1` |
| Modificar la modalitat en condicions desfavorables | negatiu | `modalitat`, `durada: 1 pregunta` |

La resolució és **del servidor**: tria l'efecte segons la probabilitat configurada, aplica els
paràmetres amb límits (`posicio` dins `[1, longitud]`, tirades no negatives) i difon
`EFFECT_APPLIED`. La configuració és editable sense tocar codi de caselles.

### 4.5 Canvi de modalitat de la següent pregunta

- Els efectes poden posar un **marcador de modalitat** a la sala per a la **següent pregunta**.
- Durada proposada: **una sola pregunta**; es consumeix en iniciar-la i no s'acumula amb un altre
  efecte del mateix tipus (l'últim preval). Cal confirmar-ho (D-09).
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
| `GET` | `/health/db` | pública | `SELECT 1` sobre les taules `IDEA_*` |
| `POST` | `/rooms` | pública | Crea sala + partida + taulell + host; retorna `codi_partida`, `id_participant`, `token` privat i configuració |
| `GET` | `/rooms/:codi` | pública | Estat bàsic de la sala (`estat`, `count`, `hostId`, `mode`) |
| `PUT` | `/rooms/:codi` | capçalera privada de l'host | Edita la configuració mentre és `esperant` |
| `GET` | `/catalog/categories` | pública (adaptador readonly) | Categories disponibles, sense respostes |
| `GET` | `/catalog/preguntes?categoria=` | pública (adaptador readonly) | Preguntes públiques, sense `resposta_correcta` |

### 6.3 Missatges WebSocket proposats (`/idea-party/ws`)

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
| C→S | `NEW_GAME` | — | Només host |
| S→C | `joined` | `snapshot` amb torn, pregunta, símbols, posicions, tirades, efectes | Només al participant |
| S→C | `ROOM_STATE` | `jugadors[]`, `mode`, configuració, `count` | Tota la sala |
| S→C | `GAME_STARTED` | `taulell` (longitud, caselles especials), `simbols` | Tota la sala |
| S→C | `QUESTION_STARTED` | `pregunta` pública, `modalitat`, `deadline_vot` | Tota la sala |
| S→C | `ANSWER_RECEIVED` | `accepted: true` | Només a qui respon |
| S→C | `QUESTION_RESULTS` | `resposta_correcta`, `distancies[]`, `top3[]`, `tirades[]` | Tota la sala, en tancar la pregunta |
| S→C | `DICE_ROLLED` | `id_jugador`, `valor`, `tirades_restants` | Tota la sala |
| S→C | `PLAYER_MOVED` | `id_jugador`, `posicio_from`, `posicio_to` | Tota la sala |
| S→C | `EFFECT_APPLIED` | `codi_efecte`, `parametres`, `afectats[]` | Tota la sala |
| S→C | `TURN_STARTED` | `num_torn`, `id_jugador` | Tota la sala |
| S→C | `GAME_FINISH` | `guanyador`, `classificacio[]` | Tota la sala |
| S→C | `GAME_RESET` | `codi_partida` nova | Tota la sala |
| S→C | `ERROR` | `code`, `message` | Segons cas |

Aquests noms són **propostes**: s'han de congelar abans de començar la Fase 3 i documentar qualsevol
canvi aquí i a `03-arquitectura-i-protocol.md`. El client no pot enviar `posicio`, `valor` del dau,
`punts` ni cap resultat calculat.

## 7. Model de dades (proposat; cap taula creada)

S'han de crear taules noves amb prefix `IDEA_` perquè `PARTIDA`, `PREGUNTA` i `RESPUESTA` ja
existeixen i formen part del contracte (`database/init.sql:56-151`). Injecció de dades amb SQL
parametritzat; enums en català; identificadors en `snake_case`.

| Entitat | Columnes principals | Claus i restriccions proposades |
|---|---|---|
| `IDEA_PARTIDA` | `id_partida`, `codi_partida`, `estat`, `id_categoria`, `longitud_taulell`, `num_torns`, `data_inici` | PK; `codi_partida UNIQUE`; `estat ENUM('esperant','en curs','acabada')`; `CHECK (longitud_taulell > 1)` |
| `IDEA_JUGADOR` | `id_jugador`, `codi_partida`, `nom`, `simbol`, `posicio`, `rejoin_token`, `role` | PK; `UNIQUE (codi_partida, nom)`; `rejoin_token UNIQUE NOT NULL`; `posicio >= 1`; `role ENUM('host','jugador')` |
| `IDEA_TABLERO` | `id_tablero`, `id_partida`, `longitud` | PK; `UNIQUE (id_partida)`; `longitud > 1` |
| `IDEA_CASILLA` | `id_casilla`, `id_tablero`, `numero`, `tipus`, `codi_efecte?` | PK; `UNIQUE (id_tablero, numero)`; `tipus ENUM('normal','especial','inici','final')` |
| `IDEA_TURNO` | `id_turno`, `id_partida`, `numero`, `estat`, `id_pregunta`, `modalitat?`, `deadline_vot?` | PK; `UNIQUE (id_partida, numero)`; `estat ENUM('en espera','obert','tancat')` |
| `IDEA_PREGUNTA` | `id_pregunta_idea`, `id_turno`, `id_pregunta` (lògic), `enunciat`, `resposta_correcta BIGINT`, `unitat`, `minimo BIGINT`, `maximo BIGINT` | PK; `UNIQUE (id_turno)`; **sense FK** a `PREGUNTA`; còpia pública de la pregunta del torn |
| `IDEA_RESPUESTA` | `id_respuesta`, `id_turno`, `id_jugador`, `valor_estimat BIGINT`, `distancia BIGINT` | PK; `UNIQUE (id_turno, id_jugador)`; distància calculada al servidor |
| `IDEA_EFECTO` | `id_efecto`, `codi_efecte`, `tipus`, `parametres_json`, `probabilitat`, `sentit` | PK; `codi_efecte UNIQUE`; `sentit ENUM('positiu','negatiu')`; `probabilitat` dins `[0,1]` |

Relacions: `IDEA_PARTIDA 1—N IDEA_JUGADOR`, `1—1 IDEA_TABLERO`, `1—N IDEA_TURNO`;
`IDEA_TABLERO 1—N IDEA_CASILLA`; `IDEA_TURNO 1—1 IDEA_PREGUNTA`, `1—N IDEA_RESPUESTA`;
`IDEA_CASILLA N—1 IDEA_EFECTO` (opcional). El catàleg `PREGUNTA`/`CATEGORIA` es llegeix sense FK.

**Validació i CHECK:** l'esquema actual no té `CHECK` (RAD-1 pendent, `docs/04-acces-a-dades.md:62-64`).
Per a IDEA PARTY es proposen `CHECK` nous, però s'han d'afegir només després de confirmar que la
versió de MariaDB/MySQL els aplica, i sempre amb validació equivalent als DTO del servei. No es
renombrin ni es modifiquen les taules existents.

**BIGINT:** `resposta_correcta`, `minimo`, `maximo`, `valor_estimat` i `distancia` han de ser
`BIGINT`, amb `supportBigNumbers`/`bigNumberStrings` al pool i cadenes decimal als DTO, segons el
patró de `game-service/src/utils/pool.js:8-12` i `dtos/resposta.dto.js`. JS només és exacte fins a
`2^53`; comparar amb `BigInt`.

**Ordre de bloqueig proposat:** `IDEA_PARTIDA → IDEA_TURNO → IDEA_RESPUESTA`, fix i documentat,
amb `FOR UPDATE` només dins del servei. **Cap transacció distribuïda amb `game-service`.**

**Què desar i què no:** es desa el que ha de durar entre processos (partida, jugadors, posicions,
torns, respostes, efectes aplicats); viu en memòria el que canvia a cada segon (sockets, qui ha
respost en directe, tirades pendents, temporitzadors). Aquest criteri replica
`docs/04-acces-a-dades.md:95-113`.

## 8. Pla d'implementació

| Fase | Objectiu | Tasques principals | Estat |
|---|---|---|---|
| **0** | Anàlisi i documentació | Revisar repo, arquitectura, lobby, WS, BD, infra i recursos visual; crear aquest document i el de progrés; backlog i decisions pendents | ✅ documentació feta; cap codi |
| **1** | Preparació del microservici | Carpeta `idea-party-service/`, `package.json` CommonJS, `Dockerfile`/`Dockerfile.dev`, `server.js`, `routes.js`, `websockets.js`, `register.js`, pool i `/health` | [ ] pendent |
| **2** | Gestió de partides | Crear/unir sales, participants, símbols, posicions, taulell, token i persistència | [ ] pendent |
| **3** | Torns i preguntes | Pregunta comuna, distàncies BIGINT, top 3, encert exacte, tirades, desempat | [ ] pendent |
| **4** | Taulell i moviment | Dau del servidor, posicions, caselles, efectes centralitzats, modalitats i victòria | [ ] pendent |
| **5** | Integració del frontend | Selecció a Home i lobby, adaptació de configuració, store i WS propis, vistes, components i navegació | [ ] pendent |
| **6** | Infraestructura | Compose, Nginx/Vite, allowlist i registre del gestor, health-check, CI i deploy seqüencial | [ ] pendent |
| **7** | Proves i estabilització | Partides completes, multijugador, reconnexió, sincronització, efectes, victòria, regressió del mode tradicional i independència | [ ] pendent |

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
| IP-15 | Com a operador, vull registrar i supervisar `idea-party-service` al gestor M9. | M9, Servei | P0 | Fase 6 | [ ] |
| IP-16 | Com a jugador, vull que el mode tradicional segueixi funcionant igual. | Servei, DI | P0 | Fase 7 | [ ] |
| IP-17 | Com a jugador, vull que IDEA PARTY funcioni amb `game-service` aturat. | Servei, M9 | P0 | Fase 7 | [ ] |

Les històries US-18…US-21 de `05-product-backlog.md` estan marcades com a ❌ en aquell document
mentre `00-auditoria-i-pla.md` i el codi les donen per implementades: és una incoherència
preexistent, **fora de l'abast d'aquesta fase** i no s'ha modificat aquí.

## 10. Decisions pendents

Cap d'aquestes decisions està tancada llevat que es digui el contrari. «Proposta» és una
recomanació per a la següent sessió, **no** un comportament implementat.

| Id. | Decisió | Proposta | Cal confirmar abans de |
|---|---|---|---|
| D-01 | Permís per canviar de mode dins del lobby | Només host, sala `esperant`, token del servei propi | Fase 5 |
| D-02 | Regla de desempat | Ordenar per `(distancia ASC, id_jugador ASC)`; independent de l'ordre de recepció | Fase 3 |
| D-03 | Empat a la tercera posició | Donar tirada a tots els empatats | Fase 3 |
| D-04 | Caretes del dau | 6 | Fase 4 |
| D-05 | Passar de la casella final | Quedar-se a l'última (*clamp*) | Fase 4 |
| D-06 | Definició exacta de «torn complet» per a la victòria | Tots els jugadors connectats han respost i tirat des de l'arribada | Fase 4 |
| D-07 | Longitud del taulell i nombre de torns per defecte | 20 caselles, 10 torns, configurables | Fase 2 |
| D-08 | Rutes Vue noves o renderitzat condicional a les existents | Decidir amb l'equip; afecta `router/index.js`, `rutaActual` i `App.vue:55-60` | Fase 5 |
| D-09 | Durada i acumulació dels canvis de modalitat | Una pregunta, l'últim efecte preval, sense acumulació | Fase 4 |
| D-10 | Conjunt de símbols | 8 símbols Unicode fixos | Fase 2 |
| D-11 | Desconnexions, sala buida i traspàs d'host | Gràcia i traspàs diferit propis, anàlegs a `TEMPS_GRACIA` | Fase 2 |
| D-12 | Tirades no consumides | Consumir-les al torn següent, separades; límit configurat | Fase 4 |
| D-13 | Usuari de BD per a l'adaptador de catàleg | Usuari dedicat amb `SELECT` sobre `PREGUNTA`/`CATEGORIA` | Fase 1 |
| D-14 | Incorporar la migració a `db-compat.sh` | **No** fer-ho sense aprovació; migració manual idempotent primer | Fase 6 |
| D-15 | Paritat amb Unity i Electron | Definir si IDEA PARTY ha de tenir client Unity en aquesta ampliació | Fase 5 |

## 11. Riscos tècnics

1. **Fals verd de CI:** taules noves només a `init.sql` passarien a MySQL efímer però no existirien
   al volum desplegat (`db-compat.sh` només aplica cinc migracions). Cal migració idempotent i
   comprovació al volum real.
2. **Desplegament incomplet:** `deploy.yml:100` construeix només tres imatges; sense afegir un build
   seqüencial del servei nou, producció no tindria la seva imatge.
3. **Doble sessió o doble socket:** un store propi pot xocar amb `router.beforeEach` i `rutaActual`,
   que avui només llegeixen `stores/game.js`. Cal un únic propietari del token i del socket per
   mode, amb una clau de sessió distintiva.
4. **Fuga del token:** no copiar el token a `localStorage`, logs ni components; el servidor no ha de
   registrar missatges WS complets.
5. **Precisió BIGINT:** qualsevol `Number()` sobre valors grans perd exactitud; comparar amb
   `BigInt` i mantenir cadenes decimals als DTO.
6. **Col·lisió de prefixos:** `/api`, `/ws` i `/manager` ja estan ocupats; `nginx.conf` està hornejat
   a la imatge i Vite té la seva pròpia taula. Un `proxy_pass` amb o sense barra final canvia el
   comportament.
7. **Independència mal entesa:** crear la sala a `game-service` i només el taulell al servei nou
   introdueix una dependència prohibits. La derivació ha de ser completa.
8. **Registre protegit:** sense `MANAGER_PASSWORD` en producció, `POST /services/register` respon
   503 i el heartbeat falla. El gestor només ha de rebre la URL DNS interna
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
  i física de `db-compat.sh` quan s'afegeixi la migració.
- No s'ha executat cap d'aquestes proves en Fase 0. El detall de les proves reals està a
  `IDEA_PARTY_PROGRESS.md`.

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
