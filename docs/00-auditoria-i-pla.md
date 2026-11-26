# Auditoria de l'estat real i pla de treball

Data: 22 de novembre de 2026 · Actualitzat el 25/11 amb el client Electron (`electron/`), el tercer
mode de joc (`contrarellotge`), el pla de control M9 del gestor, el client Unity administratiu i
l'editor de la configuració de partida al lobby · El port M9 es va commitear a
`feature/m9-control-plane-unity-admin` i `develop` ha integrat els canvis remots d'Electron, CRUD
administratiu, `contrarellotge` i el PR #15 (`feature/lobby-editar-partida`); `main` local es manté
a `65c72b5` i no s'ha publicat · La tanda fase 1+2 va afegir cinc migracions idempotents, token
d'administració per a les escriptures de preguntes, salut amb comprovació de BD, classificació SQL,
proves al CI i desplegament del SHA exacte.

Aquest document compara l'enunciat complet amb el codi del repositori. No descriu el que
agradaria tenir, sinó el que hi ha. Les afirmacions es poden contrastar amb l'arxiu indicat.

## 1. Veredicte

El **MVP web està sòlid**: crear sala, entrar-hi, lobby, rondes, votació en temps real,
resultats, classificació, reconnexió després d'un F5, tancament manual i per timeout, tres modes
(`clasic`, `impostor`, `contrarellotge`), edició de la configuració al lobby abans de començar,
Docker + Nginx + Caddy i CI amb gate de deploy. Hi ha
**43 proves d'integració** definides, **12 proves unitàries**, **4 proves REST**
(`DADES_INTEGRATION=1`, 16/16 en total) i **10 proves del gestor** amb un Docker fals; totes al CI
(les d'integració amb MySQL 8 efímer). La capa
Sequelize (RAD-2), la importació/exportació JSON i CSV (RAD-5) i la classificació SQL (RAD-3)
són a `game-service/`; la classificació no es desa en cap taula, sinó que es consulta sota demanda,
i la partida en directe manté el rànquing en memòria. Les proves de dades s'han reexecutat el 22/11
contra l'stack local amb les cinc migracions aplicades (**12/12** unitàries i **16/16** amb REST;
`adminConfigured:true` i `/api/health/db` → `{ok:true}`); la suite d'integració s'ha reexecutat el
22/11 amb la tanda integrada (**38/38**) i de nou el 23/11 amb el tercer mode (**43/43**). El mode
`contrarellotge` dóna 8 s per pregunta (configurable amb `CONTRARELLOTGE_TIMEOUT_MS`) i reutilitza
el camp existent `durada_vot_ms`; no afegeix migracions ni missatges WS. El 24/11 s'han executat les
**10/10** proves del gestor amb Docker fals, sense Docker ni BD reals. El 25/11 s'ha afegit
l'editor de partida al lobby (`PUT /api/rooms/:id`), amb camps de configuració additius al WS i
temporitzadors per sala; no s'han afegit proves noves per a aquest flux ni s'ha registrat una
passada completa de les 43 proves després d'aquests commits.
Respecte a l'abast obligatori, Electron ja és a `electron/` i el pla de control M9 està implementat
al gestor, però tots dos requereixen validació en producció (icona i instal·lador d'Electric,
`MANAGER_PASSWORD` i socket del gestor). Els clients Unity de joc i administratiu tenen codi i
escena, però requereixen Play amb Unity Hub (`6000.3.28f1` i `6000.6.0f1`). Continuen havent-hi
buits funcionals (`CHECK`, entre d'altres).

> **Nota de reversió (15/11/2026).** Els canvis funcionals i d'infra del 13 de novembre es van
> revertir perquè el joc no acabava de funcionar: reconnexió amb token privat, traspàs d'amfitrió,
> comprovació de BD a `/health`, migracions automàtiques (només se n'ha conservat el pas de
> compatibilitat de `scripts/db-compat.sh`) i la suite de proves ampliada. Aquest document descriu
> el codi **posterior** a la reversió, ja parcialment recuperat.
>
> **Reimplementat el 17/11/2026.** La reconnexió amb token privat i la restauració de sessió al
> frontend ja tornen a ser al codi, amb una diferència respecte al 13/11: el token viu a
> `PARTICIPANTS.rejoin_token` i és obligatori, `sessionStorage` desa la sessió, `router.beforeEach`
> la restaura i les sales buides tenen 60 s de gràcia. El client Unity també desa i reenvia el token.
> El traspàs d'amfitrió s'ha recuperat amb un retard de 60 s (`TEMPS_GRACIA`) perquè un F5 no li
> arrabassi el rol a l'host original. També s'ha afegit la protecció contra la cursa de resposta
> (el jugador que s'ha desconnectat no compta a la sala). `ON DELETE CASCADE` continua pendent.
> `init.sql` fa servir `BIGINT` a `PREGUNTA`; els volums antics reben la migració idempotent
> `2026-11-17_bigint_preguntas.sql` automàticament via `db-compat.sh`.
>
> **Enduriment i cicle de ronda (18/11, B01–B05).** Respondre i tancar ronda bloquegen `RONDA`
> amb `FOR UPDATE` i segueixen l'ordre `RONDA → PARTIDA → RESPUESTA`; `RondaService.tancar()`
> valida la transició `oberta → tancada`, recalcula punts i retorna les files, amb compensació si
> la BD falla. L'alta REST exigeix `estat === 'esperant'` i ja no retorna el token; `PATCH`/`DELETE`
> de participant exigeixen la capçalera `x-rejoin-token`. Els errors 500 (REST i WS) són opacs,
> el WS escolta només a `/ws` i verifica l'Origen (loopback admès només si `NODE_ENV !== 'production'`).
> L'amfitrió pot enviar `CLOSE_ROUND` i hi ha un timeout configurable (`VOTE_TIMEOUT_MS`, 60 s per
> defecte) amb temporitzador en memòria. Hi ha dos workflows: `ci.yml` (Node 24.12, sintaxi, build i
> les proves) i `deploy.yml`, que espera l'èxit de CI a `main`, aprovació de l'entorn `production` i
> un `health-check.sh` post-desplegament. El podio i el gràfic final (`chart.js`) i la imatge
> opcional de cada pregunta (Unsplash, best-effort) són additius al contracte WS.
>
> **Fase 1+2 (22/11, real a `develop` @ `e27a054`).** `db-compat.sh` aplica **cinc** migracions
> idempotents, en ordre i amb fail-fast: `rejoin_token`, `BIGINT` de `PREGUNTA`, `imagen_*`,
> `2026-11-22_pregunta_duplicados_unique` i `2026-11-22_respuesta_valor_bigint` (aquesta última
> també amplia `RESPUESTA.valor_estimat`). `init.sql` ja les inclou totes. Les GET públiques de
> preguntes (`/api/preguntes`, `/api/preguntas`) no exposen `resposta_correcta`; totes les
> escriptures de preguntes (CRUD i importació/exportació) exigeixen `x-admin-token`: el valor ve de
> `ADMIN_TOKEN`, només en desenvolupament s'accepta `dev-admin-token` si la variable no existeix, i
> en producció sense `ADMIN_TOKEN` es falla tancat. `/api/health` informa de `adminConfigured` i
> `/api/health/db` fa `SELECT 1`; `health-check.sh` exigeix tots dos endpoints i envia un `Origin`
> permès al handshake `/ws`. El contracte WS és pla de client a servidor i amb `{type, payload}` de
> servidor a client; una ruta diferent de `/ws` respon HTTP 400 i un `Origin` no permès 403.
> `ci.yml` executa les proves del gestor amb Docker fals, 43 proves d'integració, 12 d'unitàries i
> 4 de REST amb MySQL 8 efímer i un smoke del proxy Nginx quan és possible; `deploy.yml` desplega
> el SHA exacte `workflow_run.head_sha`, no un `main` mòbil.

## 2. Matriu de compliment

| Àrea | Estat | Evidència / forat |
|---|---|---|
| **DI — Vue + Vuetify + Pinia** | 🟡 | `frontend/src/views/{Home,Lobby,Question,Results}View.vue`, `components/Leaderboard.vue` i, des del 25/11, `components/EditGameDialog.vue` funcionen; estat centralitzat a `stores/game.js`. Forats: UI barreja HTML/CSS propi amb Vuetify; hi ha transicions de diàleg/formulari/llista i animacions d'entrada, però cap transició entre rutes; `alert()` encara apareix a Home i Question, mentre el lobby i l'administració fan servir `v-snackbar`. |
| **DI — Electron** | 🟡 | `electron/` amb Electron Forge: `main.js` obre la SPA amb `win.loadURL(APP_URL)` i `HOW_MUCH_URL` per a producció. Workflow `.github/workflows/release-electron.yml` genera instal·ladors en tags `v*`; pendents signatura/notarització, icona d'alta resolució i validació final dels artefactes. |
| **Unity + UI Toolkit** | 🟡 | Client implementat a `Unity/My project/` (**Unity 6.3 LTS `6000.3.28f1`**): `Assets/UI/` (4 pantalles UXML + 4 components + 5 USS), `Assets/Scripts/` (HTTP `UnityWebRequest`, WS `NativeWebSocket` amb token de reconnexió, `GameManager`, `GameState`, controladors), `NetworkConfig.asset` i `SampleScene.unity` connectada. Pendent de provar en Play dins d'Unity Hub. |
| **M9 — API REST** | ✅ | `game-service/src/routes.js` + `src/routes/*.js`, validació zod, `enviarError` amb errors 500 opacs. L'alta de participant comprova `estat === 'esperant'` sota `FOR UPDATE` i no exposa token; `PATCH`/`DELETE` exigeixen `x-rejoin-token`. El 25/11 s'afegeix `PUT /api/rooms/:id` (host amb `x-rejoin-token`) i s'amplia `GET /api/rooms/:id`; la ruta genèrica `PUT /api/partidas/:id` no sincronitza la sala en memòria (vegeu §3.2, punt 13). |
| **M9 — WebSocket** | ✅ | `game-service/src/websockets.js` amb `ws` a `/ws`, verificació d'Origen, sales aïllades, broadcast per sala, reconnexió amb token i snapshot d'estat. `CLOSE_ROUND` (només host) i timeout per mode (`VOTE_TIMEOUT_MS`, o `CONTRARELLOTGE_TIMEOUT_MS` a `contrarellotge`); les tres formes de tancament comparteixen `RondaService.tancar()`. El timer és en memòria. |
| **Modes de joc** | 🟡 | `clasic`, `impostor` i `contrarellotge` a `utils/modes.js`, `POST /api/rooms`, `SET_MODE` i, des del 25/11, el diàleg «Editar partida» amb `PUT /api/rooms/:id`; el tercer mode és seleccionable des del 23/11 amb termini propi de 8 s per pregunta i no és combinable amb `impostor`. El client Unity no s'ha actualitzat amb l'editor ni amb els camps nous. |
| **M9 — Microserveis** | 🟡 | `game-service/` + `service-manager/`, però només **un** servei de negoci. L'enunciat en demana diversos amb criteri semàntic. |
| **M9 — Eina de gestió** | 🟡 | `service-manager/` conserva el registre i el health-check i afegeix un pla de control REST amb `x-manager-password`, allowlist de contenidors, `start`/`stop`/`restart`/`status`/`logs`/`alerts`, timeout, cola per servei i redacció de secrets als logs; el socket Docker es munta només en aquest servei. Fail-closed en producció sense `MANAGER_PASSWORD`. El client Unity de `Unity/node_docker/unity` parla aquesta REST sota `/manager` amb `UnityWebRequest`. Pendent de validar en Play i en producció. L'adaptació antiga de `Unity/My project/Assets/Admin/NodeDocker/` i el servidor de demo del repo extern resten com a referència històrica, no com a gestor. |
| **RAD-1 — Model i scripts** | 🟡 | `database/init.sql` crea 6 taules amb PK/FK/UNIQUE, però **cap `CHECK`** i amb noms no canònics (`schema.sql`, `dades-inicials.sql`). `datos_prueba.sql` i `script_BBDD.sql` són obsolets i segueixen versionats. |
| **RAD-2 — Sequelize** | 🟡 | Models `Categoria`/`Pregunta` sobre `CATEGORIA`/`PREGUNTA` sense `sync()`, CRUD, DTO zod, associació 1-N, bloqueig d'esborrat de categoria amb preguntes i transaccions. Implementat a `game-service/`; proves REST validades amb `DADES_INTEGRATION=1`. |
| **RAD-3 — Joc amb mysql2** | 🟡 | Pool únic (`utils/pool.js`), `UNIQUE (id_participant, id_ronda)`, preguntes sense repetició. A més hi ha `GET /api/partidas/:id/classificacio` amb `JOIN`/`SUM`/`GROUP BY`; el càlcul en memòria del WS es manté per al joc en directe. |
| **RAD-4 — Transaccions** | ✅ | Crear partida, unir-se, respondre i tancar ronda són transaccionals. Ordre de bloqueig `RONDA → PARTIDA → RESPUESTA`: `findByIdAmbBloqueig()` fa `FOR UPDATE` a `RONDA` en respondre i en tancar; l'alta REST bloqueja `PARTIDA` i valida l'estat. La regeneració de rondes en editar la partida (`PartidaService.update()`) també és transaccional amb `FOR UPDATE` sobre `PARTIDA`. |
| **RAD-5 — Fitxers** | 🟡 | `validarPregunta()`, importació JSON/CSV amb `fs.promises` + `csv-parse` en una transacció, restricció UNIQUE, valors BIGINT segurs i errors per fila; exportació JSON/CSV del banc i de la partida amb `csv-stringify`. Totes les escriptures exigeixen `x-admin-token`. |
| **RAD-6 — Capa de dades** | ✅ | `routes → controllers → services → repositories`, `AppError`, errors MySQL traduïts. Restes mortes: `utils/db.js`, `utils/errors.js`, `diagnostic.js`, `backend/`. |
| **Docker + Nginx + Caddy + desplegament** | ✅ | `docker-compose.yml`, `frontend/nginx.conf` (`/api`, `/ws`, `/manager`), `Caddyfile` (TLS i `reverse_proxy frontend:80`). `ci.yml` compila i executa les proves i un smoke del proxy Nginx quan és possible; `deploy.yml` corre amb `workflow_run` de CI exitós a `main`, aprovació de `production`, SHA exacte `workflow_run.head_sha` i `scripts/health-check.sh`. URL literal a l'environment del workflow; el secret `PRODUCTION_URL` no és vàlid a `environment.url`. |
| **Documentació kick-off** | ✅ | Aquest `docs/` conté visió, UX/UI, arquitectura i protocol, accés a dades, backlog i auditoria; `doc/` té les guies operatives. |
| **Seguretat d'administració** | 🟡 | GET públics de preguntes sense `resposta_correcta`; CRUD i import/export darrere `x-admin-token` (`ADMIN_TOKEN`; `dev-admin-token` només en desenvolupament; fail-closed en producció). `/api/health` exposa `adminConfigured` i `/api/health/db` fa `SELECT 1`. |
| **Proves** | 🟡 | 43 proves d'integració a `game-service/tests/microservices.test.js`, 12 proves unitàries i 4 proves REST a `game-service/tests/dades.test.js` (`DADES_INTEGRATION=1`, 16/16 en total) i 10 proves del gestor a `service-manager/tests/control.test.js` amb un Docker fals. Totes s'executen a `ci.yml`. Passades locals documentades: 38/38 el 18/11, **38/38 el 22/11** amb la tanda fase 1+2 i **43/43 el 23/11** amb el tercer mode; 12/12 unitàries i 16/16 amb REST el 22/11 i 12/12 de nou el 23/11, amb les cinc migracions aplicades; **10/10** del gestor el 24/11. La combinació de 43 + 10 després d'aquesta fusió encara no té una passada completa registrada aquí; els commits de l'editor del 25/11 tampoc tenen una passada registrada i no han afegit casos de prova nous. |

| **IDEA PARTY (microservei independent)** | 🟡 | Fases 1 i 2 executades el 25/11: `idea-party-service/` CommonJS amb `/health`, `/idea-party/api/health`, `/idea-party/api/health/db` (`SELECT 1` + 4 taules `IDEA_*`), WS `/idea-party/ws`, REST `POST/GET /idea-party/api/rooms`, token privat amb comparació de temps constant, símbols, posicions, taulell i gràcia/traspàs de 60 s. Quatre taules `IDEA_*` codificades a `init.sql` i migració manual idempotent nova, **no aplicada a cap volum**; `db-compat.sh` intacte aleshores (D-14; després D-20 l'ha inclòs). Verificat amb 47/47 tests propis, 12/12 de dades i 10/10 del gestor, sense MySQL real, Compose, proxy ni client. **No hi ha preguntes, dau, efectes ni partida completa.** Font: `IDEA_PARTY.md` i `IDEA_PARTY_PROGRESS.md` |

Llegenda: ✅ complert · 🟡 parcial · ❌ absent.

## 3. Bugs i forats funcionals

### 3.1 Resolts (B01–B05, tanda del 22/11 i mode del 23/11)

1. **~~La ronda es pot quedar penjada~~ → resolt.** Ara es tanca de tres maneres: quan tothom ha
   respost, amb `CLOSE_ROUND` de l'amfitrió (`NOT_HOST` / `ROUND_NOT_ACTIVE` si no procedeix) i amb
   el timeout del mode (`VOTE_TIMEOUT_MS`, 60 s; `CONTRARELLOTGE_TIMEOUT_MS`, 8 s a
   `contrarellotge`). Les tres passen per `finalitzarRonda()`, que usa
   `sala.tancantRonda` per evitar tancaments duplicats i reprograma el timeout si la BD falla. El
   `setTimeout` s'atura amb la sala buida i en reconnectar es reprèn el temps restant del termini
   (`deadlineVot`); els resultats continuen avançant als 8 s (`TEMPS_RESULTATS`). El timer és en
   memòria i es perd si el procés reinicia.
2. **~~Cursa en respondre (RAD-4)~~ → resolt.** `resposta.service.create` i `RondaService.tancar()`
   bloquegen la `RONDA` amb `findByIdAmbBloqueig()` (`FOR UPDATE`) i segueixen l'ordre
   `RONDA → PARTIDA → RESPUESTA`; `tancar()` valida `oberta → tancada`, recalcula posició i punts i
   retorna les files actualitzades, que `finalitzarRonda()` empra per al `ROUND_RESULTS`.
3. **~~Alta REST amb la partida començada~~ → resolt.** `POST /api/participants` comprova
   `estat === 'esperant'` sota `FOR UPDATE` i respon 409 si ja ha començat; a més ja no retorna el
   token, i `PATCH`/`DELETE /api/participants/:id` exigeixen `x-rejoin-token` (403 sense capçalera,
   404 si no coincideix).
4. **~~Resultats sense diferència ni gràfic~~ → resolt.** `ROUND_RESULTS` inclou `distancia` per a
   cada resposta i `ResultsView.vue` pinta barres de distància amb el marcador «TÚ», passa
   `puntsRonda` al `Leaderboard` i mostra podio animat i `FinalPointsChart` en acabar. Unity encara
   no pinta la distància ni el gràfic. Afegit el 22/11: imatge de pregunta via Unsplash, opcional si
   no hi ha `UNSPLASH_ACCESS_KEY`.
5. **~~Sense classificació SQL (RAD-3)~~ → resolt.** `GET /api/partidas/:id/classificacio` calcula
   la classificació amb `JOIN`/`SUM`/`GROUP BY` sota demanda; no es desa en cap taula, i el WS en
   directe continua fent servir el rànquing en memòria de la sala.
6. **~~Sense proves al CI ni verificació post-desplegament~~ → resolt.** `ci.yml` fa `node --check`,
   `npm run build`, proves del gestor amb Docker fals, 43 proves d'integració, 12 proves unitàries i
   4 proves REST amb MySQL 8 efímer,
   i un smoke del proxy Nginx quan és possible. `deploy.yml` s'enganxa amb `workflow_run` de CI
   exitós a `main`, amb `environment: production`, `concurrency` i `timeout-minutes`, desplega el SHA
   exacte `workflow_run.head_sha` i acaba amb `sh scripts/health-check.sh`: `/api/health`
   (`adminConfigured`), `/api/health/db` (`SELECT 1`), `/health`, `/manager/health` i handshake
   `/ws` amb un `Origin` permès. Suite reexecutada el 22/11 amb la tanda integrada (**38/38**) i el
   23/11 amb el tercer mode (**43/43**).
7. **~~Migracions automàtiques insuficients~~ → resolt.** `db-compat.sh` aplica set migracions
   idempotents, en ordre i amb fail-fast: les cinc clàssiques (verificades en local el 22/11) i,
   des de D-20 (26/11), les dues d'IDEA PARTY Fase 2 i Fase 3, amb `scripts/db-compat-check.sql`
   que valida la forma abans del build. `init.sql` ja les conté totes. Els altres fitxers de
   `database/migrations/` són històrics o manuals (el de rangos del 24/11 requereix finestra sense
   partides) i no entren al desplegament automàtic.

El 23/11 s'ha convertit el contrarellotge en un **mode seleccionable** (`contrarellotge`) al costat
de `clasic` i `impostor`: es tria en crear la sala, al lobby amb `SET_MODE` i, des del 25/11, amb
el diàleg «Editar partida» (`PUT /api/rooms/:id`); `NEW_GAME` conserva el mode. El termini de cada
pregunta és `CONTRARELLOTGE_TIMEOUT_MS` (8 s per defecte) en lloc de `VOTE_TIMEOUT_MS` (60 s), es
congela a `sala.duradaVot` en obrir la ronda i ja es difon amb `durada_vot_ms`. No hi ha columnes
noves, missatges WS nous ni canvis al client Unity.

El 25/11 s'ha substituït el selector de mode del lobby per un resum de la configuració i un botó
«Editar partida» només per a l'amfitrió (`frontend/src/views/LobbyView.vue` i
`frontend/src/components/EditGameDialog.vue`). El diàleg envia `nom_partida`, `id_categoria`,
`num_rondas`, `mode`, `num_participants`, `temps_vot_segons`, `temps_resultats_segons` i, si se
seleccionen preguntes concretes, `preguntes_ids`. L'store fa `PUT /api/rooms/:codi` amb la capçalera
privada `x-rejoin-token`; el servidor només ho permet amb la sala `esperant` i valida el mode, el nom
(≤ 60 caràcters), el temps de vot (5–300 s), el de resultats (3–60 s), l'aforament i la disponibilitat
de preguntes. `PartidaService.update()` bloqueja `PARTIDA` amb `FOR UPDATE`, comprova l'estat,
actualitza la fila i **esborra i recrea totes les `RONDA`** en la mateixa transacció; després
sincronitza `sala.preguntes` i difon un `ROOM_STATE` nou amb els camps de configuració. Els camps
`nom_partida`, `id_categoria`, `num_rondas`, `num_participants`, `temps_vot_segons` i
`temps_resultats_segons` són additius a `joined` i `ROOM_STATE`, i els temps configurats prevalen
sobre els valors per defecte del mode. No hi ha columnes noves ni missatges WS nous; el client Unity encara
no mostra aquesta configuració i no s'han afegit proves automatitzades per a l'editor.

### 3.2 Forats que continuen oberts

8. **Sense `CHECK` a l'esquema.** Falten `num_rondas > 0`, `num_participants > 0`,
   `minimo <= maximo`, `posicio >= 0`, `punts >= 0`, coherència de `valor_estimat`.
9. **Gestor M9 pendent de validació.** El pla de control ja existeix (password, start/stop/restart,
   status, logs, alertes, allowlist i socket al gestor), però no s'ha provat en producció ni des
   d'Unity en Play. Cal configurar `MANAGER_PASSWORD` al `.env` del servidor; sense ella, el gestor
   es tanca en producció i `game-service` no pot registrar-s'hi.
10. **Traspàs d'amfitrió diferit (limitació, no ja un forat).** Si l'amfitrió es desconnecta,
    cap jugador obre rondes durant els 60 s de `TEMPS_GRACIA`: cal donar temps a un F5 perquè
    l'host original reentri amb el seu token i conservi el rol. Passat el marge, el rol passa al
    primer connectat i la sala deixa d'estar bloquejada. La prova automatitzada cobreix el F5
    dins del marge; el traspàs complet als 60 s es verifica manualment.
11. **Electron i pla M9 implementats; validació de clients i producció pendent.** `electron/`
    conté el wrapper amb Electron Forge que obre la SPA per HTTP (`HOW_MUCH_URL`, per defecte
    `http://localhost:5173`); queden pendents el fitxer d'icona, validar l'instal·lador i la
    comprovació final en producció. El pla de control M9 (`x-manager-password`, allowlist, socket
    Docker) està al gestor i requereix `MANAGER_PASSWORD` i validació en producció. El client Unity
    de joc té codi, escena i UI Toolkit, i el client administratiu de `Unity/node_docker/unity`
    està retargetat a REST; tots dos requereixen validació en Play amb els seus editors
    (`6000.3.28f1` i `6000.6.0f1`, respectivament).
12. **Verificació de producció i secrets pendent.** Cal confirmar en GitHub l'URL, els secrets del
    workflow i el resultat real dels workflows; aquí no s'han executat ni producció ni Unity Play.
13. **Editor del 25/11 sense proves i amb dos riscos detectats per revisió estàtica.** No hi ha
    casos de prova per a `PUT /api/rooms/:id`, per a l'autorització ni per a la regeneració de
    rondes, i la suite no s'ha reexecutat després d'aquests commits. D'una banda, `transferirHost()`
    no actualitza `sala.hostToken` i `routes.js` accepta primer aquest token (i, si no coincideix,
    valida el token del participant que figura com a host actual), de manera que l'host original
    podria continuar editant després del traspàs; caldria comprovar només el rol vigent. De l'altra,
    la ruta genèrica `PUT /api/partidas/:id` no exigeix cap token i
    esborra/recrea `RONDA` sense actualitzar la sala en memòria, amb risc de desincronització en
    obrir la ronda següent. Són observacions de lectura de codi, no errors reproduïts en execució;
    la correcció queda fora d'aquesta actualització documental i requereix aprovació pròpia.

## 4. El que ja està bé i no s'ha de refer

- Preguntes sense repetició per partida i rebuig de categories amb menys preguntes que rondes.
- Editor de partida al lobby (25/11): `PUT /api/rooms/:id` autoritzat amb el token privat de
  l'amfitrió, validació abans de començar i regeneració transaccional de les rondes; la configuració
  es difon amb camps additius al WS i no afegeix columnes ni missatges nous.
- Client Electron a `electron/`: obre la mateixa SPA per HTTP amb `loadURL(APP_URL)` i
  `HOW_MUCH_URL`, sense duplicar la UI ni canviar el protocol REST/WS; pendent d'icona i de validar
  l'instal·lador.
- Reconexió amb token privat: `JOIN_ROOM` exigeix `id_participant` + `token`, el `joined` porta
  la snapshot de l'estat i el frontend (i el client Unity) restauren la sessió amb el token desat.
  Les sales buides esperen 60 s abans d'esborrar-se; un jugador que marxa a mitja ronda conserva la
  resposta a la BD i la recupera en tornar. Si marxa l'host, el rol es transfereix al cap de 60 s
  i el `ROOM_STATE` actualitza `role` a tothom.
- Capes del backend, pool únic, `AppError`, `enviarError` i transaccions amb ordre de bloqueig
  `RONDA → PARTIDA → RESPUESTA`; errors 500 opacs tant a REST com a WS.
- Tancament de ronda amb tres vies (tothom ha respost, `CLOSE_ROUND` i timeout) i compensació davant
  d'un error de BD; el temporitzador de vot és en memòria i configurable amb `VOTE_TIMEOUT_MS`.
- Docker Compose + Caddy (TLS) + Nginx intern + registre/salut de serveis + `ci.yml` amb gate de
  deploy, SHA exacte i `health-check.sh` posterior (`adminConfigured`, `SELECT 1`, `/ws` amb
  `Origin` permès).
- Separació entre GET públics de preguntes (sense `resposta_correcta`) i escriptures protegides per
  `x-admin-token`, amb fallada tancada en producció si no hi ha `ADMIN_TOKEN`.
- Classificació SQL sota demanda amb `GET /api/partidas/:id/classificacio`, sense taula de
  classificació persistent.
- Cinc migracions idempotents aplicades per `db-compat.sh` i ja reflectides a `init.sql`.
- Les 43 proves d'integració, 12 proves unitàries i 4 proves REST (`DADES_INTEGRATION=1`, 16/16),
  reexecutades el 22/11 amb la tanda fase 1+2 i el 23/11 amb el tercer mode (43/43 i 12/12).

## 5. Pla per blocs

Estat a 25/11 (port M9 fusionat amb els canvis remots d'Electron, CRUD administratiu i
`contrarellotge` a `develop`, i amb el PR #15 d'edició de partida al lobby; `main` local a
`65c72b5`, sense publicar): B00 (documentació), B01 (RAD-4), B02 (REST/WS segurs), B03 (client
Unity), B04 (tancament de ronda) i B05 (CI/deploy) són al codi, igual que la tanda del 22/11
(cinc migracions, token d'administració, `/api/health/db` i classificació SQL), el tercer mode del
23/11 i l'editor de partida del 25/11. La resta del pla —de B06 a B15— continua pendent: corregir
els riscos de l'editor descrits a §3.2 (punt 13), afegir-hi proves, `CHECK`, BIGINT/SliderInt a
Unity, validació en Play i neteja de fitxers morts. Les línies següents conserven el pla original
amb els elements ja fets marcats com a tals.

### Bloc A — Backend i dades obligatoris (1 setmana)

1. ✅ **Fet a `game-service`:** RAD-2 amb `sequelize`, models `Categoria`/`Pregunta` sense
   `sync()`, CRUD, validacions, associació 1-N i bloqueig transaccional d'esborrat.
2. ✅ **Fet a `game-service`:** RAD-5 amb `fs.promises`, `validarPregunta() → { valid, errors }`,
   importació JSON/CSV transaccional i exportacions JSON/CSV (`csv-stringify`).
3. ✅ **Fet (B01/B02):** RAD-4 amb `FOR UPDATE` a la ronda en respondre i en tancar, ordre de
   bloqueig `RONDA → PARTIDA → RESPUESTA` i comprovació d'`estat === 'esperant'` a l'alta REST.
4. ✅ **Fet a `game-service`:** endpoint `GET /api/partidas/:id/classificacio` amb
   `JOIN`/`SUM`/`GROUP BY`; `distancia` a
   `ROUND_RESULTS` ✅ **fet**.
5. ✅ **Fet (B04):** flux de joc amb `CLOSE_ROUND` per a l'amfitrió i temps límit configurable
   (`VOTE_TIMEOUT_MS`, 60 s per defecte; timer en memòria).
6. `ON DELETE CASCADE` de `RESPUESTA` → `PARTICIPANTS` perquè baixar un participant no falli.
   La reconnexió amb token i el traspàs d'amfitrió (diferit 60 s) ja són al codi (17/11).

### Bloc B — RAD-1 i neteja

7. `CHECK` a l'esquema, reanomenar a `schema.sql`/`dades-inicials.sql`, eliminar
   `datos_prueba.sql`, `script_BBDD.sql`, `backend/`, `utils/db.js`, `utils/errors.js`,
   `diagnostic.js` i la plantilla Vue sobrera.
8. Proves noves per als punts 1–6.

### Bloc C — Gestor de microserveis (M9)

9. ✅ **Fet el 24/11, pendent de validar en producció:** password, start/stop/restart, status, logs i
   alertes al `service-manager/`, amb allowlist i socket Docker només al gestor. El client Unity de
   `Unity/node_docker/unity` consumeix la REST sota `/manager`. El servidor de demo de
   `Unity/node_docker/servidor.js` i l'adaptació de `Assets/Admin/NodeDocker/` són només referència
   històrica; no s'han d'arrencar contra el Docker real.
10. Si hi ha temps, extreure un segon servei semàntic (per exemple `questions-service`).

### Bloc D — Clients

11. 🟡 Electron: wrapper i finestra a `electron/` reutilitzant `frontend/` via `loadURL(APP_URL)`;
    executable amb Forge pendent de validar i icona pendent d'afegir.
12. Unity: projecte UI Toolkit (UXML/USS, `UnityWebRequest`, `NativeWebSocket`, controladors,
    `SampleScene.unity` connectada) a `Unity/My project/` amb **Unity 6.3 LTS (`6000.3.28f1`)**, i
    panell administratiu REST a `Unity/node_docker/unity` (**`6000.6.0f1`**). Ambdós pendents de
    validar en execució dins d'Unity Hub.

### Bloc E — Documentació i entrega

13. ✅ **Fet (B00/B05, 22/11, 23/11, ampliat el 24/11 i sincronitzat el 25/11):** documentació
    actualitzada amb l'editor del lobby, README al dia, 43 d'integració + 16 de dades + 10 del
    gestor al CI amb gate de deploy i desplegament del SHA exacte. El port M9 va integrar els 8
    commits de deploy/CI de `main` a `feature/m9-control-plane-unity-admin` i després `develop` va
    incorporar Electron, el CRUD administratiu, `contrarellotge` i el PR #15; `main` local es manté
    a `65c72b5` i no s'ha publicat. Queda pendent registrar la reexecució completa de la suite
    combinada després d'aquestes fusions, a més de la validació en producció, l'instal·lador
    d'Electric i Unity Play.

## 6. Verificació

```bash
npm --prefix frontend run build
node --check game-service/src/websockets.js        # i la resta de fitxers tocats

cd game-service
npm run test:dades                                # 12 proves unitàries, sense BD (12/12)
DADES_INTEGRATION=1 npm run test:dades            # +4 proves REST (16/16 en total), cal el stack
npm --prefix ../service-manager test              # 10 proves del gestor amb Docker fals

# Integració contra un gestor obert (CI/desenv): stack en marxa
API_BASE_TEST=http://localhost:5173 \
WS_URL_TEST=ws://localhost:5173/ws \
MANAGER_VIA_NGINX=http://localhost:5173/manager \
npm test                                          # 43 proves d'integració

# Si el gestor exigeix password, cal dir on és i enviar el seu valor real:
MANAGER_TEST_URL=http://127.0.0.1:4000 \
MANAGER_TEST_PASSWORD=<valor_de_MANAGER_PASSWORD> \
API_BASE_TEST=http://localhost:5173 \
WS_URL_TEST=ws://localhost:5173/ws \
MANAGER_VIA_NGINX=http://localhost:5173/manager \
npm test

git diff --check
```

Les proves d'integració es van executar el 18/11 contra el stack de desenvolupament local
(`docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build`, MySQL al volum
`xampp_mysql`, `service-manager` a `:4000` i Vite a `:5173` fent de proxy): **38/38**. El 22/11,
amb la tanda fase 1+2 integrada i les cinc migracions aplicades a `xampp_mysql`, s'han reexecutat
les proves de dades (**12/12** unitàries i **16/16** amb REST) i la suite d'integració (**38/38**).
El 23/11, amb el mode `contrarellotge` i després de reiniciar `game_service` perquè `node --watch`
no havia recarregat `websockets.js`, s'han reexecutat la suite d'integració (**43/43**) i les
proves unitàries (**12/12**). Els commits de l'editor del 25/11 no tenen cap passada completa
registrada aquí. `/api/health` retorna `adminConfigured:true` i `/api/health/db` retorna `{ok:true}`.
El CI les executa amb MySQL 8 efímer i un smoke del proxy Nginx;
**no s'ha verificat producció, l'URL/secrets del workflow ni Unity Play**. La verificació manual
completa del joc necessita dues pestanyes (amfitrió i jugador), i el traspàs complet d'host als 60 s
és manual. Si el volum MySQL és antic, `db-compat.sh` aplica automàticament les set migracions
vigents i valida la forma abans de reconstruir el stack. Unity s'ha de validar a Unity Hub `6000.3.28f1`; Electron
s'ha provat arrencant contra el stack local, però el paquetat i la icona no s'han validat aquí.

## 7. IDEA PARTY — Fases 1, 2 i 3 executades, joc pendent (25/11)

El 25/11 s'ha completat la **Fase 0 (anàlisi i documentació)** d'una ampliació anomenada IDEA PARTY:
un segon mode inspirat en Mario Party amb preguntes, tirades de dau, taulell, caselles especials i
símbols de jugador. La decisió arquitectònica aprovada és **derivació en client** des del lobby
existent, amb un microservei nou `idea-party-service/` independent de `game-service`. No s'afegeix
un quart valor a `utils/modes.js` i no s'estenen `/api`, `/ws` ni els seus payloads.

Amb aprovació explícita s'han executat la **Fase 1** (esquelet CommonJS arrancable amb salut, WS propi
i registre tolerant al gestor), la **Fase 2** (sales, token privat, símbols, posicions, taulell i
persistència `IDEA_*`) i la **Fase 3** (pregunta comuna, distàncies `BIGINT`, classificació
determinista, tirades, tancament de pregunta i adaptador de catàleg `SELECT`). El servei té capes
`routes → controllers → services → repositories`, DTOs zod `.strict()`, SQL parametritzat i
transaccions amb `commit` abans de mutar el `Map`. L'ordre de bloqueig és
`IDEA_PARTIDA → IDEA_TABLERO → IDEA_CASILLA → IDEA_JUGADOR → IDEA_TURNO → IDEA_RESPUESTA`. REST propi:
`POST/GET /idea-party/api/rooms`, `/health`, `/health/db` (ara amb les set taules) i
`/catalog/categories` i `/catalog/preguntes` amb usuari `SELECT` dedicat. WS propi: `JOIN_ROOM`,
`ready`, `START_GAME`, `SUBMIT_ANSWER`, `END_TURN` (només host) i `joined`, `ROOM_STATE`,
`GAME_STARTED`, `QUESTION_STARTED`, `ANSWER_RECEIVED`, `QUESTION_RESULTS`, `ERROR`; la solució només
es difon en tancar la pregunta i cap token apareix en logs ni broadcasts. El tancament és idempotent
per host, última resposta o timeout amb transició a BD sota `FOR UPDATE`. D-11 implementa 60 s de
gràcia per a sala buida/host desconnectat, traspàs al primer jugador connectat i cancel·lació de
timers en reconnectar i al shutdown, amb revalidació del successor abans de mutar el `Map`.

`database/init.sql` conté **set** taules noves (`IDEA_PARTIDA`, `IDEA_JUGADOR`, `IDEA_TABLERO`,
`IDEA_CASILLA`, `IDEA_TURNO`, `IDEA_PREGUNTA`, `IDEA_RESPUESTA`) i existeixen dues migracions manuals
idempotents, `2026-11-25_idea_party_fase2.sql` i `2026-11-25_idea_party_fase3.sql`. **Ambdues s'han
aplicat al contenidor MySQL local** amb còpia de seguretat lògica prèvia: verificació amb
`information_schema` de les set taules InnoDB, FK només interns, zero FK a `PREGUNTA`/`CATEGORIA` i
columnes `BIGINT` correctes; les taules noves estan buides. Cap volum desplegat les té, però D-20
(26/11) les ha afegit a `db-compat.sh` amb verificació de forma. No hi ha `CHECK`; els rangs es
validen als DTO. `simbol` usa
`utf8mb4_bin` perquè `🚀` i `🪐` xoquen amb `utf8mb4_unicode_ci`.

Verificació real local: `node --check` de tot el servei, **119/119** tests d'`idea-party-service`
(42 de Fase 4, 6 d'ells de regresió post-QA), **12/12** de `game-service/test:dades`, **10/10** del
gestor amb Docker fals, YAML de CI vàlid i `git diff --check` sense sortida. Smoke previ amb BD
forçada a fallar: `/health` i `/idea-party/api/health` responen, `/health/db` i la creació de sala
fallen de forma segura (503/400) i el WS propi accepta l'handshake mentre `/ws` roman reservat al joc
existent. Smoke posterior contra MySQL real: `/health/db` 200 amb les set taules,
`/catalog/categories` i `/catalog/preguntes` 200 sense `resposta_correcta`, filtre `?categoria=`
aplicat (3 preguntes de Geografia per a `categoria=1`) i handshake `/idea-party/ws` 101. La revisió
d'aquest smoke va corregir un mapatge del query `categoria` a `id_categoria` al controlador, amb un
test de regresió nou. L'usuari de catàleg `idea_catalog` té `SELECT` només per columna: llegeix les
permeses i falla en llegir `imagen_url` o fer `UPDATE`. La revisió QA de Fase 4 va detectar una
carrera entre el timeout de dau i un `ROLL_DICE` en vol i el doble pas de tancament/obertura (B-1 en
el flux WS real); tots dos estan corregits amb generació per fase de dau, revalidació abans del
`commit` i abans de mutar el `Map`, `tancarIObrir()` en una sola transacció i `ERROR` determinista
únic. Això **no demostra una partida completa ni substitueix la migració al volum desplegat**.
Riscos residuals documentats: `Map` volàtil, la concurrència només provada amb dobles (no `FOR UPDATE`
real), finestra entre el `commit` del traspàs i la revalidació pot deixar temporalment el rol de BD i
el `Map` desincronitzats, i els clients hauran de tractar les cadenes `BIGINT` amb cura (Unity
`SliderInt` està limitat a `int`).

Decisions tancades per escrit: D-02 (`(distancia ASC, id_jugador ASC)` amb `BigInt`), D-03 (opció B:
empatats en el tall de la tercera posició reben tirada; `tirades[]` autoritatiu; encert exacte +1),
D-04 (6 cares generades al servidor), D-05 (*clamp*), D-06 (torn complet i victòria), D-07 (20/10,
rangs 2..100 i 1..100), D-09 (una pregunta, últim efecte preval), D-10 (8 símbols, `utf8mb4_bin`,
màxim 8 jugadors), D-11 (gràcia/traspàs), D-12 (*carry-over* amb tope 3), D-13 (usuari dedicat amb
`SELECT` per columna i `CATALOG_DB_*`; **override 26/11**: Compose usa `DB_USER`/`DB_PASSWORD` per
decisió explícita de l'operador; sense secrets al repo), D-14 (no afegir la migració a `db-compat.sh`;
reoberta 26/11 com a D-20) i D-20 (afegir Fase 2 i Fase 3 a `db-compat.sh` amb check de forma).
Continuen obertes D-01, D-08 i D-15.

Estat real a la data: **no hi ha partida completa d'IDEA PARTY verificada**. Hi ha preguntes,
distàncies, tirades, dau de 6 cares generat al servidor, moviment amb *clamp*, 8 efectes en JSON,
modalitat d'una pregunta, *carry-over* i victòria; les correccions QA de Fase 4 estan incloses i
cobertes per tests. El `Map` és volàtil i es perd en reiniciar el procés. Tampoc hi ha canvis a
Compose, Nginx/Vite, `deploy.yml`, `health-check.sh`, clients Vue/Unity/Electron ni contractes
`/api`, `/ws`, `/manager`. `game-service` i `modes.js` romanen intactes. El CI només ha estat ampliat
al job `build` amb caché, `node --check` i els tests del servei nou; **no s'ha executat a GitHub**.

La proposta completa —visió, independència obligatòria, estructura del servei, REST/WS, model
`IDEA_*`, riscos, backlog IP-01…IP-17, fases 1–7 i decisions— és a [`IDEA_PARTY.md`](IDEA_PARTY.md).
L'estat persistent, inclòs el punt de represa, és a [`IDEA_PARTY_PROGRESS.md`](IDEA_PARTY_PROGRESS.md).
Els documents d'UX, arquitectura, dades, backlog, desplegament i codi s'han ampliat de manera additiva;
`docs/README.md` i `docs/07-codigo-y-tecnologias.md` encara descriuen només la Fase 0 i queden fora de
l'abast aprovat.

Qualsevol pas de la Fase 4 endavant, així com aplicar les migracions a un volum desplegat o exposar el
prefix al proxy, requereix una aprovació nova i específica: aquesta auditoria només registra l'estat,
no autoritza a crear taules addicionals, migracions, infraestructura ni canvis al client.
