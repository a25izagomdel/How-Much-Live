# Auditoria de l'estat real i pla de treball

Data: 17 de novembre de 2026 · Branca: `develop` (HEAD `f84fbeb`, merge de la reconnexió
amb token i el client Unity) · Actualitzat el 17/11 amb la reconnexió per token, el traspàs
d'amfitrió diferit i el pas de `PREGUNTA` a `BIGINT`.

Aquest document compara l'enunciat complet amb el codi del repositori. No descriu el que
agradaria tenir, sinó el que hi ha. Les afirmacions es poden contrastar amb l'arxiu indicat.

## 1. Veredicte

El **MVP web està sòlid**: crear sala, entrar-hi, lobby, rondes, votació en temps real,
resultats, classificació, reconnexió després d'un F5, Docker + Nginx i una suite d'integració de
33 proves. Però respecte a l'abast obligatori falta **aproximadament la meitat**, i no és cosmètica: Electron, RAD-2
(Sequelize), RAD-5 (fitxers) i l'eina de gestió de microserveis (M9) no existeixen; el client Unity
ja està implementat però pendent de validar en Play, i continuen havent-hi buits funcionals al
flux de joc.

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
> `init.sql` fa servir `BIGINT` a `PREGUNTA`; els volums antics necessiten la migració manual
> `2026-11-17_bigint_preguntas.sql`.

## 2. Matriu de compliment

| Àrea | Estat | Evidència / forat |
|---|---|---|
| **DI — Vue + Vuetify + Pinia** | 🟡 | `frontend/src/views/{Home,Lobby,Question,Results}View.vue` i `components/Leaderboard.vue` funcionen; estat centralitzat a `stores/game.js`. Forats: UI barreja HTML/CSS propi amb Vuetify, sense transicions/animacions, errors amb `alert()`. |
| **DI — Electron** | ❌ | No hi ha `electron/` ni dependència `electron` a `frontend/package.json`. |
| **Unity + UI Toolkit** | 🟡 | Client implementat a `Unity/My project/` (**Unity 6.3 LTS `6000.3.28f1`**): `Assets/UI/` (4 pantalles UXML + 4 components + 5 USS), `Assets/Scripts/` (HTTP `UnityWebRequest`, WS `NativeWebSocket` amb token de reconnexió, `GameManager`, `GameState`, controladors), `NetworkConfig.asset` i `SampleScene.unity` connectada. Pendent de provar en Play dins d'Unity Hub. |
| **M9 — API REST** | ✅ | `game-service/src/routes.js` + `src/routes/*.js`, validació zod, `enviarError`. |
| **M9 — WebSocket** | 🟡 | `game-service/src/websockets.js` amb `ws`, sales aïllades, broadcast per sala, reconnexió amb token i snapshot d'estat. Falta tancament de ronda per l'amfitrió i temps límit. |
| **M9 — Microserveis** | 🟡 | `game-service/` + `service-manager/`, però només **un** servei de negoci. L'enunciat en demana diversos amb criteri semàntic. |
| **M9 — Eina de gestió** | ❌ | El gestor només registra serveis i comprova salut. No arrenca/atura, no mostra logs, no alerta d'errors i no té password. Ho admet `doc/gestor_microservicios_cambios.md` §7. |
| **RAD-1 — Model i scripts** | 🟡 | `database/init.sql` crea 6 taules amb PK/FK/UNIQUE, però **cap `CHECK`** i amb noms no canònics (`schema.sql`, `dades-inicials.sql`). `datos_prueba.sql` i `script_BBDD.sql` són obsolets i segueixen versionats. |
| **RAD-2 — Sequelize** | ❌ | Zero codi Sequelize al repositori. Sense models, CRUD, validacions ni associació categoria→preguntes. |
| **RAD-3 — Joc amb mysql2** | 🟡 | Pool únic (`utils/pool.js`), `UNIQUE (id_participant, id_ronda)`, preguntes sense repetició. Però la classificació es calcula **en memòria** (`classificacio()` a `websockets.js`) i no hi ha endpoint amb `JOIN`/`SUM`/`GROUP BY`. |
| **RAD-4 — Transaccions** | 🟡 | Transaccions a crear partida, unir-se i respondre. `FOR UPDATE` a `PARTIDA` en unir-se (`partida.repository.js`). **Al respondre no es bloqueja la `RONDA`** (`ronda.repository.js` fa un `SELECT` sense `FOR UPDATE`). |
| **RAD-5 — Fitxers** | ❌ | No hi ha `fs.promises`, `validarPregunta()`, importació JSON ni `csv-stringify`/exportació CSV. |
| **RAD-6 — Capa de dades** | ✅ | `routes → controllers → services → repositories`, `AppError`, errors MySQL traduïts. Restes mortes: `utils/db.js`, `utils/errors.js`, `diagnostic.js`, `backend/`. |
| **Docker + Nginx + desplegament** | 🟡 | `docker-compose.yml`, `frontend/nginx.conf`, healthchecks i `.github/workflows/deploy.yml`. Sense tests al CI i URL de producció pendent al README. |
| **Documentació kick-off** | ✅ | Aquest `docs/` conté visió, UX/UI, arquitectura i protocol, accés a dades, backlog i auditoria; `doc/` té les guies operatives. |
| **Proves** | 🟡 | 33 proves d'integració a `game-service/tests/microservices.test.js` (inclou token, `NAME_IN_USE`, reconnexió en ronda i resultats, gràcia de sala, F5 de l'host sense canvi de rol i no exposició del token). No n'hi ha d'unitàries ni al CI. |

Llegenda: ✅ complert · 🟡 parcial · ❌ absent.

## 3. Bugs i forats funcionals

1. **La ronda es pot quedar penjada.** Només es tanca quan `sala.respostes.size === sala.jugadors.size`
   (`websockets.js`, `onAnswer`). Si un jugador connectat no respon, no hi ha acció
   «l'amfitrió tanca la ronda» ni temps límit. L'enunciat contempla explícitament tots dos casos.
2. **Cursa en respondre (RAD-4).** `resposta.service.create` comprova la ronda amb un `findById`
   sense `FOR UPDATE`; una resposta pot entrar mentre una altra transacció tanca la ronda i
   quedar desada sense punts.
3. **Alta REST amb la partida començada.** `POST /api/participants` bloqueja la `PARTIDA` però no
   comprova `estat === 'esperant'`; només el WebSocket ho impedeix (`onJoin`).
4. **Resultats sense diferència ni gràfic.** `ROUND_RESULTS` envia `valor_estimat`, `punts` i
   `posicio`, però no `distancia`; `ResultsView.vue` pinta una llista plana.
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
9. **Sense migracions automàtiques ni proves al CI.** El desplegament configura el
   `sparse-checkout` (exclou `Unity/` del working tree del servidor), fa `git pull`, aplica només
   la migració de `scripts/db-compat.sh` i `docker compose up -d --build`. Les 33 proves s'han de
   llançar a mà.

## 4. El que ja està bé i no s'ha de refer

- Preguntes sense repetició per partida i rebuig de categories amb menys preguntes que rondes.
- Reconexió amb token privat: `JOIN_ROOM` exigeix `id_participant` + `token`, el `joined` porta
  la snapshot de l'estat i el frontend (i el client Unity) restauren la sessió amb el token desat.
  Les sales buides esperen 60 s abans d'esborrar-se; un jugador que marxa a mitja ronda conserva la
  resposta a la BD i la recupera en tornar. Si marxa l'host, el rol es transfereix al cap de 60 s
  i el `ROOM_STATE` actualitza `role` a tothom.
- Capes del backend, pool únic, `AppError`, `enviarError` i transaccions on ja hi són.
- Docker Compose + Nginx + registre/salut de serveis + workflow de desplegament bàsic.
- Les 33 proves d'integració.

## 5. Pla per blocs

Ordre pensat per risc i per pes a la rúbrica.

### Bloc A — Backend i dades obligatoris (1 setmana)

1. RAD-2: `sequelize` + models `Categoria`/`Pregunta` sense `sync()`, CRUD, validacions,
   associació 1-N i bloqueig d'esborrat de categoria amb preguntes.
2. RAD-5: importació JSON amb `fs.promises` + `validarPregunta() → { valid, errors }`, i
   exportació CSV amb `csv-stringify`.
3. RAD-4: `FOR UPDATE` a la ronda en respondre i comprovació d'`estat` a l'alta per REST.
4. Endpoint de classificació amb `JOIN`/`SUM`/`GROUP BY` i `distancia` a `ROUND_RESULTS`.
5. Flux de joc: missatge `CLOSE_ROUND` per a l'amfitrió i temps límit configurable.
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

13. Mantenir `docs/` i `doc/README.md`, actualitzar el README, afegir tests al CI i fer
    commits per bloc.

## 6. Verificació

```bash
cd frontend && npm run build
node --check game-service/src/websockets.js        # i la resta de fitxers tocats

cd game-service
API_BASE_TEST=http://localhost:5173 \
WS_URL_TEST=ws://localhost:5173/ws \
MANAGER_VIA_NGINX=http://localhost:5173/manager \
npm test                                          # 33/33

git diff --check
```

La verificació completa del joc necessita MySQL, els dos serveis en marxa i dues pestanyes
(amfitrió i jugador). Si el volum MySQL és anterior al 17/11, cal aplicar a mà
`database/migrations/2026-11-17_bigint_preguntas.sql` a més de la migració del token.
Unity i Electron no es poden compilar ni validar aquí; cal fer-ho a Unity Hub `6000.3.28f1`.
