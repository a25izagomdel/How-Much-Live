---
name: database-migrations
description: Diseño, aplicación y compatibilidad de migraciones de esquema
---

# Migraciones de base de datos

Usa al cambiar esquema, índices, constraints, tipos o datos iniciales.

Consulta `docs/04-acces-a-dades.md`, `docs/06-desplegament-i-operacions.md` y `docs/00-auditoria-i-pla.md`; inspecciona `database/init.sql` y `database/migrations/`.

## Reglas
- No asumas que init.sql se ejecuta en volúmenes existentes.
- Determina si la migración se aplica automáticamente o manualmente; no cambies ese comportamiento por accidente.
- Haz migraciones repetibles/idempotentes cuando sea viable y con precondiciones explícitas.
- Considera bases nuevas y volúmenes antiguos.
- Evita `DROP`, `TRUNCATE`, renombrados destructivos y pérdida de datos.
- No uses `sequelize.sync()` para alterar esquema si las migraciones son la vía acordada.
- Documenta orden, compatibilidad entre versiones de aplicación y esquema, verificación y rollback realista.
- No ejecutes migración ni rollback sin aprobación explícita.

La documentación señala una migración vigente para `rejoin_token` y otra manual para BIGINT de preguntas; hay migraciones históricas incompatibles con código actual. Comprueba nombres y contenido en disco antes de recomendarlas.

Incluye SQL de comprobación previa/posterior y pruebas en una BD temporal o copia, nunca producción sin autorización.