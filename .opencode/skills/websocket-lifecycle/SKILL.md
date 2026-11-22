---
name: websocket-lifecycle
description: Ciclo de vida de WebSocket, salas, reconexión y seguridad de tokens
---

# Ciclo de vida WebSocket

Activa al crear/cerrar sockets, gestionar salas, reconectar, transferir host o depurar desconexiones.

Lee el protocolo documentado y revisa `game-service/src/websockets.js`, el store Pinia y `GameSocketService.cs`.

## Reglas de diseño
- Un único socket por sesión lógica de cliente; evita conexiones duplicadas y listeners duplicados.
- Limpia listeners, timers y referencias al cerrar/desmontar.
- Distingue cierre voluntario, pérdida de red, error definitivo y reintento agotado.
- Reintentos acotados con backoff; evita tormentas de reconexión.
- Rejoin debe demostrar posesión del token privado junto al identificador del participante. No autorices por nombre o ID solamente.
- No transmitas token en broadcasts, logs, analytics ni errores visibles.
- La gracia documentada de 60 segundos y el traspaso de host deben confirmarse en código y probarse en límites temporales.
- El estado de salas se documenta en memoria: un reinicio del proceso puede perderlas. No afirmes persistencia de partidas si no existe recuperación durable.

## Pruebas mínimas
Desconexión/reconexión durante lobby, ronda y resultados; token ausente/incorrecto; nombre duplicado; dos sockets para un participante; desconexión del host y retorno antes/después de la gracia; cierre de sala vacía; reinicio de proceso; cleanup de listeners/timers.