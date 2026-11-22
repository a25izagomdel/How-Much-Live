-- ============================================================
-- Migració per a volums MySQL/MariaDB ja existents
-- ============================================================
-- `database/init.sql` només s'executa quan el volum és nou. Afegeix als volums
-- antics el mateix tipus per a la resposta estimada: RESPUESTA.valor_estimat
-- passa de INT a BIGINT, igual que PREGUNTA.resposta_correcta/minimo/maximo
-- (migració 2026-11-17_bigint_preguntas.sql).
--
--   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/2026-11-22_respuesta_valor_bigint.sql
--
-- És idempotent: consulta information_schema i només fa l'ALTER si la columna
-- encara no és BIGINT NOT NULL. No esborra cap fila. `scripts/db-compat.sh`
-- l'aplica a cada desplegament en cinquè i darrer lloc; també es pot executar
-- a mà si cal.
-- ============================================================

USE HowMuch;

-- 0. Comprovació prèvia -----------------------------------------
SET @taula_respuesta := (
    SELECT COUNT(*)
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RESPUESTA'
);

SET @sql := IF(
    @taula_respuesta = 1,
    'SELECT ''Taula RESPUESTA trobada'' AS comprovacio',
    'SELECT * FROM `MIGRACIO_ABORTADA_FALTA_RESPUESTA`'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 1. valor_estimat ----------------------------------------------
SET @tipus_valor := (
    SELECT DATA_TYPE
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RESPUESTA'
      AND COLUMN_NAME = 'valor_estimat'
);

SET @es_nullable := (
    SELECT IS_NULLABLE
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RESPUESTA'
      AND COLUMN_NAME = 'valor_estimat'
    LIMIT 1
);

SET @sql := IF(
    @tipus_valor = 'bigint' AND @es_nullable = 'NO',
    'SELECT ''RESPUESTA.valor_estimat ja és BIGINT NOT NULL'' AS avis',
    'ALTER TABLE RESPUESTA MODIFY COLUMN valor_estimat BIGINT NOT NULL'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2. Verificació final ------------------------------------------
SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME = 'RESPUESTA'
  AND COLUMN_NAME = 'valor_estimat';
