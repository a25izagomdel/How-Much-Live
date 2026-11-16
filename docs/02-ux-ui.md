# Disseny UX/UI

## 1. Flux d'usuari

```text
                    +------------------+
                    |   Inici (Home)   |
                    | nom + codi sala  |
                    +---------+--------+
                              |
             +----------------+-----------------+
             |                                  |
      [Crear sala]                        [Unir-se]
             |                                  |
             v                                  v
   POST /api/rooms  ---- codi + id_participant ---->  JOIN_ROOM
             |                                  |
             +----------------+-----------------+
                              v
                    +------------------+
                    |      Lobby       |  participants en directe
                    |  (esperant)      |  listo / iniciar (host)
                    +---------+--------+
                              | START_ROUND (host)
                              v
                    +------------------+
                    |    Pregunta      |  estimació numèrica
                    |   (en curs)      |  VOTE_PROGRESS
                    +---------+--------+
                              | tots responen | CLOSE_ROUND | timeout
                              v
                    +------------------+
                    |    Resultats     |  correcta, estimacions,
                    |   (8 s)          |  diferència, punts, rànquing
                    +---------+--------+
                              |
                  +-----------+-----------+
                  |                       |
           queden rondes            última ronda
                  |                       |
                  +--> Pregunta            v
                                  +------------------+
                                  |  Classificació   |
                                  |     final        |
                                  +---------+--------+
                                            | NEW_GAME (host)
                                            v
                                         Lobby nou
```

Accions de l'amfitrió: iniciar partida/ronda, tancar ronda manualment i crear una partida nova
des dels resultats.

## 2. Pantalles Vue/Vuetify

Components actuals a `frontend/src/views/` i `frontend/src/components/Leaderboard.vue`.

| Pantalla | Contingut | Components Vuetify previstos | Estat |
|---|---|---|---|
| `HomeView` | Nom, codi de sala, crear/unir-se, tria de categoria i nombre de rondes | `v-text-field`, `v-btn`, `v-select`, `v-dialog` | Funciona; migrar els blocs de crear/unir a `v-dialog` |
| `LobbyView` | Codi de sala gran, llista de participants amb estat *listo*, botó d'inici | `v-card`, `v-list`/`v-chip`, `v-btn`, `v-progress-circular` | Funciona; el CSS és propi |
| `QuestionView` | Enunciat, unitat, camp numèric, botó d'enviar, progrés de votació | `v-text-field` (type number), `v-btn`, `v-progress-linear` | Funciona; falta bloqueig visual post-enviament i animació d'entrada |
| `ResultsView` | Resposta correcta, taula d'estimacions amb diferència, gràfic, punts, rànquing | `v-table`, `v-card`, barres amb `v-progress-linear`, `v-btn` | Funciona; **falta la diferència i el gràfic** |
| `Leaderboard` | Rànquing reutilitzable (posició, nom, punts) | `v-list`, `v-avatar` | Funciona |

Millores obligatòries de la interfície:

1. Mostrar `distancia` per participant als resultats i una barra comparativa respecte de la
   resposta correcta (el servidor ha d'enviar el camp, vegeu `00-auditoria-i-pla.md` §3.4).
2. Substituir `alert()` per `v-snackbar` o missatges en línia.
3. Transicions entre vistes (`<Transition>` al `App.vue` o `router-view` amb `v-fade-transition`).
4. Bloquejar el camp de resposta després d'enviar i mostrar confirmació.

## 3. Estructura de l'store de Pinia

`frontend/src/stores/game.js` és l'únic punt que obre el WebSocket; cap component hi accedeix
directament. Estat actual:

```js
// sessió i connexió
playerId, id_participant, nom, role
estat_connexio            // socket obert
error                     // darrer error del servidor

// partida i sala
partida                    // { codi_partida, estat, role, ... }
jugadores, persones        // llista del lobby
configuracio               // tema i nombre de rondes

// ronda
preguntaActual             // { enunciat, minimo, maximo, unitat }
respuestaJugador
progresoRespuestas         // { answered, total }
resultadosRonda            // { resposta_correcta, results[], classificacio[] }

// final
partidaFinalizada, clasificacion, clasificacionFinal
```

Accions: `crearSala`, `carregarPreguntes`, `unirseSala`, `cambiarListo`, `iniciarPartida`,
`enviarRespuesta`, `guardarRespuesta`, `notificarNuevaPartida`, `salirSala`,
`restaurarSession`, `reset`.

Regles:

- Les accions que necessiten el servidor (`crearSala`, `unirseSala`) fan HTTP; la resta viatgen
  pel WebSocket.
- La sessió es desa a `sessionStorage` (`codi_partida`, `nom`, `id_participant`).
  `restaurarSession()` existeix, però **cap `router.beforeEach` la crida**: un F5 enmig de
  partida no reconstrueix la sessió. Tornar-ho a connectar és al bloc A de
  `00-auditoria-i-pla.md`.
- No hi ha `rejoin_token`: el servidor identifica el jugador només per `id_participant`.

## 4. Unity + UI Toolkit

**Versió de treball: Unity 6.3 LTS (`6000.3.28f1`)** — es pot comprovar a
`Unity/My project/ProjectSettings/ProjectVersion.txt`. El projecte viu a `Unity/My project/`
(cal obrir aquesta carpeta des de Unity Hub). L'escena és l'exemple de l'editor (URP 2D +
Input System).

**Interfície feta (només UXML/USS, sense C#)**: les quatre pantalles del client web estan
replicades amb UI Toolkit a `Assets/UI/`, amb els mateixos colors, targetes i botons que
`frontend/src/assets/estilo.css`. Encara no hi ha cap script: la part HTTP/WebSocket i la
connexió dels elements queden pendents. Detall i noms dels elements a
`Unity/My project/Assets/UI/README.md`.

Estructura actual i prevista:

```text
Unity/My project/Assets/
├── UI/                         ✅ fet (UXML + USS)
│   ├── Screens/                AccessScreen, LobbyScreen, QuestionScreen, ResultsScreen (.uxml)
│   ├── Components/             PlayerCard, PlayerCardHost, LeaderboardRow, ResultRow (.uxml)
│   ├── Styles/                 main.uss, theme.uss, components.uss, screens.uss
│   ├── Textures/               bg-gradient.png (radial #18283a → #0d1622)
│   └── README.md               com posar-ho en marxa i noms dels elements
├── Scripts/                    ❌ pendent
│   ├── Screens/                AccessController.cs, LobbyController.cs, QuestionController.cs,
│   │                           ResultsController.cs
│   ├── Services/                ApiClient.cs (UnityWebRequest), SocketClient.cs (ClientWebSocket)
│   ├── Models/                  RoomState.cs, Question.cs, RoundResult.cs, PlayerScore.cs
│   └── App/                     GameSession.cs (estat compartit), MainThreadDispatcher.cs
└── Scenes/                      SampleScene.unity (cal afegir-hi el UIDocument)
```

Pantalles i elements:

| Pantalla | UXML | Contingut |
|---|---|---|
| Accés | `Screens/AccessScreen.uxml` | `TextField` username, panells `menu`/`create`/`join`, `DropdownField` categoria i rondes, `Label` d'error |
| Lobby | `Screens/LobbyScreen.uxml` | Xip del codi, llista de `PlayerCard`/`PlayerCardHost` amb `Toggle` LISTO, botons INICIAR i SALIR |
| Pregunta | `Screens/QuestionScreen.uxml` | Enunciat, `Image` de la pregunta, `SliderInt` de resposta, botó RESPONDRE, `ProgressBar` de votació opcional |
| Resultats | `Screens/ResultsScreen.uxml` | Resposta correcta, files `ResultRow`, classificació `LeaderboardRow`, botó TORNAR A SALA |
| Classificació | `Components/LeaderboardRow.uxml` | Fila reutilitzable (nom, punts, posició); al web viu dins de `ResultsView` |

Cada pantalla és una rèplica del Vue corresponent (`HomeView`, `LobbyView`, `QuestionView`,
`ResultsView` + `Leaderboard.vue`). USS no suporta gradients, `box-shadow`, `gap` ni
`border-style: dashed`, així que el fons radial és un PNG i la costura de les targetes es
dibuixa amb un fill de 1 px (vegeu la taula de diferències a `Assets/UI/README.md`).

Comunicació (pendent, no hi ha codi encara):

- `ApiClient` fa servir `UnityWebRequest` per `GET /api/categoria`, `GET /api/rooms/{codi}` i
  `POST /api/rooms`; parseja JSON amb `JsonUtility` o `System.Text.Json` i tracta errors HTTP.
- `SocketClient` encapsula `ClientWebSocket`, reconnecta amb backoff i exposa esdeveniments
  (`OnRoomState`, `OnRoundStarted`, `OnResults`, `OnFinish`).
- Els missatges es reben en un fil de fons: `MainThreadDispatcher` encua l'actualització de la UI
  i l'executa a `Update()` del fil principal.

Animacions previstes: transició d'opacitat i desplaçament entre pantalles, comptador animat de
punts i barres que creixen en mostrar els resultats.
