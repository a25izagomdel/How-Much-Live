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
| [`07-codigo-y-tecnologias.md`](07-codigo-y-tecnologias.md) | Guia de lectura del codi per subprojecte, stack tecnològic, protocol i deute pendent (en castellà) |
| [`IDEA_PARTY.md`](IDEA_PARTY.md) | Proposta i estat d'IDEA PARTY com a microservei independent: visió, arquitectura, mecàniques, API, dades i pla per fases (Fases 0–6 al codi; Fase 7 pendent) |
| [`IDEA_PARTY_PROGRESS.md`](IDEA_PARTY_PROGRESS.md) | Seguiment persistent d'IDEA PARTY: estat, decisions pendents, tasques i `CONTINUAR DESDE AQUÍ` |

**Client Unity:** Unity 6.3 LTS (`6000.3.28f1`), projecte a `Unity/My project/`; la interfície
(UXML/USS) ja és a `Assets/UI/` (vegeu [`02-ux-ui.md`](02-ux-ui.md) §4).

**Panel d'administració Unity:** projecte a `Unity/node_docker/unity` (Unity `6000.6.0f1`), amb
`Assets/Scenes/AdminPanel.unity` i REST protegida contra `/manager`; guia a
`Unity/node_docker/INICIO_UNITY.md`.

## Estat en una línia

El joc web (Vue + WebSocket + MySQL) funciona de cap a cap, amb reconnexió per token i traspàs
d'amfitrió diferit; el client Unity està implementat (pendent de validar en Play) i Electron ja
existeix a `electron/`: obre la mateixa SPA des d'un origen HTTP amb `HOW_MUCH_URL`, sense canviar
el protocol ni la lògica de Vue. La publicació d'instal·ladors es prepara amb el workflow
`.github/workflows/release-electron.yml` en tags `v*`; queda pendent signatura/notarització i
validació final dels artefactes. En aquesta
branca s'han afegit la capa Sequelize (RAD-2), la importació/exportació de fitxers (RAD-5) i la
classificació SQL (RAD-3) a `game-service/`; el pla de control M9 (`x-manager-password`, allowlist,
`start`/`stop`/`restart`/`status`/`logs`/`alerts`) i el seu panel Unity ja són al codi, pendents de
validació en producció i Unity Play. El 25/11 s'ha afegit l'editor de la configuració al lobby
(`PUT /api/rooms/:id`, camps additius al WS i temps per sala); no ha afegit proves noves ni el client
Unity el reflecteix. Detall i prioritats a `00-auditoria-i-pla.md`.

**IDEA PARTY (26/11):** microservei independent amb carpeta, REST/WS, estat i taules `IDEA_*`
propis, client Vue amb rutes `/idea-party/*` i infraestructura de Fase 6 (Compose, Nginx/Vite,
allowlist del gestor, health-check, CI i deploy seqüencial). El contenedor ja és gestionat per
Compose, però el desplegament remot, els secrets `CATALOG_DB_*`/`MANAGER_PASSWORD`, els volums
desplegats i la partida completa en dues pantalles segueixen pendents. D-20 incorpora les dues
migracions IDEA a `db-compat.sh` i afegeix un check de forma; encara no s'ha executat en producció.
Seguiment a `IDEA_PARTY_PROGRESS.md`.
