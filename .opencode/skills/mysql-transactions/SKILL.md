---
name: mysql-transactions
description: Transacciones MySQL, bloqueos y concurrencia
---

# Transacciones MySQL y concurrencia

Usa al modificar repositorios, servicios de escritura o reglas que impliquen varias filas.

Lee `docs/04-acces-a-dades.md` y revisa pool/repositorios reales. Usa `mysql2/promise` y consultas parametrizadas según las convenciones del proyecto.

## Procedimiento
1. Define invariantes de negocio y filas afectadas.
2. Delimita transacción: adquirir conexión, `beginTransaction`, operaciones, `commit`; ante error `rollback`; siempre `release` en `finally`.
3. Para carreras, identifica fila que serializa la operación y usa `SELECT ... FOR UPDATE` dentro de la misma transacción cuando corresponda.
4. Mantén orden de locks consistente para reducir deadlocks.
5. Comprueba estado de ronda/partida bajo el lock, no con un SELECT previo fuera de la transacción.
6. Usa constraints/índices únicos como última barrera contra duplicados.
7. Maneja deadlock/timeout con política acotada y segura; no reintentes operaciones no idempotentes a ciegas.

La auditoría menciona transacciones al crear partida, unirse y responder, `FOR UPDATE` en `PARTIDA` al unirse y falta de lock de `RONDA` al responder. Verifica si sigue siendo cierto.

Prueba dos respuestas simultáneas, última plaza simultánea, doble creación/unión, rollback ante error intermedio y duplicados. No ejecutes pruebas destructivas contra datos reales.