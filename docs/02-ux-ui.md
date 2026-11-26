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
                    |  (esperant)      |  listo / editar (host)
                    |                  |  configuració abans d'iniciar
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

Accions de l'amfitrió: editar la configuració al lobby abans d'iniciar, iniciar partida/ronda,
tancar ronda manualment i crear una partida nova des dels resultats.

## 2. Pantalles Vue/Vuetify

Components actuals a `frontend/src/views/` i `frontend/src/components/Leaderboard.vue`.

| Pantalla | Contingut | Components Vuetify previstos | Estat |
|---|---|---|---|
| `HomeView` | Nom, codi de sala, crear/unir-se, tria de categoria i nombre de rondes | `v-text-field`, `v-btn`, `v-select`, `v-dialog` | Funciona; migrar els blocs de crear/unir a `v-dialog` |
| `LobbyView` | Codi de sala, resum de configuració (categoria, rondes, mode, aforament i temps), llista de participants amb *listo*, botó «Editar partida» per a l'host i botó d'inici | `v-card`, `v-list`/`v-chip`, `v-btn`, `v-progress-circular`, `v-snackbar` | Funciona; el CSS és propi |
| `EditGameDialog` | Diàleg de l'host per canviar nom, categoria, rondes, mode, aforament, temps i preguntes concretes | `v-dialog`, `v-form`, `v-select`, `v-text-field`, `v-btn` | Afegit el 25/11; crida `PUT /api/rooms/:codi` |
| `QuestionView` | Enunciat, barra de temps per respondre, unitat, camp numèric, botó d'enviar, progrés de votació | `v-text-field` (type number), `v-btn`, `v-progress-linear` | Funciona; falta bloqueig visual post-enviament i animació d'entrada |
| `ResultsView` | Resposta correcta, barra de temps fins a la propera pregunta, taula d'estimacions amb diferència, gràfic, punts, rànquing | `v-table`, `v-card`, barres amb `v-progress-linear`, `v-btn` | Funciona: mostra `distancia`, gràfic i podio |
| `TimerBar` | Barra fina reutilitzable amb segons restants; rep el deadline del servidor | CSS propi amb variables de paleta i `role="progressbar"` | Implementada a `frontend/src/components/TimerBar.vue` |
| `Leaderboard` | Rànquing reutilitzable (posició, nom, punts) | `v-list`, `v-avatar` | Funciona |

Millores obligatòries de la interfície:

1. ✅ Mostrar `distancia` per participant als resultats i una barra comparativa respecte de la
   resposta correcta (el servidor envia el camp, vegeu `00-auditoria-i-pla.md` §3.1, punt 4).
2. Acabar de substituir `alert()`: el lobby, l'administració i l'editor de partida ja fan servir
   `v-snackbar` o missatges en línia, però `HomeView` i `QuestionView` encara mostren `alert()`.
3. Transicions entre **rutes** (`<Transition>` a `App.vue` o `router-view` amb
   `v-fade-transition`): des del 25/11 ja n'hi ha de diàlegs, formularis i llistes, però no de
   navegació entre vistes.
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
configuracio               // nom, categoria, rondes, aforament i temps de vot/resultats

// ronda
preguntaActual             // { enunciat, minimo, maximo, unitat }
respuestaJugador
progresoRespuestas         // { answered, total }
temporitzadorVot           // { deadline, durada, araServidor, rebutLocal }
temporitzadorResultats     // { deadline, durada, araServidor, rebutLocal }
resultadosRonda            // { resposta_correcta, results[], classificacio[] }

// final
partidaFinalizada, clasificacion, clasificacionFinal
```

Accions: `crearSala`, `carregarPreguntes`, `unirseSala`, `actualizarPartida`, `cambiarListo`,
`iniciarPartida`, `enviarRespuesta`, `guardarRespuesta`, `notificarNuevaPartida`, `salirSala`,
`restaurarSession`, `reset`.

Regles:

- Les accions que necessiten el servidor (`crearSala`, `unirseSala`, `actualizarPartida`) fan HTTP;
  la resta viatgen pel WebSocket. `actualizarPartida` envia la capçalera privada `x-rejoin-token`.
- La sessió es desa a `sessionStorage` (`codi_partida`, `nom`, `id_participant`, `rejoin_token`).
  `router.beforeEach` crida `restaurarSession()`: un F5 enmig de partida reconstrueix la sessió i
  porta el jugador a la vista que li correspon (lobby, pregunta o resultats).
- La reconnexió envia `id_participant` **i** `rejoin_token`; sense token o amb un d'incorrecte el
  servidor respon `TOKEN_REQUIRED` / `INVALID_TOKEN`. El token només surt al `POST /api/rooms` i al
  `joined` del propi participant, mai als `GET`.

## 4. Unity + UI Toolkit

**Versió de treball: Unity 6.3 LTS (`6000.3.28f1`)** — es pot comprovar a
`Unity/My project/ProjectSettings/ProjectVersion.txt`. El projecte viu a `Unity/My project/`
(cal obrir aquesta carpeta des de Unity Hub). L'escena és l'exemple de l'editor (URP 2D +
Input System).

**Client implementat (UXML/USS + C#)**: les quatre pantalles del client web estan replicades amb
UI Toolkit a `Assets/UI/` i connectades als scripts C# de `Assets/Scripts/` (`NetworkConfig`,
`HttpClient`, `WebSocketClient` amb `NativeWebSocket`, `GameApiService`, `GameSocketService`,
`GameManager`, `GameState`, `ScreenManager` i els controladors per pantalla). L'escena
`Assets/Scenes/SampleScene.unity` ja inclou el GameObject `GameApp` amb el `UIDocument` i tots
els referents enllaçats. Detall i taula de connexions a `Unity/My project/Assets/UI/README.md`.

**Disseny de mòbil vertical**: el client no és una versió reduïda d'una interfície d'escriptori.
`Assets/UI/New Panel Settings.asset` fa servir *Scale With Screen Size* amb resolució de
referència `1080 x 1920` i `Match 0.5`, i `ProjectSettings/ProjectSettings.asset` fixa
l'orientació a Portrait (sense autorrotació a landscape). Les quatre pantalles s'han
recomposat en una sola columna alineada a dalt, amb botons i camps d'alçada mínima `48 px`,
files apilades (accions del lobby, capçalera de la pregunta, slider, resultats) i `ScrollView`
només on cal (formulari d'accés, llistes del lobby i resultats, enunciat de la pregunta);
el slider i `RESPONDRE` resten fora de l'scroll. `ScreenManager` aplica `Screen.safeArea`
a l'arrel, a la capçalera del xip de connexió i al peu del toast, i enllaça els fulls USS
a l'arrel perquè aquests elements C# rebin els estils globals. Paleta, tipografia i
contracte REST/WS segueixen sent els del client Vue. Pendent de validar en Play a
Unity Hub `6000.3.28f1` (inclòs teclat virtual, notch i les dues proporcions de pantalla).

Estructura implementada:

```text
Unity/My project/Assets/
├── UI/                         ✅ UXML + USS + NetworkConfig.asset
│   ├── Screens/                AccessScreen, LobbyScreen, QuestionScreen, ResultsScreen (.uxml)
│   ├── Components/             PlayerCard, PlayerCardHost, LeaderboardRow, ResultRow (.uxml)
│   ├── Styles/                 main.uss, theme.uss, components.uss, screens.uss, status.uss, responsive.uss, scroll.uss
│   ├── Textures/               bg-gradient.png (radial #18283a → #0d1622)
│   ├── NetworkConfig.asset     Local / Remot (HTTP i WS)
│   └── README.md               guia d'ús, arquitectura i taula UXML → backend
├── Scripts/                    ✅ 17 fitxers en 6 carpetes (pendent de provar en Play a Unity Hub)
│   ├── Network/                NetworkConfig.cs, HttpClient.cs (inclou ApiException),
│   │                           ApiJson.cs, WebSocketClient.cs
│   ├── Models/                 GameModels.cs (tots els DTO, inclòs el token de `joined`)
│   ├── Services/               GameApiService.cs, GameSocketService.cs (inclou SocketJoinException)
│   ├── Managers/               GameManager.cs, GameState.cs
│   ├── Controllers/            ScreenController.cs, AccessController.cs, LobbyController.cs,
│   │                           QuestionController.cs, ResultsController.cs
│   └── UI/                     ScreenManager.cs, UiExtensions.cs (inclou UiTemplates), AsyncUtil.cs
└── Scenes/                     ✅ SampleScene.unity amb GameApp (UIDocument + GameManager + WebSocketClient)
```

Pantalles i elements:

| Pantalla | UXML | Contingut |
|---|---|---|
| Accés | `Screens/AccessScreen.uxml` | `TextField` username, panells `menu`/`create`/`join`, `DropdownField` categoria i rondes, `Label` d'error |
| Lobby | `Screens/LobbyScreen.uxml` | Xip del codi, llista de `PlayerCard`/`PlayerCardHost` amb `Toggle` LISTO, botons INICIAR i SALIR |
| Pregunta | `Screens/QuestionScreen.uxml` | Enunciat, barra de temps per respondre, marcador «SENSE IMATGE» (el protocol no envia imatge), `SliderInt` de resposta, botó RESPONDRE, `ProgressBar` de votació opcional |
| Resultats | `Screens/ResultsScreen.uxml` | Resposta correcta, barra de temps fins a la propera pregunta, files `ResultRow`, classificació `LeaderboardRow`, botó TORNAR A SALA |
| Classificació | `Components/LeaderboardRow.uxml` | Fila reutilitzable (nom, punts, posició); al web viu dins de `ResultsView` |

Cada pantalla és una rèplica del Vue corresponent (`HomeView`, `LobbyView`, `QuestionView`,
`ResultsView` + `Leaderboard.vue`). USS no suporta gradients, `box-shadow`, `gap` ni
`border-style: dashed`, així que el fons radial és un PNG i la costura de les targetes es
dibuixa amb un fill de 1 px (vegeu la taula de diferències a `Assets/UI/README.md`).

**Maquetació vertical (responsive)**: sense detecció de pantalla ni classes dinàmiques,
`Styles/responsive.uss` defineix una única maquetació per a totes les mides: contingut alineat a
dalt, codi de sala al flux (no absolut, per evitar superposicions), targetes i camps a l'amplada
disponible i botons/slider apilats en columna amb àrees tàctils més grans. Les quatre pantalles
porten el contingut dins d'un `ScrollView` vertical amb les dues barres amagades
(`horizontal-scroller-visibility` i `vertical-scroller-visibility = Hidden`, més `display: none`
a `styles/scroll.uss`) i `touch-scroll-type="Clamped"`: si no caben els camps es pot baixar fins
al botó amb roda o dit sense que cap barra ocupi espai ni el desplaçament es senti trabat. Les
targetes del lobby s'han passat a columna perquè el nom i el *toggle* LISTO no surtin del recuadre.
Els `Q("...")` segueixen trobant els elements perquè la cerca és recurrent. És un canvi només de
maquetació: no modifica ids, esdeveniments ni estat del joc, i `ScreenManager.cs` resta intacte.

Comunicació implementada:

- `HttpClient` + `GameApiService` fan servir `UnityWebRequest` per `GET /api/health`, `GET /api/categoria`,
  `POST /api/rooms` (retorna `id_participant` i `token`), `GET /api/rooms/:codi` i `DELETE /api/participants/:id`;
  parsegen JSON amb `Newtonsoft.Json` (`ApiJson`) i tradueixen errors a `ApiException`.
- `WebSocketClient` encapsula `NativeWebSocket` (`DispatchMessageQueue()` a `Update()`), i `GameSocketService`
  emet esdeveniments tipats (`Joined`, `RoomState`, `RoundStarted`, `AnswerReceived`, `VoteProgress`,
  `RoundResults`, `GameFinished`, `NewGame`, `ServerError`, `ConnectionChanged`, `Disconnected`).
- `GameManager` centralitza `GameState`, la navegació de `ScreenManager` i fins a 3 reintents controlats de reconnexió amb `id_participant` **i** el token privat rebut a `joined` (el mateix contracte que el frontend Vue).
- El slider és `SliderInt`: si una pregunta `BIGINT` supera l'abast de `int`, el client Unity retalla el rang a la UI (els DTO ja fan servir `long`).
- El 25/11 el servidor va afegir camps de configuració a `joined`/`ROOM_STATE` i la ruta
  `PUT /api/rooms/:codi`; el client Unity no els consumeix ni ofereix l'editor, així que la paritat
  de clients queda pendent.

Animacions del client web: des del 25/11 hi ha transicions de diàleg, formulari i llista, efectes
*hover*, animacions d'entrada i estats de càrrega; el podio i les barres de resultats ja estan
animats. A Unity continuen sent animacions previstes: transició entre pantalles, comptador de punts
i barres que creixen en mostrar els resultats.

## 5. IDEA PARTY: reutilització del lobby i del sistema visual (proposta, no implementada)

IDEA PARTY **no crea un lobby nou ni una identitat visual nova**. La proposta deriva el flux des de
la pantalla inicial i el lobby existents, però la sessió, el WebSocket i la REST apunten a
`idea-party-service`, no a `game-service`. El recorregut previst és: Inici → selecció de mode →
sala → Lobby existent → taulell → pregunta comuna → resultats per distància → dau → moviment →
efectes → torn següent → victòria → lobby del mateix mode.

- **Selecció:** s'afegeix l'opció a `HomeView`; en crear sala, la derivació ha de ser completa i no
  enviar un `mode` desconegut a `POST /api/rooms`. Al lobby, el resum i «Editar partida» s'han
  d'adaptar al mode: amagar categoria/rondes/temps del quiz i mostrar longitud del taulell, torns i
  configuració d'efectes. El permís per canviar de mode dins del lobby està pendent (D-01).
- **Navegació i sessió:** cal un únic propietari del token i del socket per mode, amb una clau de
  sessió distintiva. El guard actual i `rutaActual` només coneixen `stores/game.js`; decideixen
  entre rutes noves i renderitzat condicional (D-08). La reconnexió ha de portar un *snapshot* propi
  amb torn, pregunta, símbols, posicions, tirades i efectes.
- **Recursos reutilitzats:** `.game-background` (`App.vue`), estrelles i degradats (`estilo.css`),
  planetes/nau SVG, variables de `base.css`, tema Vuetify fosc, `.app-bubble`, targetes de jugador,
  `Leaderboard`, `TimerBar`, diàlegs i `v-snackbar`. No s'han de crear nous fons, tipografies ni
  logo; cal revisar la condició de celebració de `App.vue` si s'afegeix una ruta.
- **Components nous permesos:** `IdeaBoard.vue`, `IdeaToken.vue`, `IdeaDice.vue` i
  `IdeaTurnIndicator.vue`, construïts amb els tokens anteriors i amb el valor del dau generat pel
  servidor. La paritat amb Unity/Electron està pendent de decidir (D-15).

Detall complet, evidències i decisions a [`IDEA_PARTY.md`](IDEA_PARTY.md). Cap element d'aquesta
secció està implementat.
