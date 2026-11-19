-- ============================================================
-- Migració per a volums MySQL/MariaDB ja existents
-- ============================================================
-- `database/init.sql` només s'executa quan el volum és nou. Aplica aquest
-- fitxer una vegada als volums existents per afegir el suport d'imatges
-- d'Unsplash a la taula PREGUNTA:
--
--   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/2026-11-19_pregunta_imagen.sql
--
-- Què fa:
--   1. Afegeix PREGUNTA.imagen_url     VARCHAR(500) NULL
--   2. Afegeix PREGUNTA.imagen_keyword VARCHAR(150) NULL
--   3. Afegeix PREGUNTA.imagen_alt     VARCHAR(255) NULL
--   4. Omple imagen_keyword i imagen_alt de les 15 preguntes inicials
--      (només si encara són NULL).
--
-- És idempotent: comprova information_schema abans de cada ALTER.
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

-- 1. imagen_url --------------------------------------------------
SET @te_imagen_url := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'PREGUNTA'
      AND COLUMN_NAME = 'imagen_url'
);

SET @sql := IF(
    @te_imagen_url = 0,
    'ALTER TABLE PREGUNTA ADD COLUMN imagen_url VARCHAR(500) NULL',
    'SELECT ''PREGUNTA.imagen_url ja existeix'' AS avis'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2. imagen_keyword ----------------------------------------------
SET @te_imagen_keyword := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'PREGUNTA'
      AND COLUMN_NAME = 'imagen_keyword'
);

SET @sql := IF(
    @te_imagen_keyword = 0,
    'ALTER TABLE PREGUNTA ADD COLUMN imagen_keyword VARCHAR(150) NULL',
    'SELECT ''PREGUNTA.imagen_keyword ja existeix'' AS avis'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 3. imagen_alt --------------------------------------------------
SET @te_imagen_alt := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'PREGUNTA'
      AND COLUMN_NAME = 'imagen_alt'
);

SET @sql := IF(
    @te_imagen_alt = 0,
    'ALTER TABLE PREGUNTA ADD COLUMN imagen_alt VARCHAR(255) NULL',
    'SELECT ''PREGUNTA.imagen_alt ja existeix'' AS avis'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 4. Keywords i alt inicials per a les 15 preguntes d'init.sql ---
UPDATE PREGUNTA SET imagen_keyword = 'earth space equator',          imagen_alt = COALESCE(imagen_alt, 'Planeta Terra vist des de l''espai') WHERE id_pregunta = 1  AND imagen_keyword IS NULL;
UPDATE PREGUNTA SET imagen_keyword = 'human skeleton anatomy',       imagen_alt = COALESCE(imagen_alt, 'Anatomia de l''esquelet humà')       WHERE id_pregunta = 2  AND imagen_keyword IS NULL;
UPDATE PREGUNTA SET imagen_keyword = 'mount everest himalaya',       imagen_alt = COALESCE(imagen_alt, 'Muntanya Everest')                   WHERE id_pregunta = 3  AND imagen_keyword IS NULL;
UPDATE PREGUNTA SET imagen_keyword = 'speed of light laser space',   imagen_alt = COALESCE(imagen_alt, 'Feix de llum a l''espai')            WHERE id_pregunta = 4  AND imagen_keyword IS NULL;
UPDATE PREGUNTA SET imagen_keyword = 'moon astronaut space landing', imagen_alt = COALESCE(imagen_alt, 'Arribada a la Lluna')                WHERE id_pregunta = 5  AND imagen_keyword IS NULL;
UPDATE PREGUNTA SET imagen_keyword = 'european union flag brussels', imagen_alt = COALESCE(imagen_alt, 'Bandera de la Unió Europea')         WHERE id_pregunta = 6  AND imagen_keyword IS NULL;
UPDATE PREGUNTA SET imagen_keyword = 'berlin wall germany history',  imagen_alt = COALESCE(imagen_alt, 'Mur de Berlín')                      WHERE id_pregunta = 7  AND imagen_keyword IS NULL;
UPDATE PREGUNTA SET imagen_keyword = 'blood cells medical science',  imagen_alt = COALESCE(imagen_alt, 'Ciència mèdica i sang')              WHERE id_pregunta = 8  AND imagen_keyword IS NULL;
UPDATE PREGUNTA SET imagen_keyword = 'spider web nature macro',      imagen_alt = COALESCE(imagen_alt, 'Aranya a la natura')                 WHERE id_pregunta = 9  AND imagen_keyword IS NULL;
UPDATE PREGUNTA SET imagen_keyword = 'football soccer stadium',      imagen_alt = COALESCE(imagen_alt, 'Partit de futbol')                   WHERE id_pregunta = 10 AND imagen_keyword IS NULL;
UPDATE PREGUNTA SET imagen_keyword = 'painting art museum canvas',   imagen_alt = COALESCE(imagen_alt, 'Art i pintura en museu')             WHERE id_pregunta = 11 AND imagen_keyword IS NULL;
UPDATE PREGUNTA SET imagen_keyword = 'australia landscape outback',  imagen_alt = COALESCE(imagen_alt, 'Paisatge d''Austràlia')              WHERE id_pregunta = 12 AND imagen_keyword IS NULL;
UPDATE PREGUNTA SET imagen_keyword = 'earth sun solar system orbit', imagen_alt = COALESCE(imagen_alt, 'La Terra orbitant el Sol')           WHERE id_pregunta = 13 AND imagen_keyword IS NULL;
UPDATE PREGUNTA SET imagen_keyword = 'old magic books library',      imagen_alt = COALESCE(imagen_alt, 'Llibres antics en una biblioteca')   WHERE id_pregunta = 14 AND imagen_keyword IS NULL;
UPDATE PREGUNTA SET imagen_keyword = 'vintage history museum',       imagen_alt = COALESCE(imagen_alt, 'Història del segle XX')              WHERE id_pregunta = 15 AND imagen_keyword IS NULL;

-- Verificació final ----------------------------------------------
SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME = 'PREGUNTA'
  AND COLUMN_NAME IN ('imagen_url', 'imagen_keyword', 'imagen_alt')
ORDER BY COLUMN_NAME;
