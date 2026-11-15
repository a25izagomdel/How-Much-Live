-- =============================================================================
-- Compatibilitat: PARTICIPANTS.rejoin_token nullable
--
-- El codi posterior al revert (71d0bb2) fa INSERT a PARTICIPANTS sense
-- rejoin_token. Si el volum ve del desplegament del 13/11, la columna existeix
-- com a NOT NULL sense valor per defecte i l'INSERT falla amb errno 1364
-- («Field 'rejoin_token' doesn't have a default value»): no es pot crear ni
-- entrar a cap sala.
--
-- Aquest fitxer només fa la columna nullable. No elimina res i deixa funcionar
-- les dues versions del codi:
--
--   - codi amb token (13/11): sempre envia un valor, així que NULL no li fa res;
--   - codi sense token (post-revert): omet la columna i MySQL hi desa NULL.
--
-- L'aplica sol el desplegament (`scripts/db-compat.sh`) abans de reconstruir el
-- stack, de manera que l'ordre deploy/esquema no importa. La neteja definitiva
-- (treure la columna i tornar la FK a RESTRICT) és
-- `2026-11-15_rollback_rejoin_token.sql`, manual i opcional.
--
-- Idempotent: si la columna ja és nullable, o si no existeix (volum nou),
-- només mostra un avís.
--
-- Ús manual:
--   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < \
--       database/migrations/2026-11-15_compat_rejoin_token_nullable.sql
-- =============================================================================

-- El nom de la BD és una constant del projecte (vegeu database/init.sql).
USE HowMuch;

SET @es_not_null := (
    SELECT COUNT(*)
      FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'PARTICIPANTS'
       AND COLUMN_NAME = 'rejoin_token'
       AND IS_NULLABLE = 'NO'
);

SET @sql := IF(
    @es_not_null > 0,
    'ALTER TABLE PARTICIPANTS MODIFY rejoin_token VARCHAR(64) NULL DEFAULT NULL',
    'SELECT ''PARTICIPANTS.rejoin_token ja és nullable o no existeix'' AS avis'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Verificació: la primera columna ha de ser 1 i la segona 1 (nullable).
SELECT
    (SELECT COUNT(*)
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'PARTICIPANTS'
        AND COLUMN_NAME = 'rejoin_token') AS columnes_rejoin_token,
    (SELECT COUNT(*)
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'PARTICIPANTS'
        AND COLUMN_NAME = 'rejoin_token'
        AND IS_NULLABLE = 'YES') AS columnes_rejoin_token_nullable;
