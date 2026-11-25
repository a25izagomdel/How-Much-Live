# IDEA PARTY — progrés i continuïtat

> Document de seguiment **persistent**. La font de veritat de la proposta és
> [`IDEA_PARTY.md`](IDEA_PARTY.md); aquest fitxer només descriu **on estem, què està fet, què falta i
> com reprendre**. Estat: 26 de novembre de 2026 · Fase 5 (client Vue propi) implementada i
> compilada; correccions QA i E2E pendents; A1 derivat a Fase 6 · mode supervisat actiu.
>
> **No marqueu res com a completat només perquè estigui escrit aquí.** `[x]` vol dir documentació
> realment escrita o codi executat i verificat; `[ ]` tasca sense fer; `[~]` tasca en curs; `[!]`
> bloquejada o amb decisió pendent.

## ESTADO ACTUAL

- [x] Branch `feature/idea-party` (abans dels commits d'aquest lot, `d19134d`). El codi de Fases 1,
  2, 3, 4 i 5 està **commitejat en revisions separades, sense push ni operacions Git destructives**.
  L'antiga referència `develop @ 29159bb` està corregida.
- [x] Fase 0 documentada i Fase 1 executada (esquelet CommonJS amb salut, WS propi i registre
  opcional). Fases 2, 3 i 4 **aprovades explícitament per l'usuari** el 25/11 amb l'abast exacte:
  sales, token, símbols, posicions, taulell i persistència (Fase 2); pregunta comuna, distàncies
  `BIGINT`, top 3, encert exacte, tirades, tancament i catàleg readonly (Fase 3); dau de 6 cares
  generat al servidor, moviment amb *clamp*, efectes JSON, modalitat d'una pregunta, *carry-over* i
  victòria (Fase 4); D-14 intacta. Fase 5 **aprovada explícitament el 26/11** amb D-01 (sense canvi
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
- [x] **Fase 5 executada i compilada amb build**: selector de servei a Home, store Pinia
  `stores/ideaParty.js`, socket i sessió `howmuch:idea-party-session` independents, rutes
  `/idea-party/lobby|board|results`, guard del router per prefix i vistes de lobby, taulell/pregunta
  i resultats. Les respostes viatgen com a cadena decimal; cap `Number()` sobre BIGINT. No s'han
  afegit dependències ni s'han tocat `stores/game.js`, `modes.js`, `game-service`, clients nadius ni
  infraestructura.
- [!] **QA de Fase 5 no aprovada**: B1 (`potTirar` amb `!tirant`), B2 (`rutaActual` prioritza
  `resultatsTorn` sobre la fase de daus), M1 (`PLAYER_MOVED` llegeix `posicio`), M2 (modalitat
  descartada), M3 (`unirseSala` sense timeout), B3 (doble `SUBMIT_ANSWER`) i B4 (`jaHaRespost`
  tardà) queden **pendents per decisió de l'usuari**. A1 (sense CORS ni proxy, REST no connecta)
  queda per Fase 6. Fase 5 no es dona per verificada funcionalment.
- [x] **Esquema aplicat al MySQL local**: `database/init.sql` conté set taules `IDEA_*` i existeixen
  `database/migrations/2026-11-25_idea_party_fase2.sql` i `2026-11-25_idea_party_fase3.sql`,
  idempotents, sense `CHECK` i sense FK al catàleg. Ambdues s'han aplicat a `xampp_container2` amb
  còpia prèvia a `/tmp/opencode/howmuch-pre-idea-fase{2,3}.sql`; `information_schema` confirma 7 taules
  InnoDB, FK interns, columnes `BIGINT` i taules noves buides. **Cap volum desplegat les té.**
- [x] **D-13 definitiva aplicada**: usuari SQL dedicat `idea_catalog` amb `SELECT` només per columna
  sobre `PREGUNTA`/`CATEGORIA`, contrasenya externa al repo i passada amb `CATALOG_DB_*`; comprovat que
  falla en llegir `imagen_url` o fer `UPDATE`.
- [x] CI ampliat al job `build` amb caché, `node --check` i `npm --prefix idea-party-service test`.
  El job `integration`, `deploy.yml` i `health-check.sh` romanen intactes.
- [x] Decisions tancades per escrit: D-02 (desempat `BigInt`), D-03 (opció B), D-07 (20/10, rangs
  2..100 i 1..100), D-10 (8 símbols i `utf8mb4_bin`, màxim 8 jugadors), D-11 (gràcia 60 s i traspàs),
  D-13 (usuari `SELECT` dedicat) i D-14 (no tocar `db-compat.sh`).
- [x] Decisions tancades a Fase 4: D-04 (6 cares al servidor), D-05 (*clamp*), D-06 (torn complet i
  victòria), D-09 (una pregunta, últim efecte preval) i D-12 (*carry-over* amb tope 3).
- [x] D-01, D-08 i D-15 tancades per aprovació explícita abans de Fase 5: sense canvi de mode al
  lobby, rutes i store propis, Unity fora i Electron sense canvis.
- [!] Fase 6 (Compose, proxy Nginx/Vite, registre al gestor i health-check), aplicar les migracions a
  un volum desplegat i qualsevol canvi a Unity/Electron requereixen una aprovació nova i explícita.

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
  `IDEA_PARTY_WS_URL` amb `VITE_IDEA_PARTY_*` i localhost:3100 per defecte; `router/index.js` tria
  el store pel prefix `/idea-party/`; `HomeView.vue` deriva crear/unir al servei propi; les tres
  vistes mostren lobby, pregunta/taulell/dau i resultats. `stores/game.js` i `modes.js` romanen
  intactes.

## EN PROGRESO

- [x] Congelació de decisions: D-01, D-02, D-03, D-04, D-05, D-06, D-07, D-08, D-09, D-10, D-11,
  D-12, D-13, D-14 i D-15 estan tancades per escrit.
- [~] Correccions QA de Fase 5 (B1/B2, M1/M2/M3, B3/B4) pendents per decisió explícita de l'usuari.
- [~] Revisió final de coherència documental: `docs/README.md` i `docs/07-codigo-y-tecnologias.md`
  encara descriuen IDEA PARTY com a «només Fase 0, sense codi»; sincronitzar-los queda fora de
  l'abast aprovat i requereix autorització.

## PENDIENTE

- [ ] **Aplicar les dues migracions a un volum desplegat** amb autorització nova i específica; la
  comprovació local no cobreix producció ni `db-compat.sh`.
- [~] **Correccions QA de Fase 5** — B1/B2, M1/M2/M3 i B3/B4 pendents; A1 (CORS/proxy) derivat a
  Fase 6. D-01, D-08 i D-15 ja estan decidides; `NEW_GAME` i `GAME_RESET` segueixen sense implementar.
- [ ] **Fase 6** — Compose, Nginx/Vite, allowlist, health-check, CI complet i deploy seqüencial;
  només llavors replantejar D-14 (`db-compat.sh`).
- [ ] **Fase 7** — partides completes, sincronització, efectes, victòria, regressió del mode
  tradicional i prova d'independència amb `game-service` aturat.
- [ ] Sincronitzar `docs/README.md` i `docs/07-codigo-y-tecnologias.md` (autorització nova).
- [ ] No donar per verificat Docker, CI complet, desplegament, producció, Unity Play ni Electron si no
  s'han executat realment.

## PROBLEMAS

- [!] **Persistència verificada només al contenidor local**: les set taules existeixen a MySQL local i
  `/health/db` les detecta; cap volum desplegat les té. Sense migrar, `/health/db` respon 503 i
  REST/WS fallen en aquell entorn.
- [!] **Fals verd de volums antics**: `init.sql` només s'executa en volum nou; `db-compat.sh` segueix
  aplicant cinc migracions i no conté les de Fase 2 ni 3 per decisió D-14.
- [!] **Estat volàtil**: el `Map` de sales no sobreviu a un reinici de procés encara que les files
  `IDEA_*` persisteixin; D-11 ho assumeix.
- [!] **Finestra post-commit del traspàs**: la validació dins de la transacció evita traspassar a un
  successor desconnectat, però si l'estat canvia entre el `commit` i la revalidació la BD pot tenir
  temporalment un rol diferent del `Map`; la gràcia rearma i ho corregeix. `FOR UPDATE` no cobreix
  aquesta finestra en memòria; caldria una prova de carrera amb MySQL real.
- [!] **Capacitat comprovada després del commit**: `unirJugador` inserta a BD abans de `registrar()`
  al `Map`; si les dues vistes divergeixen per manipulació externa, pot quedar una fila
  `IDEA_JUGADOR` òrfana i un `SERVER_ERROR`. No reproduïble en el flux normal (QA, risc baix).
- [!] **Doble sessió/socket**: un store propi pot xocar amb `router.beforeEach` i `rutaActual`, que
  avui només llegeixen `stores/game.js`. Cal un sol propietari del token/socket per mode (Fase 5).
- [!] **Precisió `BIGINT` al client**: el servei ja compara amb `BigInt` i usa cadenes decimals; els
  clients futurs han de fer el mateix. Unity té `SliderInt` limitat a `int`, a resoldre a Fase 5.
- [!] **Catàleg sense configurar**: sense `CATALOG_DB_*`, `START_GAME` falla segur amb
  `CATALOG_UNAVAILABLE`; provat amb catàleg fals, no amb el volum desplegat. La contrasenya de
  l'usuari `idea_catalog` és efímera i viu fora del repo; no s'ha de copiar a codi, docs, logs ni xat.
- [!] **Tancament en memòria**: la guàrdia `tancantPregunta`, el Map i els timers són volàtils; un
  reinici de procés perd les sales i les preguntes pendents encara que les files `IDEA_*` persisteixin.
- [!] **Col·lisió de prefixos**: `/idea-party/api` i `/idea-party/ws` existeixen al servei, però no
  estan exposats a Nginx/Vite; `/api`, `/ws` i `/manager` continuen reservats (Fase 6).
- [!] **Registre protegit**: el gestor no té encara `idea-party` a la allowlist i en producció cal
  `MANAGER_PASSWORD`. El servei arrenca igualment si el registre falla.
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
- [ ] Cap fitxer de `game-service`, `service-manager`, Unity, Electron, Compose, Nginx, Vite,
  `deploy.yml`, `health-check.sh`, `scripts/`, `.env_example` ni `.env`. Tampoc
  `frontend/src/stores/game.js` ni `utils/modes.js`.
- [ ] `docs/README.md` i `docs/07-codigo-y-tecnologias.md` — no tocats: fora de l'abast aprovat.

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
  `/tmp/opencode/idea-catalog.password` (`chmod 600`), mai mostrada ni versionada.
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
- [x] Regressió del joc tradicional amb `API_BASE_TEST=http://localhost:5173`, `WS_URL_TEST=
  ws://localhost:5173/ws` i `MANAGER_VIA_NGINX=http://localhost:5173/manager`: **42/43**. El proxy
  `:8080` reinicia la connexió en aquest entorn; amb `:5173` només falla
  `WS: exactament un impostor, pregunta i resultats censurats` perquè la categoria comodí 8 té
  10 preguntes de prova amb `unitat = NULL` a la BD local. No s'han esborrat ni modificat dades.
- [ ] No s'han executat `docker compose`, CI complet a GitHub, desplegament, migracions sobre un volum
  desplegat, Unity Play, Electron ni producció. **No hi ha partida completa multijugador: el servei
  té preguntes, tirades, dau, moviment, efectes i victòria, i el client Vue està compilat, però no
  s'han provat junts contra MySQL real ni en dues pantalles.** A més, la QA de Fase 5 va trobar
  B1/B2 i A1, de manera que la partida desde el client no és operativa fins a correcció/Fase 6.

## SIGUIENTE PASO

1. **Fase 5 queda commitejada al branch `feature/idea-party` en revisions separades, sense push**.
   Les correccions QA resten pendents per decisió de l'usuari; qualsevol pas següent, inclosa la Fase
   6, requereix una aprovació nova i específica amb l'abast exacte.
2. Si s'aprova Fase 6: afegir el servei a Compose, publicar `/idea-party/api` i `/idea-party/ws` a
   Nginx i Vite, registrar-lo al gestor, ampliar el health-check i executar el build seqüencial al CI.
   No fer-ho encara: el client només es connecta directament a localhost:3100 o a una URL configurada
   amb `VITE_IDEA_PARTY_*`.
3. No crear taules `IDEA_EFECTO`, migracions addicionals ni activar `NEW_GAME`/`GAME_RESET` sense
   aprovació. `ROLL_DICE`, `DICE_ROLLED`, `PLAYER_MOVED`, `EFFECT_APPLIED`, `TURN_STARTED` i
   `GAME_FINISH` ja estan aprovats i implementats a Fase 4 i consumits per Fase 5.
4. No aplicar les migracions a cap volum desplegat, no afegir-les a `db-compat.sh` i no exposar
   `/idea-party/*` a Nginx/Vite sense autorització nova i específica.
5. Si apareix qualsevol canvi addicional, destructiu o de major abast (per exemple sincronitzar
   `docs/README.md`, exposar el prefix al proxy, afegir Unity o canviar `modes.js`), aturar i demanar
   autorització.

## INSTRUCCIONES PARA RETOMAR

1. Llegeix primer `AGENTS.md`, `docs/README.md` (amb l'advertència de desfase), `docs/IDEA_PARTY.md`
   i aquest `IDEA_PARTY_PROGRESS.md`.
2. Llegeix després els documents específics rellevants (`00`, `02`, `03`, `04`, `05`, `06`, `07`) i
   **verifica el codi real**: `idea-party-service/` ja té sales/token/taulell, preguntes, distàncies,
   tirades, dau, moviment, efectes JSON i victòria, i el frontend ja té client Vue propi; encara no
   hi ha integració al proxy ni partida completa verificada.
3. Comprova `git status --short --branch`, `git diff` i `git log -5 --oneline`. El codi de Fases 1, 2,
   3, 4 i 5, incloses les correccions post-QA de Fase 4, està commitejat en revisions separades sense
   push; no descartis ni sobreescriguis res.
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
> `docs/IDEA_PARTY.md`; després verifica `git status`, `git diff` i el codi real. IDEA PARTY té la
> Fase 0 documentada i les Fases 1, 2, 3, 4 i 5 executades: `idea-party-service/` té sales, token
> privat, símbols, posicions, taulell, gràcia, traspàs, pregunta comuna, distàncies `BIGINT`, tirades,
> catàleg readonly, dau de 6 cares al servidor, moviment amb *clamp*, 8 efectes en JSON, modalitat
> d'una pregunta, *carry-over* i victòria, amb **119/119 tests**. El frontend té store, socket i rutes
> propis i el build de Vue passa al contenidor `vue_frontend`, **però la QA de Fase 5 no aprova:
> B1/B2, M1/M2/M3 i B3/B4 estan pendents i A1 (CORS/proxy) es fa a Fase 6**. Set taules `IDEA_*` a
> `init.sql` i dues migracions manuals **aplicades al MySQL local**, cap a volum desplegat; Fase 4 no
> ha afegit DDL. D-01, D-02, D-03, D-04, D-05, D-06, D-07, D-08, D-09, D-10, D-11, D-12, D-13,
> D-14 i D-15 estan tancades. Mantén el mode supervisat, presenta el pla i demana aprovació explícita
> abans de Fase 6,
> migracions a volums desplegats, infra, proxy o canvis a Unity/Electron. Quan acabis, actualitza
> aquest document amb les proves reals.»
