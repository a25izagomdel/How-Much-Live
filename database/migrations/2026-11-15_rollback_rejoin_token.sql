-- =============================================================================
-- Rollback de 2026-11-13_rejoin_token_cascade.sql
--
-- Desfà els canvis d'esquema que acompanyaven la reconnexió amb token:
--   1. RESPUESTA.id_participant torna a ON DELETE RESTRICT (sense CASCADE).
--   2. S'elimina l'índex únic uq_participants_rejoin_token.
--   3. S'elimina la columna PARTICIPANTS.rejoin_token.
--
-- Els tokens de reconnexió són efímers: es perden en reiniciar el servei de
-- joc (les sales viuen en memòria), així que eliminar-los no perd informació.
--
-- IMPORTANT: cal executar-lo ABANS de desplegar el codi revertit, perquè el
-- codi de 71d0bb2 fa INSERT a PARTICIPANTS sense rejoin_token i, si la
-- columna continua sent NOT NULL sense valor per defecte, l'INSERT falla
-- (error 1364). Ordre segur al servidor:
--
--   1) ALTER TABLE PARTICIPANTS MODIFY rejoin_token VARCHAR(64) NULL DEFAULT NULL;
--   2) desplegar el codi revertit
--   3) executar aquest fitxer
--
-- És idempotent: si ja s'ha aplicat, cada pas només mostra un avís.
--
-- Ús (les migracions ja no s'apliquen automàticament al desplegament):
--   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < \
--       database/migrations/2026-11-15_rollback_rejoin_token.sql
-- =============================================================================

-- El nom de la BD és una constant del projecte (vegeu database/init.sql).
USE HowMuch;

SET @db := DATABASE();

-- 1. RESPUESTA.id_participant: treure el CASCADE -----------------------------

SET @fk := (
    SELECT CONSTRAINT_NAME
      FROM information_schema.REFERENTIAL_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = @db
       AND TABLE_NAME = 'RESPUESTA'
       AND CONSTRAINT_NAME = 'fk_resposta_participant'
       AND DELETE_RULE = 'CASCADE'
     LIMIT 1
);

SET @sql := IF(
    @fk IS NOT NULL,
    'ALTER TABLE RESPUESTA DROP FOREIGN KEY fk_resposta_participant',
    'SELECT ''RESPUESTA: la FK fk_resposta_participant ja no és CASCADE'' AS avis'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2. RESPUESTA.id_participant: recrear la FK sense CASCADE -------------------
-- Si el DROP anterior no ha deixat cap FK sobre id_participant, la tornem a
-- crear amb el comportament per defecte (RESTRICT), igual que init.sql.

SET @te_fk := (
    SELECT COUNT(*)
      FROM information_schema.KEY_COLUMN_USAGE
     WHERE CONSTRAINT_SCHEMA = @db
       AND TABLE_NAME = 'RESPUESTA'
       AND COLUMN_NAME = 'id_participant'
       AND REFERENCED_TABLE_NAME = 'PARTICIPANTS'
);

SET @sql := IF(
    @te_fk = 0,
    'ALTER TABLE RESPUESTA ADD CONSTRAINT fk_resposta_participant FOREIGN KEY (id_participant) REFERENCES PARTICIPANTS (id_participant)',
    'SELECT ''RESPUESTA: ja existeix una FK sobre id_participant'' AS avis'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 3. PARTICIPANTS.rejoin_token: índex i columna ------------------------------

SET @te_idx := (
    SELECT COUNT(*)
      FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = @db
       AND TABLE_NAME = 'PARTICIPANTS'
       AND INDEX_NAME = 'uq_participants_rejoin_token'
);

SET @sql := IF(
    @te_idx > 0,
    'ALTER TABLE PARTICIPANTS DROP INDEX uq_participants_rejoin_token',
    'SELECT ''PARTICIPANTS: l''''índex uq_participants_rejoin_token ja no existeix'' AS avis'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @te_col := (
    SELECT COUNT(*)
      FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = @db
       AND TABLE_NAME = 'PARTICIPANTS'
       AND COLUMN_NAME = 'rejoin_token'
);

SET @sql := IF(
    @te_col > 0,
    'ALTER TABLE PARTICIPANTS DROP COLUMN rejoin_token',
    'SELECT ''PARTICIPANTS: la columna rejoin_token ja no existeix'' AS avis'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 4. Verificació -------------------------------------------------------------

SELECT
    (SELECT COUNT(*)
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = @db
        AND TABLE_NAME = 'PARTICIPANTS'
        AND COLUMN_NAME = 'rejoin_token') AS columnes_rejoin_token,
    (SELECT COUNT(*)
       FROM information_schema.REFERENTIAL_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = @db
        AND TABLE_NAME = 'RESPUESTA'
        AND DELETE_RULE = 'CASCADE') AS fks_cascade_resposta;
