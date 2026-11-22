---
name: testing-strategy
description: Estrategia de pruebas y criterios de aceptación
---

# Estrategia de pruebas

Usa al modificar funcionalidad, contratos, persistencia o infraestructura.

Lee `docs/00-auditoria-i-pla.md`, `docs/01-visio-i-abast.md` y `docs/05-product-backlog.md`; identifica scripts reales en package.json y workflows existentes.

## Capas
- Unitarias: reglas puras, validaciones, transiciones y cálculos.
- Integración: REST + MySQL + WebSocket, transacciones y reconexión.
- Contrato: mismo JSON/eventos para Vue y Unity.
- E2E/manual: flujo crear sala → unirse → lobby → ronda → resultados → nueva partida.
- Infraestructura: `docker compose config`, builds, healthchecks y proxy.
- Unity: abrir proyecto con versión documentada y verificar Play; no simular si Unity no está disponible.

## Casos de alto riesgo
Token ausente/incorrecto y no exposición; rejoin durante ronda; host refresh/transferencia; respuestas concurrentes; cierre de ronda y timeouts; persistencia tras reinicio; BIGINT y precisión JS/C#; errores REST/WS; sala vacía/gracia; rutas `/api`, `/ws`, `/manager`.

## Informe
Por cada prueba: comando, entorno, resultado real, duración si disponible y limitaciones. Distingue no ejecutada, bloqueada y fallida. No modifiques datos de desarrollo compartidos; usa fixtures/BD aislada. Estado real a 22/11: 38 pruebas de integración, 12 unitarias de datos y 4 REST (`DADES_INTEGRATION=1`, 16/16), todas en CI con MySQL 8 efímero y gate de deploy; verifica siempre el estado actual en la auditoría.