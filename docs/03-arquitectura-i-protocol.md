# Arquitectura i protocol de comunicació

## 1. Diagrama del sistema

```text
+-------------------+        +-------------------+        +--------------------+
|  Unity + UITK     |        |  Vue + Vuetify    |        |  Navegador (dev)   |
|  (escriptori)     |        |  Electron         |        |                    |
+---------+---------+        +---------+---------+        +---------+----------+
          |  HTTPS/WS                  |  HTTPS/WS                  |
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
                        |  /api/* /ws /manager/* /     |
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
  (fetch + WebSocket) és a `src/stores/game.js`. El client Electron obre aquesta mateixa SPA amb
  `win.loadURL(APP_URL)`; per això no cal canviar ni el protocol ni la lògica de Vue. En local
  carrega `http://localhost:5173` i en producció la URL definida amb `HOW_MUCH_URL`.
- **electron/**: wrapper d'Electron Forge amb `main.js` i `forge.config.js`. No serveix cap build
  propi: carrega la SPA des d'un origen HTTP perquè `/api`, `/ws`, `createWebHistory` i
  `sessionStorage` es comportin com al navegador. Necessita el stack en marxa.
- **game-service/**: API REST + servidor WS natiu (`ws`). CommonJS. Capes
  `routes → controllers → services → repositories → MySQL`. Les GET públiques de preguntes no
  exposen `resposta_correcta`; les escriptures de preguntes exigeixen `x-admin-token`.
- **service-manager/**: registre en memòria de serveis amb comprovació de salut periòdica i,
  des del 24/11, pla de control REST autenticat (`x-manager-password`, allowlist de contenidors,
  `start`/`stop`/`restart`/`status`/`logs`/`alerts`) sobre el socket Docker muntat només en aquest
  servei. No enruta tràfic del joc.
- **Unity/node_docker/**: còpia del repo extern `Draco544/node_docker` (commit `4110f940`) i,
  des del 24/11, **app administrativa Unity integrada** (`unity/`, Unity `6000.6.0f1`). El seu client
  (`Assets/Scripts/WebSocketClient.cs`, nom conservat per GUID de l'escena, semàntica HTTP) parla
  REST amb `/manager` mitjançant `UnityWebRequest`; la configuració d'entorn és a
  `Assets/Resources/ServiceManagerConfig.asset` i la interfície a `Assets/UI/menu.uxml`. El
  `servidor.js` de la còpia i el protocol `{ "servei", "accio" }` són només referència històrica:
  no s'arrenquen ni substitueixen `service-manager/`. L'adaptació antiga a
  `Unity/My project/Assets/Admin/NodeDocker/` també resta com a referència, sense formar part del
  gestor.
- **database/**: esquema i dades inicials. `init.sql` és la font de veritat.
- **Caddy 2**: termina TLS segons `Caddyfile` i fa `reverse_proxy frontend:80`; no enruta `/api`,
  `/ws` ni `/manager` directament.
- **Nginx (dins del contenidor `frontend`)**: serveix el build estàtic i proxya `/api`, `/ws`
  (amb `Upgrade`/`Connection`) i `/manager` als serveis interns. És l'únic proxy d'aplicació.

## 2. Protocol WebSocket

Endpoint: `/ws` (`path` del `WebSocketServer`; una ruta diferent rep **HTTP 400**, mentre que un
`Origin` no permès rep **403** al `verifyClient`). El handshake accepta clients sense capçalera
`Origin` (nadius i tests), el mateix *hostname* de la petició i els orígens addicionals separats per
comes de `WS_ALLOWED_ORIGINS`; la resta rep 403. Els orígens loopback (`localhost`, `127.0.0.1`,
`::1`) només s'accepten automàticament quan `NODE_ENV !== 'production'`; en producció cal que siguin
el mateix host o estar a `WS_ALLOWED_ORIGINS`.
**Només els missatges de servidor a client** porten l'embolcall JSON
`{ "type": string, "payload": object }`; els de client a servidor són **plans**
(`{ "type": "JOIN_ROOM", "codi_partida": "…", "nom": "…" }`). Mai es registren missatges WS complets:
el `JOIN_ROOM` de reconnexió inclou el token privat. Els noms de camps són en català quan formen part
del contracte de dades (`codi_partida`, `punts`, `valor_estimat`).
El pla de control del gestor **no** parla aquest protocol: és REST sota `/manager` amb la capçalera
`x-manager-password`. El servidor WS de demo de `Unity/node_docker/servidor.js` feia servir ordres
planes `{ "servei", "accio" }`, però no s'arrenca ni toca `/ws`; l'app Unity integrada ja no l'usa.

### 2.1 Client → servidor

Aquests missatges són **plans**: el `type` i els camps conviuen al mateix objecte JSON, sense clau
`payload`. Això és el que envien tant el store de Pinia com el client Unity.

| Tipus | Camps (planes) | Qui pot | Notes |
|---|---|---|---|
| `JOIN_ROOM` | `codi_partida`, `nom`, `id_participant?`, `token?` | Tothom | Amb `id_participant` **cal** el `token` privat per reprendre aquell participant; sense, alta pel nom, només si la partida és `esperant`. Si el nom ja existeix sense token → `NAME_IN_USE` |
| `ready` / `READY` | `ready: boolean` | Jugadors | Marca *listo* al lobby |
| `START_ROUND` | — | Amfitrió | Inicia la partida si és `esperant` |
| `SET_MODE` | `mode: "clasic" \| "impostor" \| "contrarellotge"` | Amfitrió | Només a la sala (`esperant`); canvia el mode i ho difon amb un `ROOM_STATE`. Si no és host → `NOT_HOST`, si ja ha començat → `MODE_LOCKED`, si el valor no és conegut → `MODE_INVALID`. Continua al protocol; el lobby Vue fa servir `PUT /api/rooms/:id` des del 25/11 |
| `SUBMIT_ANSWER` | `valor_estimat: number` | Jugadors | Enter dins de `[minimo, maximo]`; una sola vegada per ronda. L'impostor envia un valor dins del mateix `[minimo, maximo]` que els altres jugadors |
| `NEW_GAME` | `codi_partida` (sala nova) | Amfitrió | Redirigeix tots els jugadors de la sala anterior |
| `CLOSE_ROUND` | — | Amfitrió | Tanca la ronda oberta abans que tothom respongui; si no és host → `NOT_HOST`, si no hi ha ronda activa → `ROUND_NOT_ACTIVE` |

### 2.2 Servidor → client

Aquests missatges **sí** que usen `{ type, payload }`; el contingut de `payload` és el que es detalla
a continuació.

| Tipus | Payload | Destinatari |
|---|---|---|
| `joined` | `playerId`, `id_participant`, `nom`, `codi_partida`, `role`, `punts`, `listo`, `token`, `estat`, `ronda`, `num_rondas`, `mode`, `nom_partida`, `id_categoria`, `num_participants`, `temps_vot_segons`, `temps_resultats_segons`, `pregunta?`, `jaHaRespost`, `resultats?`, `classificacioFinal?`, `deadline_vot?`, `durada_vot_ms?`, `deadline_resultats?`, `durada_resultats_ms?`, `ara_servidor_ms?`, `es_impostor?` | Només al participant que entra. El `token` només s'envia al propi participant; els camps de temps són `null` quan no hi ha comptador actiu. La configuració (`nom_partida`, `id_categoria`, `num_participants`, `temps_*_segons`) és additiva des del 25/11. `es_impostor` només apareix quan qui entra és l'impostor d'aquesta ronda, i la seva `pregunta`/`resultats` arriben censurats |
| `ROOM_STATE` | `codi_partida`, `nom_partida`, `id_categoria`, `num_rondas`, `num_participants`, `temps_vot_segons`, `temps_resultats_segons`, `count`, `answered`, `mode`, `jugadors[{playerId, id_participant, nom, role, listo, punts, haRespost}]` | Tota la sala. Des del 25/11 `mode` i la configuració sincronitzen el resum/diàleg del lobby (el selector antic resta per `SET_MODE`); els camps nous són additius, amb valors per defecte excepte els temps, que són `null` quan no s'han configurat |
| `ROUND_STARTED` | `nombre_ronda`, `num_rondas`, `question{id_pregunta, enunciat, minimo, maximo, unitat, imagen_url?, imagen_alt?}`, `es_impostor?`, `deadline_vot`, `durada_vot_ms`, `ara_servidor_ms` | Tota la sala, però **un missatge per socket**: l'impostor rep `es_impostor: true` i una pregunta sense enunciat/unitat/`id_pregunta` (però amb els mateixos `minimo`/`maximo` reals); els altres reben la pregunta real i cap camp d'impostor |
| `ANSWER_RECEIVED` | `accepted: true` | Només a qui respon |
| `VOTE_PROGRESS` | `answered`, `total`, `deadline_vot`, `durada_vot_ms`, `ara_servidor_ms` | Tota la sala (sense valors de resposta) |
| `ROUND_RESULTS` | `id_ronda`, `nombre_ronda`, `enunciat`, `resposta_correcta`, `unitat`, `results[{playerId, id_participant, nom, valor_estimat, distancia, punts, posicio, total}]`, `classificacio[{posicio, playerId, id_participant, nom, punts}]`, `deadline_resultats`, `durada_resultats_ms`, `ara_servidor_ms`, `es_impostor?` | Tota la sala. L'impostor rep `enunciat`/`unitat`/`resposta_correcta` a `null`, `es_impostor: true` i la `distancia` de cada result a `null`; la resta rep el resultat complet |
| `GAME_FINISH` | `classificacio[...]` | Tota la sala |
| `NEW_GAME` | `codi_partida`, `id_participant_host`, `mode`, `token` | Tota la sala, un missatge per jugador; `id_participant_host` i `token` només amb valor per a l'amfitrió. `mode` és el de la sala nova, creat amb el mateix mode per `POST /api/rooms` |
| `ERROR` | `code`, `message` | Només a qui ha provocat l'error |

Els camps `imagen_url` i `imagen_alt` són additius a `question` (i al `pregunta` del snapshot
`joined`): el servidor els resol amb `UnsplashService` de forma best-effort i el client web mostra
la foto si hi és. Unity ignora els camps nous. No canvia cap nom de missatge ni de camp existent.

`ROUND_RESULTS` inclou `distancia` per a cada resposta (`null` si el jugador no ha respost) per
poder mostrar-la i dibuixar el gràfic (vegeu `00-auditoria-i-pla.md` §3.2, punt 4). Abans d'emetre'l es
reenvia un `ROOM_STATE` amb els punts acumulats ja actualitzats per si algun client perd el missatge
de resultats.

**Modes de joc.** El mode (`clasic` per defecte, `impostor` o `contrarellotge`) és configuració de la
sala en memòria:
no es desa a BD perquè les sales ja no sobreviuen a un reinici del procés. El host el tria en crear
la sala (`POST /api/rooms`), al lobby amb `SET_MODE` o, des del 25/11, amb el diàleg «Editar partida»
que crida `PUT /api/rooms/:id`; tothom rep el valor al `ROOM_STATE`. La resta de la configuració editable
(`nom_partida`, `id_categoria`, `num_rondas`, `num_participants`, `temps_vot_segons`,
`temps_resultats_segons`) tampoc afegeix columnes a `PARTIDA`: viu a la sala en memòria, excepte
categoria/rondes/aforament, que s'actualitzen a la fila BD juntament amb les rondes. En mode
`impostor`, a l'obrir cada ronda el servidor tria un dels jugadors connectats amb `crypto.randomInt`
i desa l'id a `sala.impostorId`; pot repetir en rondes consecutives. Només aquell socket rep
`es_impostor: true` i una pregunta sense enunciat, unitat ni `id_pregunta`, **però amb els mateixos
`minimo` i `maximo` reals** que veuen els altres jugadors. La validació i la puntuació són idèntiques
per a tothom; als resultats de l'impostor s'hi censuren l'enunciat, la unitat, la resposta correcta
i la `distancia` de cada jugador (que podria revelar la resposta). La identitat de l'impostor no
s'envia a la resta. En `NEW_GAME` el client Vue repassa el mode a `POST /api/rooms`, de manera que
la sala nova manté la configuració i no té impostor fins a la primera ronda.

En mode `contrarellotge`, cada pregunta té un termini propi més curt
(`CONTRARELLOTGE_TIMEOUT_MS`, 8 000 ms per defecte), mentre `clasic` i `impostor` continuen amb
`VOTE_TIMEOUT_MS` (60 000 ms). El valor es congela en obrir la ronda a `sala.duradaVot` i ja es
difon amb el camp existent `durada_vot_ms`: no hi ha missatges WS nous, no es desa res a BD i el
servidor continua sent l'únic que tanca la ronda en vèncer el termini. És un mode únic, no
combinable amb `impostor`. Des del 25/11, si la sala té `tempsVotMs` o `tempsResultatsMs` configurats
a l'editor, aquests valors prevalen sobre els del mode i sobre els 8 s de resultats (`duradaVotPerMode()`
i `tempsResultatsPerSala()` a `websockets.js`); `null` restaura el valor per defecte. Tampoc hi ha
columnes noves per a aquests temps.

Els camps de temps són additius i només informatius: `deadline_vot` i `deadline_resultats` són
epoch-ms absoluts, `durada_*_ms` és la durada configurada i `ara_servidor_ms` és l'hora del
servidor en emetre el missatge. El client calcula el temps restant com a
`(deadline − ara_servidor_ms) − (rellotge_monòton_local − rellotge_local_en_rebre)`, ho limita a
`[0, durada]` i pinta una barra; **no** tanca rondes ni envia missatges per temps. En `joined` els
camps són `null` si no hi ha ronda oberta/resultats a la pantalla. Si falla la BD en tancar i es
reprograma el termini, el servidor reenvia `VOTE_PROGRESS` amb el deadline nou.

### 2.3 Codis d'error

| Codi | Significat |
|---|---|
| `ERROR_JSON` / `MESSAGE_TYPE_ERROR` | Missatge mal format o tipus desconegut |
| `ROOM_NOT_FOUND` / `GAME_FINISHED` | La sala no existeix o ja ha acabat |
| `ROOM_ALREADY_JOIN` | El socket ja és dins una sala |
| `NAME_REQUIRED` / `NAME_IN_USE` | Cal nom / el nom ja és a la sala i no s'ha presentat el token |
| `TOKEN_REQUIRED` / `INVALID_TOKEN` | Reconexió amb `id_participant` sense token o amb token incorrecte |
| `PARTICIPANT_MISMATCH` | L'`id_participant` no pertany a aquesta sala |
| `PARTICIPANT_NOT_FOUND` / `JOIN_ERROR` | El participant ja no existeix / error en alta |
| `GAME_STARTED` / `GAME_INIT` | La partida ja ha començat |
| `MUST_ROOM` / `NOT_IN_ROOM` / `NOT_HOST` | Cal ser en una sala / ser l'amfitrió |
| `MODE_LOCKED` / `MODE_INVALID` | El mode només es pot canviar al lobby / valor de mode desconegut |
| `ROUND_NOT_ACTIVE` / `ALREADY_ANSWERED` | No hi ha ronda oberta / ja s'ha respost |
| `TYPE_NUM` / `MIN_MAX` / `ANSWER_ERROR` | Valor no numèric / fora de rang / error en desar |
| `EMPTY_QUESTION` / `NEW_ROOM_NOT_FOUND` | Categoria sense preguntes / sala nova inexistent |
| `SERVER_ERROR` | Error inesperat al servidor |

### 2.4 Reconnexió

Cada participant rep un `token` privat (UUID generat pel servidor) en crear-se: a la resposta de
`POST /api/rooms` per a l'amfitrió i al `joined` per a la resta. El token el genera sempre el
servidor (no el pot triar el client) i no surt als `GET` ni a l'alta REST de participants.
`POST /api/rooms` accepta un camp opcional `mode` (`clasic`, `impostor` o `contrarellotge`) i el
retorna a la resposta; `GET /api/rooms/:id` també l'inclou. Per
reprendre una partida, el client envia
`JOIN_ROOM` amb `id_participant` **i** `token`:

- Si el token no hi és o no coincideix: `TOKEN_REQUIRED` / `INVALID_TOKEN`.
- El `joined` porta una *snapshot* de l'estat (`estat`, `ronda`, `num_rondas`, `pregunta`,
  `jaHaRespost`, `resultats`, `classificacioFinal`) perquè el frontend torni a la pantalla correcta
  després d'un F5.
- Si la ronda oberta ja tenia la seva resposta, es recupera de la BD: el comptador i el tancament
  automàtic segueixen sent correctes.
- Quan l'últim socket marxa, la sala no s'esborra de seguida: es dona un marge de 60 s
  (`TEMPS_GRACIA` a `websockets.js`) per reconnectar-se. Si el procés reinicia, les sales vives es
  perden igualment.
- Si qui marxa és l'amfitrió i queden jugadors, el rol es transfereix al primer connectat **al cap
  de 60 s**, no abans: així un F5 no li arrabassa el rol a l'host original, que el conserva si torna
  dins del marge. El canvi arriba a tothom en un `ROOM_STATE` nou amb el `role` actualitzat. Si la
  sala havia quedat buida i entra un jugador nou dins del marge, també rep el rol passats els 60 s.
- El frontend desa la sessió a `sessionStorage` (`howmuch:session`): sobreviu a F5 i a navegar per
  l'app, però no a tancar la pestanya. `router.beforeEach` restaura la sessió i redirigeix a la
  vista que correspongui.
- El `token` **no** el retorna `POST /api/participants` ni cap `GET` de participants: només s'obté
  en crear la sala (`POST /api/rooms`) o al `joined` del propi socket. `PATCH`/`DELETE` de
  participant exigeixen la capçalera `x-rejoin-token` (absent → 403, incorrecte → 404).

### 2.5 Tancament de ronda i consistència

Hi ha tres vies per tancar una ronda, i totes criden `finalitzarRonda(sala)`:

1. **Tothom ha respost**: `sala.respostes.size === sala.jugadors.size` en rebre una resposta.
2. **Manual**: `CLOSE_ROUND` de l'amfitrió amb la ronda activa (`sala.estat === 'en curs'`, sense
   `rondaTancada` ni `tancantRonda`).
3. **Timeout**: `programarTancamentVot()` amb `VOTE_TIMEOUT_MS` (60 000 ms per defecte,
   configurable), `CONTRARELLOTGE_TIMEOUT_MS` (8 000 ms per defecte) o el valor de la sala
   `tempsVotMs` configurat a l'editor (5–300 s). El termini absolut (`deadlineVot`) es desa a la
   sala: en obrir ronda s'inicia un termini nou, i si la sala queda buida s'atura el `setTimeout`
   sense allargar el termini; en reconnectar es reprèn el temps restant. Els resultats avancen a la
   ronda següent al cap de 8 s (`TEMPS_RESULTATS`), o al cap de `tempsResultatsMs` (3–60 s) si
   s'ha configurat a la sala.

El guard local `tancantRonda` evita tancaments duplicats quan coincideixen la darrera resposta, el
timeout i `CLOSE_ROUND`. `RondaService.tancar()` fa la feina en una transacció amb ordre de bloqueig
`RONDA → PARTIDA → RESPUESTA` (`findByIdAmbBloqueig()` és `SELECT … FOR UPDATE`), valida la
transició `oberta → tancada`, recalcula posició i punts i retorna les files actualitzades per
emetre `ROUND_RESULTS` des d'elles. Si la BD falla, la ronda continua oberta localment, es torna a
programar el timeout, s'envia un `VOTE_PROGRESS` amb el deadline nou i un `ERROR` amb
`SERVER_ERROR`. El temporitzador és en memòria: no hi ha columnes `RONDA.temps_limit` ni
`RESPUESTA.created_at`. Els deadlines s'envien als clients només per pintar les barres de temps
restants; el servidor continua sent l'autoritat del tancament.

Els errors d'endpoint no `AppError` (per exemple, fallades SQL) responen amb un missatge opac
`Error intern del servidor` tant a REST (`utils/http-error.js`) com a WS (`missatgePublic()`); només
els errors de domini (`status < 500`) exposen el seu missatge. No es registren missatges WS complets.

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
| `en curs` | Només reprenent un `id_participant` existent amb el seu `token` | Sí, si la ronda és `oberta` | No |
| `acabada` | Només amb `id_participant` + `token` mentre la sala encara és a memòria (per veure la classificació); cap alta nova | No | No (cal crear sala nova) |

### 3.2 Ronda (`RONDA.estat`)

```text
  en espera --(obre ronda)--> oberta --(tothom / CLOSE_ROUND / timeout)--> tancada
```

En tancar la ronda, el servidor calcula posició i punts de totes les respostes dins d'una
transacció (`RONDA → PARTIDA → RESPUESTA`) i després emet `ROUND_RESULTS` amb les files retornades
per `RondaService.tancar()`. Vuit segons més tard obre la ronda següent (`TEMPS_RESULTATS` a
`websockets.js`). Si la sala es buida durant aquests segons, el comptador de resultats s'atura i es
reprèn quan algú es reconnecta; el temporitzador de votació també s'atura, però conserva el
termini original i en reconnectar només reprèn el temps restant. Vegeu §2.5.

## 4. API REST

Base dins del contenidor: `http://game-service:3000/api`. Des de fora de Compose, el frontend
necessita el proxy de Vite o Nginx.

| Mètode | Ruta | Funció |
|---|---|---|
| `GET` | `/api/health` | Salut del servei, nombre de sales en memòria i `adminConfigured` (`{ ok, rooms, adminConfigured }`); **no** comprova la BD |
| `GET` | `/api/health/db` | Comprovació de BD amb `SELECT 1` |
| `GET` | `/api/categoria` | Categories (`id_categoria`, `nom_categoria`) |
| `GET` | `/api/preguntes` | Preguntes estàtiques **sense** `resposta_correcta` (JSON de `src/data/questions.json`) |
| `GET/POST/PUT/DELETE` | `/api/preguntas` | CRUD del banc de preguntes (**admin**); els GET públics mai no exposen `resposta_correcta` |
| `POST` | `/api/preguntas/importar`, `/api/preguntas/importar-csv` | Importació JSON/CSV (**admin**) |
| `GET` | `/api/preguntas/exportar`, `/api/preguntas/exportar-csv` | Exportació JSON/CSV (**admin**) |
| `POST` | `/api/rooms` | Crea sala + partida + rondes + amfitrió; accepta `mode` i `nom_partida` opcionals; retorna codi, `id_participant`, `mode` i el `token` privat de l'amfitrió |
| `GET` | `/api/rooms/:codi` | Estat de la sala: `estat`, `count`, `hostId`, `mode`, `nom_partida`, `id_categoria`, `num_rondas`, `num_participants`, `temps_vot_segons`, `temps_resultats_segons` |
| `PUT` | `/api/rooms/:codi` | Edita la configuració mentre la sala és `esperant`; exigeix `x-rejoin-token` de l'amfitrió (403 si no), 404 si la sala no existeix i 409 si ja ha començat. Cos: `nom_partida`, `id_categoria`, `num_rondas`, `mode`, `num_participants`, `temps_vot_segons`, `temps_resultats_segons`, `preguntes_ids?` |
| `GET/POST` | `/api/partidas` | Llistat / creació de partides |
| `GET/PUT/DELETE` | `/api/partidas/:id` | Consulta / actualització genèrica / esborrat. El `PUT` valida `id_categoria`, `num_rondas`, `num_participants` i `preguntes_ids?`, actualitza la BD i recrea les rondes, però **no** demana token ni sincronitza la sala en memòria (vegeu `00-auditoria-i-pla.md` §3.2, punt 13) |
| `GET` | `/api/partidas/:id/classificacio` | Classificació SQL sota demanda amb `JOIN`/`SUM`/`GROUP BY`; no es desa en cap taula |
| `PATCH` | `/api/partidas/:id/estat` | Canvi d'estat |
| `GET/POST` | `/api/rondes` | Llistat / creació de rondes |
| `GET/DELETE` | `/api/rondes/:id` | Consulta / esborrat |
| `PATCH` | `/api/rondes/:id/estat` | Obrir o tancar (recalcula posició i punts) |
| `POST` | `/api/rondes/:id/calcular` | Recalcula puntuacions |
| `GET/POST` | `/api/participants` | Llistat / alta. El `POST` bloqueja `PARTIDA`, exigeix `estat === 'esperant'` (409 si no) i **no retorna token**; els `GET` tampoc l'exposen |
| `GET/PATCH/DELETE` | `/api/participants/:id` | Consulta / edició / baixa. `PATCH` i `DELETE` exigeixen la capçalera `x-rejoin-token`: sense ella 403, si no coincideix 404 |
| `GET/POST` | `/api/respostes` | Llistat / alta de respostes |
| `GET/PATCH/DELETE` | `/api/respostes/:id` | Consulta / edició / esborrat |
| `GET` | `/api/images/search?q=` | Cerca d'imatge a Unsplash (best-effort; sense clau a la resposta). Públic i sense límit de peticions |

Qualsevol error no previst (500) respon amb `{"error":"Error intern del servidor"}`, sense detalls
de SQL ni interns.

**Autenticació d'administració.** Totes les escriptures de preguntes (CRUD i importació/exportació)
exigeixen la capçalera `x-admin-token`. El valor és `ADMIN_TOKEN`; només en desenvolupament
(`NODE_ENV !== 'production'`) s'accepta `dev-admin-token` quan la variable no està definida. En
producció sense `ADMIN_TOKEN` totes les operacions admin fallen tancat. Els GET públics de
preguntes no requereixen token i no contenen `resposta_correcta`. `/api/health` informa de
`adminConfigured` per poder verificar la configuració sense revelar el secret.

`scripts/health-check.sh` comprova, després de cada desplegament, `/api/health` (inclòs
`adminConfigured`), `/api/health/db` (`SELECT 1`), `/health`, `/manager/health` i el handshake de
`/ws` enviant un `Origin` permès.

Gestor (via Nginx a `/manager/...` o directe al port 4000):

| Mètode | Ruta | Funció |
|---|---|---|
| `POST` | `/services/register` | Registra o refresca un servei (exigeix `x-manager-password`) |
| `GET` | `/services` | Llista serveis amb `status` i `lastSeen` |
| `GET` | `/services/:name` | Consulta un servei |
| `DELETE` | `/services/:name` | Elimina un servei (exigeix `x-manager-password`) |
| `GET` | `/health` | Salut del propi gestor |
| `POST` | `/services/:name/start` | Arrenca el contenidor de l'allowlist |
| `POST` | `/services/:name/stop` | L'atura |
| `POST` | `/services/:name/restart` | El reinicia |
| `GET` | `/services/:name/status` | Estat real del contenidor (`running`, `exited`, …) |
| `GET` | `/services/:name/logs?tail=N` | Últimes línies (acotades) amb secrets redactats |
| `GET` | `/services/:name/alerts` | Transicions de salut en un buffer en memòria |

Les rutes d'escriptura i totes les de control exigeixen la capçalera `x-manager-password`; sense
`MANAGER_PASSWORD` amb `NODE_ENV=production` responen 503 (fail-closed). `GET /health`, `/services`
i `/manager/health` continuen sent públics. El client Unity administratiu envia la capçalera només
després que l'operador la teclegi a la interfície: cap secret a l'asset, a la URL ni als logs.
Pendent de validació: execució real des d'Unity en Play i en producció.

## 5. Decisions d'arquitectura

- **Una sola font de veritat en memòria per sala.** El `Map rooms` és autoritatiu per a
  connexions, qui ha respost i estat de ronda; la BD desa el que ha de durar (preguntes,
  partides, respostes i punts). Reiniciar `game-service` perd les sales vives.
- **Edició de la partida abans de començar.** `PUT /api/rooms/:id` autoritza l'host amb el token
  privat, exigeix `esperant`, actualitza la BD i recrea les rondes en una transacció amb
  `FOR UPDATE` sobre `PARTIDA`, i després substitueix `sala.preguntes` i emet un `ROOM_STATE` nou.
  El nom i els temps de la sala són configuració en memòria; categoria, rondes i aforament també
  s'escriuen a la fila `PARTIDA`. La ruta genèrica `PUT /api/partidas/:id` no fa aquesta sincronització.
- **El servidor no envia mai `resposta_correcta` abans de tancar la ronda.** Ni el REST ni el
  WS l'exposen durant la votació; els GET públics del banc de preguntes tampoc la contenen.
- **Preguntes: lectura pública, escriptura privada.** `x-admin-token` protegeix CRUD i
  importació/exportació; el secret és de servidor (`ADMIN_TOKEN`) i `dev-admin-token` només s'accepta
  en desenvolupament. El token de reconnexió de participant i el d'administració són secrets
  independents i no s'han de registrar.
- **Classificació consultable, no persistida.** `GET /api/partidas/:id/classificacio` la calcula amb
  SQL sota demanda; no hi ha taula de classificació i el joc en directe manté el rànquing a memòria.
- **Token privat de reconnexió.** `JOIN_ROOM` amb un `id_participant` exigeix també el `token` que
  només ha rebut aquell participant; sense token o amb un d'incorrecte, la reconnexió es rebutja
  (`TOKEN_REQUIRED` / `INVALID_TOKEN`). El token el genera sempre el servidor (`randomUUID()`) i
  s'emmagatzema a `PARTICIPANTS.rejoin_token`. Els logs registren només `type`, `codi_partida` i
  `id_participant`, mai el token ni el missatge sencer.
- **Sala buida amb període de gràcia.** Quan marxen tots els sockets, la sala roman 60 s a memòria
  (`TEMPS_GRACIA`) per absorbir un F5 o un canvi de xarxa. Si ningú torna, s'esborra i la partida es
  marca `acabada` a la BD. El timeout de votació i el de resultats se suspenen mentre la sala és
  buida i es reprimen en reconnectar; el de votació conserva el termini original.
- **Ordre de bloqueig fix.** Les transaccions que responen i tanquen ronda bloquegen `RONDA` abans
  de `PARTIDA` i `RESPUESTA` per evitar interblocatges i respostes tardanes sense punts.
- **Dues capes de proxy, rols distints.** Caddy termina TLS i fa `reverse_proxy frontend:80`; Nginx,
  dins del contenidor `frontend`, serveix l'SPA i proxya `/api`, `/ws` i `/manager`. El gestor no
  enruta tràfic de joc; només registra i supervisa.

## 6. IDEA PARTY: frontera de servei i protocol propi (Fases 1–5 codificades; QA Fase 5 pendent)

IDEA PARTY és un **segon servei de negoci**, no una extensió d'aquest protocol. El codi d'aquest
document (`game-service`, `/api`, `/ws`, `utils/modes.js`) no s'ha modificat; aquesta secció descriu
el límit respectat per `idea-party-service/` i pel client Vue propi. Fase 4 afegeix dau generat al
servidor, moviment amb *clamp*, efectes des d'un registre JSON i victòria; Fase 5 afegeix store,
socket, sessió i rutes `/idea-party/*` al frontend sense reutilitzar `stores/game.js`. El client està
compilat, però la QA va trobar B1/B2 i A1: correccions pendents i proxy/Fase 6 sense fer, a més de
cap partida completa verificada (Fases 6–7).

```text
Vue/Electron ── /idea-party/api, /idea-party/ws ──▶ idea-party-service :3100
                                                     │ propi Map + mysql2 + adaptador SELECT
                                                     ▼
                                          MariaDB (taules IDEA_*)
game-service ── /api, /ws ──▶ MariaDB (taules actuals)
```

- **Independència:** `idea-party-service` no pot importar ni cridar `game-service`, reutilitzar el
  `Map rooms`, els DTO, `utils/puntuacio.js` ni `utils/modes.js`, ni desar a `PARTIDA`/`RONDA`/
  `RESPUESTA`/`PARTICIPANTS`. Ha de funcionar amb `game-service` aturat. Només comparteix xarxa,
  MariaDB amb taules pròpies, Nginx/Vite, gestor i convencions. **Excepció D-19 (26/11):** en crear
  sala, ambdós serveis fan `GET_LOCK`/`RELEASE_LOCK` sobre `DATABASE():codi:<codi>` amb la connexió
  de la transacció i una lectura de l'altra taula (`IDEA_PARTIDA` / `PARTIDA`) per evitar codis
  duplicats. No és una crida ni una escriptura a l'altre servei i no requereix que estigui actiu.
- **No s'amplia el contracte actual:** `SET_MODE` continua acceptant només `clasic`, `impostor` i
  `contrarellotge`. No s'afegeix un valor `idea` ni nous camps als missatges existents. Els noms
  `joined`, `ROOM_STATE`, `ROUND_STARTED`, `ROUND_RESULTS` i `NEW_GAME` d'aquest document continuen
  sent exclusius del joc tradicional.
- **Protocol propi implementat fins a Fase 4:** REST sota `/idea-party/api` (`/health`, `/health/db`
  amb les set taules, `/rooms`, `/catalog/categories`, `/catalog/preguntes`) i WS a `/idea-party/ws`,
  amb client pla i servidor `{ type, payload }`. Fase 2: `JOIN_ROOM`, `ready`, `START_GAME` i
  `joined`/`ROOM_STATE`/`GAME_STARTED`/`ERROR`. Fase 3: `SUBMIT_ANSWER`, `END_TURN`,
  `QUESTION_STARTED`, `ANSWER_RECEIVED`, `QUESTION_RESULTS`; la solució només es difon en tancar la
  pregunta. Fase 4: `ROLL_DICE` i `DICE_ROLLED`, `PLAYER_MOVED`, `EFFECT_APPLIED`, `TURN_STARTED`,
  `GAME_FINISH`; la fase de daus s'obre en tancar la pregunta i el següent torn s'obre només en
  acabar-la, dins de la mateixa transacció de `tancarIObrir()`. Un `ROLL_DICE` en vol queda invalidat
  si el timeout o un nou torn canvia la generació de la fase: es fa rollback i no es difon res.
  `GAME_RESET`, `NEW_GAME` i `SET_MODE` segueixen proposats/rebutjats. El client no pot enviar dau,
  posició ni resultats. Els valors `BIGINT` viatgen com a cadenes decimals.
- **Proxy i gestor (estat real 26/11):** `frontend/nginx.conf` i `frontend/vite.config.js` ja tenen
  `location /idea-party/api/` i `/idea-party/ws/`, i `service-manager` té l'entrada `idea-party` a
  l'allowlist amb el seu `POST /services/register`. Caddy no canvia. Les comprovacions de
  `scripts/health-check.sh` cobreixen `/idea-party/api/health/db` i el WS amb un `Origin` permès.
- **Token i logs:** token privat propi, generat al servidor i reenviat en reconnexió; mai en logs
  ni en `GET`. Els missatges WS complets no s'han de registrar.

Taules REST/WS i decisions de congelació a [`IDEA_PARTY.md`](IDEA_PARTY.md) §6. El prefix
`/idea-party/*` **està exposat** a Nginx i a Vite al costat de `/api`, `/ws` i `/manager`, que
continuen reservats al joc existent. La descripció de les proves i els recounts de tests són a
[`IDEA_PARTY_PROGRESS.md`](IDEA_PARTY_PROGRESS.md).
