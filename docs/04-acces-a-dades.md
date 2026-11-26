# Accés a dades

## 1. Model entitat-relació

```text
+---------------+        +---------------------------+
| CATEGORIA     |1      N| PREGUNTA                  |
|---------------|--------|---------------------------|
| id_categoria  |        | id_pregunta               |
| nom_categoria |        | enunciat                  |
+-------+-------+        | resposta_correcta BIGINT  |
        |1               | unitat                    |
        |                | minimo / maximo BIGINT    |
        |N               | id_categoria              |
+-------+--------+       | imagen_url/keyword/alt    |
| PARTIDA        |       +-------------+-------------+
|----------------|                    |1
| id_partida     |                    |
| codi_partida UQ|                    |N
| estat          |1  N +--------------+------+
| data_inici     |----| RONDA                |
| id_categoria   |    |----------------------|
| num_rondas     |    | id_ronda             |
| num_participants   | nombre_ronda         |
+-------+--------+    | estat                |
        |1            | codi_partida         |
        |             | id_pregunta          |
        |N            +-----------+----------+
+-------+--------+                |1
| PARTICIPANTS   |1             N|
|----------------|--------------+
| id_participant |     +---------------------------+
| nom            |     | RESPUESTA                 |
| codi_partida   |-----|---------------------------|
| rejoin_token UQ|  1  | id_resposta               |
+---------------+      | id_participant            |
                       | id_ronda                  |
                       | valor_estimat BIGINT      |
                       | posicio                   |
                       | punts                     |
                       +---------------------------+
```

Cardinalitats:

- Una `CATEGORIA` té moltes `PREGUNTA`; una `PREGUNTA` pertany a una categoria.
- Una `PARTIDA` té una categoria, moltes `RONDA` i molts `PARTICIPANTS`.
- Una `RONDA` té una `PREGUNTA` i moltes `RESPUESTA`.
- Un `PARTICIPANT` té moltes `RESPUESTA` (una per ronda com a màxim).

## 2. Model relacional

| Taula | Columnes | Claus i restriccions |
|---|---|---|
| `CATEGORIA` | `id_categoria`, `nom_categoria` | PK `id_categoria`; `nom_categoria` NOT NULL |
| `PARTIDA` | `id_partida`, `estat`, `codi_partida`, `data_inici`, `id_categoria`, `num_rondas`, `num_participants` | PK; `codi_partida` UNIQUE; FK `id_categoria`; `estat` ENUM(`esperant`,`en curs`,`acabada`) |
| `PARTICIPANTS` | `id_participant`, `nom`, `codi_partida`, `rejoin_token` | PK; `UNIQUE (codi_partida, nom)`; `rejoin_token` UNIQUE i NOT NULL (generat pel servidor); FK `codi_partida` |
| `PREGUNTA` | `id_pregunta`, `enunciat`, `resposta_correcta`, `unitat`, `minimo`, `maximo`, `id_categoria`, `imagen_url`, `imagen_keyword`, `imagen_alt` | PK; FK `id_categoria`; `resposta_correcta` `BIGINT NOT NULL`; `minimo`/`maximo` `BIGINT NULL`; columnes d'imatge `NULL` |
| `RONDA` | `id_ronda`, `nombre_ronda`, `estat`, `codi_partida`, `id_pregunta` | PK; FK `codi_partida`; FK `id_pregunta`; `estat` ENUM(`en espera`,`oberta`,`tancada`) |
| `RESPUESTA` | `id_resposta`, `id_participant`, `id_ronda`, `valor_estimat`, `posicio`, `punts` | PK; `UNIQUE (id_participant, id_ronda)`; `valor_estimat` `BIGINT`; FK participant `RESTRICT`; FK ronda |

Pendent (RAD-1): afegir `CHECK` (`num_rondas > 0`, `num_participants > 0`,
`minimo <= maximo`, `posicio >= 0`, `punts >= 0`, `nombre_ronda > 0`) i separar l'esquema
(`schema.sql`) de les dades inicials (`dades-inicials.sql`).

El 13/11 es va afegir `PARTICIPANTS.rejoin_token` i `ON DELETE CASCADE` a la FK de `RESPUESTA`;
la reversió del 15/11 va desfer el conjunt. El 17/11 s'ha tornat a implementar el token (sense
cascade) amb `database/migrations/2026-11-17_rejoin_token.sql`: columna `VARCHAR(64) NOT NULL`,
índex únic i `UUID()` per a les files antigues. `scripts/db-compat.sh` l'aplica a cada desplegament i
`init.sql` ja la inclou. El rollback del 15/11 ja no és compatible amb aquest codi.

El 17/11 també es van passar `resposta_correcta`, `minimo` i `maximo` de `INT` a `BIGINT`. Els
volums nous ho prenen de `init.sql`; els antics reben automàticament la migració idempotent
`database/migrations/2026-11-17_bigint_preguntas.sql` via `db-compat.sh`, després de la del token.

El 19/11 s'hi van afegir tres columnes opcionals a `PREGUNTA` per a la imatge de cada pregunta:
`imagen_url VARCHAR(500)`, `imagen_keyword VARCHAR(150)` i `imagen_alt VARCHAR(255)`. Les noves
instal·lacions les prenen de `init.sql`; els volums antics reben
`database/migrations/2026-11-19_pregunta_imagen.sql`, tercera migració de `db-compat.sh`. És
idempotent i no esborra res: només afegeix columnes i completa els metadats de les 15 preguntes
inicials. Si no s'aplica, `ronda.repository.js` detecta l'error de columna absent i consulta sense
aquests camps, però no hi haurà foto. `UnsplashService` és best-effort: amb `UNSPLASH_ACCESS_KEY`
absent o sense xarxa, la partida continua.

El 22/11 s'han afegit dues migracions més, també idempotents i aplicades per `db-compat.sh` **després**
de la d'imatges: `database/migrations/2026-11-22_pregunta_duplicados_unique.sql` (restricció única
del títol de pregunta per categoria, per evitar duplicats en importar) i
`database/migrations/2026-11-22_respuesta_valor_bigint.sql` (`RESPUESTA.valor_estimat` a `BIGINT`,
per conservar estimacions grans amb la mateixa precisió que `PREGUNTA`). `init.sql` ja conté les
cinc restriccions/columnes; un volum antic arriba al mateix esquema quan es desplega. Els dos
fitxers del 15/11 són històrics i no s'han d'aplicar amb aquest codi. Les cinc s'han aplicat i
verificat en local el 22/11 sobre `xampp_mysql` (índex únic present i `valor_estimat` `BIGINT`),
i `/api/health/db` confirma la connexió amb `SELECT 1`.

## 3. Què es desa i què viu en memòria

Criteri: una dada es desa si (a) ha de durar més que la ronda o el procés, (b) cal que SQL la
calculi o (c) una transacció l'ha de bloquejar i comprovar.

| Dada | On viu | Per què |
|---|---|---|
| Categories i preguntes | BD | Han de durar entre partides; el banc de preguntes és el producte |
| Partida (codi, estat, categoria, núm. rondes, aforament) | BD | El codi ha de ser únic i l'estat ha de sobreviure al procés; categoria, rondes i aforament s'actualitzen en editar la partida |
| Nom de la partida, mode i temps configurats (`nom_partida`, `mode`, `tempsVotMs`, `tempsResultatsMs`) | Memòria (`rooms`) | Són configuració de la sala en directe; no hi ha columnes noves a `PARTIDA` i es perden si reinicia el procés |
| Participants (nom i token) | BD | `UNIQUE (codi_partida, nom)` evita noms repetits; `rejoin_token` (únic, generat pel servidor) permet reprendre el participant sense suplantació |
| Rondes (número, pregunta, estat) | BD | Cal bloquejar-les amb `FOR UPDATE` en respondre i tancar |
| Respostes (valor, posició, punts) | BD | Amb aquestes files es calcula la classificació SQL sota demanda (`GET /api/partidas/:id/classificacio`); la partida en directe manté un rànquing en memòria |
| Connexions obertes | Memòria | Ningú no les consulta a la BD; canvien a cada segon |
| Qui ha respost en directe | Memòria (`sala.respostes`) | És estat de UI en temps real; la resposta ja és a la BD |
| Estat de la ronda en curs | Memòria (`rondaTancada`, `tancantRonda`, `timerVot`) | És control de flux, no dada de negoci; el timeout es reprograma si falla la BD i s'atura amb la sala buida |
| Classificació acumulada i final | **No es desa en una taula** | Es calcula amb `JOIN`/`SUM`/`GROUP BY` sobre `RESPUESTA` quan se sol·licita (RAD-3 resolt); mentre la sala és viva, `classificacio()` a `websockets.js` manté el rànquing en memòria per al joc en directe |
| `posicio` i `punts` de la ronda en curs | BD en tancar | Un cop calculats formen part del resultat i s'exporten |

## 4. Operacions de persistència

| Operació | Tecnologia | Notes |
|---|---|---|
| Crear categoria / llistar / editar / esborrar | **Sequelize** (RAD-2) | Bloquejar esborrat si té preguntes |
| CRUD de preguntes i consultes amb `include` de categoria | **Sequelize** (RAD-2) | Models sobre taules existents, sense `sync()`; les escriptures exigeixen `x-admin-token` |
| GET públic del banc de preguntes | **mysql2** / JSON estàtic | `/api/preguntes` i `/api/preguntas` sense `resposta_correcta`; cap token requerit |
| Crear partida + rondes + amfitrió | **mysql2**, transacció | Atomicitat: si falla una part, rollback |
| Actualitzar partida i regenerar rondes (`PUT /api/rooms/:id`, editor del lobby) | **mysql2**, transacció + `FOR UPDATE` sobre `PARTIDA` | Exigeix `esperant` i token d'host; valida preguntes disponibles, actualitza la fila, esborra i recrea `RONDA`, i després sincronitza `sala.preguntes` i difon `ROOM_STATE` |
| Actualitzar partida (ruta genèrica `PUT /api/partidas/:id`) | **mysql2**, transacció | Fa la part de BD sense demanar token d'host i sense sincronitzar la sala en memòria; risc documentat a `00-auditoria-i-pla.md` §3.2, punt 13 |
| Unir-se a una partida (WS) | **mysql2**, transacció + `FOR UPDATE` | Bloqueja `PARTIDA` i comprova límit i estat |
| Alta de participant (REST) | **mysql2**, transacció + `FOR UPDATE` | Bloqueja `PARTIDA` i exigeix `estat === 'esperant'` (409 si no); no retorna el token |
| Obrir ronda (pregunta no repetida) | **mysql2** | Selecció de preguntes no usades a la partida |
| Desar resposta | **mysql2**, transacció + `FOR UPDATE` sobre `RONDA` | Ordre `RONDA → PARTIDA → RESPUESTA`; `UNIQUE` evita duplicats i es recalculen els punts |
| Tancar ronda (posició + punts) | **mysql2**, transacció + `FOR UPDATE` sobre `RONDA` | Ordre `RONDA → PARTIDA → RESPUESTA`; valida `oberta → tancada`, recalcula punts i retorna les files |
| Modificació/baixa de participant | **mysql2** | Exigeix la capçalera `x-rejoin-token` (403 sense capçalera, 404 si no coincideix) |
| Classificació acumulada/final | **mysql2**, `JOIN` + `SUM` + `GROUP BY` | `GET /api/partidas/:id/classificacio` |
| Importar preguntes JSON/CSV | **fs.promises** + `csv-parse` + **Sequelize** (RAD-5) | Transacció única, duplicats i informe per fila |
| Exportar preguntes/partida a JSON/CSV | **csv-stringify** (RAD-5) | Vegeu §§6–7 |

## 5. Transaccions obligatòries (RAD-4) — implementades

Les tres operacions obligatòries són transaccionals i comparteixen un ordre de bloqueig compatible:
**`RONDA` → `PARTIDA` → `RESPUESTA`**. `RondaRepository.findByIdAmbBloqueig()` fa `SELECT … FOR UPDATE`
i `PartidaRepository.findByCodiPartidaAmbBloqueig()` fa el mateix sobre `PARTIDA`.

1. **Tancar ronda (atomicitat).** `RondaService.tancar()` bloqueja, valida la transició
   `oberta → tancada` (409 si ja està tancada o no està oberta), recalcula posició i punts de totes
   les respostes, retorna les files actualitzades i commita. Si falla a mig camí, rollback. A més,
   `finalitzarRonda()` usa `sala.tancantRonda` per evitar tancaments duplicats i, si la BD falla,
   deixa la ronda oberta localment i reprograma el timeout amb un `ERROR` opac al client.
2. **Unir-se a una partida (concurrència).** `SELECT … FOR UPDATE` sobre `PARTIDA`, comprovar estat i
   límit i inserir el participant. Tant `onJoin` (WS) com `POST /api/participants` (REST) exigeixen
   `estat === 'esperant'`; el segon respon 409 si la partida ja ha començat i no exposa el token.
3. **Respondre (concurrència).** `SELECT … FOR UPDATE` sobre `RONDA`, comprovar que és `oberta` i
   inserir la resposta; després recalcula punts dins de la mateixa transacció. Així una resposta
   tardana ja no pot quedar desada sense puntuar mentre una altra transacció tanca la ronda.

A més d'aquestes tres operacions obligatòries, l'editor del lobby (25/11) fa una quarta transacció:
`PartidaService.update()` bloqueja `PARTIDA` amb `FOR UPDATE`, comprova l'estat i l'aforament,
comprova que la categoria tingui prou preguntes, actualitza la fila i **esborra i recrea totes les
`RONDA`** abans de commitar. Si falla qualsevol pas, rollback. El token d'host es comprova a la ruta
`PUT /api/rooms/:id`, no dins del servei; per això la ruta genèrica `PUT /api/partidas/:id` no és
equivalent i és un risc obert (vegeu l'auditoria, §3.2, punt 13).

## 6. Format d'importació de preguntes (JSON)

Fitxer `preguntes.json`:

```json
{
  "categories": [
    { "id_categoria": 3, "nom_categoria": "Ciència" }
  ],
  "preguntes": [
    {
      "enunciat": "Quants quilòmetres mesura aproximadament l'equador terrestre?",
      "resposta_correcta": 40075,
      "unitat": "km",
      "minimo": 35000,
      "maximo": 45000,
      "id_categoria": 3
    },
    {
      "enunciat": "Pregunta incompleta d'exemple",
      "resposta_correcta": "molts",
      "unitat": "km",
      "minimo": 100,
      "maximo": 10,
      "id_categoria": 3
    }
  ]
}
```

Regles de `validarPregunta(pregunta) → { valid, errors }`:

- `enunciat`: string no buit, màxim 1000 caràcters.
- `resposta_correcta`: enter.
- `minimo` i `maximo`: enters i `minimo <= maximo`.
- `resposta_correcta` dins de `[minimo, maximo]`.
- `id_categoria`: enter positiu; **l'existència a `CATEGORIA` la comprova `pregunta.service.js`**, no `validarPregunta()`.
- `unitat`: string opcional.

La importació ha de desar les vàlides i retornar un resum:

```json
{
  "importades": 12,
  "descartades": [
    { "index": 1, "errors": ["resposta_correcta no és un enter", "minimo > maximo"] }
  ]
}
```

Totes les preguntes vàlides s'escriuen en **una única transacció**; un error de BD fa rollback
complet. Es rebutgen duplicats (`enunciat` + `id_categoria`) dins del fitxer i contra el banc. Els
valors BIGINT s'accepten com a número enter segur o com a cadena decimal, i es validen amb `BigInt`
(abans de 2^53 no es perd precisió). El fitxer temporal s'esborra sempre.

Endpoints (àlies amb `preguntes` i `preguntas`):

| Mètode | Ruta | Resultat |
|---|---|---|
| `POST` | `/api/preguntas/importar` | Importa JSON (camp `fitxer`) |
| `POST` | `/api/preguntas/importar-csv` | Importa CSV (camp `fitxer`) amb capçaleres `enunciat,resposta_correcta,unitat,minimo,maximo,id_categoria` (més `imagen_*`, opcionals). També accepta àlies anglesos |
| `GET` | `/api/preguntas/exportar` | JSON documentat més amunt |
| `GET` | `/api/preguntas/exportar-csv` | CSV del banc amb `id_pregunta,enunciat,resposta_correcta,unitat,minimo,maximo,id_categoria,nom_categoria,imagen_url,imagen_keyword,imagen_alt` |

L'informe d'importació també inclou `total`, `categoriesCreades` i `categoriesDescartades`.

## 7. Format d'exportació de partida (CSV)

`GET /api/partidas/:id/export` (àlies: `/exportar-csv`) → `text/csv`, una fila per resposta:

```csv
codi_partida,nom_participant,ronda,pregunta,resposta_correcta,valor_estimat,distancia,posicio,punts,total
A7K2,Adrià,1,Quants quilòmetres mesura l'equador?,40075,39000,1075,1,3,3
A7K2,Izan,1,Quants quilòmetres mesura l'equador?,40075,42000,1925,2,2,2
A7K2,Erik,1,Quants quilòmetres mesura l'equador?,40075,25000,15075,3,1,1
```

Columnes: dades de la partida, del participant, de la ronda i de la resposta, més la distància
(`ABS(valor_estimat - resposta_correcta)`) i el total acumulat. Només s'exporten partides en
estat `acabada` (400 si encara no ho estan). El detall s'obté amb una sola consulta SQL que
uneix `PARTIDA`, `RONDA`, `PREGUNTA`, `RESPUESTA` i `PARTICIPANTS`.

`GET /api/partidas/:id/export-json` → descarrega el mateix contingut estructurat:
`{ partida, classificacio, respostes }`, amb `respostes` una llista dels camps del CSV.

`GET /api/partidas/:id/classificacio` → `{ codi_partida, classificacio: [{ id_participant,
participant, punts_totals }] }`, ordenada per punts i nom amb `SUM`/`GROUP BY`.

## 8. IDEA PARTY: esquema `IDEA_*` (Fases 2 i 3 aplicades al MySQL local; Fase 4 sense DDL nou)

La decisió aprovada per a IDEA PARTY és **MariaDB compartida amb taules noves amb prefix `IDEA_`**.
A 25/11 `database/init.sql` conté **set** taules noves i existeixen dues migracions manuals
idempotents: `2026-11-25_idea_party_fase2.sql` i `2026-11-25_idea_party_fase3.sql`. Ambdues s'han
aplicat al contenidor local `xampp_container2` amb còpia de seguretat lògica prèvia; la comprovació
posterior amb `information_schema` confirma les set taules, FK només interns i columnes `BIGINT`.
**No s'han aplicat a cap volum desplegat**, però D-20 (26/11) les ha afegit a `db-compat.sh`, que
ara aplica set migracions i verifica la forma de l'esquema IDEA amb `scripts/db-compat-check.sql`
abans del build.

| Entitat | Estat | Finalitat i restriccions reals |
|---|---|---|
| `IDEA_PARTIDA` | Fase 2 | sala, estat, categoria lògica, longitud i torns; `codi_partida VARCHAR(4) UNIQUE`; sense CHECK |
| `IDEA_JUGADOR` | Fase 2 | nom, símbol, posició, rol i token; `UNIQUE (codi_partida, nom)`, `UNIQUE (codi_partida, simbol)`, `rejoin_token VARCHAR(64) UNIQUE NOT NULL`; `simbol` amb `utf8mb4_bin` |
| `IDEA_TABLERO` / `IDEA_CASILLA` | Fase 2 | taulell i tipus de casella; `UNIQUE (id_partida)`, `UNIQUE (id_tablero, numero)`; FK només entre taules `IDEA_*` |
| `IDEA_TURNO` | Fase 3 | pregunta, estat, modalitat i termini; `UNIQUE (id_partida, numero)`; FK a `IDEA_PARTIDA` |
| `IDEA_PREGUNTA` | Fase 3 | còpia pública de la pregunta del torn; `UNIQUE (id_turno)`; **sense FK** a `PREGUNTA` |
| `IDEA_RESPUESTA` | Fase 3 | estimació i distància calculada; `UNIQUE (id_turno, id_jugador)`; `valor_estimat`/`distancia` `BIGINT` |
| Registre d'efectes | Fase 4, JSON | `src/data/efectes.json` validat amb zod a `src/utils/efectes.js`; 8 codis únics, `tipus`, `parametres`, `probabilitat`, `sentit`; **cap taula SQL ni migració nova** |

Regles addicionals:

- **D-13:** es va tancar amb usuari SQL dedicat (`idea_catalog`) amb `SELECT` **per columna** sobre
  `PREGUNTA`/`CATEGORIA` i contrasenya externa via `CATALOG_DB_*`; es va comprovar que falla en llegir
  `imagen_url` o fer `UPDATE`. El 26/11, per decisió explícita de l'operador, Compose fa servir
  `DB_USER`/`DB_PASSWORD` de game-service perquè la contrasenya dedicada no estava disponible.
  L'adaptador segueix fent només `SELECT` de columnes concretes i `resposta_correcta` no apareix en
  DTO públics ni en esdeveniments abans del tancament.
- **Codi sense col·lisió (D-19, 26/11):** les dues línies comparteixen la BD `HowMuch`, però cap
  taula nova. En crear sala, `game-service` i `idea-party-service` adquireixen
  `GET_LOCK(CONCAT(DATABASE(), ':codi:', ?), 2)` amb la connexió de la seva transacció, comproven
  amb aquesta mateixa connexió que el codi no existeix a l'altra taula (`IDEA_PARTIDA` / `PARTIDA`)
  i alliberen amb `RELEASE_LOCK` al `finally`, després de `commit` o `rollback`. Un codi que xoca es
  descarta i es torna a generar fins a 20 candidats; les `UNIQUE` existents són l'últim recurs. Un
  volum antic sense l'altra taula (`ER_NO_SUCH_TABLE`) es tracta com a "codi lliure". Cap migració,
  cap canvi a `db-compat.sh` i cap transacció distribuïda. El resultat de `GET_LOCK` es normalitza
  (`1` o `'1'`) perquè MySQL 8 el retorna com a `BIGINT` i el pool amb `bigNumberStrings` el converteix
  a cadena, mentre MariaDB el retorna numèric; sense això els 20 candidats es descarten i
  `POST /api/rooms` respon 503.
- **Precisió:** `resposta_correcta`, `minimo`, `maximo`, `valor_estimat` i `distancia` són `BIGINT`
  al volum local. El pool té `supportBigNumbers`/`bigNumberStrings` i `src/utils/bigint.js` compara
  amb `BigInt` i cadenes decimals, sense `Number()`; JS només és exacte fins a `2^53`.
- **Fase 4:** el dau (6 cares), el moviment amb *clamp* i la resolució d'efectes passen pel servei
  abans del `commit` i de mutar el `Map`. Les posicions s'escriuen a `IDEA_JUGADOR.posicio` i la
  modalitat d'una pregunta a `IDEA_TURNO.modalitat` (abans sempre `NULL`). Les tirades pendents, el
  dau en curs, els efectes aplicats i el guanyador segueixen sent volàtils al `Map`: no hi ha
  `IDEA_EFECTO`, `IDEA_EFECTO_APLICADO` ni `IDEA_TIRADA`, i `db-compat.sh` no s'ha tocat.
- **Bloqueig:** ordre fix `IDEA_PARTIDA → IDEA_TABLERO → IDEA_CASILLA → IDEA_JUGADOR → IDEA_TURNO →
  IDEA_RESPUESTA`, amb `commit` abans de mutar el `Map` i sense transaccions distribuïdes amb
  `game-service`. La tirada es revalida just abans del `commit`; si el timeout ha canviat la generació
  de la fase de daus, la transacció fa rollback. Tancar el torn i obrir el següent comparteixen
  transacció, i un `ERROR` determinista únic informa si l'obertura falla sense rearmar timers.
- **Migracions:** ambdues són idempotents i el seu DDL és idèntic al d'`init.sql`; s'han aplicat al
  MySQL local i verificat amb `information_schema`. D-20 les afegeix a `db-compat.sh` amb
  aprovació explícita perquè, si només fossin a `init.sql`, el CI efímer passaria però el volum
  desplegat no tindria les taules. El mateix D-20 afegeix una verificació de forma: `CREATE TABLE
  IF NOT EXISTS` no corregeix esquemes derivats, però el check els detecta i aborta el desplegament.
- **CHECK:** decidit no incloure'n cap a Fase 2; els rangs es validen als DTO i la barrera SQL es
  deixarà per a una migració posterior un cop verificada la versió real de MariaDB/MySQL.
- **Col·lació:** `simbol` usa `utf8mb4_bin` perquè `utf8mb4_unicode_ci` tracta `🚀` i `🪐` com a iguals.

Detall i model complet a [`IDEA_PARTY.md`](IDEA_PARTY.md) §7. Les Fases 2 i 3 són codi, migracions
aplicades al MySQL local i documentació; la Fase 4 és codi i proves amb dobles, sense canvis
d'esquema. La integració al stack i qualsevol volum desplegat queden fora d'aquesta fase.
