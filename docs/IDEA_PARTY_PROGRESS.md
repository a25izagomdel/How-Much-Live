# IDEA PARTY — progrés i continuïtat

> Document de seguiment **persistent**. La font de veritat de la proposta és
> [`IDEA_PARTY.md`](IDEA_PARTY.md); aquest fitxer només descriu **on estem, què està fet, què falta i
> com reprendre**. Estat: 26 de novembre de 2026 · Fase 5 (client Vue propi) implementada,
> compilada i amb les correccions QA de client (B1/B2, M1/M2/M3, B3/B4) aplicades; Fase 6
> (infraestructura) aplicada al repo i validada localment; A1 resolt al codi; E2E, volums
> desplegats i producció pendents · mode supervisat actiu.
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
  `db-compat.sh`).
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
  D-12, D-13, D-14 i D-15 estan tancades per escrit.
- [x] Correccions QA de Fase 5 (B1/B2, M1/M2/M3, B3/B4) aprovades, implementades i compilades; A1
  queda resolt al codi per Fase 6 i la verificació en partida real segueix pendent.
- [x] Revisió de coherència documental inclosa a Fase 6: `docs/README.md`,
  `docs/07-codigo-y-tecnologias.md`, `docs/06-desplegament-i-operacions.md`, `docs/05-product-backlog.md`,
  `docs/IDEA_PARTY.md` i aquest fitxer reflecten Fases 0–6. `docs/03-arquitectura-i-protocol.md`
  conserva una nota històrica de Fase 5 i queda com a deute documental menor fora de l'abast aprovat.

## PENDIENTE

- [ ] **Aplicar les dues migracions a un volum desplegat** amb autorització nova i específica; la
  comprovació local no cobreix producció ni `db-compat.sh`.
- [ ] **Verificació funcional de Fase 5** — cal una partida completa en dues pantalles contra MySQL
  real per confirmar dau, modalitat, resultats al taulell i doble clic; A1 ja no bloqueja el codi,
  però cal comprovar-ho al navegador i al desplegament. `NEW_GAME` i `GAME_RESET` segueixen sense
  implementar.
- [x] **Fase 6** — Compose, Nginx/Vite, allowlist, health-check, CI complet i deploy seqüencial
  aplicats al repositori. D-14 resta tancada: no es replanteja `db-compat.sh` sense autorització nova.
- [ ] **Fase 7** — partides completes, sincronització, efectes, victòria, regressió del mode
  tradicional i prova d'independència amb `game-service` aturat.
- [ ] No donar per verificat el CI remot, el desplegament, la producció, Unity Play ni Electron si no
  s'han executat realment. Docker Compose i el proxy s'han validat localment dins d'aquesta fase.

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
- [ ] No s'han executat el CI complet a GitHub, el desplegament, les migracions sobre un volum
  desplegat, Unity Play, Electron ni producció. **No hi ha partida completa multijugador: el servei
  té preguntes, tirades, dau, moviment, efectes i victòria, i el client Vue està compilat, però no
  s'han provat junts en dues pantalles.** A1 ja no bloqueja el codi; cal comprovar-ho al navegador i
  al desplegament.

## SIGUIENTE PASO

1. **Fase 6 està aplicada al working tree de `feature/idea-party`, sense commit ni push**. Les
   correccions de Fase 5 i la infraestructura de Fase 6 conviuen en fitxers modificats; cap canvi
   s'ha descartat ni sobreescrit.
2. Abans de desplegar: configurar `CATALOG_DB_*` i `MANAGER_PASSWORD` al `.env` del servidor i
   aplicar les dues migracions IDEA al volum desplegat amb autorització nova i específica. Sense
   això, `START_GAME` falla segur i el gate `/idea-party/api/health/db` no passa.
3. Després: verificar el build seqüencial remot, el registre al gestor, els dos prefixos a Nginx,
   la partida completa en dues pantalles i la independència amb `game-service` aturat (Fase 7).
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
> propis, el build de Vue passa i **B1/B2, M1/M2/M3 i B3/B4 estan corregits al client Vue, sense
> commit ni push**; **A1 (CORS/proxy) resolt al codi a Fase 6** i no hi ha E2E en dues pantalles. La
> Fase 6 ha afegit Compose, Nginx/Vite, allowlist del gestor, health-check, CI i deploy seqüencial,
> validats localment amb el contenidor retirat i recreat per Compose. Set taules `IDEA_*` a
> `init.sql` i dues migracions manuals **aplicades al MySQL local**, cap a volum desplegat; Fase 4 no
> ha afegit DDL. D-01…D-15 estan tancades i D-14 segueix tancada (`db-compat.sh` intacte). Mantén el
> mode supervisat, presenta el pla i demana aprovació explícita abans de qualsevol canvi nou,
> migracions a volums desplegats o canvis a Unity/Electron. Quan acabis, actualitza aquest document
> amb les proves reals.»
