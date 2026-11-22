---
name: rad-requirements
description: Trazabilidad de requisitos académicos RAD y backlog
---

# Trazabilidad RAD y backlog

Usa al priorizar o implementar requisitos RAD. Lee `docs/00-auditoria-i-pla.md`, `docs/01-visio-i-abast.md`, `docs/05-product-backlog.md`, `docs/04-acces-a-dades.md` y `docs/07-codigo-y-tecnologias.md`.

La auditoría documenta esta situación (debe verificarse en el repositorio actual):
- RAD-1: modelo/scripts SQL con PK/FK/UNIQUE; CHECK y nombres canónicos pendientes.
- RAD-2: Sequelize ausente; modelos Categoria/Pregunta, CRUD, validaciones y asociación pendientes.
- RAD-3: mysql2 pool y unicidad de respuesta; ranking calculado en memoria y endpoint SQL JOIN/SUM/GROUP BY pendiente.
- RAD-4: transacciones en algunas operaciones y `FOR UPDATE` al unirse; lock de RONDA al responder pendiente.
- RAD-5: importación JSON con `fs.promises`/`validarPregunta()` y exportación CSV pendiente.
- RAD-6: capas routes/controllers/services/repositories ya documentadas; restos muertos por limpiar.

También se documentan Electron ausente, Unity implementado pendiente de validación, limitaciones del gestor M9 y pruebas sin CI. No conviertas automáticamente estos puntos en trabajo: confirma estado actual y backlog.

Para cada requisito, entrega: enunciado original, evidencia, estado real, brecha, dependencias, criterios de aceptación, archivos afectados, pruebas y prioridad. No alteres alcance académico ni marques completado sin evidencia. Propón orden que priorice integridad/concurrencia y compatibilidad de clientes antes de mejoras cosméticas.