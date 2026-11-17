# Client Unity — Arquitectura simplificada i comparativa

Documentació pràctica del client de **HOW MUCH?! LIVE** a `Unity/My project/`, simplificat seguint la mateixa filosofia que el projecte de referència `WebSockets_Unity_Xat_IzanGomez`.

---

## 1. Comparativa amb `WebSockets_Unity_Xat_IzanGomez`

| Aspecte | `WebSockets_Unity_Xat_IzanGomez` (Xat) | `HOW MUCH?! LIVE` (Unity simplificat) |
|---|---|---|
| **Objectiu** | 1 sala global de xat en temps real | Joc multijugador complet amb 4 pantalles, sales, rondes i rànquing |
| **Scripts C#** | 2 scripts (`WebSocketClient.cs` + `GameController.cs`) | 13 scripts en 5 carpetes (`Network`, `Models`, `Managers`, `UI`, `Controllers`) |
| **Protocol de xarxa** | Només WebSocket (text pla `nom;missatge`) | HTTP REST (`UnityWebRequest` + JSON) + WebSocket (`NativeWebSocket` + JSON) |
| **Client WebSocket** | `WebSocketClient.cs` independent amb `OnMessageReceived` i `DispatchMessageQueue()` | Mateix `WebSocketClient.cs` independent amb events i `DispatchMessageQueue()` |
| **Connexió amb UI Toolkit** | `UIDocument` + `rootVisualElement.Q<>()` a `GameController` | `UIDocument` + `ScreenManager` + 4 controladors (`Access`, `Lobby`, `Question`, `Results`) amb `Q<>()` |
| **Jerarquia (`Hierarchy`)** | `WSManagerGO` + `UI_Root/UIDocument` | Un sol GameObject `GameApp` amb `UIDocument`, `WebSocketClient` i `GameManager` |
| **Servidor** | `servidor.js` (24 línies, reenvia a tots els clients) | `game-service` (Express + `ws` + MySQL + sales, rondes i puntuacions) |

### Què tenen en comú
- Mateixa idea central: un `WebSocketClient` reutilitzable (amb `NativeWebSocket`) que només s'encarrega d'obrir/tancar/enviar/rebre i cridar `DispatchMessageQueue()` a `Update()`.
- Comunicació per events en C# (`OnMessageReceived`, `OnDisconnected`, `OnError`, `OnConnectionStateChanged`) cap a la capa de lògica.
- Interfície construïda amb **UI Toolkit** (UXML + USS) consultant els elements pel seu `name` (`root.Q<T>("...")`).

### Què s'ha simplificat respecte a la primera versió de `Unity/My project`
S'ha reduït de **23 scripts (7 carpetes)** a **13 scripts (5 carpetes)** eliminant capes intermitges que duplicaven feina:
- `HttpClient.cs` + `GameApiService.cs` + `ApiException.cs` + `ApiJson.cs` → un sol **`ApiClient.cs`**.
- `GameSocketService.cs` + `SocketJoinException.cs` eliminats: **`GameManager.cs`** interpreta directament el `type` del JSON rebut de `WebSocketClient.OnMessageReceived` (exactament igual que `stores/game.js` a Vue i `GameController` al Xat).
- `PlayerModels.cs` + `QuestionModels.cs` + `ResultModels.cs` + `RoomModels.cs` → un sol **`GameModels.cs`**.
- `UiExtensions.cs` + `UiTemplates.cs` + `AsyncUtil.cs` → un sol **`UiHelpers.cs`**.
- Eliminada la reconnexió automàtica per temporitzadors (que afegia complexitat extra sense garantia del servidor per falta de token privat): si cau la connexió es mostra clarament al xip i al toast.

---

## 2. Distribució de carpetes i arxius

```text
Unity/My project/Assets/
├── Scenes/
│   └── SampleScene.unity              # Escena principal amb el GameObject GameApp
├── UI/
│   ├── NetworkConfig.asset            # Configuració Local / Remot (URLs HTTP i WS)
│   ├── New Panel Settings.asset       # Configuració d'escalat d'UI Toolkit
│   ├── Screens/
│   │   ├── AccessScreen.uxml          # Inici: nom, crear sala i unir-se
│   │   ├── LobbyScreen.uxml           # Sala d'espera: codi, jugadors, LISTO, INICIAR
│   │   ├── QuestionScreen.uxml        # Pregunta: enunciat, slider i progrés
│   │   └── ResultsScreen.uxml         # Resultats de ronda i rànquing final
│   ├── Components/
│   │   ├── PlayerCard.uxml            # Fila d'un jugador al lobby
│   │   ├── PlayerCardHost.uxml        # Fila del host al lobby (insígnia HOST)
│   │   ├── ResultRow.uxml             # Línia de resposta d'un jugador als resultats
│   │   └── LeaderboardRow.uxml        # Fila del rànquing (posició, nom, punts)
│   ├── Styles/
│   │   ├── main.uss                   # Punt d'entrada que importa la resta d'USS
│   │   ├── theme.uss                  # Variables de color, tipus i fons
│   │   ├── components.uss             # Botons, inputs, targetes i llistes
│   │   ├── screens.uss                # Maquetació específica de cada pantalla
│   │   └── status.uss                 # Xip de connexió i toast inferior
│   └── Textures/
│       └── bg-gradient.png            # Fons blau marí pre-renderitzat
└── Scripts/                           # 13 scripts C# ordenats per funció
    ├── Network/
    │   ├── NetworkConfig.cs
    │   ├── ApiClient.cs
    │   └── WebSocketClient.cs
    ├── Models/
    │   └── GameModels.cs
    ├── Managers/
    │   ├── GameState.cs
    │   └── GameManager.cs
    ├── UI/
    │   ├── ScreenManager.cs
    │   └── UiHelpers.cs
    └── Controllers/
        ├── ScreenController.cs
        ├── AccessController.cs
        ├── LobbyController.cs
        ├── QuestionController.cs
        └── ResultsController.cs
```

---

## 3. Què fa cada script C#

### `Network/` — Comunicació amb el servidor
- **`NetworkConfig.cs`**: `ScriptableObject` on es configuren les URLs de desenvolupament (`Local`: `http://localhost:5173/api` / `ws://localhost:5173/ws`) i producció (`Remot`: `https://grup2howmuch.dam.inspedralbes.cat/api` / `wss://.../ws`). Evita tenir URLs escrites dins dels scripts.
- **`ApiClient.cs`**: gestiona les peticions REST amb `UnityWebRequest` i `Newtonsoft.Json` (`GET /api/health`, `GET /api/categoria`, `POST /api/rooms`, `DELETE /api/participants/:id`). També inclou `ApiException` per mostrar els missatges d'error reals del backend (`{ error }` o `{ errors }`).
- **`WebSocketClient.cs`**: `MonoBehaviour` amb `NativeWebSocket`. Obre i tanca el socket, envia JSON, exposa events (`OnMessageReceived`, `OnConnectionStateChanged`, `OnDisconnected`, `OnError`) i crida `DispatchMessageQueue()` dins d'`Update()`.

### `Models/` — Estructura dels missatges JSON
- **`GameModels.cs`**: conté tots els DTOs amb `[JsonProperty("...")]` respectant exactament els noms en català/castellà del backend (`codi_partida`, `id_participant`, `valor_estimat`, `punts`, `classificacio`, etc.).

### `Managers/` — Estat i coordinació
- **`GameState.cs`**: guarda en un sol lloc totes les dades de la partida (nom, `PlayerId`, `IdParticipant`, `Role`, `CodiPartida`, llista de jugadors, pregunta actual, progrés de vots, resultats i classificació). Quan canvia qualsevol dada dispara `Changed`.
- **`GameManager.cs`**: `MonoBehaviour` principal. Connecta `ApiClient`, `WebSocketClient`, `GameState` i `ScreenManager`. Exposa accions simples per als botons (`CrearPartidaAsync`, `UnirSeSalaAsync`, `CanviarPreparatAsync`, `IniciarPartidaAsync`, `EnviarRespostaAsync`, `SortirSalaAsync`, `TornarASalaAsync`), processa cada missatge entrant del WebSocket i decideix quina pantalla toca mostrar.

### `UI/` — Gestió visual d'UI Toolkit
- **`ScreenManager.cs`**: manté un únic `UIDocument` i intercanvia dins seu l'UXML de la pantalla activa (`Access`, `Lobby`, `Question` o `Results`), a més de pintar el xip de connexió a dalt a la dreta i el toast d'avisos a baix.
- **`UiHelpers.cs`**: inclou `UiTemplates` (les 4 plantilles reutilitzables) i mètodes curts d'ajuda: `Find<T>`, `SetText`, `SetVisible`, `SetEnabledSafe`, format de nombres (`50.000`), ordinals (`1r`, `2n`, `3r`) i `FireAndForget`.

### `Controllers/` — Connexió entre botons/Camps UXML i `GameManager`
- **`ScreenController.cs`**: classe base comuna amb `Bind(root)`, `Unbind()` i `Render()`. S'encarrega de subscriure i desubscriure `State.Changed` automàticament en canviar de pantalla.
- **`AccessController.cs`**: connecta `#username`, `#category-select`, `#rounds-select` (filtra rondes segons `num_preguntas`), `#room-code-input`, `#error-label` i els botons de crear/unir-se.
- **`LobbyController.cs`**: pinta `#room-code`, genera les targetes de jugadors amb `PlayerCard`/`PlayerCardHost`, connecta `#ready-toggle` només per al jugador local, i activa `#btn-start` només al host quan tots estan preparats.
- **`QuestionController.cs`**: mostra `#round-counter`, `#question-text`, configura `#answer-slider` (`lowValue`..`highValue`), actualitza `#answer-value`, envia la resposta amb `#btn-answer`, bloqueja els controls en respondre i mostra `#vote-progress`.
- **`ResultsController.cs`**: mostra `#correct-answer`, genera les files de detall (`ResultRow`) i el rànquing (`LeaderboardRow`, destacant el jugador actual amb `lb-card--me`), diferencia entre resultat de ronda i `#finished-title`, i connecta `#btn-new-game` (només host) i `#btn-leave`.

---

## 4. Distribució a la `Hierarchy` (`SampleScene.unity`)

```text
SampleScene
├── Main Camera
├── Global Light 2D
└── GameApp
    ├── UI Document      → Panel Settings: New Panel Settings.asset · Source Asset: AccessScreen.uxml
    ├── WebSocketClient  → gestiona NativeWebSocket (Update + OnDestroy)
    └── GameManager      → té enllaçats UIDocument, les 4 pantalles, les 4 plantilles, NetworkConfig.asset i WebSocketClient
```

Els controladors (`AccessController`, `LobbyController`, `QuestionController`, `ResultsController`) **no són `MonoBehaviour`**: els crea `GameManager` i només estan subscrits mentre la seva pantalla és visible.

---

## 5. Flux de funcionament resumit

1. **Inici**: `GameManager.Start()` obre `AccessScreen` i comprova `GET /api/health`; `AccessController` carrega `GET /api/categoria`.
2. **Crear o entrar**:
   - *Crear*: `POST /api/rooms` → obté `codi_partida` + `id_participant` → obre WebSocket i envia `JOIN_ROOM`.
   - *Unir-se*: obre WebSocket directament i envia `JOIN_ROOM` amb `codi_partida` i `nom`.
3. **Lobby**: el servidor envia `joined` i `ROOM_STATE` → passa a `LobbyScreen`. Cada canvi al toggle envia `ready`; quan el host prem `INICIAR`, envia `START_ROUND`.
4. **Pregunta**: en rebre `ROUND_STARTED` passa a `QuestionScreen`. En enviar amb `RESPONDRE` envia `SUBMIT_ANSWER`; la ronda s'actualitza amb `VOTE_PROGRESS` i es tanca quan respon tothom.
5. **Resultats**: `ROUND_RESULTS` obre `ResultsScreen` (el servidor passa automàticament a la següent ronda al cap de 8 s). A l'última ronda arriba `GAME_FINISH`; si el host prem `TORNAR A SALA`, crea sala nova (`POST /api/rooms`) i envia `NEW_GAME` per moure tots els jugadors al nou lobby.
