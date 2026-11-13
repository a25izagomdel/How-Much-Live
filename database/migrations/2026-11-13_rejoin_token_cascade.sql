-- ============================================================
-- Migració per a volums MySQL/MariaDB ja existents
-- ============================================================
-- `database/init.sql` només s'executa quan el volum és nou. Si ja
-- tens el volum `xampp_mysql` creat, aplica aquest fitxer una vegada:
--
--   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/2026-11-13_rejoin_token_cascade.sql
--
-- ABANS DE RES: fes una copia de seguretat. Aquesta migració toca
-- dades i claus foranes i el DDL no és transaccional:
--
--   docker exec xampp_container2 /opt/lampp/bin/mysqldump -u root HowMuch > backup_howmuch.sql
--
-- Entorn provat:
--   - MariaDB 10.4+ (XAMPP 8.x), que és el que fa servir el projecte.
--   - No fem servir `ADD COLUMN IF NOT EXISTS` ni `CREATE INDEX IF NOT
--     EXISTS`: comprovem information_schema i executem SQL dinàmic.
--     Això també funciona a MySQL 8, però no és l'objectiu principal.
--
-- Què fa:
--   1. Afegeix PARTICIPANTS.rejoin_token i omple els registres antics.
--   2. Canvia la FK RESPUESTA.id_participant a ON DELETE CASCADE.
--
-- Es pot tornar a executar: totes les operacions són idempotents.
-- Si la FK ja és CASCADE, no es torna a eliminar i recrear.
--
-- Si la recreació de la FK falla:
--   - El client `mysql` atura l'execució (tret que s'usi --force).
--   - La taula pot quedar-se sense la FK. La migració es pot tornar a
--     executar un cop corregida la causa; com que detecta que no hi ha
--     FK, la torna a crear.
--   - La causa habitual és que hi hagi respostes òrfenes. Aquest cas es
--     detecta ABANS del DROP i s'atura amb un error explícit.
-- ============================================================

USE HowMuch;

-- 0. Comprovacions prèvies -------------------------------------
-- Si aqui falla, la taula no existeix i no hi ha res a migrar.

SET @taula_participants := (
    SELECT COUNT(*)
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'PARTICIPANTS'
);

SET @taula_resposta := (
    SELECT COUNT(*)
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RESPUESTA'
);

SET @sql := IF(
    @taula_participants = 1 AND @taula_resposta = 1,
    'SELECT ''Taules PARTICIPANTS i RESPUESTA trobades'' AS comprovacio',
    'SELECT * FROM `MIGRACIO_ABORTADA_FALTEN_TAULES`'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 1. Token privat de reconnexió ---------------------------------

-- 1a. Columna (només si no existeix encara).

SET @te_columna := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'PARTICIPANTS'
      AND COLUMN_NAME = 'rejoin_token'
);

SET @sql := IF(
    @te_columna = 0,
    'ALTER TABLE PARTICIPANTS ADD COLUMN rejoin_token VARCHAR(64) NULL',
    'SELECT ''PARTICIPANTS.rejoin_token ja existeix'' AS avis'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 1b. Valors per als registres antics. UUID() s'avalua per fila.

UPDATE PARTICIPANTS
SET rejoin_token = UUID()
WHERE rejoin_token IS NULL OR rejoin_token = '';

-- 1c. NOT NULL (només si encara és nullable).

SET @es_nullable := (
    SELECT IS_NULLABLE
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'PARTICIPANTS'
      AND COLUMN_NAME = 'rejoin_token'
    LIMIT 1
);

SET @sql := IF(
    @es_nullable = 'YES',
    'ALTER TABLE PARTICIPANTS MODIFY rejoin_token VARCHAR(64) NOT NULL',
    'SELECT ''PARTICIPANTS.rejoin_token ja és NOT NULL'' AS avis'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 1d. Índex únic. Comprovem si ja n'hi ha CAP sobre la columna,
-- sigui quin sigui el seu nom; així evitem crear'n un de redundant.

SET @te_index_unic := (
    SELECT COUNT(DISTINCT INDEX_NAME)
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'PARTICIPANTS'
      AND COLUMN_NAME = 'rejoin_token'
      AND NON_UNIQUE = 0
);

SET @sql := IF(
    @te_index_unic = 0,
    'CREATE UNIQUE INDEX uq_participants_rejoin_token ON PARTICIPANTS (rejoin_token)',
    'SELECT ''Ja existeix un índex únic sobre rejoin_token'' AS avis'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2. RESPUESTA.id_participant ON DELETE CASCADE -----------------

-- 2a. Respostes òrfenes: si n'hi ha, la FK no es pot crear. Aturem
-- la migració ABANS del DROP per no deixar la taula sense clau.
-- La referència a una taula inexistent força l'error del client.

SET @orfes := (
    SELECT COUNT(*)
    FROM RESPUESTA r
    LEFT JOIN PARTICIPANTS p
      ON p.id_participant = r.id_participant
    WHERE p.id_participant IS NULL
);

SET @sql := IF(
    @orfes = 0,
    'SELECT ''Cap resposta òrfena'' AS comprovacio',
    'SELECT * FROM `MIGRACIO_ABORTADA_HI_HA_RESPOSTES_ORFENES`'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2b. FK actual. El nom pot variar segons com es va crear la taula
-- (`fk_resposta_participant`, `RESPUESTA_ibfk_1`, ...), així que el
-- busquem a information_schema i el substituïm amb SQL dinàmic.

SET @fk_actual := (
    SELECT k.CONSTRAINT_NAME
    FROM information_schema.KEY_COLUMN_USAGE k
    JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
      ON rc.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
     AND rc.CONSTRAINT_NAME = k.CONSTRAINT_NAME
     AND rc.TABLE_NAME = k.TABLE_NAME
    WHERE k.TABLE_SCHEMA = DATABASE()
      AND k.TABLE_NAME = 'RESPUESTA'
      AND k.COLUMN_NAME = 'id_participant'
      AND k.REFERENCED_TABLE_NAME = 'PARTICIPANTS'
    LIMIT 1
);

SET @delete_rule := (
    SELECT rc.DELETE_RULE
    FROM information_schema.KEY_COLUMN_USAGE k
    JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
      ON rc.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
     AND rc.CONSTRAINT_NAME = k.CONSTRAINT_NAME
     AND rc.TABLE_NAME = k.TABLE_NAME
    WHERE k.TABLE_SCHEMA = DATABASE()
      AND k.TABLE_NAME = 'RESPUESTA'
      AND k.COLUMN_NAME = 'id_participant'
      AND k.REFERENCED_TABLE_NAME = 'PARTICIPANTS'
    LIMIT 1
);

-- 2c. Si ja és CASCADE no la toquem (idempotència barata).

SET @sql := IF(
    @fk_actual IS NOT NULL AND @delete_rule <> 'CASCADE',
    CONCAT('ALTER TABLE RESPUESTA DROP FOREIGN KEY `', @fk_actual, '`'),
    'SELECT ''No cal eliminar cap FK'' AS avis'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2d. Crea la FK CASCADE si no n'hi havia cap o si l'hem eliminada.

SET @sql := IF(
    @fk_actual IS NULL OR @delete_rule <> 'CASCADE',
    'ALTER TABLE RESPUESTA ADD CONSTRAINT fk_resposta_participant FOREIGN KEY (id_participant) REFERENCES PARTICIPANTS (id_participant) ON DELETE CASCADE',
    'SELECT ''La FK ja és ON DELETE CASCADE'' AS avis'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 3. Verificació final ------------------------------------------

SELECT
    c.COLUMN_NAME,
    c.IS_NULLABLE,
    c.COLUMN_TYPE
FROM information_schema.COLUMNS c
WHERE c.TABLE_SCHEMA = DATABASE()
  AND c.TABLE_NAME = 'PARTICIPANTS'
  AND c.COLUMN_NAME = 'rejoin_token';

SELECT
    s.INDEX_NAME,
    s.NON_UNIQUE
FROM information_schema.STATISTICS s
WHERE s.TABLE_SCHEMA = DATABASE()
  AND s.TABLE_NAME = 'PARTICIPANTS'
  AND s.COLUMN_NAME = 'rejoin_token';

SELECT
    rc.CONSTRAINT_NAME,
    rc.DELETE_RULE
FROM information_schema.REFERENTIAL_CONSTRAINTS rc
JOIN information_schema.KEY_COLUMN_USAGE k
  ON k.CONSTRAINT_SCHEMA = rc.CONSTRAINT_SCHEMA
 AND k.CONSTRAINT_NAME = rc.CONSTRAINT_NAME
 AND k.TABLE_NAME = rc.TABLE_NAME
WHERE rc.CONSTRAINT_SCHEMA = DATABASE()
  AND rc.TABLE_NAME = 'RESPUESTA'
  AND k.COLUMN_NAME = 'id_participant'
  AND k.REFERENCED_TABLE_NAME = 'PARTICIPANTS';

SET @fk_cascade := (
    SELECT COUNT(*)
    FROM information_schema.REFERENTIAL_CONSTRAINTS rc
    JOIN information_schema.KEY_COLUMN_USAGE k
      ON k.CONSTRAINT_SCHEMA = rc.CONSTRAINT_SCHEMA
     AND k.CONSTRAINT_NAME = rc.CONSTRAINT_NAME
     AND k.TABLE_NAME = rc.TABLE_NAME
    WHERE rc.CONSTRAINT_SCHEMA = DATABASE()
      AND rc.TABLE_NAME = 'RESPUESTA'
      AND k.COLUMN_NAME = 'id_participant'
      AND k.REFERENCED_TABLE_NAME = 'PARTICIPANTS'
      AND rc.DELETE_RULE = 'CASCADE'
);

SET @sql := IF(
    @fk_cascade > 0,
    'SELECT ''Migració aplicada correctament: FK ON DELETE CASCADE verificada'' AS resultat',
    'SELECT * FROM `MIGRACIO_ABORTADA_FK_NO_CASCADE`'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
