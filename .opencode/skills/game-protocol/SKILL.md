---
name: game-protocol
description: Contrato REST y WebSocket de HOW MUCH?! LIVE
---

# Contrato REST y WebSocket

Usa esta skill al tocar `game-service`, Vue o Unity y siempre que cambie comunicación entre clientes y servidor.

## Fuente de verdad
Lee `docs/03-arquitectura-i-protocol.md`, `docs/02-ux-ui.md` y `docs/07-codigo-y-tecnologias.md`; luego contrasta con código real (`game-service/src/routes.js`, `websockets.js`, `frontend/src/stores/game.js`, `Unity/My project/Assets/Scripts/Services/`). La documentación puede estar desfasada.

## Reglas
- HTTP configura/consulta; WebSocket conduce el juego en tiempo real.
- Vue y Unity deben usar el mismo contrato, nombres de evento, tipos JSON y semántica.
- No renombres ni elimines eventos/campos sin plan de migración y aprobación.
- Reconexión documentada: `JOIN_ROOM` con `id_participant` y token privado; el token se entrega solo al participante mediante `joined`/respuesta de creación según el contrato vigente. Nunca lo difundas a la sala.
- Snapshot `joined` debe permitir restaurar estado sin inventar estado local.
- Valida autorización y estado de partida en servidor; el cliente no es autoridad.
- No loguees payloads completos, tokens ni credenciales.

## Procedimiento
1. Traza productor y consumidores de cada mensaje.
2. Compara DTOs/modelos de JS y C#.
3. Documenta campos requeridos/opcionales, tipos, errores y transiciones.
4. Propón cambios compatibles; si rompe contrato, especifica despliegue coordinado.
5. Tras aprobación, implementa ambos extremos o mantiene compatibilidad temporal.
6. Añade pruebas de contrato/integración para éxito, error, rejoin y estados límite.

La documentación menciona `JOIN_ROOM`, `ready`, `START_ROUND`, `SUBMIT_ANSWER`, `NEW_GAME` y mensajes `joined`, `ROOM_STATE`, `ROUND_STARTED`, `ANSWER_RECEIVED`, `VOTE_PROGRESS`, `ROUND_RESULTS`, `GAME_FINISH`, `ERROR`. Verifica la lista real antes de usarla.