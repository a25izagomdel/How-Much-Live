-- ============================================================
-- Migració per a volums MySQL/MariaDB ja existents
-- ============================================================
-- `database/init.sql` només s'executa quan el volum és nou. Si ja
-- tens el volum `xampp_mysql` creat, aplica aquest fitxer una vegada:
--
--   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/2026-11-17_rejoin_token.sql
--
-- Què fa:
--   1. Afegeix PARTICIPANTS.rejoin_token.
--   2. Omple els participants antics amb un UUID.
--   3. La deixa NOT NULL i amb índex únic.
--
-- Es pot tornar a executar: comprova information_schema abans de cada
-- operació, així que és idempotent.
-- ============================================================

USE HowMuch;

-- 0. Comprovació prèvia -----------------------------------------
-- Si la taula no existeix, no hi ha res a migrar.

SET @taula_participants := (
    SELECT COUNT(*)
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'PARTICIPANTS'
);

SET @sql := IF(
    @taula_participants = 1,
    'SELECT ''Taula PARTICIPANTS trobada'' AS comprovacio',
    'SELECT * FROM `MIGRACIO_ABORTADA_FALTA_PARTICIPANTS`'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 1. Columna ----------------------------------------------------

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

-- 2. Valors per als registres antics.
--    UUID() s'avalua per fila. El token sempre el genera el servidor.

UPDATE PARTICIPANTS
SET rejoin_token = UUID()
WHERE rejoin_token IS NULL OR rejoin_token = '';

-- 3. NOT NULL (només si encara és nullable).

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

-- 4. Índex únic. Comprovem si ja existeix CAP índex únic sobre la
--    columna, sigui quin sigui el seu nom.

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

-- 5. Verificació final ------------------------------------------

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
