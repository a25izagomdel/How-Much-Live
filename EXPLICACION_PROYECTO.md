# Explicación del proyecto de Unity

Este documento explica la organización final del cliente Unity de **HOW MUCH?! LIVE** (`Unity/My project`), qué hace cada carpeta y cada script, cómo funciona el flujo completo del juego, qué diferencias tiene respecto al proyecto sencillo de referencia (`WebSockets_Unity_Xat_IzanGomez`) y cómo comprobarlo y ampliarlo en clase (2º DAM).

---

## 1. Resumen de la estructura final del proyecto

Se ha aplicado la simplificación moderada (**Opción B**) manteniendo intacto el funcionamiento completo del cliente y conservando **`GameManager.cs` en un solo archivo** (sin dividirlo).

Se ha pasado de **23 scripts en 7 carpetas** a **17 scripts en 6 carpetas**, eliminando la carpeta `Utils/` y fusionando las clases pequeñas en los archivos con los que trabajan directamente:

```text
Unity/My project/
├── Assets/
│   ├── Scenes/
│   │   └── SampleScene.unity              # Escena única con Main Camera, Global Light 2D y GameApp
│   ├── Scripts/
│   │   ├── Controllers/                   # Controladores de las 4 pantallas (UI Toolkit)
│   │   │   ├── ScreenController.cs        # Clase base: Bind / Unbind / Render
│   │   │   ├── AccessController.cs        # AccessScreen.uxml (nombre, crear/unirse a sala)
│   │   │   ├── LobbyController.cs         # LobbyScreen.uxml (jugadores, Listo, Iniciar, Salir)
│   │   │   ├── QuestionController.cs      # QuestionScreen.uxml (pregunta, slider, voto en vivo)
│   │   │   └── ResultsController.cs       # ResultsScreen.uxml (resultados, podio final, Nueva partida)
│   │   ├── Managers/                      # Estado global y orquestador principal
│   │   │   ├── GameState.cs               # Estado único compartido + evento Changed
│   │   │   └── GameManager.cs             # Orquestador completo (sin dividir)
│   │   ├── Models/                        # Todos los modelos de datos (HTTP y WebSocket)
│   │   │   └── GameModels.cs              # DTOs y payloads JSON consolidados en un único archivo
│   │   ├── Network/                       # Capa de red y configuración de URLs
│   │   │   ├── NetworkConfig.cs           # ScriptableObject Local / Remot
│   │   │   ├── HttpClient.cs              # UnityWebRequest asíncrono + ApiException
│   │   │   ├── ApiJson.cs                 # Serialización JSON con Newtonsoft.Json
│   │   │   └── WebSocketClient.cs         # MonoBehaviour wrapper de NativeWebSocket
│   │   ├── Services/                      # Traducción al protocolo exacto de game-service
│   │   │   ├── GameApiService.cs          # Llamadas REST (/health, /categoria, /rooms, /participants)
│   │   │   └── GameSocketService.cs       # Mensajes WebSocket + SocketJoinException
│   │   └── UI/                            # Gestión de pantallas UXML y helpers visuales
│   │       ├── ScreenManager.cs           # UIDocument único + chip de conexión + toast
│   │       ├── UiExtensions.cs            # Helpers de búsqueda/formato + UiTemplates
│   │       └── AsyncUtil.cs               # FireAndForget seguro para callbacks de UI Toolkit
│   └── UI/                                # Diseño visual (sin modificar)
│       ├── Screens/                       # AccessScreen, LobbyScreen, QuestionScreen, ResultsScreen (.uxml)
│       ├── Components/                    # PlayerCard, PlayerCardHost, LeaderboardRow, ResultRow (.uxml)
│       ├── Styles/                        # main.uss, theme.uss, components.uss, screens.uss, status.uss
│       ├── Textures/                      # bg-gradient.png
│       ├── NetworkConfig.asset            # Asset de configuración de entorno activo
│       ├── New Panel Settings.asset       # PanelSettings (1920x1080)
│       └── README.md                      # Documentación técnica de la UI y protocolos
└── Packages/
    └── manifest.json                      # Incluye NativeWebSocket, Newtonsoft.Json, URP y UI Toolkit
```

### Qué se ha consolidado respecto a la versión anterior
- **`Models/GameModels.cs`**: agrupa en un solo archivo lo que antes estaba repartido en `RoomModels.cs`, `PlayerModels.cs`, `QuestionModels.cs` y `ResultModels.cs`.
- **`Network/HttpClient.cs`**: ahora incluye también `ApiException` (antes en `ApiException.cs`).
- **`Services/GameSocketService.cs`**: ahora incluye también `SocketJoinException` (antes en `SocketJoinException.cs`).
- **`UI/UiExtensions.cs`**: ahora incluye también `UiTemplates` (antes en `UiTemplates.cs`).
- **Carpeta `Utils/` eliminada**: `ApiJson.cs` pasa a `Network/` (espacio de nombres `HowMuch.Network`) y `AsyncUtil.cs` pasa a `UI/` (espacio de nombres `HowMuch.UI`).

---

## 2. Qué hace cada carpeta y cada script nuevo

### `Assets/Scripts/Network/`
- **`NetworkConfig.cs`**: `ScriptableObject` (`[CreateAssetMenu(menuName = "HOW MUCH/Network Config")]`) con dos entornos (`Local` y `Remot`). Expone `HttpBase` y `WsUrl` ya normalizados para no tener URLs repetidas por el código. Si no se asigna ninguno en el Inspector, `NetworkConfig.CrearPerDefecte()` crea uno local en memoria (`http://localhost:5173/api` y `ws://localhost:5173/ws`).
- **`HttpClient.cs`** *(modificado: incluye `ApiException`)*: cliente HTTP ligero basado en `UnityWebRequest` convertido a `async/await` mediante `TaskCompletionSource<bool>` y `CancellationToken`, con timeout configurable y lectura de los errores JSON del backend (`{ "error": "..." }` o errores de validación `zod`). Al final del mismo archivo define `ApiException`, que guarda `StatusCode`, `CosResposta` y `EsErrorDeXarxa`.
- **`ApiJson.cs`** *(movido desde `Utils/`)*: utilidades estáticas `Serialize` y `Deserialize<T>` usando `Newtonsoft.Json`. Existe porque `JsonUtility` de Unity no deserializa arrays JSON en la raíz (como `GET /api/categoria`) ni enteros anulables (`int?`) como `valor_estimat` o `posicio`.
- **`WebSocketClient.cs`**: `MonoBehaviour` equivalente al `WebSocketClient.cs` del proyecto de chat. Envuelve `NativeWebSocket`, ejecuta `_socket.DispatchMessageQueue()` en `Update()` para entregar los eventos en el hilo principal de Unity, evita abrir sockets duplicados hacia la misma URL y expone `OnConnected`, `OnDisconnected`, `OnConnectionStateChanged`, `OnError` y `OnMessageReceived`.

### `Assets/Scripts/Models/`
- **`GameModels.cs`** *(nuevo archivo unificado)*: contiene todos los DTOs usados en las peticiones HTTP (`CategoryDto`, `CreateRoomRequest`, `CreateRoomResponse`, `PartidaDto`, `RondaDto`, `RoomInfoDto`, `HealthDto`, `ServerErrorDto`), los datos de sala y jugadores (`PlayerDto`, `JoinedPayload`, `RoomStatePayload`), las preguntas (`QuestionDto`, `RoundStartedPayload`, `AnswerReceivedPayload`, `VoteProgressPayload`) y los resultados (`RoundResultRowDto`, `ClassificationRowDto`, `RoundResultsPayload`, `GameFinishPayload`, `NewGamePayload`). Todos conservan `[JsonProperty("...")]` para mapear exactamente el JSON del servidor.

### `Assets/Scripts/Services/`
- **`GameApiService.cs`** *(solo se quitó `using HowMuch.Utils;`)*: encapsula los endpoints REST del servidor: `GetCategoriesAsync` (`GET /api/categoria`), `CreateRoomAsync` (`POST /api/rooms`), `GetRoomAsync` (`GET /api/rooms/:codi`), `GetHealthAsync` (`GET /api/health`) y `DeleteParticipantAsync` (`DELETE /api/participants/:id`).
- **`GameSocketService.cs`** *(modificado: incluye `SocketJoinException` y el token de reconexión)*: capa sobre `WebSocketClient` que serializa los comandos salientes (`JOIN_ROOM`, `ready`, `START_ROUND`, `SUBMIT_ANSWER`, `NEW_GAME`) y parsea los mensajes entrantes del servidor (`joined`, `ROOM_STATE`, `ROUND_STARTED`, `ANSWER_RECEIVED`, `VOTE_PROGRESS`, `ROUND_RESULTS`, `GAME_FINISH`, `NEW_GAME`, `ERROR`) emitiendo eventos C# tipados. `UnirSeAsync(..., string token = null)` añade `token` a `JOIN_ROOM` cuando se reanuda un participante. Incluye `SocketJoinException`, cuya propiedad `EsDefinitiu` distingue errores irrecuperables (`ROOM_NOT_FOUND`, `GAME_FINISHED`, `PARTICIPANT_MISMATCH`, `PARTICIPANT_NOT_FOUND`).

### `Assets/Scripts/Managers/`
- **`GameState.cs`**: única fuente de verdad del cliente (nombre, `PlayerId`, `IdParticipant`, `Token` —token privado recibido en `joined`—, `Role`, `CodiPartida`, lista de `Jugadors`, `PreguntaActual`, progreso de votos, respuesta enviada, `ResultatsRonda`, `ClassificacioFinal` y estado de conexión). Cuando muta dispara el evento `Changed`. Los DTO usan `long` para los campos `BIGINT` (`minimo`, `maximo`, `resposta_correcta`, `valor_estimat`).
- **`GameManager.cs`** *(sigue en un solo archivo; se quitó `using HowMuch.Utils;` y se propagó el token)*: componente central adjunto al GameObject `GameApp`. Inicializa red y controladores en `Start()`, escucha los eventos de `GameSocketService`, decide cuándo cambiar de pantalla, gestiona la reconexión automática (`EsperesReconnexioMs = { 1000, 2000, 4000 }`) con `id_participant` y token, y expone a los controladores las acciones públicas (`CarregarCategoriesAsync`, `CrearPartidaAsync`, `UnirSeSalaAsync`, `CanviarPreparatAsync`, `IniciarPartidaAsync`, `EnviarRespostaAsync`, `SortirSalaAsync`, `TornarASalaAsync`).

### `Assets/Scripts/Controllers/`
- **`ScreenController.cs`**: clase base abstracta de las cuatro pantallas. `Bind(root)` suscribe `State.Changed += Render`, llama a `OnBind()` y hace un primer `Render()`; `Unbind()` desuscribe el evento y llama a `OnUnbind()` al cambiar de pantalla para evitar fugas de memoria o callbacks duplicados.
- **`AccessController.cs`** *(solo se quitó `using HowMuch.Utils;`)*: gestiona `AccessScreen.uxml` (paneles `#menu-panel`, `#create-panel`, `#join-panel`, carga categorías por HTTP, valida nombre/rondas/código y muestra errores en `#error-label`).
- **`LobbyController.cs`** *(solo se quitó `using HowMuch.Utils;`)*: gestiona `LobbyScreen.uxml` (muestra `#room-code`, instancia tarjetas `PlayerCard` / `PlayerCardHost` en `#players-list`, habilita `#ready-toggle` solo para el jugador local, activa `#btn-start` solo al host cuando todos están listos y conecta `#btn-leave`).
- **`QuestionController.cs`** *(solo se quitó `using HowMuch.Utils;`)*: gestiona `QuestionScreen.uxml` (ronda actual, enunciado, configuración de `minimo` / `maximo` del `SliderInt #answer-slider`, botón `#btn-answer` con bloqueo tras enviar y barra `#vote-progress`).
- **`ResultsController.cs`** *(solo se quitó `using HowMuch.Utils;`)*: gestiona `ResultsScreen.uxml` (respuesta correcta de la ronda, lista `#results-list` con `ResultRow`, podio `#leaderboard` con `LeaderboardRow`, botón `#btn-new-game` solo para el host y `#btn-leave`).

### `Assets/Scripts/UI/`
- **`ScreenManager.cs`**: controla el `UIDocument` único de la escena. Crea el contenedor `#screen-host`, el chip superior derecho `#connection-chip` (`CONNECTAT · CODI`, `RECONNECTANT…`, `DESCONNECTAT`) y el aviso inferior `#toast`, e intercambia las pantallas UXML sin destruir ni recrear esos avisos transversales.
- **`UiExtensions.cs`** *(modificado: incluye `UiTemplates`)*: métodos de extensión seguros (`Find<T>`, `SetText`, `SetVisible`, `SetEnabledSafe`) y formato de números y ordinales catalanes (`1r`, `2n`, `3r`, `4t`, `5è`). Al final define `UiTemplates`, la clase que pasa las 4 plantillas `.uxml` de componentes desde `GameManager` a los controladores.
- **`AsyncUtil.cs`** *(movido desde `Utils/`)*: helper `FireAndForget(Task)` para lanzar tareas asíncronas desde callbacks síncronos de botones o toggles de UI Toolkit capturando excepciones no esperadas en `Debug.LogException`.

---

## 3. Cómo funciona el flujo completo del juego con esta nueva estructura

1. **Arranque (`SampleScene` → `GameManager.Start`)**:
   - `GameManager.Inicialitzar()` valida las referencias del Inspector, crea `HttpClient`, `GameApiService`, `GameSocketService`, `ScreenManager` y los 4 controladores (`Access`, `Lobby`, `Question`, `Results`).
   - Muestra `AccessScreen.uxml` mediante `Navegar(GameScreen.Access)` y opcionalmente comprueba `GET /api/health` si `comprovarApiEnArrencar` está activo.
   - `AccessController.OnBind()` pide las categorías al backend con `GET /api/categoria` usando `GameModels.cs` (`CategoryDto`).
2. **Crear o unirse a una sala**:
   - **Crear (`CrearPartidaAsync`)**: el anfitrión envía `POST /api/rooms` (`CreateRoomRequest` → `CreateRoomResponse`, con `codi_partida`, `id_participant` y `token`) y luego abre el WebSocket con `JOIN_ROOM` enviando `codi_partida`, `nom`, `id_participant` y `token`.
   - **Unirse (`UnirSeSalaAsync`)**: el invitado abre directamente el WebSocket con `JOIN_ROOM` enviando `codi_partida` y `nom`.
   - Al recibir `joined` y `ROOM_STATE`, `GameManager` actualiza `GameState` y navega a `LobbyScreen.uxml`.
3. **Lobby y preparación**:
   - Cada cambio en `State` vuelve a llamar a `LobbyController.Render()`, que regenera `#players-list` con `PlayerCard.uxml` y `PlayerCardHost.uxml`.
   - Cuando un jugador cambia su `Toggle`, `GameManager.CanviarPreparatAsync` envía `{ type: "ready" }` por WebSocket.
   - Cuando todos están listos (`State.TotsPreparats`), el host puede pulsar `#btn-start` (`START_ROUND`).
4. **Ronda de pregunta**:
   - Al llegar `ROUND_STARTED`, `GameManager` guarda `RoundStartedPayload` en `GameState` y cambia la pantalla a `QuestionScreen.uxml`.
   - `QuestionController` ajusta `#answer-slider` entre `pregunta.Minimo` y `pregunta.Maximo`, muestra `#answer-value` con la unidad y envía `SUBMIT_ANSWER` cuando el jugador pulsa `#btn-answer`.
   - Mientras otros votan, `VOTE_PROGRESS` actualiza el progreso; al llegar `ANSWER_RECEIVED`, bloquea repetir el voto.
5. **Resultados y fin de partida**:
   - Cuando todos responden, el servidor emite `ROUND_RESULTS` → `GameManager` navega a `ResultsScreen.uxml`, donde `ResultsController` muestra la respuesta correcta, `ResultRow` y la clasificación actual (`LeaderboardRow`).
   - El servidor avanza automáticamente a la siguiente ronda con otro `ROUND_STARTED` o cierra la partida con `GAME_FINISH` (`State.PartidaFinalitzada = true`).
   - El host puede pulsar `#btn-new-game`: `GameManager.TornarASalaAsync()` crea una sala nueva con `POST /api/rooms` y difunde `NEW_GAME` a todos para reengancharlos en la nueva sala.
   - Si en mitad de la partida cae el WebSocket de forma inesperada y `reconnectarAutomaticament` está activo, `GameManager.ReconnectarAsync()` reintenta 3 veces (1 s, 2 s, 4 s) con el mismo `id_participant` y su `token` privado. Si el host reaparece dentro de los 60 s de gracia conserva el rol; si no, el servidor transfiere el rol al primer jugador conectado y envía un `ROOM_STATE` nuevo.

---

## 4. Qué diferencias principales hay ahora respecto al proyecto anterior sencillo

| Aspecto | Proyecto anterior (`WebSockets_Unity_Xat_IzanGomez`) | Proyecto actual simplificado (`HOW MUCH?! LIVE`) |
|---|---|---|
| **Objetivo** | Chat mínimo de prueba con 1 pantalla (`Xat.uxml`) | Cliente multijugador completo en 4 pantallas replicando Vue + backend `game-service` |
| **Escenas y GameObjects** | `SampleScene` con `WSManagerGO` + `UI_Root` | `SampleScene` con `GameApp` único (`UIDocument` + `WebSocketClient` + `GameManager`) |
| **Scripts C#** | 2 scripts planos en `Assets/Scripts/` (`WebSocketClient.cs`, `GameController.cs`) | 17 scripts organizados por responsabilidad en 6 carpetas (`Controllers`, `Managers`, `Models`, `Network`, `Services`, `UI`) |
| **Protocolo de mensajes** | Strings planos (`"nick: mensaje"`) | Peticiones REST (`UnityWebRequest`) + protocolo JSON tipado (`Newtonsoft.Json` + `[JsonProperty]`) |
| **Gestión de UI** | 1 único `Xat.uxml` estático en `UIDocument` | 4 pantallas (`Access`, `Lobby`, `Question`, `Results`) + 4 plantillas reutilizables cargadas dinámicamente en `ScreenManager` |
| **Resiliencia** | Conexión directa sin reconexión ni estado | `GameState` centralizado, `CancellationTokenSource` por sesión, chip de estado, toasts de aviso y 3 reintentos automáticos |
| **Coincidencia clave** | `WebSocketClient` con `NativeWebSocket` (`DispatchMessageQueue()` en `Update()`) y `root.Q<>()` | Conserva exactamente el mismo patrón de `WebSocketClient` con `NativeWebSocket` y consultas UI Toolkit en controladores |

---

## 5. Cómo se ha conectado la interfaz con el código

La interfaz usa **UI Toolkit** (`.uxml` + `.uss`) en lugar de Canvas/UGUI:

1. **Documento único en escena**: el componente `UIDocument` de `GameApp` apunta a `New Panel Settings.asset` (resolución de referencia `1920x1080`) y arranca mostrando `AccessScreen.uxml`.
2. **Cambio dinámico de pantallas (`ScreenManager`)**: en lugar de tener 4 escenas o 4 `UIDocument`, `ScreenManager` crea un `#screen-host` y clona dentro la plantilla `.uxml` de la pantalla activa (`Access`, `Lobby`, `Question` o `Results`), manteniendo encima `#connection-chip` y `#toast`.
3. **Búsqueda por nombre (`#id` en UXML → `Root.Find<T>("...")` en C#)**:
   - `AccessController` conecta `#username`, `#room-code-input`, `#category-select`, `#rounds-select`, `#btn-create`, `#btn-join`, `#btn-confirm-create`, `#btn-enter`, `#btn-back-create`, `#btn-back-join` y `#error-label`.
   - `LobbyController` conecta `#room-code`, `#players-list`, `#btn-start`, `#btn-leave` y clona `PlayerCard.uxml` / `PlayerCardHost.uxml` leyendo `#player-name`, `#avatar-initial` y `#ready-toggle`.
   - `QuestionController` conecta `#room-code`, `#round-counter`, `#question-text`, `#answer-value`, `#answer-unit`, `#slider-min`, `#slider-max`, `#answer-slider`, `#btn-answer` y `#vote-progress`.
   - `ResultsController` conecta `#room-code`, `#finished-title`, `#result-block`, `#correct-answer`, `#results-list`, `#leaderboard`, `#btn-new-game`, `#btn-leave` y clona `ResultRow.uxml` (`#result-text`) y `LeaderboardRow.uxml` (`#lb-card`, `#lb-position`, `#lb-avatar-initial`, `#lb-name`, `#lb-points`).
4. **Flujo reactivo**: las acciones del usuario en botones/sliders llaman a métodos de `GameManager`, las respuestas del servidor mutan `GameState` y `GameState.Changed` vuelve a ejecutar `Render()` en el controlador activo.

---

## 6. Cómo funcionan las escenas y los prefabs importantes

- **Escena principal (`Assets/Scenes/SampleScene.unity`)**:
  - **`Main Camera`**: cámara ortográfica estándar de la plantilla 2D/URP.
  - **`Global Light 2D`**: luz 2D global por defecto de la plantilla URP 2D.
  - **`GameApp`**: GameObject principal del juego; contiene los tres componentes que hacen funcionar toda la aplicación:
    1. `UIDocument`: renderiza la interfaz a pantalla completa usando `New Panel Settings.asset`.
    2. `WebSocketClient`: mantiene vivo el bucle `Update()` para despachar los mensajes de `NativeWebSocket`.
    3. `GameManager`: guarda las referencias del Inspector a pantallas, plantillas, `NetworkConfig` y `socketClient`.
- **Prefabs (`.prefab`)**:
  - Este proyecto **no utiliza prefabs clásicos de GameObjects** (al igual que el proyecto sencillo de chat tampoco tenía prefabs).
  - Su equivalente en **UI Toolkit** son las 4 plantillas reutilizables de `Assets/UI/Components/` (`PlayerCard.uxml`, `PlayerCardHost.uxml`, `LeaderboardRow.uxml` y `ResultRow.uxml`), asignadas en `GameManager` e instanciadas dinámicamente con `.Instantiate()`.
- **Asset de configuración (`Assets/UI/NetworkConfig.asset`)**:
  - Permite alternar entre **`Local`** (`http://localhost:5173/api` / `ws://localhost:5173/ws`) y **`Remot`** (`https://grup2howmuch.dam.inspedralbes.cat/api` / `wss://grup2howmuch.dam.inspedralbes.cat/ws`) sin recompilar ni editar scripts. *(Nota: actualmente en el repositorio `NetworkConfig.asset` está en `Remot`.)*

---

## 7. Qué cosas NO he cambiado y por qué

- **`GameManager.cs` intacto en un solo archivo**: tal como pediste (*«no me dividas el GameManager.cs»*), se han conservado exactamente en el mismo archivo todos sus `[SerializeField]`, el ciclo de vida, los handlers de eventos y los métodos públicos/privados (únicamente se eliminó la línea `using HowMuch.Utils;`). Dividirlo habría cambiado campos o añadido indirección innecesaria.
- **Lógica de red, estado y reconexión (`GameSocketService.cs`, `WebSocketClient.cs`, `HttpClient.cs`, `GameState.cs`)**: se mantuvo la lógica probada (3 reintentos de reconexión `1 s, 2 s, 4 s`, cancelación con `CancellationTokenSource`, tolerancia a `409`/`404` en `DELETE /api/participants/:id` y `VOTE_PROGRESS` en tiempo real) y se amplió para guardar y reenviar el `token` de reconexión de `POST /api/rooms` / `joined`, tal como exige el servidor y ya hace Vue. `QuestionController` retalla el rango `BIGINT` a `int` para el `SliderInt`.
- **Diseño visual UXML / USS (`Assets/UI/Screens/`, `Components/`, `Styles/`, `Textures/`)**: no se modificó ni un solo `name="..."`, clase USS ni archivo gráfico para que ningún selector `Find<T>` dejara de encontrar elementos.
- **Escena `SampleScene.unity`, `NetworkConfig.asset`, `Packages/manifest.json` y `ProjectSettings/ProjectVersion.txt` (`6000.3.28f1`)**: se mantuvieron intactos para no romper los GUIDs serializados de Unity ni las dependencias del proyecto. *(Los archivos movidos conservaron sus `.meta` originales y los GUIDs de los archivos fusionados no estaban referenciados en ninguna escena ni asset).*

---

## 8. Qué pasos debe hacer el alumno después en Unity Editor

1. **Abrir el proyecto con la versión correcta**: abre `Unity/My project` desde Unity Hub con **Unity `6000.3.28f1`** y espera a que el Package Manager importe `NativeWebSocket` y `Newtonsoft.Json` sin errores en la Console.
2. **Comprobar que todos los enlaces del Inspector están intactos**: abre `Assets/Scenes/SampleScene.unity`, selecciona **`GameApp`** en la Hierarchy y verifica que ninguno de sus campos aparece como `Missing (Mono Script)` ni `None` (no hace falta reasignar nada porque se preservaron los GUIDs de `GameManager.cs`, `WebSocketClient.cs` y `NetworkConfig.cs`).
   - Si en algún momento creas una escena nueva desde cero, crea un GameObject vacío llamado `GameApp`, añade `UIDocument`, `WebSocketClient` y `GameManager`, y enlaza los campos según la tabla de vínculos del Inspector (`AccessScreen`, `LobbyScreen`, `QuestionScreen`, `ResultsScreen`, las 4 plantillas de `Assets/UI/Components/`, `NetworkConfig.asset`, `UIDocument` y `WebSocketClient`).
3. **Elegir el entorno de red antes de pulsar Play**:
   - Selecciona `Assets/UI/NetworkConfig.asset` en el Project panel.
   - Si vas a probar contra Docker/backend local en tu PC, cambia **Entorn** de `Remot` a **`Local`** (`http://localhost:5173/api` y `ws://localhost:5173/ws`).
   - Si vas a probar contra el servidor desplegado del instituto, déjalo en **`Remot`**.
4. **Probar multijugador en local**:
   - Levanta el backend (`docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build`).
   - Pulsa **Play** en Unity y abre en paralelo `http://localhost:5173` en el navegador (cliente Vue) —o usa dos instancias de Unity / Build + Editor— para crear una partida en uno y unirte desde el otro comprobando todo el ciclo: Access → Lobby → Pregunta → Resultados → Fin/Nueva partida.

---

## 9. Cómo podría continuar o mejorar este proyecto como ejercicio para clase

1. **Pruebas multijugador locales con ParrelSync o Multiplayer Play Mode**: tal como hiciste en el proyecto del chat con `com.veriorpies.parrelsync`, puedes probar dos ventanas de Unity Editor a la vez jugando una como Host y otra como Invitado.
2. **Extraer una clase aparte para la reconexión automática** *(si en el futuro quisieras aligerar `GameManager.cs`)*: mover `ReconnectarAsync()` y los tiempos `EsperesReconnexioMs` a un helper como `ReconnectionHelper` dejaría `GameManager.cs` más corto cuando te sientas cómodo con la estructura actual.
3. **Añadir sonidos o efectos visuales con `AudioSource`**: disparar un sonido breve en `QuestionController` al enviar respuesta o en `ResultsController` al mostrar la respuesta correcta sin tocar el protocolo de red.
4. **Soporte para imágenes de preguntas en `QuestionController`**: actualmente el backend no envía campo de imagen en `ROUND_STARTED` (por eso aparece `SENSE IMATGE`), así que en `game-service` + `QuestionDto` + `UnityWebRequestTexture` se podría añadir carga de imágenes reales por ronda.
5. **Temporizador de ronda compartido entre backend y cliente**: hoy las rondas avanzan cuando todos votan; añadir un contador regresivo desde el servidor y mostrarlo en `QuestionScreen.uxml` sería una ampliación completa de 2º DAM (backend + UI).
