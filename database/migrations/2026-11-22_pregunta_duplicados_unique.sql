-- ============================================================
-- Migració per a volums MySQL/MariaDB ja existents
-- ============================================================
-- `database/init.sql` només s'executa quan el volum és nou. Afegeix als volums
-- antics la mateixa restricció d'unicat que ja té init.sql: una pregunta no es
-- pot repetir amb el mateix enunciat dins d'una categoria. És l'última barrera
-- contra duplicats de la importació JSON/CSV (RAD-5) davant d'una cursa o d'una
-- col·lació que la comprovació prèvia no detecta.
--
--   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/2026-11-22_pregunta_duplicados_unique.sql
--
-- Què fa:
--   1. Reassigna les RONDA que apunten a una pregunta duplicada a la de menor
--      id_pregunta, per no perdre l'historial de les partides.
--   2. Elimina els duplicats exactes (mateix enunciat i id_categoria) i conserva
--      el de menor id_pregunta. No toca cap altra fila.
--   3. Afegeix UNIQUE (enunciat(190), id_categoria) si encara no hi és.
--
-- El prefix de 190 caràcters és vàlid per a VARCHAR(1000) utf8mb4:
-- 190 × 4 + 4 bytes d'id_categoria = 764 bytes (límit clàssic d'InnoDB: 767).
-- És idempotent: comprova information_schema abans de crear l'índex i, si ja
-- existeix, no en crea cap de nou (la deduplicació no troba res a fer).
-- `scripts/db-compat.sh` l'aplica a cada
-- desplegament en quart lloc (després de la migració d'imatges); també es pot
-- executar a mà si cal.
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

-- 1. Duplicats exactes ------------------------------------------
--    Les rondes es reescriuen primer perquè la FK de RONDA és RESTRICT.
--    La subconsulta tria el MIN de manera determinista encara que hi hagi
--    tres o més còpies del mateix enunciat.

UPDATE RONDA ro
JOIN (
    SELECT du.id_pregunta AS id_duplicat, MIN(ori.id_pregunta) AS id_original
    FROM PREGUNTA du
    JOIN PREGUNTA ori
      ON ori.id_categoria = du.id_categoria
     AND ori.enunciat = du.enunciat
     AND ori.id_pregunta < du.id_pregunta
    GROUP BY du.id_pregunta
) d ON d.id_duplicat = ro.id_pregunta
SET ro.id_pregunta = d.id_original;

DELETE du
FROM PREGUNTA du
JOIN PREGUNTA ori
  ON ori.id_categoria = du.id_categoria
 AND ori.enunciat = du.enunciat
 AND ori.id_pregunta < du.id_pregunta;

-- 2. Col·lisions residuals del prefix ---------------------------
--    L'índex compara només els primers 190 caràcters. Si dues preguntes
--    diferents comparteixen aquest prefix dins d'una categoria, l'índex no es
--    pot crear: s'aborta amb un missatge clar en lloc d'esborrar preguntes
--    que no són duplicats reals.

SET @colisions_prefix := (
    SELECT COUNT(*)
    FROM (
        SELECT 1
        FROM PREGUNTA
        GROUP BY LEFT(enunciat, 190), id_categoria
        HAVING COUNT(*) > 1
    ) colisions
);

SET @sql := IF(
    @colisions_prefix = 0,
    'SELECT ''Cap col·lisió de prefix a PREGUNTA'' AS avis',
    'SELECT * FROM `MIGRACIO_ABORTADA_COLISIO_PREFIX_ENUNCIAT`'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 3. Índex únic -------------------------------------------------
SET @te_index_unic := (
    SELECT COUNT(*)
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'PREGUNTA'
      AND INDEX_NAME = 'uq_pregunta_enunciat_categoria'
);

SET @sql := IF(
    @te_index_unic = 0,
    'CREATE UNIQUE INDEX uq_pregunta_enunciat_categoria ON PREGUNTA (enunciat(190), id_categoria)',
    'SELECT ''PREGUNTA ja té l''''índex únic uq_pregunta_enunciat_categoria'' AS avis'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 4. Verificació final ------------------------------------------
SELECT INDEX_NAME, COLUMN_NAME, SUB_PART, NON_UNIQUE
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME = 'PREGUNTA'
  AND INDEX_NAME = 'uq_pregunta_enunciat_categoria'
ORDER BY SEQ_IN_INDEX;
