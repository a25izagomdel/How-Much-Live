# Documentació del projecte — HOW MUCH?! LIVE

Carpeta d'entregables del projecte (visió, disseny, arquitectura, accés a dades i backlog),
més l'auditoria de l'estat real i el pla de treball.

> `doc/` conté documentació operativa anterior (guia Docker, gestor de microserveis,
> wireframes Penpot i captures). Aquesta carpeta `docs/` és la que demana l'enunciat.

## Índex

| Document | Contingut |
|---|---|
| [`00-auditoria-i-pla.md`](00-auditoria-i-pla.md) | Matriu de compliment de l'enunciat, bugs coneguts i pla per blocs |
| [`01-visio-i-abast.md`](01-visio-i-abast.md) | MVP, decisions de mecànica i ampliació escollida |
| [`02-ux-ui.md`](02-ux-ui.md) | Flux d'usuari, wireframes Vue/Vuetify i Unity UI Toolkit, store de Pinia |
| [`03-arquitectura-i-protocol.md`](03-arquitectura-i-protocol.md) | Diagrama del sistema, protocol WebSocket, màquina d'estats i API REST |
| [`04-acces-a-dades.md`](04-acces-a-dades.md) | Model ER, què es desa i què viu en memòria, operacions mysql2/Sequelize, JSON/CSV |
| [`05-product-backlog.md`](05-product-backlog.md) | Històries d'usuari prioritzades, àmbits i dependències |
| [`06-desplegament-i-operacions.md`](06-desplegament-i-operacions.md) | Desplegament automàtic, migracions, rollback, verificació i stack de demo |
| [`07-client-unity.md`](07-client-unity.md) | Comparativa amb el projecte de xat, arquitectura simplificada i guia de scripts Unity |

**Client Unity:** Unity 6.3 LTS (`6000.3.28f1`), projecte a `Unity/My project/`; interfície UI Toolkit (`Assets/UI/`), scripts C# simplificats (`Assets/Scripts/`, 13 arxius) i escena `SampleScene.unity` connectada (vegeu [`07-client-unity.md`](07-client-unity.md) i [`02-ux-ui.md`](02-ux-ui.md) §4).

## Estat en una línia

El joc web (Vue + WebSocket + MySQL) funciona de cap a cap i el client Unity està implementat i enllaçat a l'escena (pendent de provar en Play dins Unity Hub); falten Electron, la capa Sequelize (RAD-2), la importació/exportació de fitxers (RAD-5) i les eines del gestor de microserveis (M9). Detall i prioritats a `00-auditoria-i-pla.md`.
