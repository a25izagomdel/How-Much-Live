-- ============================================================
-- Verificació de FORMA de l'esquema IDEA PARTY després de
-- aplicar les migracions automàtiques de scripts/db-compat.sh.
-- ============================================================
-- No és una migració i no modifica res: només llegeix
-- information_schema. Si alguna comprovació falla, PREPARE executa
-- un SELECT contra una taula inexistent; mysql en mode batch acaba
-- amb error i db-compat.sh atura el desplegament abans del build.
--
-- Totes les comprovacions són versions-independent (DATA_TYPE en
-- lloc de COLUMN_TYPE, perquè MariaDB pot mostrar `bigint(20)` on
-- MySQL 8 mostra `bigint`).
-- ============================================================

USE HowMuch;

-- 1. Les set taules IDEA_* han d'existir (coincideix amb TAULES_IDEA
--    a idea-party-service/src/routes.js i amb database/init.sql).
SET @taules := (
    SELECT COUNT(*)
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME IN (
          'IDEA_PARTIDA', 'IDEA_JUGADOR', 'IDEA_TABLERO', 'IDEA_CASILLA',
          'IDEA_TURNO', 'IDEA_PREGUNTA', 'IDEA_RESPUESTA'
      )
);

-- 2. Les cinc columnes que han de ser BIGINT per a valors > 2^53.
SET @bigints := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND DATA_TYPE = 'bigint'
      AND (
          (TABLE_NAME = 'IDEA_PREGUNTA' AND COLUMN_NAME IN ('resposta_correcta', 'minimo', 'maximo'))
          OR (TABLE_NAME = 'IDEA_RESPUESTA' AND COLUMN_NAME IN ('valor_estimat', 'distancia'))
      )
);

-- 3. El token privat de rejoin no pot ser nullable i ha de tenir
--    un índex únic (qualsevol nom d'índex, per compatibilitat MEM).
SET @token_notnull := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'IDEA_JUGADOR'
      AND COLUMN_NAME = 'rejoin_token'
      AND IS_NULLABLE = 'NO'
);
SET @token_unique := (
    SELECT COUNT(*)
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'IDEA_JUGADOR'
      AND COLUMN_NAME = 'rejoin_token'
      AND NON_UNIQUE = 0
);

-- 4. Les set claus foranes entre taules IDEA_* han d'existir i cap
--    pot apuntar al banc de preguntes ni a categories.
SET @fks := (
    SELECT COUNT(*)
    FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE()
      AND REFERENCED_TABLE_NAME IS NOT NULL
      AND TABLE_NAME IN (
          'IDEA_PARTIDA', 'IDEA_JUGADOR', 'IDEA_TABLERO', 'IDEA_CASILLA',
          'IDEA_TURNO', 'IDEA_PREGUNTA', 'IDEA_RESPUESTA'
      )
);
SET @fks_foranes := (
    SELECT COUNT(*)
    FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE()
      AND REFERENCED_TABLE_NAME IS NOT NULL
      AND TABLE_NAME IN (
          'IDEA_PARTIDA', 'IDEA_JUGADOR', 'IDEA_TABLERO', 'IDEA_CASILLA',
          'IDEA_TURNO', 'IDEA_PREGUNTA', 'IDEA_RESPUESTA'
      )
      AND REFERENCED_TABLE_NAME NOT IN (
          'IDEA_PARTIDA', 'IDEA_JUGADOR', 'IDEA_TABLERO', 'IDEA_CASILLA',
          'IDEA_TURNO', 'IDEA_PREGUNTA', 'IDEA_RESPUESTA'
      )
);

SET @sql := IF(
    @taules = 7 AND @bigints = 5 AND @token_notnull = 1
        AND @token_unique >= 1 AND @fks = 7 AND @fks_foranes = 0,
    'SELECT ''Esquema IDEA PARTY verificat'' AS comprovacio',
    'SELECT * FROM `VERIFICACIO_ABORTADA_ESQUEMA_IDEA_PARTY_INVALID`'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
