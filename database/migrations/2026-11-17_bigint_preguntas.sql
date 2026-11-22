-- ============================================================
-- Migració per a volums MySQL/MariaDB ja existents
-- ============================================================
-- `database/init.sql` només s'executa quan el volum és nou. El 17/11 es van
-- passar tres columnes de PREGUNTA de INT a BIGINT per admetre estimacions
-- grans. Aplica aquest fitxer una vegada als volums creats abans d'aquest canvi:
--
--   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/2026-11-17_bigint_preguntas.sql
--
-- Què fa:
--   1. PREGUNTA.resposta_correcta → BIGINT NOT NULL
--   2. PREGUNTA.minimo → BIGINT NULL
--   3. PREGUNTA.maximo → BIGINT NULL
--
-- És idempotent: consulta information_schema abans de cada ALTER i no fa res
-- si el volum ja té les columnes en BIGINT. `scripts/db-compat.sh` l'aplica
-- a cada desplegament, després de la migració de `rejoin_token`.
-- ============================================================

USE HowMuch;

-- 0. Comprovació prèvia -----------------------------------------
SET @taula_pregunta := (
    SELECT COUNT(*)
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'PREGUNTA'
);

SET @sql := IF(
    @taula_pregunta = 1,
    'SELECT ''Taula PREGUNTA trobada'' AS comprovacio',
    'SELECT * FROM `MIGRACIO_ABORTADA_FALTA_PREGUNTA`'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 1. resposta_correcta -------------------------------------------
SET @tipus_resposta := (
    SELECT DATA_TYPE
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'PREGUNTA'
      AND COLUMN_NAME = 'resposta_correcta'
);

SET @sql := IF(
    @tipus_resposta = 'bigint',
    'SELECT ''PREGUNTA.resposta_correcta ja és BIGINT'' AS avis',
    'ALTER TABLE PREGUNTA MODIFY COLUMN resposta_correcta BIGINT NOT NULL'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2. minimo -------------------------------------------------------
SET @tipus_minim := (
    SELECT DATA_TYPE
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'PREGUNTA'
      AND COLUMN_NAME = 'minimo'
);

SET @sql := IF(
    @tipus_minim = 'bigint',
    'SELECT ''PREGUNTA.minimo ja és BIGINT'' AS avis',
    'ALTER TABLE PREGUNTA MODIFY COLUMN minimo BIGINT NULL'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 3. maximo -------------------------------------------------------
SET @tipus_maxim := (
    SELECT DATA_TYPE
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'PREGUNTA'
      AND COLUMN_NAME = 'maximo'
);

SET @sql := IF(
    @tipus_maxim = 'bigint',
    'SELECT ''PREGUNTA.maximo ja és BIGINT'' AS avis',
    'ALTER TABLE PREGUNTA MODIFY COLUMN maximo BIGINT NULL'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Verificació final ----------------------------------------------
SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME = 'PREGUNTA'
  AND COLUMN_NAME IN ('resposta_correcta', 'minimo', 'maximo')
ORDER BY COLUMN_NAME;
