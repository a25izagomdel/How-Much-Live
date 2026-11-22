# Auditoria de l'estat real i pla de treball

Data: 18 de novembre de 2026 · Branca: `main` (HEAD `cdc3ca5` abans dels canvis d'aquesta
tanda; B00–B05 al working tree) · Actualitzat el 18/11 amb el tancament de ronda fiable,
l'enduriment REST/WS, el cicle de tancament manual i per timeout, i el gate de CI/deploy.

Aquest document compara l'enunciat complet amb el codi del repositori. No descriu el que
agradaria tenir, sinó el que hi ha. Les afirmacions es poden contrastar amb l'arxiu indicat.

## 1. Veredicte

El **MVP web està sòlid**: crear sala, entrar-hi, lobby, rondes, votació en temps real,
resultats, classificació, reconnexió després d'un F5, tancament manual i per timeout, Docker +
Nginx + Caddy, CI amb gate de deploy i una suite d'integració de **38 proves**, executades el
18/11 contra el stack de desenvolupament local amb **38/38 OK** (el CI les tornarà a executar quan
corri). Però respecte a l'abast obligatori
falta encara una part important: Electron i l'eina de gestió de microserveis (M9) no existeixen;
el client Unity ja està implementat però pendent de validar en Play, i continuen havent-hi buits
funcionals (`CHECK`, entre d'altres). En aquesta branca (`server-datos`) s'han afegit i
verificat amb proves unitàries la capa Sequelize (RAD-2), la importació/exportació JSON i CSV
(RAD-5) i l'endpoint de classificació SQL (RAD-3); les proves REST d'aquestes funcions
requereixen el stack en marxa i estan preparades sota `DADES_INTEGRATION=1`.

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
> 38 proves) i `deploy.yml`, que espera l'èxit de CI a `main`, aprovació de l'entorn `production` i
> un `health-check.sh` post-desplegament. Les migracions vigents (`rejoin_token` i `BIGINT` del
> 17/11, i `imagen_*` del 19/11) són automàtiques via `db-compat.sh`; la resta continuen sent manuals.
> La integració de `develop` afegeix el podio i el gràfic final (`chart.js`) i la imatge opcional
> de cada pregunta (Unsplash, best-effort), sense canviar el contracte WS.

## 2. Matriu de compliment

| Àrea | Estat | Evidència / forat |
|---|---|---|
| **DI — Vue + Vuetify + Pinia** | 🟡 | `frontend/src/views/{Home,Lobby,Question,Results}View.vue` i `components/Leaderboard.vue` funcionen; estat centralitzat a `stores/game.js`. Forats: UI barreja HTML/CSS propi amb Vuetify, sense transicions/animacions, errors amb `alert()`. |
| **DI — Electron** | ❌ | No hi ha `electron/` ni dependència `electron` a `frontend/package.json`. |
| **Unity + UI Toolkit** | 🟡 | Client implementat a `Unity/My project/` (**Unity 6.3 LTS `6000.3.28f1`**): `Assets/UI/` (4 pantalles UXML + 4 components + 5 USS), `Assets/Scripts/` (HTTP `UnityWebRequest`, WS `NativeWebSocket` amb token de reconnexió, `GameManager`, `GameState`, controladors), `NetworkConfig.asset` i `SampleScene.unity` connectada. Pendent de provar en Play dins d'Unity Hub. |
| **M9 — API REST** | ✅ | `game-service/src/routes.js` + `src/routes/*.js`, validació zod, `enviarError` amb errors 500 opacs. L'alta de participant comprova `estat === 'esperant'` sota `FOR UPDATE` i no exposa token; `PATCH`/`DELETE` exigeixen `x-rejoin-token`. |
| **M9 — WebSocket** | ✅ | `game-service/src/websockets.js` amb `ws` a `/ws`, verificació d'Origen, sales aïllades, broadcast per sala, reconnexió amb token i snapshot d'estat. `CLOSE_ROUND` (només host) i timeout `VOTE_TIMEOUT_MS`; les tres formes de tancament comparteixen `RondaService.tancar()`. El timer és en memòria. |
| **M9 — Microserveis** | 🟡 | `game-service/` + `service-manager/`, però només **un** servei de negoci. L'enunciat en demana diversos amb criteri semàntic. |
| **M9 — Eina de gestió** | ❌ | El gestor només registra serveis i comprova salut. No arrenca/atura, no mostra logs, no alerta d'errors i no té password. Ho admet `doc/gestor_microservicios_cambios.md` §7. |
| **RAD-1 — Model i scripts** | 🟡 | `database/init.sql` crea 6 taules amb PK/FK/UNIQUE, però **cap `CHECK`** i amb noms no canònics (`schema.sql`, `dades-inicials.sql`). `datos_prueba.sql` i `script_BBDD.sql` són obsolets i segueixen versionats. |
| **RAD-2 — Sequelize** | 🟡 | Models `Categoria`/`Pregunta` sobre `CATEGORIA`/`PREGUNTA` sense `sync()`, CRUD, DTO zod, associació 1-N, bloqueig d'esborrat de categoria amb preguntes i transaccions. Implementat a `game-service/`; pendent de validar les proves REST amb MySQL. |
| **RAD-3 — Joc amb mysql2** | 🟡 | Pool únic (`utils/pool.js`), `UNIQUE (id_participant, id_ronda)`, preguntes sense repetició. A més hi ha `GET /api/partidas/:id/classificacio` amb `JOIN`/`SUM`/`GROUP BY`; el càlcul en memòria del WS es manté per al joc en directe. |
| **RAD-4 — Transaccions** | ✅ | Crear partida, unir-se, respondre i tancar ronda són transaccionals. Ordre de bloqueig `RONDA → PARTIDA → RESPUESTA`: `findByIdAmbBloqueig()` fa `FOR UPDATE` a `RONDA` en respondre i en tancar; l'alta REST bloqueja `PARTIDA` i valida l'estat. |
| **RAD-5 — Fitxers** | 🟡 | `validarPregunta()`, importació JSON/CSV amb `fs.promises` + `csv-parse` en una transacció, duplicats i errors per fila; exportació JSON/CSV del banc i de la partida amb `csv-stringify`. Proves unitàries i REST OK després d'aplicar la migració d'imatges al volum local. |
| **RAD-6 — Capa de dades** | ✅ | `routes → controllers → services → repositories`, `AppError`, errors MySQL traduïts. Restes mortes: `utils/db.js`, `utils/errors.js`, `diagnostic.js`, `backend/`. |
| **Docker + Nginx + Caddy + desplegament** | ✅ | `docker-compose.yml`, `frontend/nginx.conf` (`/api`, `/ws`, `/manager`), `Caddyfile` (TLS i `reverse_proxy frontend:80`). `ci.yml` compila i executarà les proves; `deploy.yml` només corre amb `workflow_run` de CI exitós a `main`, aprovació de `production` i `scripts/health-check.sh`. URL amb fallback i secret `PRODUCTION_URL`. |
| **Documentació kick-off** | ✅ | Aquest `docs/` conté visió, UX/UI, arquitectura i protocol, accés a dades, backlog i auditoria; `doc/` té les guies operatives. |
| **Proves** | 🟡 | 38 proves d'integració a `game-service/tests/microservices.test.js` (**38/38 OK** en una passada; 37/38 en una altra, l'únic fall és el health-check del manager de Docker contra la instància local del host) i 9 proves unitàries a `game-service/tests/dades.test.js` (`npm run test:dades`, 9/9 OK). Amb `DADES_INTEGRATION=1`, **12/12 OK** després d'aplicar la migració `2026-11-19_pregunta_imagen.sql` i corregir un `this` no enlaçat al controlador d'importació. |

Llegenda: ✅ complert · 🟡 parcial · ❌ absent.

## 3. Bugs i forats funcionals

### 3.1 Resolts el 18/11 (B01–B05)

1. **~~La ronda es pot quedar penjada~~ → resolt.** Ara es tanca de tres maneres: quan tothom ha
   respost, amb `CLOSE_ROUND` de l'amfitrió (`NOT_HOST` / `ROUND_NOT_ACTIVE` si no procedeix) i amb
   el timeout `VOTE_TIMEOUT_MS` (60 s per defecte). Les tres passen per `finalitzarRonda()`, que usa
   `sala.tancantRonda` per evitar tancaments duplicats i reprograma el timeout si la BD falla. El
   `setTimeout` s'atura amb la sala buida i en reconnectar es reprèn el temps restant del termini
   (`deadlineVot`); els resultats continuen avançant
   als 8 s (`TEMPS_RESULTATS`). El timer és en memòria i es perd si el procés reinicia.
2. **~~Cursa en respondre (RAD-4)~~ → resolt.** `resposta.service.create` i `RondaService.tancar()`
   bloquegen la `RONDA` amb `findByIdAmbBloqueig()` (`FOR UPDATE`) i segueixen l'ordre
   `RONDA → PARTIDA → RESPUESTA`; `tancar()` valida `oberta → tancada`, recalcula punts i retorna les
   files actualitzades, que `finalitzarRonda()` empra per al `ROUND_RESULTS`.
3. **~~Alta REST amb la partida començada~~ → resolt.** `POST /api/participants` comprova
   `estat === 'esperant'` sota `FOR UPDATE` i respon 409 si ja ha començat; a més ja no retorna el
   token, i `PATCH`/`DELETE /api/participants/:id` exigeixen `x-rejoin-token` (403 sense capçalera,
   404 si no coincideix).
9. **~~Sense proves al CI ni verificació post-desplegament~~ → resolt.** `ci.yml` fa `node --check`,
   `npm run build` i les 38 proves amb MySQL 8 efímer; `deploy.yml` només s'enganxa amb
   `workflow_run` de `CI` exitós a `main`, amb `environment: production`, `concurrency` i
   `timeout-minutes`, i acaba amb `sh scripts/health-check.sh` (`/api/health`, `/health`,
   `/manager/health` i handshake `/ws`). `db-compat.sh` aplica automàticament les tres migracions
   idempotents vigents (`rejoin_token`, `BIGINT` i `imagen_*`); la resta continuen sent manuals.

### 3.2 Forats que continuen oberts

4. **~~Resultats sense diferència ni gràfic~~ → resolt.** `ROUND_RESULTS` inclou `distancia` per a
   cada resposta i `ResultsView.vue` pinta barres de distància amb el marcador «TÚ», passa
   `puntsRonda` al `Leaderboard` i mostra podio animat i `FinalPointsChart` en acabar. Unity encara
   no pinta la distància ni el gràfic. Afegit el 22/11: imatge de pregunta via Unsplash, opcional si
   no hi ha `UNSPLASH_ACCESS_KEY`.
5. **Classificació no calculada en SQL.** No hi ha endpoint tipus
   `GET /api/partidas/:id/classificacio`; es reconstrueix en memòria i no es pot consultar una
   partida acabada sense sala viva. Incompleix RAD-3.
6. **Sense `CHECK` a l'esquema.** Falten `num_rondas > 0`, `num_participants > 0`,
   `minimo <= maximo`, `posicio >= 0`, `punts >= 0`, coherència de `valor_estimat`.
7. **Gestor M9 incomplet.** Sense password, sense start/stop/restart, sense logs ni alertes.
8. **Traspàs d'amfitrió diferit (limitació, no ja un forat).** Si l'amfitrió es desconnecta,
   cap jugador obre rondes durant els 60 s de `TEMPS_GRACIA`: cal donar temps a un F5 perquè
   l'host original reentri amb el seu token i conservi el rol. Passat el marge, el rol passa al
   primer connectat i la sala deixa d'estar bloquejada. La prova automatitzada cobreix el F5
   dins del marge; el traspàs complet als 60 s es verifica manualment.
9. **Migracions automàtiques (resolt per als volums antics).** `db-compat.sh` aplica en ordre i amb
   fail-fast `rejoin_token`, `BIGINT` i, des del 22/11, `2026-11-19_pregunta_imagen.sql`; la resta de
   migracions segueixen sent manuals. `ci.yml` executa les 38 proves amb Node 24.12 i `deploy.yml`
   acaba amb `health-check.sh` (vegeu §3.1).

## 4. El que ja està bé i no s'ha de refer

- Preguntes sense repetició per partida i rebuig de categories amb menys preguntes que rondes.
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
  deploy i `health-check.sh` posterior.
- Les 38 proves d'integració existents.

## 5. Pla per blocs

Estat a 18/11: B00 (documentació), B01 (RAD-4), B02 (REST/WS segurs), B03 (client Unity), B04
(tancament de ronda) i B05 (CI/deploy) s'han implementat. La resta del pla —de B06 a B15— continua
pendent: Electron, eina de gestió M9, `CHECK`,
BIGINT/SliderInt a Unity, validació en Play i neteja de fitxers morts. Les
línies següents conserven el pla original amb els elements ja fets marcats com a tals.

### Bloc A — Backend i dades obligatoris (1 setmana)

1. ✅ **Fet a `server-datos`:** RAD-2 amb `sequelize`, models `Categoria`/`Pregunta` sense
   `sync()`, CRUD, validacions, associació 1-N i bloqueig transaccional d'esborrat.
2. ✅ **Fet a `server-datos`:** RAD-5 amb `fs.promises`, `validarPregunta() → { valid, errors }`,
   importació JSON/CSV transaccional i exportacions JSON/CSV (`csv-stringify`).
3. ✅ **Fet (B01/B02):** RAD-4 amb `FOR UPDATE` a la ronda en respondre i en tancar, ordre de
   bloqueig `RONDA → PARTIDA → RESPUESTA` i comprovació d'`estat === 'esperant'` a l'alta REST.
4. ✅ **Fet a `server-datos`:** endpoint `GET /api/partidas/:id/classificacio` amb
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

9. Password, start/stop/restart, endpoint de logs i alertes d'error; vista d'administració Vue.
10. Si hi ha temps, extreure un segon servei semàntic (per exemple `questions-service`).

### Bloc D — Clients

11. Electron: wrapper, finestra, títol, icona i executable reutilitzant `frontend/`.
12. Unity: projecte UI Toolkit (UXML/USS, `UnityWebRequest`, `NativeWebSocket`, controladors,
    `SampleScene.unity` connectada). Codi C# i escena fets a `Unity/My project/` amb **Unity 6.3 LTS (`6000.3.28f1`)**;
    pendent de validar en execució dins d'Unity Hub.

### Bloc E — Documentació i entrega

13. ✅ **Fet (B00/B05):** documentació actualitzada, README al dia i tests al CI amb gate de
    deploy; queden els commits per bloc.

## 6. Verificació

```bash
npm --prefix frontend run build
node --check game-service/src/websockets.js        # i la resta de fitxers tocats

cd game-service
API_BASE_TEST=http://localhost:5173 \
WS_URL_TEST=ws://localhost:5173/ws \
MANAGER_VIA_NGINX=http://localhost:5173/manager \
npm test                                          # 38 proves d'integració; cal el stack en marxa

git diff --check
```

Aquestes ordres s'han executat el 18/11 contra el stack de desenvolupament local
(`docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build`, MySQL al volum
`xampp_mysql`, `service-manager` a `:4000` i Vite a `:5173` fent de proxy): **38/38 proves OK** i
`npm run build` del frontend correcte dins del contenidor. El CI les tornarà a executar amb MySQL 8
efímer quan el workflow corri; **no s'ha executat CI, producció ni Unity Play**. La verificació
manual completa del joc necessita dues pestanyes (amfitrió i jugador). Si el volum MySQL és anterior al 17/11, `db-compat.sh` aplica automàticament
`database/migrations/2026-11-17_bigint_preguntas.sql` i la del token.
Unity i Electron no es poden compilar ni validar aquí; cal fer-ho a Unity Hub `6000.3.28f1`.
