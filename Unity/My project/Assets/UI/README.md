# UI Unity — pantalles del client (UXML + USS)

Rèplica en **UI Toolkit** de les pantalles del client web (`frontend/src/views/*.vue` i
`frontend/src/components/Leaderboard.vue`), amb els mateixos colors, tipografia, targetes i
botons de `frontend/src/assets/estilo.css`.

- Unity **6.3 LTS** (`6000.3.28f1`)
- Client funcional connectat al mateix backend que Vue (`game-service`), amb scripts C# a `Assets/Scripts/` (`UnityWebRequest` + `NativeWebSocket`), configuració `Assets/UI/NetworkConfig.asset` i escena `Assets/Scenes/SampleScene.unity` ja enllaçada.

```text
Assets/UI/
├── Screens/
│   ├── AccessScreen.uxml      HomeView.vue   (username, crear/unir-se)
│   ├── LobbyScreen.uxml       LobbyView.vue  (codi, jugadors LISTO, iniciar)
│   ├── QuestionScreen.uxml    QuestionView.vue (enunciat, imatge, slider)
│   └── ResultsScreen.uxml     ResultsView.vue + Leaderboard.vue
├── Components/
│   ├── PlayerCard.uxml        targeta de jugador
│   ├── PlayerCardHost.uxml    targeta de jugador amfitrió (insígnia HOST)
│   ├── LeaderboardRow.uxml    fila de classificació
│   └── ResultRow.uxml         línia de resultat d'una ronda
├── Styles/
│   ├── main.uss               @import de la resta
│   ├── theme.uss              variables de color, fons i títol
│   ├── components.uss         botons, camps, targetes, avatar, llistes
<<<<<<< HEAD
│   ├── screens.uss            maquetació de cada pantalla
│   ├── status.uss             xip de connexió i avisos
│   ├── responsive.uss         maquetació vertical única
│   └── scroll.uss             ScrollView compartit per les 4 pantalles
=======
│   ├── screens.uss            maquetació de cada pantalla (columna vertical)
│   └── status.uss             capçalera/peu segurs, xip de connexió i toast
>>>>>>> b98fd7f (feat(unity): adapta la interfície a mòbil vertical)
└── Textures/
    └── bg-gradient.png        fons radial (#18283a → #0d1622)
```

## 1. Posar-ho en marxa (5 minuts)

<<<<<<< HEAD
1. **Panel Settings**: `Assets > Create > UI Toolkit > Panel Settings Asset`
   (deixa'l a `Assets/UI/`, per exemple `UIPanelSettings`). Al inspector posa
   *Theme Style Sheet* = `UnityDefaultRuntimeTheme`, *Scale Mode* = `Scale With Screen Size`,
   *Reference Resolution* = `1200 x 800`, *Match* = `0` (amplada). Són els valors
   de `Assets/UI/New Panel Settings.asset`, l'assignat a l'escena.
=======
1. **Panel Settings**: el projecte ja inclou `Assets/UI/New Panel Settings.asset`,
   assignat a `GameApp` a `SampleScene.unity`. Està configurat amb *Scale Mode* =
   `Scale With Screen Size`, *Reference Resolution* = `1080 x 1920` (retrat) i
   *Match* = `0.5`; el tema és `Assets/UI/Styles/theme.uss`. No cal crear un asset nou:
   si fas una escena nova, assigna aquest mateix asset.
   A `ProjectSettings/ProjectSettings.asset` la orientació per defecte és Portrait
   (`defaultScreenOrientation: 0`), amb `useOSAutorotation: 0` i les opcions de
   rotació automàtica landscape i portrait invertit desactivades. Android manté
   `androidRenderOutsideSafeArea: 1`; els marges de notch i barres del sistema
   els aplica `ScreenManager` a partir de `Screen.safeArea`.
>>>>>>> b98fd7f (feat(unity): adapta la interfície a mòbil vertical)
2. **Escena**: obre `Assets/Scenes/SampleScene.unity`, crea un GameObject buit
   (`GameObject > UI Toolkit > UI Document`), i al component **UI Document** assigna
   *Panel Settings* i *Source Asset* = la pantalla que vulguis (`Screens/AccessScreen.uxml`).
3. **Play**. Ja veuràs la pantalla amb el fons, els colors i els botons.

Per canviar de pantalla des de codi:

```csharp
var uiDocument = GetComponent<UIDocument>();
uiDocument.visualTreeAsset = pantalla;      // un VisualTreeAsset per pantalla
// o, mantenint el mateix document i canviant el fill:
var root = uiDocument.rootVisualElement;
root.Clear();
pantalla.CloneTree(root);
```

Per canviar de sub-panel dins d'una pantalla (com els `v-if` del Vue):

```csharp
root.Q("menu-panel").style.display = DisplayStyle.None;
root.Q("join-panel").style.display = DisplayStyle.Flex;
```

## 2. Elements per connectar (noms dels UXML)

| Pantalla | Element | Equivalència Vue |
|---|---|---|
| Accés | `#username` | `v-model="name"` |
| Accés | `#menu-panel`, `#create-panel`, `#join-panel` | `v-if="mostrarCrear"`, `v-if="mostrarUnirse"` |
| Accés | `#category-select`, `#rounds-select` | `categories`, `rondesOptions` (omple `choices` des de `/api/categoria`) |
| Accés | `#room-code-input` | `v-model="code"` |
| Accés | `#btn-create`, `#btn-join`, `#btn-confirm-create`, `#btn-enter`, `#btn-back-create`, `#btn-back-join` | botons del Home |
| Accés | `#error-label` | substitueix `alert()` |
| Lobby | `#room-code` | `game.partida.codi_partida` |
| Lobby | `#players-list` | `game.jugadores` (clona `PlayerCard` / `PlayerCardHost`) |
| Lobby | `#ready-toggle` | `cambiarListo()` |
| Lobby | `#btn-start` | `iniciarPartida()` (només host, `SetEnabled(todosListos)`) |
| Lobby/Resultats | `#btn-leave` | `salirSala()` |
| Pregunta | `#room-code`, `#round-counter` | `codi_partida`, `ronda / numQuestions` |
| Pregunta | `#question-text`, `#question-image`, `#image-placeholder` | `preguntaActual.enunciat` / `.imatge` |
| Pregunta | `#answer-value`, `#answer-unit` | valor del slider + `unitat` |
| Pregunta | `#slider-min`, `#slider-max`, `#answer-slider` | `minimo` / `maximo` (`lowValue` / `highValue`) |
| Pregunta | `#btn-answer` | `enviarRespuesta()` + estat `RESPUESTA ENVIADA` |
| Pregunta | `#btn-close-round` | tancament manual de ronda (només host i ronda activa; `display: none` per defecte) |
| Pregunta | `#vote-progress` | barra opcional de votació (`display: none` per defecte) |
| Pregunta | `#time-progress` | temps restant de votació segons `deadline_vot` (`display: none` per defecte) |
| Resultats | `#correct-answer` | `resultadosRonda.resposta_correcta` |
| Resultats | `#next-round-progress` | temps fins a la següent pregunta segons `deadline_resultats`; amagat si la partida ha acabat |
| Resultats | `#results-list` (fills `ResultRow`) | `results[]` |
| Resultats | `#leaderboard` (fills `LeaderboardRow`) | `classificacio` / `clasificacionFinal` |
| Resultats | `#finished-title`, `#result-block` | `v-if="partidaFinalizada"` |
| Resultats | `#btn-new-game` | `tornarASala()` |

Per marcar la fila del jugador actual a la classificació:
`fila.Q("lb-card").AddToClassList("lb-card--me")`.

## 3. Diferències respecte al CSS (limitacions de USS)

Unity 6.3 no suporta tot el CSS que fa servir el frontend; aquestes són les adaptacions:

| CSS del Vue | A Unity |
|---|---|
| `radial-gradient(...)` de fons | PNG pre-renderitzat `Textures/bg-gradient.png` (`-unity-background-scale-mode: scale-and-crop`) |
| `outline: 1px dashed` de les targetes | `border-style: dashed` no existeix: costura sòlida amb `.card__seam` (fill absolut de 1 px daurat) |
| `box-shadow` | no existeix a USS (les targetes no tenen ombra) |
| `gap: 14px` | no existeix: marges (`margin-bottom`) als fills |
| `text-transform: uppercase` | no existeix: el text ja va en MAJÚSCULES a l'UXML |
| `font-family: Georgia` | Unity no porta Georgia: vegeu «Tipografia» |
| `accent-color`, `cursor`, `calc()` | no existeixen; el slider es pinta amb `.unity-base-slider__*` |
| `alert()` per errors | `#error-label` en línia |
| `overflow-y: auto` de la pàgina | `ScrollView` (`mode="Vertical"`) a cada pantalla |

També s'han canviat els emojis (👤, 👑) per una lletra a l'avatar i una insígnia `HOST` daurada,
perquè la font per defecte d'Unity no garanteix els glifs d'emoji. Si vols l'emoji, activa
`emoji-fallback-support` al Label/asset de text corresponent.

## 4. Tipografia

Per defecte s'usa la font d'UI Toolkit (Inter). Per la serif del disseny:

1. Copia `Georgia.ttf` (o qualsevol serif) a `Assets/UI/Fonts/`.
2. Descomenta a `Styles/theme.uss`:

   ```css
   :root { -unity-font: url("../Fonts/Georgia.ttf"); }
   ```

   Si en canvi crees un *Font Asset* (súper útil per compartir), apunta-hi
   `-unity-font-definition: url("../Fonts/Georgia SDF.asset")`.

<<<<<<< HEAD
## 5. Escalat i maquetació vertical

El `New Panel Settings.asset` fa servir *Scale With Screen Size* amb referència `1200 x 800` i
*Match = 0* (amplada): el llenç virtual té sempre 1200 px d'amplada i l'alçada creix en pantalles
verticals. No hi ha detecció de pantalla ni classes dinàmiques: **la maquetació és vertical a
qualsevol mida** (`Styles/responsive.uss`, importat des de `main.uss`):

- el contingut comença a dalt (`justify-content: flex-start`) i el codi de sala entra al flux,
  centrat, en lloc de ser absolut (així no se superposa al títol);
- targetes, llistes i camps ocupen tot l'amplada disponible (`max-width: 100%`); la targeta de
  pregunta conserva un límit de 720 px perquè el text no es faci massa llarg;
- botons i camps s'apilen en columna, amb àrees tàctils de 54–56 px i tipus més grans;
- al lobby la targeta de jugador és una columna: avatar/nom/HOST a la primera fila i el *toggle*
  LISTO a la segona, perquè ni el text ni l'interruptor surtin del recuadre;
- a la pregunta el títol i el comptador s'apilen i el slider passa a columna amb el polsador de 28 px;
- a resultats s'aprofita l'amplada per a la resposta correcta i la classificació.

**Desplaçament**: les quatre pantalles tenen el contingut dins d'un `ScrollView` vertical
(`Styles/scroll.uss`) amb un contenidor interior `.screen-content`. Les dues barres s'amaguen al
UXML (`horizontal-scroller-visibility="Hidden"` i `vertical-scroller-visibility="Hidden"`) i també
amb `display: none` a `scroll.uss`, per si el tema per defecte les torna a mostrar: ni la de baix
ni la de la dreta ocupen espai. El touch va amb `touch-scroll-type="Clamped"` i
`scroll-deceleration-rate="0.3"` perquè el dit no rellisqui ni costi avançar. Si no hi caben tots
els camps (per exemple el formulari de crear sala), es pot baixar amb roda o dit fins al botó
**CREAR SALA**. El codi segueix trobant els elements amb `root.Q("...")` perquè la cerca és
recurrent; no cal canviar cap controlador ni cap id.

No cal cap ajust a l'Inspector ni girar el dispositiu: la mateixa maquetació serveix per a mòbil,
tauleta i escriptori. `ScreenManager.cs` no s'ha modificat.
=======
## 5. Escalat i composició mòbil

El client és un **client de mòbil en orientació vertical**. El `Panel Settings` opera amb
*Scale With Screen Size*, resolució de referència `1080 x 1920` i *Match* `0.5`, de manera que
el mateix UXML s'adapta a terminals estrets i alts amb diferent densitat. Les pantalles s'han
recomposat en una sola columna alineada a dalt: no hi ha panells laterals ni files que s'hagi
de llegir de costat.

- Els botons i camps tenen una alçada mínima de `48 px` (`--touch-min`) i el dragger del
  slider fa `36 x 36 px` amb un tracker més gruixut, per poder-los prémer amb el dit.
- Les files horizontals del disseny d'escriptori s'han apilat: botons d'accés, accions del
  lobby, capçalera de la pregunta, extrem/slider/extrem, accions de resultats i targetes
  compactes de jugador/classificació.
- Els `max-width` antics de 420/540/740 px s'han substituït per contenidors que ocupen tot
  l'amplari disponible (`max-width: none` a lobbies, pregunta i classificació) amb un límit
  de 360–520 px només als grups de botons i formularis.
- `AccessScreen` posa el formulari dins d'un `ScrollView` perquè el camp actiu i els botons
  segueixin accessibles quan apareix el teclat virtual. `LobbyScreen` i `ResultsScreen` fan
  scroll només de la llista de jugadors i dels resultats/classificació; les accions queden
  fixes a sota. `QuestionScreen` fa scroll de l'enunciat i la imatge, mentre que el slider i
  `RESPONDRE` queden fora del `ScrollView`.
- `ScreenManager` llegeix `Screen.safeArea`, converteix els píxels a unitats del panell amb
  la raó entre `Screen.width/height` i `rootVisualElement.layout`, i aplica el marge a
  l'arrel, a la capçalera del xip de connexió i al peu del toast. Això evita notch, càmera,
  barra d'estat i gestos inferiors sense necessitat de canviar `androidRenderOutsideSafeArea`.
- Els fulls USS s'han de carregar en ordre: `theme.uss` → `components.uss` → `screens.uss` →
  `status.uss`. A més, `ScreenManager` els enllaça a l'arrel del `UIDocument` perquè el xip i
  el toast, que són elements C#, rebin els mateixos estils que els UXML.
>>>>>>> b98fd7f (feat(unity): adapta la interfície a mòbil vertical)

## 6. Detalls de fidelitat

- **`.card__seam`** és el fill absolut que dibuixa la costura interior: si clones una targeta,
  copia'l també (és el primer fill) o no tindrà la línia daurada.
- **Comptador de ronda**: al CSS original va absolut (`left: calc(50% + 250px)`); USS no té
  `calc()`, així que en portrait `#round-counter` va sota `#app-title` dins d'una columna
  centrada (ja no fa servir `margin-left`).
- **INICIAR** surt actiu a la maqueta; al codi cal fer `btnStart.SetEnabled(todosListos)`.
- **Avatars**: en lloc de l'emoji 👤 hi ha la lletra inicial (`#avatar-initial`) i `#avatar-image`
  amagada; la insígnia 👑 és un `Label` `HOST` daurat.
- **`#error-label`** substitueix els `alert()` del Vue (amagat per defecte).

---

## 7. Arquitectura de comunicació (C#)

El client segueix una separació per capes a `Assets/Scripts/` perquè els controladors de pantalla no coneguin detalls d'HTTP ni de WebSocket:

```text
Assets/Scripts/
├── Network/
│   ├── NetworkConfig.cs      (ScriptableObject: Local vs Remot, http/https, ws/wss)
│   ├── HttpClient.cs         (UnityWebRequest asíncron, timeouts, cancel·lació, errors JSON i ApiException)
│   ├── ApiJson.cs            (Newtonsoft.Json configurat per arrays arrel i camps nullables)
│   └── WebSocketClient.cs    (NativeWebSocket, DispatchMessageQueue() a Update(), sense duplicats)
├── Models/
│   └── GameModels.cs         (DTOs REST i payloads WebSocket: sala, jugadors, preguntes i resultats)
├── Services/
│   ├── GameApiService.cs     (REST: /categoria, /rooms, /rooms/:id, /participants/:id, /health)
│   └── GameSocketService.cs  (protocol WS: envia i emet esdeveniments tipats + SocketJoinException)
├── Managers/
│   ├── GameState.cs          (única font de veritat de la sessió, sala, ronda i resultats)
│   └── GameManager.cs        (orquestra API/WS, reconnexió controlada i navegació per esdeveniments)
├── Controllers/
│   ├── ScreenController.cs   (Bind / Unbind / Render base sense fugues d'esdeveniments)
│   ├── AccessController.cs   (AccessScreen.uxml)
│   ├── LobbyController.cs    (LobbyScreen.uxml)
│   ├── QuestionController.cs (QuestionScreen.uxml)
│   └── ResultsController.cs  (ResultsScreen.uxml)
└── UI/
    ├── ScreenManager.cs      (UIDocument únic + xip de connexió + toasts globals)
    ├── UiExtensions.cs       (helpers segurs per Q<T>, format numèric, ordinals i UiTemplates)
    └── AsyncUtil.cs          (FireAndForget segur per a callbacks d'UI Toolkit)
```

### Funcionament HTTP (`HttpClient` + `GameApiService`)

- Utilitza `UnityWebRequest` amb `TaskCompletionSource<bool>` i `CancellationToken` (no bloqueja el fil principal).
- Capçaleres `Accept: application/json` i `Content-Type: application/json; charset=utf-8`.
- Llegeix els dos formats d'error del backend: `{ "error": "..." }` (`AppError` / MySQL) i `{ "errors": [{ "message": "..." }] }` (`zod`), exposant el codi HTTP a `ApiException`.
- Endpoints reals utilitzats:
  - `GET /api/health` (comprovació inicial de disponibilitat)
  - `GET /api/categoria` (carrega categories i, quan existeix, `num_preguntas` per filtrar les rondes)
  - `POST /api/rooms` (crea sala + partida + rondes + participant host, retorna `codi_partida`, `id_participant` i el `token` privat de reconnexió)
  - `DELETE /api/participants/:id` (baixa al sortir de la sala amb la capçalera privada `x-rejoin-token`; sense token no es crida. Si el backend retorna `409` perquè ja ha respost una ronda o `404`, permet sortir igualment)

### Funcionament WebSocket (`WebSocketClient` + `GameSocketService`)

- Empra `NativeWebSocket` (`WebSocketClient.Update()` executa `_socket.DispatchMessageQueue()` perquè els callbacks arribin al fil principal d'Unity i puguin actualitzar la UI directament).
- Evita connexions duplicades (`IsOpen || IsConnecting` a la mateixa URL) i bloqueja enviaments si el socket no està obert.
- Mai no escriu payloads sencers als logs (només direcció, tipus i codi de sala) per no exposar `id_participant` ni el token de reconnexió.
- `JOIN_ROOM` envia `codi_partida` i `nom`; quan es reprèn un participant existent afegeix `id_participant` i `token` (els dos obligatoris, tal com exigeix el servidor). El token arriba a `joined` i el desa `GameState.Token`.
- `joined` porta un snapshot (`nom`, `estat`, `ronda`, `num_rondas`, `pregunta`, `jaHaRespost`, `resultats`, `classificacioFinal`): `GameState.AplicarJoined` el restaura i `PantallaSegonsEstat()` tria la pantalla correcta després d'una reconnexió.
- `ROOM_STATE` aporta `answered` i `jugadors[].haRespost`: el primer sincronitza el progrés de votació i el segon bloqueja una resposta ja enviada sense desbloquejar-la mai.
- Missatges enviats pel client: `JOIN_ROOM`, `ready`, `START_ROUND`, `SUBMIT_ANSWER`, `CLOSE_ROUND` (només host), `NEW_GAME`.
- Missatges processats del servidor: `joined`, `ROOM_STATE`, `ROUND_STARTED`, `ANSWER_RECEIVED`, `VOTE_PROGRESS`, `ROUND_RESULTS`, `GAME_FINISH`, `NEW_GAME`, `ERROR`. `TOKEN_REQUIRED`, `INVALID_TOKEN`, `GAME_FINISHED`, `PARTICIPANT_MISMATCH`, `PARTICIPANT_NOT_FOUND` i `ROOM_NOT_FOUND` són errors definitius de reconnexió.

### Barres de compte enrere (contracte WS additiu)

El servidor afegeix camps dins dels payloads existents: no hi ha tipus d'esdeveniment nous ni noms canviats.

| Camp | Payloads que el porten | Significat |
|---|---|---|
| `deadline_vot` | `ROUND_STARTED`, `VOTE_PROGRESS`, `joined` (si hi ha `pregunta` oberta) | epoch-ms absolut de tancament de la votació, o `null` |
| `durada_vot_ms` | els mateixos | durada total del termini |
| `deadline_resultats` / `durada_resultats_ms` | `ROUND_RESULTS`, `joined` (si hi ha `resultats`) | epoch-ms i durada fins a la següent pregunta |
| `ara_servidor_ms` | tots els anteriors | epoch-ms d'emissió al servidor |

Els DTO (`Assets/Scripts/Models/GameModels.cs`) llegeixen deadlines i durades com a `long?` i
`ara_servidor_ms` com a `long`. `GameState` desa cada snapshot amb
`Time.realtimeSinceStartupAsDouble` en rebre l'esdeveniment i calcula:

```text
restante_ms = (deadline - ara_servidor_ms) - (Time.realtimeSinceStartupAsDouble - rellotge_local) * 1000
progrés visual = 1 - clamp(restante_ms, 0, durada_ms) / durada_ms
```

- `#time-progress` (sota l'enunciat) i `#next-round-progress` (al bloc de resultats) són barres fines daurades amb classes `--warning` / `--danger` als últims segons.
- Els controladors les refresquen amb `Root.schedule.Execute(...).Every(250)` i pausen el `IVisualElementScheduledItem` a `OnUnbind` (cada navegació clona una arrel nova).
- El servidor és l'única autoritat: el client no envia missatges per temps i no tanca rondes. Les barres s'amaguen si no hi ha deadline/durada o si no hi ha connexió.

---

## 8. Dependències necessàries (`Packages/manifest.json`)

- `com.endel.nativewebsocket` (`https://github.com/endel/NativeWebSocket.git#upm`) — client WebSocket multiplataforma per a Unity.
- `com.unity.nuget.newtonsoft-json` (`3.2.2`) — necessari perquè `JsonUtility` no deserialitza arrays a l'arrel (`GET /api/categoria`) ni camps numèrics anul·lables (`valor_estimat`, `posicio` a `ROUND_RESULTS`).
- Mòduls integrats d'Unity: `com.unity.modules.uielements` (UI Toolkit) i `com.unity.modules.unitywebrequest` (`UnityWebRequest`).

---

## 9. Configuració d'URLs (`NetworkConfig`)

El fitxer **`Assets/UI/NetworkConfig.asset`** centralitza totes les adreces:

| Camp | Local | Remot |
|---|---|---|
| `entorn` | `Local` | `Remot` |
| `HttpBase` | `http://localhost:5173/api` | `https://grup2howmuch.dam.inspedralbes.cat/api` |
| `WsUrl` | `ws://localhost:5173/ws` | `wss://grup2howmuch.dam.inspedralbes.cat/ws` |

- Per desenvolupament amb Docker Compose (`docker-compose.dev.yml`) o Vite: `http://localhost:5173/api` i `ws://localhost:5173/ws`.
- Per producció local sense Caddy (`docker-compose.yml` amb Nginx a `:80` o `:8080`): `http://localhost/api` (o `:8080/api`) i `ws://localhost/ws` (o `:8080/ws`).
- Per `game-service` directe al host (`npm start`): `http://localhost:3000/api` i `ws://localhost:3000/ws`.
- **Important per a proves des d'un altre dispositiu / xarxa local**: `localhost` apunta al mateix dispositiu que executa Unity, no a l'ordinador servidor. En aquest cas posa la IP LAN del servidor (per ex. `http://192.168.1.50:8080/api` i `ws://192.168.1.50:8080/ws`) o usa l'entorn `Remot` amb `https://` i `wss://`.

---

## 10. Configuració de l'escena i Inspector (`SampleScene.unity`)

L'escena `Assets/Scenes/SampleScene.unity` ja inclou el GameObject **`GameApp`** configurat:

| Component a `GameApp` | Camps assignats |
|---|---|
| `UIDocument` | `Panel Settings = Assets/UI/New Panel Settings.asset`, `Source Asset = Assets/UI/Screens/AccessScreen.uxml` |
| `WebSocketClient` | Gestionat automàticament per `GameManager` |
| `GameManager` | `Document = UIDocument (GameApp)`, `Access/Lobby/Question/Results Screen = Assets/UI/Screens/*.uxml`, `PlayerCard/PlayerCardHost/LeaderboardRow/ResultRow Template = Assets/UI/Components/*.uxml`, `Network Config = Assets/UI/NetworkConfig.asset`, `Socket Client = WebSocketClient (GameApp)` |

Si crees una escena nova: afegeix un GameObject amb `UIDocument`, `WebSocketClient` i `GameManager`, i enllaça els mateixos assets a l'Inspector.

---

## 11. Com executar i provar el client

1. Obre **`Unity/My project`** des de Unity Hub amb **Unity 6.3 LTS (`6000.3.28f1`)** (espera que el Package Manager descarregui `NativeWebSocket` i `Newtonsoft.Json`).
2. Obre `Assets/Scenes/SampleScene.unity`.
3. **Prova local**:
   - Arrenca el backend (`docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build` a l'arrel del repo, inicialitzant MySQL amb `database/init.sql` si és el primer cop).
   - Verifica a `Assets/UI/NetworkConfig.asset` que `Entorn = Local` (`http://localhost:5173/api` / `ws://localhost:5173/ws`).
   - Prem **Play** a Unity. Pots jugar contra una pestanya del client Vue (`http://localhost:5173`) a la mateixa sala!
4. **Prova remota**:
   - Selecciona `Assets/UI/NetworkConfig.asset`, canvia `Entorn` a `Remot` i verifica que `Remot Http Base` (`https://.../api`) i `Remot Ws Url` (`wss://.../ws`) apunten al servidor desplegat.
   - Prem **Play** o genera l'executable de Windows/Mac/Linux des de `File > Build Profiles`.

---

## 12. Identificació d'errors de connexió

- **Pantalla d'accés (`#error-label`)**: mostra en línia errors de validació local, connexió HTTP (`ApiException`: servidor caigut, timeout, `400` per poques preguntes) o errors de `JOIN_ROOM` (`ROOM_NOT_FOUND`, `GAME_STARTED`, `GAME_FINISHED`).
- **Xip de la capçalera segura (`.connection-chip`)**: indica en temps real `CONNECTAT · CODI`, `RECONNECTANT…` o `DESCONNECTAT` durant la partida. `ScreenManager` el crea a l'arrel del document i el situa dins del marge de `Screen.safeArea`.
- **Toast del peu segur (`.toast`)**: mostra avisos de reconnexió (`1 s, 2 s, 4 s`) i errors en lobby/pregunta/resultats (`MUST_ROOM`, `ROUND_NOT_ACTIVE`, etc.).
- **Consola d'Unity**: prefixos `[API]`, `[WS]`, `[UI]` i `[Game]` sense imprimir dades sensibles del payload.

---

## 13. Limitacions del backend que afecten Unity

El backend actual (`game-service`) té aquestes limitacions documentades que el client respecta sense inventar funcionalitat:

1. **Sales en memòria**: si `game-service` es reinicia, totes les sales desapareixen (la reconnexió rebrà `ROOM_NOT_FOUND` i tornarà a `AccessScreen`).
2. **Reconexió amb token privat**: `JOIN_ROOM` identifica el jugador per `id_participant` **i** `token` (obligatori). El client desa el token rebut a `joined` (o a la resposta de `POST /api/rooms`) i el reenvia en els 3 reintents controlats (1 s, 2 s, 4 s), sense exposar-lo als logs. Un F5 dins dels 60 s de gràcia conserva el rol d'host.
3. **Traspàs d'amfitrió diferit**: si l'amfitrió no torna en 60 s (`TEMPS_GRACIA`), el rol passa al primer jugador connectat i arriba un `ROOM_STATE` amb el `role` actualitzat. Durant aquest marge ningú pot obrir rondes.
4. **Tancament manual i per timeout**: l'host pot enviar `CLOSE_ROUND` (`#btn-close-round`) per tancar la ronda abans que tothom respongui; a més el servidor aplica un temps límit de votació de 60 s per defecte, configurable amb `VOTE_TIMEOUT_MS`. El temporitzador és en memòria al servidor: si la sala queda buida s'atura el `setTimeout` i en reconnectar es reprèn només el temps restant del termini original; si la BD falla en tancar, es reprograma. Els resultats continuen avançant sols al cap de 8 s. Un tancament manual invàlid respon `NOT_HOST` / `ROUND_NOT_ACTIVE`. Unity mostra els dos terminis amb `#time-progress` i `#next-round-progress` a partir dels camps `deadline_*`, sense tancar res localment.
5. **Sense camp d'imatge ni distància**: `ROUND_STARTED` no envia `imatge` (es mostra `SENSE IMATGE` a `#image-placeholder`) i `ROUND_RESULTS` no envia `distancia`.
6. **Rang `BIGINT` retallat a la UI**: els DTO fan servir `long` per `minimo`/`maximo`/`resposta_correcta`, però `SliderInt` només accepta `int`; si el rang supera l'abast de `int`, `QuestionController` el retalla per a la interfície.

---

## 14. Taula de connexió UXML → Controlador → Acció → HTTP / WebSocket

| Pantalla / Element UXML | Controlador | Acció d'usuari / esdeveniment | Endpoint HTTP o missatge WebSocket |
|---|---|---|---|
| `AccessScreen` (`#category-select`) | `AccessController` | Carrega categories en obrir pantalla | `GET /api/categoria` |
| `AccessScreen` (arrancada) | `GameManager` | Comprova estat de l'API | `GET /api/health` |
| `AccessScreen` (`#btn-confirm-create`) | `AccessController` | Valida nom/categoria/rondes, crea sala i s'hi uneix | `POST /api/rooms` → `JOIN_ROOM` (amb `id_participant` i `token`) |
| `AccessScreen` (`#btn-enter`) | `AccessController` | Valida nom/codi i s'uneix a sala existent | `JOIN_ROOM` (`codi_partida`, `nom`) |
| `LobbyScreen` (`#players-list`, `#room-code`) | `LobbyController` | Pinta jugadors, host i estat *Listo* | Rep `joined` i `ROOM_STATE` |
| `LobbyScreen` (`#ready-toggle`) | `LobbyController` | Marca o desmarca jugador preparat | Envia `ready` (`{ ready: bool }`) |
| `LobbyScreen` (`#btn-start`) | `LobbyController` | Inicia partida (només host si tots preparats) | Envia `START_ROUND` → rep `ROUND_STARTED` |
| `LobbyScreen` / `ResultsScreen` (`#btn-leave`) | `LobbyController` / `ResultsController` | Surt de la sala i neteja sessió | `DELETE /api/participants/:id` amb `x-rejoin-token` (tolera `409`/`404`) + tanca WS |
| `QuestionScreen` (`#question-text`, `#answer-slider`) | `QuestionController` | Inicialitza enunciat, rang `minimo..maximo` i valor | Rep `ROUND_STARTED` (o el snapshot de `joined`) |
| `QuestionScreen` (`#btn-answer`) | `QuestionController` | Envia estimació i bloqueja repetició | Envia `SUBMIT_ANSWER` (`valor_estimat`) → rep `ANSWER_RECEIVED` |
| `QuestionScreen` (`#btn-close-round`) | `QuestionController` / `GameManager` | Tanca la ronda (només host, ronda activa) | Envia `CLOSE_ROUND` → rep `ROUND_RESULTS` o `ERROR` |
| `QuestionScreen` (`#vote-progress`) | `QuestionController` | Mostra progrés de respostes en directe | Rep `VOTE_PROGRESS` (`answered`, `total`) |
| `QuestionScreen` (`#time-progress`) | `QuestionController` | Mostra temps restant de votació amb classe `--warning` / `--danger` | Rep `ROUND_STARTED` / `VOTE_PROGRESS` (`deadline_vot`, `durada_vot_ms`, `ara_servidor_ms`) |
| `ResultsScreen` (`#next-round-progress`) | `ResultsController` | Mostra temps fins a la següent ronda | Rep `ROUND_RESULTS` (`deadline_resultats`, `durada_resultats_ms`, `ara_servidor_ms`) |
| `ResultsScreen` (`#correct-answer`, `#results-list`, `#leaderboard`) | `ResultsController` | Mostra resposta correcta, detall i rànquing | Rep `ROUND_RESULTS` (passa automàticament a següent ronda amb `ROUND_STARTED`) |
| `ResultsScreen` (`#finished-title`, `#leaderboard`) | `ResultsController` | Mostra classificació final de la partida | Rep `GAME_FINISH` |
| `ResultsScreen` (`#btn-new-game`) | `ResultsController` | Crea nova sala i redirigeix tota la sala | `POST /api/rooms` + envia `NEW_GAME` → rep `NEW_GAME` (amb `token` per a l'host) → `JOIN_ROOM` |

