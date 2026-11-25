-- ============================================================
-- Migració Fase 3 d'IDEA PARTY: torns, preguntes i respostes
-- ============================================================
-- `database/init.sql` només s'executa quan el volum és nou. Si ja
-- tens el volum `xampp_mysql` creat, aplica aquest fitxer una vegada:
--
--   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/2026-11-25_idea_party_fase3.sql
--
-- Què fa:
--   1. Comprova que l'esquema HowMuch conté les sis taules del joc i
--      les quatre taules IDEA_* de Fase 2.
--   2. Crea IDEA_TURNO, IDEA_PREGUNTA i IDEA_RESPUESTA amb CREATE
--      TABLE IF NOT EXISTS, en ordre de dependència.
--   3. Mostra la verificació final a través d'information_schema.
--
-- Es pot tornar a executar: les creacions són condicionals i no es
-- toca cap taula ni cap dada existent; no s'esborra res. Si alguna
-- d'aquestes taules ja existeix, la verificació final mostra la
-- definició real, que és la que cal comparar amb init.sql.
--
-- Decisió explícita d'aquesta fase: cap restricció de rang a la BD,
-- cap relació amb el banc de preguntes ni amb les categories, cap
-- usuari ni privilegi nou. Tampoc s'afegeix a scripts/db-compat.sh:
-- la migració continua sent manual fins a nova aprovació (D-14).
-- ============================================================

USE HowMuch;

-- 0. Comprovació prèvia -----------------------------------------
-- Si l'esquema no és el de HowMuch amb la Fase 2 aplicada, no hi ha
-- res a migrar i l'execució s'atura abans de crear cap taula.

SET @taules_base := (
    SELECT COUNT(*)
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME IN (
          'CATEGORIA', 'PARTIDA', 'PARTICIPANTS',
          'PREGUNTA', 'RONDA', 'RESPUESTA'
      )
);

SET @taules_fase2 := (
    SELECT COUNT(*)
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME IN (
          'IDEA_PARTIDA', 'IDEA_JUGADOR', 'IDEA_TABLERO', 'IDEA_CASILLA'
      )
);

SET @sql := IF(
    @taules_base = 6 AND @taules_fase2 = 4,
    'SELECT ''Esquema HowMuch i taules IDEA de Fase 2 trobats'' AS comprovacio',
    'SELECT * FROM `MIGRACIO_ABORTADA_FALTA_ESQUEMA_HOWMUCH_FASE2`'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 1. IDEA_TURNO -------------------------------------------------
-- Torn de preguntes d'una partida IDEA PARTY. id_pregunta és un
-- identificador lògic del catàleg; no hi ha relació amb el banc
-- ni amb les categories. Els rangs es validen als DTO del servei.

CREATE TABLE IF NOT EXISTS IDEA_TURNO (
    id_turno INT AUTO_INCREMENT PRIMARY KEY,
    id_partida INT NOT NULL,
    numero INT NOT NULL,
    estat ENUM('en espera','obert','tancat') NOT NULL DEFAULT 'en espera',
    id_pregunta INT NULL,
    modalitat VARCHAR(64) NULL,
    deadline_vot DATETIME NULL,

    CONSTRAINT uq_idea_turno_id_partida_numero UNIQUE (id_partida, numero),
    CONSTRAINT fk_idea_turno_id_partida
        FOREIGN KEY (id_partida) REFERENCES IDEA_PARTIDA (id_partida)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. IDEA_PREGUNTA ----------------------------------------------
-- Còpia de la pregunta assignada al torn. Guarda la resposta
-- correcta per calcular distàncies al servidor, sense cap
-- relació amb el banc de preguntes ni amb les categories.

CREATE TABLE IF NOT EXISTS IDEA_PREGUNTA (
    id_pregunta_idea INT AUTO_INCREMENT PRIMARY KEY,
    id_turno INT NOT NULL,
    id_pregunta INT NOT NULL,
    enunciat VARCHAR(1000) NOT NULL,
    resposta_correcta BIGINT NOT NULL,
    unitat VARCHAR(50) NULL,
    minimo BIGINT NULL,
    maximo BIGINT NULL,

    CONSTRAINT uq_idea_pregunta_id_turno UNIQUE (id_turno),
    CONSTRAINT fk_idea_pregunta_id_turno
        FOREIGN KEY (id_turno) REFERENCES IDEA_TURNO (id_turno)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. IDEA_RESPUESTA ---------------------------------------------
-- Una resposta per jugador i torn. La distància la calcula el
-- servidor amb BigInt i es desa com a BIGINT.

CREATE TABLE IF NOT EXISTS IDEA_RESPUESTA (
    id_respuesta INT AUTO_INCREMENT PRIMARY KEY,
    id_turno INT NOT NULL,
    id_jugador INT NOT NULL,
    valor_estimat BIGINT NOT NULL,
    distancia BIGINT NOT NULL,

    CONSTRAINT uq_idea_respuesta_id_turno_id_jugador UNIQUE (id_turno, id_jugador),
    CONSTRAINT fk_idea_respuesta_id_turno
        FOREIGN KEY (id_turno) REFERENCES IDEA_TURNO (id_turno),
    CONSTRAINT fk_idea_respuesta_id_jugador
        FOREIGN KEY (id_jugador) REFERENCES IDEA_JUGADOR (id_jugador)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Verificació final ------------------------------------------

SELECT TABLE_NAME, ENGINE, TABLE_COLLATION
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('IDEA_TURNO', 'IDEA_PREGUNTA', 'IDEA_RESPUESTA')
ORDER BY TABLE_NAME;

SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('IDEA_TURNO', 'IDEA_PREGUNTA', 'IDEA_RESPUESTA')
ORDER BY TABLE_NAME, ORDINAL_POSITION;

SELECT TABLE_NAME, CONSTRAINT_NAME, CONSTRAINT_TYPE
FROM information_schema.TABLE_CONSTRAINTS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('IDEA_TURNO', 'IDEA_PREGUNTA', 'IDEA_RESPUESTA')
ORDER BY TABLE_NAME, CONSTRAINT_TYPE, CONSTRAINT_NAME;

SELECT TABLE_NAME, CONSTRAINT_NAME, COLUMN_NAME,
       REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
FROM information_schema.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('IDEA_TURNO', 'IDEA_PREGUNTA', 'IDEA_RESPUESTA')
  AND REFERENCED_TABLE_NAME IS NOT NULL
ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION;

-- Hauria de tornar zero files: cap taula nova apunta al banc ni a categories.

SELECT TABLE_NAME, CONSTRAINT_NAME, REFERENCED_TABLE_NAME
FROM information_schema.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('IDEA_TURNO', 'IDEA_PREGUNTA', 'IDEA_RESPUESTA')
  AND REFERENCED_TABLE_NAME IN ('PREGUNTA', 'CATEGORIA');
