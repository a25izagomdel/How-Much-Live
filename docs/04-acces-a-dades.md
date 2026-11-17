# Accés a dades

## 1. Model entitat-relació

```text
+-----------+          +-----------+
| CATEGORIA |1        N| PREGUNTA  |
|-----------|----------|-----------|
| id        |          | id        |
| nom       |          | enunciat  |
+-----+-----+          | resposta  |
      |1               | unitat    |
      |                | minimo    |
      |N               | maximo    |
+-----+-----------+    +-----+-----+
| PARTIDA         |          |1
|-----------------|          |
| id              |          |N
| codi (UNIQUE)   |    +-----+-----+
| estat           |1  N| RONDA     |
| data_inici      |----|-----------|
| num_rondes      |    | id        |
| num_participants|    | nombre    |
+-----+-----------+    | estat     |
      |1               +-----+-----+
      |                      |1
      |N                     |
+-----+-----------+          |N
| PARTICIPANTS    |1        N|
|-----------------|----------+
| id              |    +-----------+
| nom             |    | RESPUESTA |
|                 |----|-----------|
+-----------------+  1 | valor     |
                        | posicio   |
                        | punts     |
                        +-----------+
```

Cardinalitats:

- Una `CATEGORIA` té moltes `PREGUNTA`; una `PREGUNTA` pertany a una categoria.
- Una `PARTIDA` té una categoria, moltes `RONDA` i molts `PARTICIPANTS`.
- Una `RONDA` té una `PREGUNTA` i moltes `RESPUESTA`.
- Un `PARTICIPANT` té moltes `RESPUESTA` (una per ronda com a màxim).

## 2. Model relacional

| Taula | Columnes | Claus i restriccions |
|---|---|---|
| `CATEGORIA` | `id_categoria`, `nom_categoria` | PK `id_categoria`; `nom` NOT NULL |
| `PARTIDA` | `id_partida`, `estat`, `codi_partida`, `data_inici`, `id_categoria`, `num_rondas`, `num_participants` | PK; `codi_partida` UNIQUE; FK `id_categoria`; `estat` ENUM(`esperant`,`en curs`,`acabada`) |
| `PARTICIPANTS` | `id_participant`, `nom`, `codi_partida`, `rejoin_token` | PK; `UNIQUE (codi_partida, nom)`; `rejoin_token` UNIQUE i NOT NULL (generat pel servidor); FK `codi_partida` |
| `PREGUNTA` | `id_pregunta`, `enunciat`, `resposta_correcta`, `unitat`, `minimo`, `maximo`, `id_categoria` | PK; FK `id_categoria`; `resposta_correcta` `BIGINT NOT NULL`; `minimo`/`maximo` `BIGINT NULL` |
| `RONDA` | `id_ronda`, `nombre_ronda`, `estat`, `codi_partida`, `id_pregunta` | PK; FK `codi_partida`; FK `id_pregunta`; `estat` ENUM(`en espera`,`oberta`,`tancada`) |
| `RESPUESTA` | `id_resposta`, `id_participant`, `id_ronda`, `valor_estimat`, `posicio`, `punts` | PK; `UNIQUE (id_participant, id_ronda)`; FK participant `RESTRICT`; FK ronda |

Pendent (RAD-1): afegir `CHECK` (`num_rondas > 0`, `num_participants > 0`,
`minimo <= maximo`, `posicio >= 0`, `punts >= 0`, `nombre_ronda > 0`) i separar l'esquema
(`schema.sql`) de les dades inicials (`dades-inicials.sql`).

El 13/11 es va afegir `PARTICIPANTS.rejoin_token` i `ON DELETE CASCADE` a la FK de `RESPUESTA`;
la reversió del 15/11 va desfer el conjunt. El 17/11 s'ha tornat a implementar el token (sense
cascade) amb `database/migrations/2026-11-17_rejoin_token.sql`: columna `VARCHAR(64) NOT NULL`,
índex únic i `UUID()` per a les files antigues. `scripts/db-compat.sh` l'aplica a cada desplegament i
`init.sql` ja la inclou. El rollback del 15/11 ja no és compatible amb aquest codi.

El 17/11 també es van passar `resposta_correcta`, `minimo` i `maximo` de `INT` a `BIGINT`. Els
volums nous ho prenen de `init.sql`; els antics han d'aplicar manualment la migració idempotent
`database/migrations/2026-11-17_bigint_preguntas.sql` (no l'aplica `db-compat.sh`).

## 3. Què es desa i què viu en memòria

Criteri: una dada es desa si (a) ha de durar més que la ronda o el procés, (b) cal que SQL la
calculi o (c) una transacció l'ha de bloquejar i comprovar.

| Dada | On viu | Per què |
|---|---|---|
| Categories i preguntes | BD | Han de durar entre partides; el banc de preguntes és el producte |
| Partida (codi, estat, categoria, núm. rondes) | BD | El codi ha de ser únic i l'estat ha de sobreviure al procés |
| Participants (nom i token) | BD | `UNIQUE (codi_partida, nom)` evita noms repetits; `rejoin_token` (únic, generat pel servidor) permet reprendre el participant sense suplantació |
| Rondes (número, pregunta, estat) | BD | Cal bloquejar-les amb `FOR UPDATE` en respondre i tancar |
| Respostes (valor, posició, punts) | BD | Avui la classificació es reconstrueix en memòria des d'aquestes files; l'objectiu RAD-3 és calcular-la amb SQL |
| Connexions obertes | Memòria | Ningú no les consulta a la BD; canvien a cada segon |
| Qui ha respost en directe | Memòria (`sala.respostes`) | És estat de UI en temps real; la resposta ja és a la BD |
| Estat de la ronda en curs | Memòria (`rondaTancada`, timer) | És control de flux, no dada de negoci |
| Classificació acumulada i final | **No es desa** | S'ha de calcular amb `JOIN`/`SUM`/`GROUP BY` sobre `RESPUESTA` (RAD-3, pendent); avui ho fa `classificacio()` a `websockets.js` mentre la sala és viva |
| `posicio` i `punts` de la ronda en curs | BD en tancar | Un cop calculats formen part del resultat i s'exporten |

## 4. Operacions de persistència

| Operació | Tecnologia | Notes |
|---|---|---|
| Crear categoria / llistar / editar / esborrar | **Sequelize** (RAD-2) | Bloquejar esborrat si té preguntes |
| CRUD de preguntes i consultes amb `include` de categoria | **Sequelize** (RAD-2) | Models sobre taules existents, sense `sync()` |
| Crear partida + rondes + amfitrió | **mysql2**, transacció | Atomicitat: si falla una part, rollback |
| Unir-se a una partida | **mysql2**, transacció + `FOR UPDATE` | Bloqueja `PARTIDA` i comprova límit i estat |
| Obrir ronda (pregunta no repetida) | **mysql2** | Selecció de preguntes no usades a la partida |
| Desar resposta | **mysql2**, transacció + `FOR UPDATE` sobre `RONDA` | **Pendent** del bloqueig; `UNIQUE` evita duplicats |
| Tancar ronda (posició + punts) | **mysql2**, transacció | Recalcula totes les respostes i marca `tancada` |
| Classificació acumulada/final | **mysql2**, `JOIN` + `SUM` + `GROUP BY` | **Pendent** d'endpoint REST |
| Importar preguntes JSON | **fs.promises** + **Sequelize** (RAD-5) | **Pendent** |
| Exportar partida a CSV | **csv-stringify** (RAD-5) | **Pendent** |

## 5. Transaccions obligatòries (RAD-4)

1. **Tancar ronda (atomicitat).** Calcular i desar posició i punts de totes les respostes i
   marcar la ronda com a `tancada`. Si falla a mig camí, rollback per no deixar respostes sense
   puntuar.
2. **Unir-se a una partida (concurrència).** `SELECT … FOR UPDATE` sobre `PARTIDA`, comprovar
   estat i límit, inserir el participant. Implementat.
3. **Respondre (concurrència).** `SELECT … FOR UPDATE` sobre `RONDA`, comprovar `oberta` i
   inserir la resposta. La comprovació existeix però **sense bloqueig**; és el forat principal
   de RAD-4.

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
- `id_categoria`: enter existent a `CATEGORIA`.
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

## 7. Format d'exportació de partida (CSV)

`GET /api/partidas/:id/export` → `text/csv`, una fila per resposta:

```csv
codi_partida,nom_participant,ronda,pregunta,resposta_correcta,valor_estimat,distancia,posicio,punts,total
A7K2,Adrià,1,Quants quilòmetres mesura l'equador?,40075,39000,1075,1,3,3
A7K2,Izan,1,Quants quilòmetres mesura l'equador?,40075,42000,1925,2,2,2
A7K2,Erik,1,Quants quilòmetres mesura l'equador?,40075,25000,15075,3,1,1
```

Columnes: dades de la partida, del participant, de la ronda i de la resposta, més la distància
(`ABS(valor_estimat - resposta_correcta)`) i el total acumulat. Només s'exporten partides en
estat `acabada`.
