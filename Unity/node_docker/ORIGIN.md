# Còpia de referència — Draco544/node_docker

Aquesta carpeta és una **còpia de referència** del repositori públic
<https://github.com/Draco544/node_docker>, descarregada el 24/11/2026.

- Commit fixat: `4110f9408f330166f3c1495e15917bd72ca48c1e` (`main`)
- No contén `.git` ni `node_modules`.
- Està **fora de `Unity/My project/Assets/`** a propòsit: Unity no ha d'importar
  fitxers del servidor (`servidor.js`, `package.json`, `docker-compose.yml`, …)
  ni un segon projecte Unity amb GUID que xoquen amb els del joc.
- El client Unity **integrat** viu a `unity/`: `Assets/Scripts/WebSocketClient.cs`
  (client HTTP, nom històric), `Assets/Scripts/MenuController.cs`, la interfície
  `Assets/UI/menu.uxml` i l'escena `Assets/Scenes/AdminPanel.unity`. Parla REST amb el
  `service-manager/` del projecte sota `/manager`, amb `x-manager-password` en temps d'execució.
- Els fitxers antics de `Unity/My project/Assets/Admin/` i
  `Unity/My project/Assets/UI/Admin/` són només una adaptació històrica descartada: no
  formen part d'aquest port i no s'han versionat.
- El servidor d'aquest repo és una **demo independent**: escolta a `:3000`
  (mateix port que `game-service`), no té autenticació ni comprova `Origin`,
  i els seus serveis són `servei-api`/`servei-worker` (`services.json`).
  **No s'ha d'arrencar contra el Docker de producció ni substituir
  `service-manager/`**. El client integrat no obre cap WebSocket contra aquesta demo:
  per defecte apunta a `http://127.0.0.1:4000`.
- El protocol d'aquest gestor (`{ "servei", "accio" }`) **no forma part**
  del protocol del joc (`/ws`, missatges amb `type`). Vegeu
  `docs/03-arquitectura-i-protocol.md`.
- El repo original no declara llicència a nivell de repositori (només el
  `package.json` de la part Node diu `ISC`); abans de redistribuir el codi C#
  adaptat cal aclarir-ho amb l'autor.
