# Gestor de serveis `node_docker` (eina de demostració aïllada)

Adaptació del client Unity del repo extern <https://github.com/Draco544/node_docker>
(commit `4110f9408f330166f3c1495e15917bd72ca48c1e`, còpia a `Unity/node_docker/`).

**No és el `service-manager/` del projecte.** Aquell segueix sent el registre HTTP
en `:4000` amb `/manager/health`; aquest és un client WS independent amb els
serveis de demo `servei-api`/`servei-worker` definits a
`Unity/node_docker/services.json`. El protocol és `{ "servei", "accio" }`,
no el `{ "type", "payload" }` del joc.

## Fitxers

- `NodeDockerWebSocketClient.cs` — transport (`ws://localhost:3100` per defecte).
- `NodeDockerMenuController.cs` — botons d'iniciar/parar/reiniciar/estat/logs i panell de logs.
- `../../UI/Admin/ServiceManagerMenu.uxml` — interfície UI Toolkit amb els ids originals.

## Muntatge manual (no s'ha tocat `SampleScene.unity`)

1. Obre `Unity/My project/` amb Unity Hub **6000.3.28f1**.
2. Crea una escena nova (o un GameObject a l'escena actual) amb un component
   **UI Document**: assigna *Panel Settings* = `Assets/UI/New Panel Settings.asset`
   i *Source Asset* = `Assets/UI/Admin/ServiceManagerMenu.uxml`.
3. Afegeix `NodeDockerWebSocketClient` i `NodeDockerMenuController` a un GameObject.
   Al controlador, arrossega el **UIDocument** i el **NodeDockerWebSocketClient**.
4. Ajusta el camp `websocketUrl` del client a la URL del servidor de demostració.
   El valor per defecte és `ws://localhost:3100` per no xocar amb el `game-service` a `:3000`.
5. **Play**. En obrir la connexió es demana l'estat dels dos serveis.

El servidor de demostració s'arrenca, si es vol, des de `Unity/node_docker/`
amb `npm install`, `cp .env.example .env`, `PORT=3100` a l'.env i `npm start`.
No s'ha de fer servir contra el Docker de producció: no té password ni
verificació d'`Origin`, i dona accés a arrencar/aturar contenidors.

No s'han copiat els `.meta` del repo extern: Unity els regenera en importar
aquests fitxers. Les classes estan a `HowMuch.Admin` per evitar ambigüitats amb
`HowMuch.Network.WebSocketClient`.
