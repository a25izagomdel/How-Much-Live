# IDEA PARTY — progrés i continuïtat

> Document de seguiment **persistent**. La font de veritat de la proposta és
> [`IDEA_PARTY.md`](IDEA_PARTY.md); aquest fitxer només descriu **on estem, què està fet, què falta i
> com reprendre**. Estat: 25 de novembre de 2026 · Fase 0 documental · mode supervisat actiu.
>
> **No marqueu res com a completat només perquè estigui escrit aquí.** `[x]` vol dir documentació
> realment escrita i verificada; `[ ]` tasca sense fer; `[~]` tasca en curs; `[!]` bloquejada o amb
> decisió pendent.

## ESTADO ACTUAL

- [x] Branch `develop` @ `29159bb` (`origin/develop` al mateix SHA). Durant aquesta sessió el HEAD
  documentat a `IDEA_PARTY.md` s'ha ajustat de `fea6aac` a `29159bb` perquè la documentació prèvia
  ja s'havia commitejat.
- [x] Fase 0 (anàlisi i documentació) acabada: proposta principal, document de progrés i vuit
  documents existents actualitzats de manera additiva.
- [x] **No existeix cap codi d'IDEA PARTY**: no hi ha `idea-party-service/`, Dockerfile, contenidor,
  endpoint REST, esdeveniment WS, taula `IDEA_*`, migració nova, canvi de Vue/Unity/Electron ni
  canvi d'infraestructura/CI.
- [x] La integració aprovada és **derivació en client**: reutilitzar lobby i sistema visual, però
  sessió/store/WS propis contra `idea-party-service`. No s'afegeix un quart valor a
  `game-service/src/utils/modes.js`.
- [x] La persistència aprovada és **MariaDB compartida amb taules `IDEA_*`** i adaptador de catàleg
  de només lectura; no es crea un contenidor de BD nou.
- [~] Les 15 decisions D-01…D-15 tenen recomanació escrita, però **cap està tancada per l'equip**.
- [!] Qualsevol pas de Fase 1 endavant requereix una aprovació nova i explícita. Una aprovació
  d'aquesta documentació no autoritza a programar ni a tocar infraestructura.

## COMPLETADO

- [x] Lectures de `AGENTS.md`, `docs/README.md`, `docs/00-auditoria-i-pla.md` i documentació
  específica abans de qualsevol canvi; verificació del codi real davant de la documentació.
- [x] Anàlisi de `game-service`, store/router/lobby de Vue, recursos visuals, Compose/Nginx/gestor/CI
  i esquema SQL; evidències recollides a `IDEA_PARTY.md`.
- [x] Creació de [`IDEA_PARTY.md`](IDEA_PARTY.md): visió, independència obligatòria, arquitectura,
  flux, mecàniques, disseny visual, API/WS, model de dades, fases 0–7, backlog IP-01…IP-17,
  decisions D-01…D-15, riscos i criteris de prova.
- [x] Creació d'aquest document de progrés amb estat persistent i `CONTINUAR DESDE AQUÍ`.
- [x] Actualitzacions additives a `docs/README.md`, `00`, `02`, `03`, `04`, `05`, `06` i `07`, totes
  amb l'etiqueta «proposta, no implementada» o equivalent.
- [x] Respecte dels canvis preexistents de l'usuari: `opencode.json` i els fitxers Unity sense segu
  han deixat intactes; només s'han tocat fitxers de `docs/`.
- [x] Comprovació de coherència: `git diff --check` sense sortida i cap secció nova dona per fet cap
  implementació.

## EN PROGRESO

- [~] Congelació de decisions: D-01 (canvi de mode al lobby), D-02/D-03 (desempat i empat), D-04/D-05
  (dau i casella final), D-06 (torn complet), D-07/D-10 (configuració i símbols), D-08 (rutes),
  D-09/D-11/D-12 (efectes i desconnexions), D-13/D-14 (BD i migració) i D-15 (Unity/Electron).
- [~] Preparació de la Fase 1: no iniciada; pendent d'aprovació i de tancar D-13 abans de crear el
  pool i l'usuari de catàleg.
- [~] Revisió final de coherència creuada entre els deu fitxers documentals; s'ha de repetir si
  l'equip aprova canvis o si es reprèn en una altra sessió.

## PENDIENTE

- [ ] **Fase 1** — carpeta `idea-party-service/`, CommonJS, `package.json`, Dockerfiles, `server.js`,
      `routes.js`, `websockets.js`, `register.js`, pool, `/health` i `/health/db`.
- [ ] **Fase 2** — sales, participants, símbols, posicions, taulell, token i persistència `IDEA_*`.
- [ ] **Fase 3** — pregunta comuna, distàncies `BIGINT`, top 3, encert exacte, tirades i desempat.
- [ ] **Fase 4** — dau del servidor, moviment, caselles, efectes centralitzats, modalitats i victòria.
- [ ] **Fase 5** — selecció a Home/lobby, configuració adaptada, store/socket propis, vistes,
      components i navegació; decidir D-08 i D-15 abans de tocar Unity/Electron.
- [ ] **Fase 6** — Compose, Nginx/Vite, allowlist i registre del gestor, health-check, CI i deploy
      seqüencial; decidir D-14 abans de tocar `db-compat.sh`.
- [ ] **Fase 7** — partides completes, multijugador, reconnexió, sincronització, efectes, victòria,
      regressió del mode tradicional i prova d'independència amb `game-service` aturat.
- [ ] Actualitzar aquest document **al final de cada fase**, amb comandos executats i resultats reals.
- [ ] No donar per verificat Unity Play, Docker, CI ni producció si no s'han executat realment.

## PROBLEMAS

- [!] **Cap implementació**: tot el que hi ha avui és documentació; la fila d'IDEA PARTY a
  `00-auditoria-i-pla.md` és ❌ a propòsit.
- [!] **Fals verd de BD**: si la migració nova només entra a `init.sql`, el CI efímer passaria però
  el volum desplegat no tindria taules. Cal migració idempotent i decisió explícita sobre
  `db-compat.sh` (D-14).
- [!] **Doble sessió/socket**: un store propi pot xocar amb `router.beforeEach` i `rutaActual`, que
  avui només llegeixen `stores/game.js`. Cal un sol propietari del token/socket per mode.
- [!] **Precisió `BIGINT`**: `Number()` perd exactitud per sobre de `2^53`; comparar amb `BigInt` i
  mantenir cadenes decimals als DTO. Unity té `SliderInt` limitat a `int`.
- [!] **Col·lisió de prefixos**: `/api`, `/ws` i `/manager` ja estan ocupats; `nginx.conf` està
  hornejat a la imatge i Vite té la seva pròpia taula de proxies.
- [!] **Registre protegit**: sense `MANAGER_PASSWORD` en producció, `POST /services/register` respon
  503. La URL registrada ha de ser la DNS interna `http://idea-party-service:3100`.
- [!] **Deute preexistent fora d'abast**: manca de `CHECK`, Unity sense Play, Electron sense
  instal·lador validat i incoherència US-18…US-21 al backlog. S'ha de registrar, no corregir aquí.
- [!] **Canvis aliens**: `opencode.json` i fitxers Unity no versionats eren presents abans d'aquesta
  fase i no s'han de descartar ni sobrescriure.

## ARCHIVOS MODIFICADOS

- [x] `docs/IDEA_PARTY.md` — creat; referència de HEAD actualitzada a `29159bb`.
- [x] `docs/IDEA_PARTY_PROGRESS.md` — creat; aquest fitxer.
- [x] `docs/README.md` — índex i estat en una línia amb IDEA PARTY com a proposta no implementada.
- [x] `docs/00-auditoria-i-pla.md` — fila ❌ a la matriu i secció 7 de seguiment de la proposta.
- [x] `docs/02-ux-ui.md` — secció 5 de reutilització de lobby i sistema visual.
- [x] `docs/03-arquitectura-i-protocol.md` — secció 6 de frontera de servei i protocol propi.
- [x] `docs/04-acces-a-dades.md` — secció 8 de l'esquema `IDEA_*` proposat.
- [x] `docs/05-product-backlog.md` — secció 6 amb IP-01…IP-17 com a pendents.
- [x] `docs/06-desplegament-i-operacions.md` — secció 10 d'infraestructura planificada, no aplicada.
- [x] `docs/07-codigo-y-tecnologias.md` — índex i secció 15 de guia de lectura de la proposta.
- [ ] Cap fitxer `.js`, `.vue`, `.cs`, Dockerfile, `docker-compose*.yml`, `nginx.conf`, workflow,
      `init.sql`, migració ni `db-compat.sh`.

## ÚLTIMAS PRUEBAS

- [x] `git status --short --branch` — branch `develop`, HEAD `29159bb`; només fitxers de `docs/`
  modificats/creats per aquesta fase, més els canvis preexistents d'`opencode.json` i Unity.
- [x] `git diff --check` — sense sortida (cap error d'espai a les línies versionades tocades).
- [x] `git diff --no-index --check /dev/null docs/IDEA_PARTY.md` — sense avisos de whitespace; el codi
  de sortida `1` només indica que el fitxer nou difereix de `/dev/null`.
- [x] Comprovació manual de capçaleres: seccions presents a `00` (§7), `02` (§5), `03` (§6), `04` (§8),
      `05` (§6), `06` (§10) i `07` (§15).
- [ ] No s'han executat `npm run build`, `node --check`, tests, Docker, CI, migracions SQL, Unity Play,
      Electron ni producció. **No s'ha provat cap funcionalitat d'IDEA PARTY perquè no existeix.**

## SIGUIENTE PASO

1. **Aturar-se i demanar aprovació explícita** per començar la Fase 1 amb l'abast exacte:
   `idea-party-service/` nou, sense tocar `game-service` ni els contractes existents.
2. Abans de programar, tancar per escrit D-01, D-02, D-03, D-06, D-07, D-08, D-13 i D-15, com a
   mínim, perquè condicionen store, sessions, rutes, BD i paritat de clients.
3. Si s'aprova, crear primer l'esquelet CommonJS i `/health`; després afegir sales i token; i només
   llavors preguntes, dau i taulell. Actualitzar aquest fitxer al final de cada pas.
4. Si apareix qualsevol canvi addicional, destructiu o de major abast (per exemple afegir la migració
   a `db-compat.sh`), aturar i demanar una autorització nova i específica.

## INSTRUCCIONES PARA RETOMAR

1. Llegeix primer `AGENTS.md`, `docs/README.md`, `docs/IDEA_PARTY.md` i aquest `IDEA_PARTY_PROGRESS.md`.
2. Llegeix després els documents específics rellevants (`00`, `02`, `03`, `04`, `05`, `06`, `07`) i
   **verifica el codi real**: la documentació pot quedar desactualitzada.
3. Comprova `git status --short --branch`, `git diff` i `git log -5 --oneline`. No descartis ni
   sobreescriguis canvis de l'usuari; a la darrera comprovació `opencode.json` i certs fitxers Unity
   estaven pendents i són aliens a IDEA PARTY.
4. Mantén el mode supervisat: presentation del pla amb diagnòstic, evidències, fitxers, riscos i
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
> `docs/IDEA_PARTY.md`; després verifica `git status`, `git diff` i el codi real. IDEA PARTY només
> té documentació de Fase 0: no donis per implementat res del microservei. Mantén el mode
> supervisat, presenta el pla per a la Fase 1 i demana aprovació explícita abans de crear cap fitxer
> de codi, infraestructura, BD o CI. Quan acabis, actualitza aquest document amb les proves reals.»
