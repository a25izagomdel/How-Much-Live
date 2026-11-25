-- ============================================================
-- Migració Fase 2 d'IDEA PARTY: taules noves IDEA_*
-- ============================================================
-- `database/init.sql` només s'executa quan el volum és nou. Si ja
-- tens el volum `xampp_mysql` creat, aplica aquest fitxer una vegada:
--
--   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/2026-11-25_idea_party_fase2.sql
--
-- Què fa:
--   1. Comprova que l'esquema HowMuch conté les sis taules actuals.
--   2. Crea IDEA_PARTIDA, IDEA_JUGADOR, IDEA_TABLERO i IDEA_CASILLA
--      amb CREATE TABLE IF NOT EXISTS, en ordre de dependència.
--   3. Mostra la verificació final a través d'information_schema.
--
-- Es pot tornar a executar: les creacions són condicionals i no es
-- modifica cap taula ni cap dada existent; no s'esborra res.
--
-- Decisió explícita d'aquesta fase: cap restricció de rang a la BD,
-- cap relació cap a PREGUNTA ni CATEGORIA, i cap usuari ni privilegi
-- nou (D-13 diferit). Tampoc s'afegeix a scripts/db-compat.sh: la
-- migració continua sent manual fins a nova aprovació.
-- ============================================================

USE HowMuch;

-- 0. Comprovació prèvia -----------------------------------------
-- Si l'esquema no és el de HowMuch, no hi ha res a migrar.

SET @taules_base := (
    SELECT COUNT(*)
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME IN (
          'CATEGORIA', 'PARTIDA', 'PARTICIPANTS',
          'PREGUNTA', 'RONDA', 'RESPUESTA'
      )
);

SET @sql := IF(
    @taules_base = 6,
    'SELECT ''Esquema HowMuch trobat'' AS comprovacio',
    'SELECT * FROM `MIGRACIO_ABORTADA_FALTA_ESQUEMA_HOWMUCH`'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 1. IDEA_PARTIDA -----------------------------------------------
-- id_categoria és un identificador lògic: sense relació amb CATEGORIA.

CREATE TABLE IF NOT EXISTS IDEA_PARTIDA (
    id_partida INT AUTO_INCREMENT PRIMARY KEY,
    codi_partida VARCHAR(4) NOT NULL,
    estat ENUM('esperant','en curs','acabada') NOT NULL DEFAULT 'esperant',
    id_categoria INT NULL,
    longitud_taulell INT NOT NULL,
    num_torns INT NOT NULL,
    data_inici DATE NULL,

    CONSTRAINT uq_idea_partida_codi_partida UNIQUE (codi_partida)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. IDEA_JUGADOR -----------------------------------------------
-- El token privat el genera el servidor; el símbol es compara amb
-- COLLATE utf8mb4_bin per distingir símbols visualment diferents.

CREATE TABLE IF NOT EXISTS IDEA_JUGADOR (
    id_jugador INT AUTO_INCREMENT PRIMARY KEY,
    codi_partida VARCHAR(4) NOT NULL,
    nom VARCHAR(100) NOT NULL,
    simbol VARCHAR(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    posicio INT NOT NULL DEFAULT 1,
    rejoin_token VARCHAR(64) NOT NULL,
    role ENUM('host','jugador') NOT NULL DEFAULT 'jugador',

    CONSTRAINT uq_idea_jugador_rejoin_token UNIQUE (rejoin_token),
    CONSTRAINT uq_idea_jugador_codi_partida_nom UNIQUE (codi_partida, nom),
    CONSTRAINT uq_idea_jugador_codi_partida_simbol UNIQUE (codi_partida, simbol),
    CONSTRAINT fk_idea_jugador_codi_partida
        FOREIGN KEY (codi_partida) REFERENCES IDEA_PARTIDA (codi_partida)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. IDEA_TABLERO -----------------------------------------------
-- Una partida té com a màxim un taulell.

CREATE TABLE IF NOT EXISTS IDEA_TABLERO (
    id_tablero INT AUTO_INCREMENT PRIMARY KEY,
    id_partida INT NOT NULL,
    longitud INT NOT NULL,

    CONSTRAINT uq_idea_tablero_id_partida UNIQUE (id_partida),
    CONSTRAINT fk_idea_tablero_id_partida
        FOREIGN KEY (id_partida) REFERENCES IDEA_PARTIDA (id_partida)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. IDEA_CASILLA -----------------------------------------------
-- codi_efecte és un codi lògic: sense relació amb cap catàleg.

CREATE TABLE IF NOT EXISTS IDEA_CASILLA (
    id_casilla INT AUTO_INCREMENT PRIMARY KEY,
    id_tablero INT NOT NULL,
    numero INT NOT NULL,
    tipus ENUM('normal','especial','inici','final') NOT NULL,
    codi_efecte VARCHAR(64) NULL,

    CONSTRAINT uq_idea_casilla_id_tablero_numero UNIQUE (id_tablero, numero),
    CONSTRAINT fk_idea_casilla_id_tablero
        FOREIGN KEY (id_tablero) REFERENCES IDEA_TABLERO (id_tablero)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Verificació final ------------------------------------------

SELECT TABLE_NAME, ENGINE, TABLE_COLLATION
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('IDEA_PARTIDA', 'IDEA_JUGADOR', 'IDEA_TABLERO', 'IDEA_CASILLA')
ORDER BY TABLE_NAME;

SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('IDEA_PARTIDA', 'IDEA_JUGADOR', 'IDEA_TABLERO', 'IDEA_CASILLA')
ORDER BY TABLE_NAME, ORDINAL_POSITION;

SELECT TABLE_NAME, CONSTRAINT_NAME, CONSTRAINT_TYPE
FROM information_schema.TABLE_CONSTRAINTS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('IDEA_PARTIDA', 'IDEA_JUGADOR', 'IDEA_TABLERO', 'IDEA_CASILLA')
ORDER BY TABLE_NAME, CONSTRAINT_TYPE, CONSTRAINT_NAME;

SELECT TABLE_NAME, CONSTRAINT_NAME, COLUMN_NAME,
       REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
FROM information_schema.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('IDEA_PARTIDA', 'IDEA_JUGADOR', 'IDEA_TABLERO', 'IDEA_CASILLA')
  AND REFERENCED_TABLE_NAME IS NOT NULL
ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION;

-- Hauria de tornar zero files: cap taula IDEA_* apunta al banc de preguntes.

SELECT TABLE_NAME, CONSTRAINT_NAME, REFERENCED_TABLE_NAME
FROM information_schema.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('IDEA_PARTIDA', 'IDEA_JUGADOR', 'IDEA_TABLERO', 'IDEA_CASILLA')
  AND REFERENCED_TABLE_NAME IN ('PREGUNTA', 'CATEGORIA');
