# IDEA PARTY — progrés i continuïtat

> Document de seguiment **persistent**. La font de veritat de la proposta és
> [`IDEA_PARTY.md`](IDEA_PARTY.md); aquest fitxer només descriu **on estem, què està fet, què falta i
> com reprendre**. Estat: 26 de novembre de 2026 · Fases 0–6 implementades i commitejades;
> `origin/develop` = `origin/feature/idea-party` = `f465ed6` (push *fast-forward* executat);
> A1 verificat al proxy local; independència operativa verificada amb `game-service` aturat;
> **E2E automatitzat d'una partida completa amb dos clients WS, MySQL real i BIGINT: 129/129**;
> D-17/D-18/D-19 implementades i 25 incidències de revisió registrades com a pendents, **no
> corregides**; D-20 automatitza les dues migracions IDEA a `db-compat.sh`. Fase 7 segueix oberta:
> falten la verificació manual en dues pantalles, la regressió clàssica neta, la integració a
> `main` i els volums desplegats · mode supervisat actiu.
>
> **No marqueu res com a completat només perquè estigui escrit aquí.** `[x]` vol dir documentació
> realment escrita o codi executat i verificat; `[ ]` tasca sense fer; `[~]` tasca en curs; `[!]`
> bloquejada o amb decisió pendent.

## ESTADO ACTUAL

- [x] `develop` local i `origin/develop` a `f465ed6` (merge local *fast-forward* i push executats el
  26/11). El codi de Fases 1–6, D-17/D-18/D-19 i els pendents de revisió està commitejat en lots
  lògics; no s'han fet operacions Git destructives. `origin/main` segueix a `2434e7e` (divergeix:
  2 commits propis, 16 a develop) i la integració a `main` requereix un merge real, encara no fet.
  L'antiga referència `develop @ 29159bb` està corregida. La afirmació antiga de «Fase 6 sense
  commit» al document era incorrecta.
- [x] Fase 0 documentada i Fase 1 executada (esquelet CommonJS amb salut, WS propi i registre
  opcional). Fases 2, 3 i 4 **aprovades explícitament per l'usuari** el 25/11 amb l'abast exacte:
  sales, token, símbols, posicions, taulell i persistència (Fase 2); pregunta comuna, distàncies
  `BIGINT`, top 3, encert exacte, tirades, tancament i catàleg readonly (Fase 3); dau de 6 cares
  generat al servidor, moviment amb *clamp*, efectes JSON, modalitat d'una pregunta, *carry-over* i
  victòria (Fase 4); D-14 intacta llavors (després D-20). Fase 5 **aprovada explícitament el 26/11** amb D-01 (sense canvi
  de mode al lobby), D-08 (rutes i store propis) i D-15 (Unity fora).
- [x] **Fase 2 executada i verificada**: `POST/GET /idea-party/api/rooms`, WS
  `JOIN_ROOM`/`ready`/`START_GAME` amb `joined`/`ROOM_STATE`/`GAME_STARTED`/`ERROR`, DTOs zod, token
  de temps constant, símbols únics, posició inicial 1, taulell `1..N` i gràcia/traspàs de 60 s.
- [x] **Fase 3 executada i verificada**: `SUBMIT_ANSWER` i `END_TURN` (host),
  `QUESTION_STARTED`/`ANSWER_RECEIVED`/`QUESTION_RESULTS`, camps additivos a `joined`/`ROOM_STATE`,
  càlcul amb `BigInt` sense `Number()`, D-02 i D-03, tancament idempotent per host/última resposta/
  timeout sota `FOR UPDATE`, timers amb pausa/represa si la sala buida, `/catalog/*` readonly i
  `/health/db` amb les set taules. La solució només surt en tancar.
- [x] **Fase 4 executada i verificada amb dobles**: `ROLL_DICE` (DTO `.strict()`, sense camps),
  `DICE_ROLLED`, `PLAYER_MOVED`, `EFFECT_APPLIED`, `TURN_STARTED` i `GAME_FINISH`. Dau de 6 cares amb
  `crypto.randomInt` injectable, moviment amb *clamp* a `[1, longitud]`, 8 efectes des de
  `src/data/efectes.json` (sense `IDEA_EFECTO`), última modalitat d'una pregunta a `IDEA_TURNO`,
  *carry-over* amb tope de 3 tirades i victòria a la meta o per posició en exhaurir torns. B-1
  corregit amb `tancarIObrir()` en una sola transacció. La revisió QA va trobar i tancar una carrera
  entre el timeout de dau i un `ROLL_DICE` en vol: generació per fase de daus, revalidació abans del
  `commit` i abans de mutar el `Map`, i `ERROR` determinista únic si falla l'obertura del torn següent.
  Cap DDL ni migració nova.
- [x] **Fase 5 executada i compilada amb build**: selector de joc a Home, store Pinia
  `stores/ideaParty.js`, socket i sessió `howmuch:idea-party-session` independents, rutes
  `/idea-party/lobby|board|results`, guard del router per prefix i vistes de lobby, taulell/pregunta
  i resultats. Les respostes viatgen com a cadena decimal; cap `Number()` sobre BIGINT. No s'han
  afegit dependències ni s'han tocat `stores/game.js`, `modes.js`, `game-service`, clients nadius ni
  infraestructura.
- [x] **Correccions QA de Fase 5 aplicades amb aprovació explícita (26/11)**: B1 (`potTirar` ja no
  depèn de `tirant`, sinó de l'optimista `enviantDau`), B2 (`rutaActual` prioritza la fase de daus i
  el taulell mostra el resum del torn mentre `resultatsTorn` segueix viu), M1 (`PLAYER_MOVED` llegeix
  `posicio_to`), M2 (`modalitatActual` desa la modalitat de `QUESTION_STARTED`), M3 (`unirseSala()`
  expira als 10 s i `fallar()` tanca el socket), B3 i B4 (`jaHaRespost` optimista i l'enviament
  bloquejat abans del `send`). Només `frontend/src/stores/ideaParty.js` i
  `frontend/src/views/idea-party/IdeaPartyBoardView.vue`; cap canvi al protocol ni al servei.
- [x] **Correcció de muntatge del taulell (26/11)**: s'ha eliminat el segon bloc `<script>` que
  feia servir `computed` i `uiPhase` fora de `<script setup>` i impedia renderitzar la vista
  (`ReferenceError`, només es veia el fons). `phaseLabel` ara és un `computed` dins de setup, s'han
  tret els `.value` del template i el taulell usa CSS Grid amb `aspect-ratio` per columnes/files:
  caselles quadrades i espai uniforme, amb el resum de resultats visible fins a la tirada.
- [x] **A1 (sense CORS ni proxy, REST no connecta) resolt al codi a Fase 6.** Fase 5 està compilada i
  revisada, i els prefixos `/idea-party/api` i `/idea-party/ws` s'han provat al proxy de Vite, però
  **no hi ha verificació funcional** en una partida completa ni en dues pantalles.
- [x] **Esquema aplicat al MySQL local**: `database/init.sql` conté set taules `IDEA_*` i existeixen
  `database/migrations/2026-11-25_idea_party_fase2.sql` i `2026-11-25_idea_party_fase3.sql`,
  idempotents, sense `CHECK` i sense FK al catàleg. Ambdues s'han aplicat a `xampp_container2` amb
  còpia prèvia a `/tmp/opencode/howmuch-pre-idea-fase{2,3}.sql`; `information_schema` confirma 7 taules
  InnoDB, FK interns, columnes `BIGINT` i taules noves buides. **Cap volum desplegat les té.**
- [x] **D-13 aplicada originalment** amb usuari SQL dedicat `idea_catalog` i `SELECT` per columna sobre
  `PREGUNTA`/`CATEGORIA`; comprovat que falla en llegir `imagen_url` o fer `UPDATE`. **26/11, per decisió
  explícita de l'operador, Compose passa a usar `DB_USER`/`DB_PASSWORD` de game-service** per al
  catàleg (`CATALOG_DB_*` només queda per a un futur usuari dedicat); l'adaptador segueix sent readonly.
- [x] CI ampliat al job `build` amb caché, `node --check` i `npm --prefix idea-party-service test`.
  El job `integration`, `deploy.yml` i `health-check.sh` romanen intactes.
- [x] Decisions tancades per escrit: D-02 (desempat `BigInt`), D-03 (opció B), D-07 (20/10, rangs
  2..100 i 1..100), D-10 (8 símbols i `utf8mb4_bin`, màxim 8 jugadors), D-11 (gràcia 60 s i traspàs),
  D-13 (usuari `SELECT` dedicat; override 26/11: credencials `DB_*` compartides) i D-14 (no tocar
  `db-compat.sh`; **reoberta 26/11 com a D-20**, que sí que ho toca).
- [x] Decisions tancades a Fase 4: D-04 (6 cares al servidor), D-05 (*clamp*), D-06 (torn complet i
  victòria), D-09 (una pregunta, últim efecte preval) i D-12 (*carry-over* amb tope 3).
- [x] D-01, D-08 i D-15 tancades per aprovació explícita abans de Fase 5: sense canvi de mode al
  lobby, rutes i store propis, Unity fora i Electron sense canvis.
- [!] Fase 6 (Compose, proxy Nginx/Vite, registre al gestor i health-check), aplicar les migracions a
  un volum desplegat i qualsevol canvi a Unity/Electron requereixen una aprovació nova i explícita.
- [x] **Fase 7 iniciada amb aprovació explícita del pla de verificació E2E (26/11)**: s'ha
  construït i arrencat `idea-party-service` amb Compose, s'han comprovat `/health`,
  `/idea-party/api/health`, `/idea-party/api/health/db` i `/catalog/categories` a través del proxy de
  Vite, i s'ha afegit `idea-party-service/tests/e2e-partida.test.js` (gate `IDEA_E2E=1`, sense
  dependències noves). Aquesta prova fa una partida sencera amb dos clients WS contra MySQL real:
  rejoin amb token, `GAME_STARTED`, `QUESTION_STARTED` sense solució, resposta BIGINT > 2^53,
  `QUESTION_RESULTS`, tirades/dau/moviment, pausa `NEXT_QUESTION_IN` i `GAME_FINISH`, i comprova
  que cap difusió pública conté token. Cap canvi al protocol ni a l'esquema.
- [x] **Independència operativa verificada (26/11)**: amb autorització explícita s'ha aturat
  `game-service`; `/api/health` va passar a 502 mentre `/idea-party/api/health` i l'E2E complet
  van seguir funcionant (120/120). S'ha reiniciat `game-service`, ha tornat a `healthy` i les
  suite de dades (16/16) i E2E (120/120) segueixen passant. La verificació en dues pantalles no
  s'ha pogut fer perquè l'entorn no té controlador de navegador (només Firefox sense
  geckodriver/Playwright).

## COMPLETADO

- [x] Lectures de `AGENTS.md`, `docs/README.md`, `docs/00-auditoria-i-pla.md` i documentació
  específica abans de qualsevol canvi; verificació del codi real davant de la documentació.
- [x] Cinc anàlisis de solo lectura previ a la aprovació (arquitectura, backend, base de dades,
  frontend i DevOps), amb evidències, rutes, decisions bloquejants i riscos. Quatre informes de Fase 2
  (arquitectura, backend, base de dades i QA) prèvies a la escriptura.
- [x] Fase 0: proposta principal, document de progrés i vuit documents existents actualitzats de
  manera additiva.
- [x] Fase 1: `idea-party-service/` amb `package.json`, ignores, Dockerfiles, `src/server.js`,
  `routes.js`, `websockets.js`, `register.js`, `config/database.js`, `utils/{pool,app-error,http-error}.js`
  i tests de salut/registre.
- [x] Salut dual: `/health` barat i `/idea-party/api/health` + `/idea-party/api/health/db`. A Fase 2
  aquest darrer manté `SELECT 1` i afegeix comprovació de les quatre taules `IDEA_*`, amb
  `consultaDb` injectable i error 503 segur.
- [x] Fase 2: capes `routes → controllers → services → repositories → utils/pool.js`, DTOs zod
  `.strict()`, `utils/codi.js`, `utils/simbols.js`, `services/gestor-sales.js` i 7 fitxers de test nous.
- [x] REST propi: `POST /idea-party/api/rooms` (transacció atòmica amb partida, taulell, caselles i
  host) i `GET /idea-party/api/rooms/:codi` (públic sense token). No s'implementen `PUT` ni `/catalog`.
- [x] WS propi: `JOIN_ROOM` per nom o per `id_participant` + token, `ready` sense auto-inici,
  `START_GAME` només de l'host, `joined` privat amb token, `ROOM_STATE`/`GAME_STARTED` públics i
  `ERROR` amb codis propis. Logs limitats a `type`, `codi_partida` i `id_participant`.
- [x] D-11: gràcia de 60 s per a sala buida i host desconnectat, traspàs al primer jugador connectat,
  cancel·lació de timers en reconnectar i al shutdown, i socket obsolet que no esborra la sessió nova.
  Revisió QA: `validarTraspas` dins de la transacció i revalidació abans de mutar el `Map`, amb
  rearmat de la gràcia si el successor es desconnecta o l'host reconecta; 3 tests nous.
- [x] Seguretat del token: generat al servidor amb `randomUUID`, mai acceptat del client, absent de
  GET/broadcasts/logs i comparat amb `crypto.timingSafeEqual`.
- [x] Smoke manual d'arrencada real amb BD forçada a fallar i registre desactivat: `/health` i
  `/idea-party/api/health` responen 200, `/health/db` i `POST /rooms` fallen de manera segura (503/400),
  `/ws` roman reservat (400) i `/idea-party/ws` accepta l'handshake (101).
- [x] Documentació actualitzada amb resultats reals de Fase 2: `IDEA_PARTY.md`, aquest fitxer,
  `00-auditoria-i-pla.md` i `04-acces-a-dades.md`. No s'han fet commits.
- [x] Fase 3: `src/utils/bigint.js` (cadenes decimals canòniques, rang BIGINT, cap `Number()`),
  `src/utils/classificacio.js`, `src/services/torn.service.js`, `src/repositories/torn.repository.js`
  i adaptador readonly `src/catalog/**` amb DTO/controlador/rutes propis.
- [x] WS de Fase 3: `SUBMIT_ANSWER` i `END_TURN` només host, `QUESTION_STARTED`, `ANSWER_RECEIVED`,
  `QUESTION_RESULTS` i camps additivos en `joined`/`ROOM_STATE`; `resposta_correcta` només en tancar.
  En aquell moment `ROLL_DICE`, `NEW_GAME` i `SET_MODE` continuaven sense suport; `ROLL_DICE` s'ha
  activat a Fase 4, mentre `NEW_GAME` i `SET_MODE` segueixen rebutjats.
- [x] D-02 i D-03: ordenació `(distancia ASC, id_jugador ASC)` amb `BigInt`, empatats en el tall de
  tercera amb dret a tirada, `top3[]` ≤ 3 i `tirades[]` com a llista autoritativa; encert exacte +1.
- [x] Tancament de pregunta idempotent per host, última resposta connectada i timeout, amb transició
  a BD sota `FOR UPDATE` i rollback sense difusió si falla. Primer torn obert dins de la transacció
  d'inici; `NO_QUESTIONS` abans de mutar l'estat.
- [x] Timers de pregunta amb pausa/represa en sala buida/reconnexió i cancel·lació en tancar, esborrar
  sala i shutdown. En Fase 3 encara no hi havia dau, moviment ni efecte; `GAME_FINISH` s'ha afegit
  a Fase 4, quan acaba la fase de daus.
- [x] `/idea-party/api/catalog/categories` i `/catalog/preguntes?categoria=&limit=&offset=` amb zod
  `.strict()`, columnes explícites i sense `resposta_correcta`. `/health/db` comprova les set taules.
- [x] Migracions de Fase 2 i 3 aplicades al contenidor local amb backup previ i verificació
  `information_schema`; `db-compat.sh` sense canvis. `docs/IDEA_PARTY.md`, aquest fitxer,
  `00-auditoria-i-pla.md`, `04-acces-a-dades.md` i `03-arquitectura-i-protocol.md` actualitzats.
- [x] Fase 4: `src/utils/{dau,moviment,efectes}.js`, `src/data/efectes.json`,
  `src/repositories/tirada.repository.js`, `src/services/{dau,moviment,victoria}.service.js` i
  adaptacions a `gestor-sales.js`, `torn.service.js`, `websockets.js`, `dtos/sala.dto.js` i `server.js`.
  `RollDiceDTO` rebutja `valor`, `posicio`, `punts`, `mode`, `token` i `id_jugador`; els snapshots són
  additivos i no filtren token ni solució.
- [x] B-1 resolt abans de Fase 4: `TornService.tancarIObrir()` fa tancar la pregunta i obrir el torn
  següent en una única transacció. Prova de rollback amb `insertTorn` forçat a fallar: el torn 1
  roman obert i no apareix el torn 2. El flag `ultim_torn` viatja des de la capa WS perquè la rama
  `jaTancat` no torna a deduir un número de torn inexistent.
- [x] Correccions post-QA de Fase 4 provades amb 6 tests nous: `DauService.ambTransaccio()` rep
  `abansCommit`, `gestor-sales.js` té `generacioDau`/`tiradaVigent()`/`marcarErrorDaus()`,
  `registrarTirada()` rebutja generacions caducades, `finalitzarFaseDaus()` difon un sol `ERROR` i no
  rearma timers, i `reprendreDau()` cobreix temps restant zero. El flux WS real ja passa per
  `tancarIObrir()` dins d'una sola transacció.
- [x] Fase 5: `frontend/src/stores/ideaParty.js` gestiona REST, WS, sessió amb token, estat públic,
  esdeveniments i `rutaActual` propis; `config.js` afegeix `IDEA_PARTY_API_BASE` i
  `IDEA_PARTY_WS_URL` amb `VITE_IDEA_PARTY_*` i prefixos relatius per defecte; `router/index.js` tria
  el store pel prefix `/idea-party/`; `HomeView.vue` deriva crear/unir al servei propi; les tres
  vistes mostren lobby, pregunta/taulell/dau i resultats. `stores/game.js` i `modes.js` romanen
  intactes.
- [x] Fase 6: `idea-party-service` definit a Compose (base + override de desenvolupament), prefixos
  `/idea-party/api/` i `/idea-party/ws` publicats a Nginx, allowlist `idea-party` al gestor,
  `CATALOG_DB_*` documentat a `.env_example`, health-check ampliat, build seqüencial al deploy i
  smoke REST del servei nou al CI. El contenedor manual anterior s'ha retirat i el servei el gestiona
  Compose. Cap canvi a `db-compat.sh`, migracions desplegades, Unity ni Electron.

## EN PROGRESO

- [x] Congelació de decisions: D-01, D-02, D-03, D-04, D-05, D-06, D-07, D-08, D-09, D-10, D-11,
  D-12, D-13, D-14 (reoberta com a D-20), D-15 i D-20 estan tancades per escrit.
- [x] Correccions QA de Fase 5 (B1/B2, M1/M2/M3, B3/B4) aprovades, implementades i compilades; A1
  queda resolt al codi per Fase 6 i la verificació en partida real segueix pendent.
- [x] Revisió de coherència documental inclosa a Fase 6: `docs/README.md`,
  `docs/07-codigo-y-tecnologias.md`, `docs/06-desplegament-i-operacions.md`, `docs/05-product-backlog.md`,
  `docs/IDEA_PARTY.md` i aquest fitxer reflecten Fases 0–6. `docs/03-arquitectura-i-protocol.md`
  conserva una nota històrica de Fase 5 i queda com a deute documental menor fora de l'abast aprovat.
- [~] **Fase 7 (verificació)**: E2E automatitzat executat amb èxit (123/123 amb el gate actiu),
  inclòs amb `game-service` aturat; després s'ha reiniciat el servei clàssic i tornen a passar les
  proves. S'han aplicat els ajustos de UI, registre i termini aprovats el 26/11 (D-17). Encara no hi
  ha partida en dues pantalles del navegador ni regressió clàssica neta. `NEW_GAME`/`GAME_RESET`
  segueixen sense implementar.
- [x] **D-17 (aprovada 26/11)**: el termini de 60 s s'arma en mostrar `QUESTION_STARTED`; si el
  timer en memòria es perd amb la sala buida, es tanca en reprendre o en rebutjar una resposta
  tardana amb `TURN_NOT_OPEN`. Qui no respon segueix a `distancies[]` amb `haRespost: false` i no
  rep tirada nova; el *carry-over* de D-12 es manté. El client pixela el rango, centra l'enunciat,
  mostra el slider contra el fons fosc, retira la barra de respostes i situa el registre a l'esquerra
  en pantalles amples sense buidar-lo a cada pregunta.
- [x] **Refinament de UI aprovat 26/11**: s'ha retirat l'indicador superior «Pregunta/Taulell»
  (`.phase-indicator` i el seu `phaseLabel`; el `TimerBar` de la targeta de pregunta es manté), el
  registre conserva les **10** últimes entrades (`MAX_ESDEVENIMENTS`) i ja no té `overflow-y`/scrollbar,
  i s'ha corregit el bloqueig en canviar de pregunta: `QUESTION_STARTED` aclareix `answered` al store
  i la vista sincronitza el seu flag local amb `jaHaRespost` en rebre el `ROOM_STATE` següent. Només
  Vue; cap canvi al servidor, al protocol ni a la BD.
- [x] **Segon refinament de UI aprovat 26/11**: `preguntaTimer` i `NEXT_QUESTION_IN` fan servir
  `rebutLocal: performance.now()` com `TimerBar`; abans `Date.now()` feia que la resta de temps
  quedés a 0 i la barra no avancés. El registre desa l'`idJugador` de dau, moviment, resposta, efecte
  i victòria i mostra el nom amb el color del jugador. La capçalera del taulell mostra tots els
  jugadors (fitxa, nom, `TU`/`HOST`, casella, dau i tirades), `.turn-counter` centra el text i la
  vista final copia el podi del mode clàssic adaptat a caselles. El límit del registre és 10 entrades
  a petició del client. Només Vue; cap canvi al servidor, al protocol ni a la BD.
- [x] **D-18 (variant A aprovada 26/11)**: les tres vistes IDEA PARTY (lobby, taulell i resultats)
  criden `ideaParty.sortirSala()`, que tanca el socket amb els handlers anul·lats, esborra la sessió,
  neteja els toasts i mostra «Has sortit de la partida.». El taulell afegeix un botó «Surt» a la
  capçalera al costat de la tira de jugadors. S'han afegit toasts de creació/entrada/recuperació a
  `HomeView` i, al store, de resposta correcta, dau propi, final, error WS, error d'enviament i
  resposta invàlida, amb `id` estable per no duplicar. El catch de `HomeView` respecta
  `err.notified`. Només Vue; cap canvi al servidor, al protocol ni a la BD. La **variant B**
  (`DELETE /participants/:id` amb token i neteja al `Map`) queda apuntada per a una aprovació
  posterior.
- [~] **D-19 (aprovada; implementada al working tree; regressió coneguda pendent — revisió 26/11)**: el selector de `HomeView` es diu **«Joc»** i només
  es mostra en crear (`mostrarCrear`); en unir-se no hi ha selector i `src/utils/detectarJoc.js`
  consulta en paral·lel `GET /api/rooms/:codi` i `GET /idea-party/api/rooms/:codi`, normalitza el
  codi i retorna `classic` o `idea-party`, amb errors propis per codi invàlid, sala inexistent i
  col·lisió. Per evitar noves col·lisions, `game-service` i `idea-party-service` reserven el codi amb
  `GET_LOCK(CONCAT(DATABASE(), ':codi:', ?), 2)` a la connexió de la transacció, llegeixen l'altra
  taula amb aquesta mateixa connexió (`IDEA_PARTIDA` des del joc clàssic, `PARTIDA` des d'IDEA PARTY)
  i alliberen amb `RELEASE_LOCK` al `finally`, fins i tot en rollback. Els candidats que xoquen es
  descarten i el límit és 20; la `UNIQUE` de cada taula és l'últim recurs. El codi clàssic s'ha
  extret a `game-service/src/utils/codi.js` i el codi definitiu sincronitza la clau del `Map`.
  8 proves noves de detecció i proves de reserva addicionals; cap DDL, migració, canvi de
  `db-compat.sh` ni canvi de protocol REST/WS. **Regressió pendent detectada en la revisió posterior
  (vegeu `## PENDIENTE`): la sincronització de la clau del `Map` pot deixar una sala creada en BD sense
  clau disponible a memòria. No s'ha corregit i no es dona per verificada.**

## PENDIENTE

### Pendiente tras revisión 26/11 (registrado, no corregido)

S'han registrat els trobades de les quatre revisions independents (QA global, servei, client Vue i
BD). **Cap d'ells s'ha corregut en aquesta tanda**: es deixen apuntats per a una aprovació posterior.
Els elements amb `[!]` a `## PROBLEMAS` són els mateixos, no s'han duplicat com a corregits.

**Alta**

1. `[!]` **`Map` sense clau final (D-19)** — `game-service/src/routes.js:87-99`: si el codi definitiu
   d'una sala coincideix amb el codi provisional d'una altra, no es fa `rooms.set()` i la sala queda a
   BD amb HTTP 201 però injugable (`GET`/JOIN 404). **Reproduït amb `node -e`**. Cal no registrar fins
   a tenir el codi definitiu o resoldre la col·lisió de claus.
2. `[!]` **Crash del procés per frame WS invàlid** — `idea-party-service/src/websockets.js:732-801`
   no té `ws.on("error")`; `0xC1 0x00` produeix `uncaughtException`. **Reproduït**. Afegir listener
   que no registri payloads.
3. `[!]` **Fuga de missatges interns de MySQL** — `idea-party-service/src/websockets.js:297-306`
   difon `error.message` a `ERROR`/`error_daus`, saltant l'enmascarament de `:782-788`. **Reproduït**.
4. `[!]` **Codi en minúscules: REST sí, WS no** — `idea-party-service/src/dtos/sala.dto.js:12-14`
   accepta `a7k2`, la BD és `utf8mb4_unicode_ci` (`init.sql:161,177`) i `websockets.js:405-423`
   cerca al `Map` sense normalitzar → `ROOM_NOT_FOUND`. Canonicalitzar a la frontera.
5. `[!]` **La ruta admin saltan el lock D-19** — `game-service/src/controllers/partida.controller.js:38-56`
   → `partida.service.js:64-90` accepta codi explícit sense `GET_LOCK` ni lectura de
   `IDEA_PARTIDA`; poden existir codis duplicats i el client dona `JOC_AMBIGU`.

**Mitjana**

6. `[!]` **BIGINT perdut al slider** — `IdeaPartyBoardView.vue:223-224,236-238,429-437` fa
   `Number()` sobre `minimo`/`maximo`/`valor` i envia `String(resposta.value)` ja arrodonit. El
   servidor i el store sí que fan servir cadenes. Cal validar amb `BigInt` i camp textual per a
   rangs > `2^53`.
7. `[!]` **Timer amb rellotge local** — el servidor envia `ara_servidor_ms`
   (`websockets.js:153-164`), però `ideaParty.js:401-418` no el conserva i
   `IdeaPartyBoardView.vue:137` fa servir `Date.now()`. Desincronització del client → barra a 0 o
   massa llarga.
8. `[!]` **Rejoin incomplet** — `ideaParty.js:372-385` descarta `ultims_resultats` i cerca
   `modalitat` en una projecció pública que no la conté. Es perd el resum del torn i el badge de
   modalitat en reconnectar.
9. `[!]` **Sense reconnexió automàtica** — `ideaParty.js:576-579` només posa `connectat=false`; amb
   `dinsSala=true` no reintenta ni avisa. El taulell es congela fins a tornar a Home.
10. `[!]` **`respostaEnviada` bloquejat** — `ideaParty.js:562` allibera el flag només per
    `INVALID_ANSWER`; un `TURN_LIMIT` o un altre `ERROR` deixa el botó deshabilitat.
11. `[!]` **No s'exposa `END_TURN` al client** — el servidor el té a
    `idea-party-service/src/dtos/sala.dto.js:44-46,58-60,81` i `websockets.js:769-770`, però el
    store (`ideaParty.js:611-650`) i la vista no ofereixen botó; l'host ha d'esperar el timeout.
12. `[!]` **Caselles especials inalcanzables** — `sala.repository.js:142-155` crea totes les
    caselles com a `inici|normal|final` amb `codi_efecte=NULL`; els efectes només apareixen en tests
    amb injecció manual. A més, el taulell Vue (`IdeaPartyBoardView.vue:32-50,517-545`) no pinta
    `tipus`.
13. `[!]` **`RELEASE_LOCK` fallit retingut al pool** — `sala.service.js:89-103` i
    `partida.service.js:153-169` ignoren l'error i retornen la connexió igualment; futurs intents
    poden esgotar 20 candidats amb un 503 espuri.
14. **[~] Migracions IDEA fora de `db-compat.sh` — resolt al codi per D-20, no verificat en
    desplegament** — `scripts/db-compat.sh` ja aplica set migracions, amb Fase 2 abans de Fase 3 i
    `|| exit 1`. Falta executar el workflow remot sobre un volum desplegat per donar-lo per tancat.
15. **[~] `/health/db` només comprova existència — mitigat per D-20** — `idea-party-service/src/routes.js:34-55`
    segueix validant només noms de taula, però `scripts/db-compat-check.sql` verifica la forma abans
    del build: 7 taules, 5 BIGINT, `rejoin_token` NOT NULL amb índex únic i 7 FK internes. Un esquema
    derivat ja no passaria el gate de desplegament, tot i que `/health/db` en si no canvia.
16. **Qualsevol `ER_DUP_ENTRY` es reintenta com a codi** — `sala.service.js:135-146`: un duplicat de
    `rejoin_token` o de nom acaba en 503 després de 20 reintents inútils.

**Baixa / deuda**

17. Socket obsolet després de rejoin pot seguir enviant ordres (`gestor-sales.js:116-131`).
18. `game-service/src/repositories/partida.repository.js:166` resta BIGINT amb possible desbordament.
19. `detectarJoc.js:13-24` informa errors de xarxa com a «sala no trobada» i no ofereix selector
    manual al cas ambigu.
20. Animació de dau global i `setTimeout` sense netejar (`IdeaPartyBoardView.vue:215-219,353-356`).
21. `IdeaPartyResultsView.vue:30-39` fa navegació redundant en sortir des de resultats.
22. `game-service/src/utils/codi.js:6-11` fa servir `Math.random()` en lloc de `crypto.randomInt`.
23. `NEW_GAME`/`SET_MODE` segueixen sense implementar-se.
24. `frontend/tests/detectar-joc.test.js` no entra al gate de `ci.yml`.
25. Documents amb SHAs, recomptes i D-15 desactualitzats després de `a4da613` (aquesta tanda ja ho
    corregeix).

- [x] **D-20 (opció A, 26/11): migracions IDEA automàtiques** — `db-compat.sh` aplica set migracions
  i `scripts/db-compat-check.sql` valida la forma abans del build. Verificat amb `sh -n`, contra el
  MySQL local en lectura (check en verd) i amb un `docker` fals (ordre 1..7 + check i fail-fast).
- [ ] **Verificar D-20 en un desplegament real** — cap volum desplegat ni el workflow remot s'han
  executat aquí; la migració de dades `2026-11-24_rangos_preguntas_descentradas.sql` segueix sent
  manual i requereix una finestra sense partides actives.
- [ ] **Verificació funcional en dues pantalles** — l'E2E automatitzat ja cobreix el cicle WS amb
  MySQL real, però falta repetir la partida al navegador (dau, modalitat, resultats al taulell,
  doble clic i reconnexió F5) i al desplegament. `NEW_GAME` i `GAME_RESET` segueixen sense
  implementar.
- [x] **Independència operativa** — amb autorització explícita s'ha aturat només `game-service`
  (`docker compose stop game-service`): `/api/health` va donar 502 i l'E2E d'IDEA PARTY va passar
  120/120 contra MySQL real. Després s'ha restaurat amb `docker compose start game-service`
  (`healthy`, `/api/health` 200) i s'han repetit 16/16 dades i 120/120 E2E.
- [x] **Fase 6** — Compose, Nginx/Vite, allowlist, health-check, CI complet i deploy seqüencial
  aplicats al repositori. D-14 restava tancada fins que D-20 ha autoritzat a tocar `db-compat.sh`.
- [~] **Fase 7** — partides completes, sincronització, efectes i victòria verificats per E2E;
  independència amb `game-service` aturat verificada; falta la partida en dues pantalles i una
  regressió clàssica neta amb gestor autenticat.
- [ ] No donar per verificat el CI remot, el desplegament, la producció, Unity Play ni Electron si no
  s'han executat realment. Docker Compose i el proxy s'han validat localment dins d'aquesta fase.

## PROBLEMAS

- [!] **Persistència verificada només al contenidor local**: les set taules existeixen a MySQL local i
  `/health/db` les detecta; cap volum desplegat les té. Sense migrar, `/health/db` respon 503 i
  REST/WS fallen en aquell entorn.
- [~] **Fals verd de volums antics — mitigat per D-20, pendent de verificar en producció**:
  `init.sql` només s'executa en volum nou; `db-compat.sh` ja conté les migracions de Fase 2 i 3 i
  un check de forma. Si una taula existeix amb esquema derivat, el check aborta el desplegament;
  no el repara.
- [!] **Estat volàtil**: el `Map` de sales no sobreviu a un reinici de procés encara que les files
  `IDEA_*` persisteixin; D-11 ho assumeix.
- [!] **Finestra post-commit del traspàs**: la validació dins de la transacció evita traspassar a un
  successor desconnectat, però si l'estat canvia entre el `commit` i la revalidació la BD pot tenir
  temporalment un rol diferent del `Map`; la gràcia rearma i ho corregeix. `FOR UPDATE` no cobreix
  aquesta finestra en memòria; caldria una prova de carrera amb MySQL real.
- [!] **Capacitat comprovada després del commit**: `unirJugador` inserta a BD abans de `registrar()`
  al `Map`; si les dues vistes divergeixen per manipulació externa, pot quedar una fila
  `IDEA_JUGADOR` òrfana i un `SERVER_ERROR`. No reproduïble en el flux normal (QA, risc baix).
- [~] **Doble sessió/socket**: `router.beforeEach` ja tria el store pel prefix `/idea-party/` i la
  ruta actual del client propi no queda atrapada a resultats (B2 resolt). La gràcia del socket i
  `unirseSala()` ara tenen termini, però la convivència dels dos stores només està verificada per
  inspecció i build, no en dues pantalles.
- [~] **Precisió `BIGINT` al client**: el servei i el client Vue comparen amb `BigInt` i envien
  cadenes decimals, sense `Number()`. Unity queda fora per D-15 i `SliderInt` segueix limitat a
  `int`; cap canvi a clients nadius en aquesta tanda.
- [x] **Catàleg configurat i verificat en local (26/11)**: `/idea-party/api/catalog/categories` i
  `/catalog/preguntes` responen 200 i un `START_GAME` real difon `GAME_STARTED`. Compose usa
  `DB_USER`/`DB_PASSWORD` per decisió explícita de l'operador; amb `CATALOG_DB_*` incomplets el servei
  falla segur amb `CATALOG_UNAVAILABLE`/500 genèric. Cap secret copiat a codi, docs, logs ni xat.
- [!] **Tancament en memòria**: la guàrdia `tancantPregunta`, el Map i els timers són volàtils; un
  reinici de procés perd les sales i les preguntes pendents encara que les files `IDEA_*` persisteixin.
- [x] **Col·lisió de prefixos**: Fase 6 exposa `/idea-party/api/` i `/idea-party/ws` a Nginx i els
  manté a Vite sense tocar `/api`, `/ws` ni `/manager`. Validat amb `nginx -t` i al proxy de Vite;
  la imatge de producció s'ha de reconstruir al deploy.
- [~] **Registre protegit**: `idea-party` ja és a l'allowlist i el heartbeat envia
  `SERVICE_MANAGER_PASSWORD`. En producció cal `MANAGER_PASSWORD` real i verificar
  `/manager/services/idea-party` després del desplegament; el servei arrenca igualment si falla.
- [!] **Deute preexistent fora d'abast**: manca de `CHECK`, Unity sense Play, Electron sense
  instal·lador validat i incoherència US-18…US-21 al backlog. S'ha de registrar, no corregir aquí.
- [!] **Lockfile ignorat**: `idea-party-service/.gitignore` ignora `package-lock.json`; la versió de
  `zod` queda fixada només al `package.json`, segons la convenció del repo.
- [x] **Carrera timeout/`ROLL_DICE` tancada**: la generació de fase de dau invalida la tirada si el
  timeout o un nou torn ha canviat abans del `commit` o abans de mutar el `Map`; la transacció fa
  rollback i no es difon `DICE_ROLLED`, `PLAYER_MOVED` ni `EFFECT_APPLIED`. Test WS de regresió amb
  `bloquejarPartida` retardat i `tempsDauMs: 80`.
- [x] **Fallada en obrir el torn següent**: `finalitzarFaseDaus()` marca estat terminal amb
  `error_daus`, difon un sol `ERROR` i no rearma timers; `tancarIObrir()` fa rollback del tancament i
  de l'obertura en la mateixa transacció. Provat amb `insertTorn` forçat a fallar i verificació del
  `Map` i dels broadcasts.
- [!] **Concurrència Fase 4 només validada amb dobles**: l'atomicitat, la generació i el rollback s'han
  provat amb repositori en memòria i `randomInt` injectable, **no amb `FOR UPDATE` real de MySQL**.
  Cal una passada amb MySQL abans de donar la concurrència per verificada. Tampoc s'ha provat en una
  partida completa multijugador.
- [!] **Traspàs de host durant la fase de daus**: la gràcia de 60 s i el torn de dau conviuen, però
  no hi ha prova end-to-end del traspàs mentre hi ha tirades pendents.
- [x] **D-16 documentada i aprovada 27/11**: decisió formal a `IDEA_PARTY.md` §10 i contracte
  `NEXT_QUESTION_IN` a §6. Pausa de 5 s després de les tirades, tancament automàtic de la pregunta i
  `haRespost: false` per a qui no respon. S'ha afegit el guard `desdePausa` a
  `finalitzarFaseDaus()` per evitar que el venciment del timer tornés a programar la pausa en bucle.
  Cobert per `tests/timers-pausa.test.js` (relotge fals i WS amb 20/200 ms) i per l'aserció de no
  resposta a `tests/classificacio.test.js`.
- [!] **Gestor en fail-closed a l'entorn local**: en recrear `service_manager` amb Compose, 9 dels
  43 tests d'integració clàssica fallen amb 503 perquè no hi ha `MANAGER_PASSWORD` configurat per a
  aquestes proves. No és una regressió de codi; cal un entorn de gestor amb autenticació coneguda
  per repetir la bateria. El desè fall és el known issue preexistent `unitat = NULL` a la categoria
  8.
- [!] **Flag optimista de resposta en errors BIGINT**: revisió QA va detectar que
  `stores/ideaParty.js` només allibera `respostaEnviada` per `INVALID_ANSWER`; un `TURN_LIMIT`
  podria deixar el botó bloquejat fins a recarregar. No s'ha tocat perquè queda fora de l'abast
  aprovat d'aquesta tanda.
- [!] **Regressió D-19 no corregida (revisió 26/11)**: `game-service/src/routes.js:87-99` pot deixar
  una sala creada a BD sense clau al `Map`; reproduït amb `node -e`. HTTP 201 però `GET`/JOIN 404.
- [!] **Servei IDEA PARTY abatible per un frame WS invàlid (revisió 26/11)**: falta
  `ws.on("error")` a `idea-party-service/src/websockets.js:732-801`; reproduït amb `0xC1 0x00`.
- [!] **Filtratge d'errors SQL a tots els jugadors (revisió 26/11)**: `websockets.js:297-306` difon
  `error.message` en `ERROR` i `error_daus`.
- [!] **Codi en minúscules incoherent REST/WS (revisió 26/11)**: DTO `sala.dto.js:12-14` accepta
  minúscules i el `Map` de `websockets.js:405-423` no les canonicalitza.
- [!] **Reserva de codi D-19 saltada per la ruta admin (revisió 26/11)**:
  `partida.controller.js:38-56` → `partida.service.js:64-90` no fa `GET_LOCK` amb codi explícit.
- [!] **BIGINT, timer, rejoin i `END_TURN` al client (revisió 26/11)**: detall complet a la secció
  `Pendiente tras revisión 26/11`; cap d'aquests punts s'ha corregit.
- [!] **Caselles especials i `RELEASE_LOCK` (revisió 26/11)**: efectes inalcanzables en partides
  reals i lock retingut al pool si falla l'alliberament; vegeu la secció de pendents.
- [!] **Estat documental desactualitzat**: `a4da613` ja conté el workflow Electron, els iconos i els
  canvis d'Electron; D-15 deia «sense canvis». Els recomptes 123/123 i 33/43 també estaven desfasats
  enfront de 129/129 i 34/43. S'actualitza en aquesta tanda; la validació real d'Electron segueix
  pendent.

## ARCHIVOS MODIFICADOS

- [x] `.github/workflows/ci.yml` — caché, `node --check` i step de tests d'`idea-party-service`.
- [x] `database/init.sql` — set taules `IDEA_*` afegides després de `RESPUESTA`, sense tocar seeds.
- [x] `database/migrations/2026-11-25_idea_party_fase2.sql` i `2026-11-25_idea_party_fase3.sql` —
  noves, manuals i idempotents; aplicades al MySQL local.
- [x] `docs/IDEA_PARTY.md`, `docs/00-auditoria-i-pla.md`, `docs/04-acces-a-dades.md`,
  `docs/03-arquitectura-i-protocol.md` i aquest fitxer.
- [x] `idea-party-service/` — nou: `package.json`, ignores, Dockerfiles, `src/**` i `tests/**`, amb
  els mòduls de Fase 3 (`utils/bigint.js`, `utils/classificacio.js`, `services/torn.service.js`,
  `repositories/torn.repository.js` i `catalog/**`) i els de Fase 4 (`utils/{dau,moviment,efectes}.js`,
  `data/efectes.json`, `repositories/tirada.repository.js`,
  `services/{dau,moviment,victoria}.service.js` i tests nous).
- [x] Dependència afegida: `zod ^4.6.7` (resolt 4.6.7) dins de `idea-party-service/package.json`.
- [x] `frontend/src/config.js`, `frontend/src/router/index.js`, `frontend/src/views/HomeView.vue` i
  els nous `frontend/src/stores/ideaParty.js` i `frontend/src/views/idea-party/*.vue` — Fase 5.
- [x] Correccions QA de Fase 5 (26/11): `frontend/src/stores/ideaParty.js` (B1/B2, M1/M2/M3, B3/B4)
  i `frontend/src/views/idea-party/IdeaPartyBoardView.vue` (modalitat, resum del torn al taulell,
  questionari amagat en fase de daus); `docs/IDEA_PARTY.md` i aquest fitxer actualitzats.
  `frontend/src/router/index.js` no s'ha tocat: `rutaActual` ja resol B2 al store.
- [x] Fase 6: `docker-compose.yml`, `docker-compose.dev.yml`, `frontend/nginx.conf`,
  `service-manager/src/control/managed-services.js`, `.env_example`, `scripts/health-check.sh`,
  `.github/workflows/ci.yml` i `.github/workflows/deploy.yml`.
- [x] Fase 6 (docs): `docs/IDEA_PARTY.md`, aquest fitxer, `docs/06-desplegament-i-operacions.md`,
  `docs/README.md`, `docs/07-codigo-y-tecnologias.md` i `docs/05-product-backlog.md` (IP-15 `[~]`).
- [x] `idea-party-service/tests/e2e-partida.test.js` — nou, opcional (`IDEA_E2E=1`), sense
  dependències ni importacions de `game-service`; no modifica cap event ni payload.
- [x] `docs/IDEA_PARTY_PROGRESS.md` i `docs/IDEA_PARTY.md` — resultats de la verificació E2E i
  deute detectat (D-16, gestor local, flag optimista). Cap canvi a `docs/00`, `docs/03`, `docs/06`
  ni `docs/07` en aquesta tanda.
- [x] Ajustos D-17 (26/11): `frontend/src/views/idea-party/IdeaPartyBoardView.vue`,
  `frontend/src/stores/ideaParty.js`, `idea-party-service/src/services/torn.service.js`,
  `idea-party-service/src/services/gestor-sales.js`, `idea-party-service/src/websockets.js`,
  `idea-party-service/tests/torn.test.js`, `idea-party-service/tests/gracia.test.js`,
  `idea-party-service/tests/e2e-partida.test.js`, `docs/IDEA_PARTY.md`, aquest fitxer i
  `docs/05-product-backlog.md`. D-17 no toca esquema, migracions ni contracte de missatges.
- [ ] Cap fitxer de `game-service`, Unity, Electron, `db-compat.sh`, migracions ni `.env`.
  Tampoc `frontend/src/stores/game.js` ni `utils/modes.js`. `opencode.json` i els fitxers Unity del
  usuari romanen intactes.

## ÚLTIMAS PRUEBAS

- [x] `git status --short --branch` abans i després de Fase 3: `feature/idea-party` @ `d19134d`; tots
  els canvis continuen al working tree, res fou descartat ni sobreescrit.
- [x] `find idea-party-service/src idea-party-service/tests -type f -name '*.js' -print0 | xargs -0 -r -n 1 node --check` — OK.
- [x] `npm --prefix idea-party-service install --no-audit --no-fund` — `zod` afegit a Fase 2 (1 paquet;
  `node_modules` ignorat). Fase 3 no ha afegit dependències.
- [x] `npm --prefix idea-party-service test` — **119/119** (47 de Fases 1-2, 30 de Fase 3 i 42 de
  Fase 4: `dau`, `efectes`, `moviment`, `victoria`, `timers-dau`, `ws-moviment` i ampliacions de
  `torn`/`dtos`; 6 d'ells de regresió post-QA), 0 fallos. Abans de Fase 4 la mateixa comanda donava
  77/77; després de Fase 4, abans de les correccions QA, 113/113.
- [x] `npm --prefix game-service run test:dades` — **12/12**.
- [x] `npm --prefix service-manager test` — **10/10** (Docker fals).
- [x] `python3 -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))"` — YAML OK.
- [x] `git diff --check` sense sortida.
- [x] Verificació per inspecció de les dues migracions: DDL idèntic a `init.sql`, 0 ocurrències de
  `DROP`/`ALTER`/`TRUNCATE`/`RENAME`/`CHECK`/`CREATE USER`/`GRANT` a la de Fase 3, 0 FK a
  `PREGUNTA`/`CATEGORIA` i precondició de les 10 taules prèvies abans de crear res.
- [x] Còpia de seguretat lògica prèvia amb `mysqldump --single-transaction --skip-routines --triggers`:
  `/tmp/opencode/howmuch-pre-idea-fase2.sql` (123K) i `howmuch-pre-idea-fase3.sql` (127K). El primer
  intent amb `--routines` va fallar per l'error 1558 de `mysql.proc` (MariaDB 10.4.32); no s'ha executat
  `mysql_upgrade`.
- [x] Migracions de Fase 2 i 3 **aplicades a `xampp_container2`**: 7 taules `IDEA_*` InnoDB, FK només
  interns, 0 FK al catàleg, `resposta_correcta`/`minimo`/`maximo`/`valor_estimat`/`distancia` `BIGINT`
  i taules noves buides (comprovat amb `information_schema`).
- [x] Usuari `idea_catalog` amb `SELECT` per columna: 25 preguntes i 13 categories llegides;
  `imagen_url` i `UPDATE` rebutjats amb errors 1143/1142. Contrasenya només a
  `/tmp/opencode/idea-catalog.password` (`chmod 600`), mai mostrada ni versionada. **Aquest usuari ja
  no és el que fa servir Compose des del 26/11**; el fitxer temporal és el testimoni de la prova
  original, no una credencial activa.
- [x] Smoke manual amb BD forçada a fallar i `SERVICE_MANAGER_URL` buida: `/health` 200,
  `/idea-party/api/health` 200, `/idea-party/api/health/db` 503, `POST /idea-party/api/rooms` 400,
  `/ws` 400 i `/idea-party/ws` handshake 101. Sense escriptura a MySQL real.
- [x] Smoke HTTP/WS contra **MySQL real** amb `DB_*` i `CATALOG_DB_*`: `/health/db` 200 amb les set
  taules, `/catalog/categories` 200, `/catalog/preguntes` 200 sense `resposta_correcta` i handshake
  `/idea-party/ws` 101. Detectat i corregit que el query `categoria` no es mapava a `id_categoria` al
  controlador (tornava les 25 preguntes); ara `categoria=1` torna 3 preguntes de Geografia i
  `categoria=8` actua com a comodí. Test de regresió afegit; sense escriptura a les taules `IDEA_*`.
- [x] Verificació personal repetida després de les correccions post-QA de Fase 4: `node --check` de
  tot el servei, **119/119** tests d'`idea-party-service`, **12/12** de `game-service:test:dades`,
  **10/10** del gestor i `git diff --check` sense sortida. Cap canvi a `game-service` ni infra.
- [x] Fase 5: `docker exec -i vue_frontend node --input-type=module --check` sobre `config.js`,
  `stores/ideaParty.js` i `router/index.js` — OK. `docker exec vue_frontend vite build --outDir
  /tmp/vite-build-check --emptyOutDir` — 1120 mòduls transformats, build correcte, només
  l'advertència de *chunk* superior a 500 kB. El build es va fer dins del contenidor perquè
  `frontend/node_modules` és root i `npm install` local falla amb `EACCES`; no s'han canviat
  permisos.
- [x] Correccions QA de Fase 5 (26/11): `node --input-type=module --check < frontend/src/stores/
  ideaParty.js` — OK; `npm --prefix frontend run build` — build correcte amb 1133 mòduls transformats
  (només l'advertència de *chunk* > 500 kB); `npm install --no-audit --no-fund` a
  `idea-party-service/` perquè el seu `node_modules` no existia (paquets ignorats per Git);
  `npm --prefix idea-party-service test` — **119/119**, 0 fallos; `git diff --check` sense sortida.
  El build local de frontend ara funciona amb l'usuari actual; no s'han canviat permisos.
- [x] Regressió del joc tradicional amb `API_BASE_TEST=http://localhost:5173`, `WS_URL_TEST=
  ws://localhost:5173/ws` i `MANAGER_VIA_NGINX=http://localhost:5173/manager`: **42/43**. El proxy
  `:8080` reinicia la connexió en aquest entorn; amb `:5173` només falla
  `WS: exactament un impostor, pregunta i resultats censurats` perquè la categoria comodí 8 té
  10 preguntes de prova amb `unitat = NULL` a la BD local. No s'han esborrat ni modificat dades.
- [x] Fase 6 (26/11): `docker compose -f docker-compose.yml -f docker-compose.dev.yml config --quiet`
  i la configuració de producció — OK; `yaml.safe_load` dels dos workflows i dels dos Compose — OK;
  `node --check service-manager/src/control/managed-services.js` i `sh -n scripts/health-check.sh`
  — OK; `nginx -t` amb la configuració muntada i hosts temporals — OK; `npm --prefix idea-party-service
  test` — **119/119**; `npm --prefix service-manager test` — **10/10**; `npm --prefix frontend run
  build` — 1133 mòduls, sense errors; `git diff --check` — sense sortida. S'ha retirat el contenidor
  manual `idea-party-service` (autorització explícita), s'ha reconstruït `service_manager` i Compose
  ha creat el servei nou: `healthy`. Via proxy de Vite: `/idea-party/api/health` → `{"ok":true,
  "service":"idea-party-service","rooms":0}`, `/idea-party/api/health/db` → `{"ok":true}` (HTTP 200),
  `/idea-party/ws` → HTTP 101 amb `Origin` permès, `/manager/services` conté `idea-party` i `game`, i
  `/api/health` del joc clàssic segueix responent.
- [x] Catàleg (26/11): amb `CATALOG_DB_USER`/`CATALOG_DB_PASSWORD` apuntant a `DB_USER`/`DB_PASSWORD`
  i recreació del contenidor, `/idea-party/api/catalog/categories` i `/catalog/preguntes` → 200,
  `/health` i `/health/db` → 200, `/api/health` → 200 i un client WS real (`JOIN_ROOM` + `START_GAME`)
  → `GAME_STARTED`. Abans del canvi la connexió directa donava `ER_ACCESS_DENIED_ERROR` i el HTTP 500;
  cap credencial mostrada ni registrada.
- [x] **Fase 7, sessió del 26/11 (comandes reals)**: `docker compose up -d --build idea-party-service`
  — imatge construïda i contenidor `healthy` (el gestor es va recrear com a dependència);
  `curl` a `:5173/idea-party/api/health` i `/health/db` → 200, `/catalog/categories` → 200;
  handshake amb `Origin: http://localhost:5173` → 403 perquè Compose arrenca en producció
  (comportament conegut; els clients sense `Origin` connecten). `npm --prefix idea-party-service
  test` → 119/119 sense gate i **120/120 amb `IDEA_E2E=1`**; `node --check` del nou test → OK.
  `DADES_INTEGRATION=1 ... npm --prefix game-service run test:dades` → **16/16**.
  `API_BASE_TEST=http://localhost:5173 WS_URL_TEST=ws://localhost:5173/ws
  MANAGER_VIA_NGINX=http://localhost:5173/manager npm --prefix game-service test` → **33/43**:
  9 falles del gestor per `MANAGER_PASSWORD`/absent en fail-closed després de recrear
  `service_manager`, i 1 fall preexistent per `unitat = NULL` a la categoria 8. Cap dada ni
  esquema modificat per l'E2E llevat de les files normals d'una sala de prova a les taules
  `IDEA_*` locals. Build de Vue dins de `vue_frontend` → correcte, només avís de *chunk* > 500 kB.
- [x] **Independència, sessió del 26/11**: `docker compose stop game-service` → `/api/health` 502,
  `/idea-party/api/health` 200 i `IDEA_E2E=1 npm --prefix idea-party-service test` → **120/120**.
  `docker compose start game-service` → `healthy`, `/api/health` 200; repetició de dades
  (**16/16**) i E2E (**120/120**). El servei clàssic s'ha restaurat al mateix estat que abans de la
  prova; no s'han esborrat volums ni dades.
- [x] **Neteja de dades de prova RAD-5, 26/11 (aprovada)**: les importacions JSON/CSV de
   `game-service/tests/dades.test.js` inserien les preguntes a la categoria comodí 8 i no les
   esborraven (9 parelles acumulades, IDs 16-33, i 9 categories). Amb respaldo previ
   (`/tmp/opencode/howmuch-backup-20261126-195736.sql`) s'han esborrat en una transacció i en ordre
   `RESPUESTA` (30), `RONDA` (146), `IDEA_RESPUESTA` (6), `IDEA_PREGUNTA`/`IDEA_TURNO` (15),
   `PREGUNTA` (18) i `CATEGORIA` (9). Queden 15 preguntes i 8 categories, sense referències
   penjants. El test ara importa a una categoria pròpia del sufix i esborra les seves files al final
   amb token d'admin; `DADES_INTEGRATION=1 ... npm --prefix game-service run test:dades` → **16/16**
   i la BD segueix sense residus. Cap canvi al servei ni al protocol.
- [x] **Reverificació després de la revisió 26/11**: `git diff --check` net, `node --check` dels fitxers
  JS implicats OK, `docker exec vue_frontend npm test` **20/20**, build de Vue OK,
  `IDEA_E2E=1 npm --prefix idea-party-service test` **129/129** (sense gate **128 pass / 1 skipped**),
  `DADES_INTEGRATION=1 API_BASE_TEST=http://localhost:5173 npm --prefix game-service run test:dades`
  **22/22**, `npm --prefix service-manager test` **10/10** i regresió clàssica **34/43** amb les 9
  falles conegudes del gestor en fail-closed. **Cap d'aquestes proves cobreix les 25 incidències
  pendents**: s'han registrat, no corregits. Comparativa `git merge-tree --write-tree
  origin/develop HEAD` sense conflictes abans del merge local.
- [x] **D-16 (27/11, aprovada)**: `npm --prefix idea-party-service test` → **136 proves,
  135 pass / 1 skipped / 0 fail** (823 ms) amb set casos nous per a la pausa i els no responedors;
  `npm --prefix frontend run build` OK (només l'advertiment de mida de *chunk*), `node --check` i
  `git diff --check` nets. **No s'ha repetit l'E2E amb `IDEA_E2E=1`, ni la regresió clàssica, ni
  cap prova en dues pantalles** en aquesta tanda. `websockets.js` porta el guard `desdePausa` perquè
  el venciment del timer no torni a programar la pausa en bucle.
- [x] **Caselles especials + regles d'efectes/daus (27/11, commitejat i pushejat)**: branca
  `feat/idea-party-caselles-efectes`, commit `9f319fd` pushejat a `origin`. Generació server-side
  de ~25% caselles especials elegibles `2..N-1` amb `randomInt` injectable; `taulell.caselles`
  exposa additivament `codi_efecte` i `sentit`; frontend només pinta color suau per sentiment.
  Catàleg reduït a 6 efectes: eliminats `pregunta_extra` i `modalitat_pista`; `retrocedir_altre`
  passa a positiu; `modalitat_desfavorable` aplica `rang_ampliat` (BigInt determinista, validació
  `ANSWER_OUT_OF_RANGE`). Regla de daus: `<3` jugadors totals avaluats => només el més proper rep
  tirada; `>=3` manté D-03 opció B. Proves reals: `node --check` OK,
  `npm --prefix idea-party-service test` → **144/143 pass/0 fail/1 skipped**, `npm --prefix frontend run build` OK
  (warning preexistent de chunk). **No repetit E2E `IDEA_E2E=1`, regresió clàssica, CI GitHub,
  ni validació en dues pantalles.**
- [ ] No s'han executat el CI complet a GitHub, el desplegament, les migracions sobre un volum
  desplegat, Unity Play, Electron ni producció. **Hi ha una partida completa automatitzada amb DOS
  clients WS i MySQL real, també amb `game-service` aturat, però encara no s'ha provat en dues
  pantalles del navegador.** A1 està verificat al proxy local; falta comprovar-ho al desplegament.

## SIGUIENTE PASO

1. **Estat Git real**: Fases 1–6 estaven commitejades a `feature/idea-party @ 4cc8329`; `a4da613`
   afegeix el workflow de releases d'Electron. En aquesta sessió s'han registrat els pendents de la
   revisió 26/11, s'han commitejat els canvis de D-17/D-18/D-19 en lots lògics i s'ha executat el
   merge / *fast-forward* local de `develop` des de `feature/idea-party`. `origin/develop` i
   `origin/feature/idea-party` **no s'han actualitzat amb push**: cal autorització nova i específica.
   No s'han descartat ni sobreescrit canvis i `stash@{0}` roman intacte.
2. Independència ja verificada i servei clàssic restaurat. Següent pas de Fase 7: repetir la
   partida en dues pantalles del navegador per confirmar visualment el slider, l'enunciat centrat,
   el registre a l'esquerra i la barra del termini (l'entorn no té geckodriver ni Playwright), i
   repetir la regresió clàssica amb un gestor amb autenticació coneguda.
3. Abans de desplegar: configurar `CATALOG_DB_*` i `MANAGER_PASSWORD` al `.env` del servidor i
   aplicar les dues migracions IDEA al volum desplegat amb autorització nova i específica. Sense
   això, `START_GAME` falla segur i el gate `/idea-party/api/health/db` no passa. Verificar després
   el build seqüencial remot, el registre al gestor i els dos prefixos a Nginx.
4. No crear taules `IDEA_EFECTO`, migracions addicionals ni activar `NEW_GAME`/`GAME_RESET` sense
   aprovació. `ROLL_DICE`, `DICE_ROLLED`, `PLAYER_MOVED`, `EFFECT_APPLIED`, `TURN_STARTED` i
   `GAME_FINISH` ja estan aprovats i implementats a Fase 4 i consumits per Fase 5.
5. Si apareix qualsevol canvi addicional, destructiu o de major abast (per exemple tocar
   `db-compat.sh`, afegir Unity o canviar `modes.js`), aturar i demanar autorització.

## INSTRUCCIONES PARA RETOMAR

1. Llegeix primer `AGENTS.md`, `docs/README.md` (amb l'advertència de desfase), `docs/IDEA_PARTY.md`
   i aquest `IDEA_PARTY_PROGRESS.md`.
2. Llegeix després els documents específics rellevants (`00`, `02`, `03`, `04`, `05`, `06`, `07`) i
   **verifica el codi real**: `idea-party-service/` ja té sales/token/taulell, preguntes, distàncies,
   tirades, dau, moviment, efectes JSON i victòria; el frontend ja té client Vue propi; els prefixos
   estan integrats al proxy i hi ha un E2E automatitzat amb dos clients WS i MySQL real. Falta la
   verificació en dues pantalles, la independència i els volums desplegats.
3. Comprova `git status --short --branch`, `git diff` i `git log -5 --oneline`. El codi de Fases 1–6
   està commitejat en revisions separades des de `feature/idea-party @ 4cc8329`, amb `a4da613` per a
   Electron i els lots nous de D-17/D-18/D-19 i pendents; `develop` local ja està sincronitzat per
   *fast-forward*. No descartis ni sobreescriguis res i no toquis `stash@{0}`. `docs/00` i `docs/03`
   encara contenen notes desfasades: tracta-les com a deute documental, no com a estat real.
4. Mantén el mode supervisat: presentació del pla amb diagnòstic, evidències, fitxers, riscos i
   proves; **espera aprovació inequívoca abans de qualsevol escriptura**.
5. Un sol agent propietari de cada fitxer compartit. No afegeixis dependències sense justificar, no
   canviïs identificadors SQL, rutes REST, noms d'esdeveniment ni payloads existents.
6. Al final de cada sessió, actualitza `ESTADO ACTUAL`, `COMPLETADO`, `EN PROGRESO`, `PENDIENTE`,
   `PROBLEMAS`, `ARCHIVOS MODIFICADOS`, `ÚLTIMAS PRUEBAS` i `SIGUIENTE PASO` amb estats `[ ]`, `[x]`,
   `[~]` i `[!]`.

## CONTINUAR DESDE AQUÍ

> **Prompt de recuperació (copiable):**
>
> «Continua des d'aquí. Abans de tocar res, llegeix `AGENTS.md`, `docs/IDEA_PARTY_PROGRESS.md` i
> `docs/IDEA_PARTY.md`; després verifica `git status`, `git diff` i el codi real. IDEA PARTY té les
> Fases 0–6 commitejades des de `feature/idea-party @ 4cc8329`, amb `a4da613` per a Electron i els
> lots de D-17/D-18/D-19 i pendents de revisió; `develop` local està sincronitzat per *fast-forward*,
> i `origin/develop` / `origin/feature/idea-party` a `f465ed6` després del push *fast-forward*.
> `idea-party-service/` té sales, token privat, taulell, preguntes, distàncies
> `BIGINT`, tirades, catàleg readonly, dau, efectes i victòria; frontend amb store/socket/rutes
> propis; Compose, Nginx/Vite, allowlist, health-check, CI i deploy. Set taules `IDEA_*` a `init.sql`
> i dues migracions aplicades al MySQL local, cap a volum desplegat; **D-20 les ha afegit a
> `db-compat.sh` amb un check de forma**, pendent de verificar en desplegament. La integració a
> `main` i el deploy requereixen autorització nova. A1 està resolt i verificat al proxy. E2E opcional amb dos clients WS i MySQL real:
> **129/129** amb `IDEA_E2E=1` i **128 pass / 1 skipped** a la suite base; dades **22/22**, frontend
> **20/20**, gestor **10/10** i regresió clàssica **34/43** per entorn del gestor en fail-closed.
> La revisió 26/11 va trobar 25 incidències registrades com a pendents, **no corregides**; la crítica
> és la regressió D-19 del `Map` (`game-service/src/routes.js:87-99`). Independència verificada
> aturant i restaurant `game-service`; falta Fase 7: dues pantalles i regresió clàssica neta amb un
> gestor autenticat. D-16 (`NEXT_QUESTION_IN`, `haRespost`) queda aprovada i documentada el 27/11.
> Mantén el mode supervisat, presenta el pla i demana aprovació explícita abans de qualsevol
> canvi nou, tornar a aturar `game-service`, migracions a volums desplegats o canvis a
> Unity/Electron. Quan
> acabis, actualitza aquest document amb les proves reals.»
