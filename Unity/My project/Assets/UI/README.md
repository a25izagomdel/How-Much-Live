# UI Unity — pantalles del client (UXML + USS)

Rèplica en **UI Toolkit** de les pantalles del client web (`frontend/src/views/*.vue` i
`frontend/src/components/Leaderboard.vue`), amb els mateixos colors, tipografia, targetes i
botons de `frontend/src/assets/estilo.css`.

- Unity **6.3 LTS** (`6000.3.28f1`)
- Només interfície: **no hi ha cap script C#**. La part de xarxa (`UnityWebRequest` +
  `ClientWebSocket`) i la connexió dels esdeveniments les fa l'equip.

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
│   └── screens.uss            maquetació de cada pantalla
└── Textures/
    └── bg-gradient.png        fons radial (#18283a → #0d1622)
```

## 1. Posar-ho en marxa (5 minuts)

1. **Panel Settings**: `Assets > Create > UI Toolkit > Panel Settings Asset`
   (deixa'l a `Assets/UI/`, per exemple `UIPanelSettings`). Al inspector posa
   *Theme Style Sheet* = `UnityDefaultRuntimeTheme`, *Scale Mode* = `Scale With Screen Size`,
   *Reference Resolution* = `1920 x 1080`, *Match* = `0.5`.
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
| Pregunta | `#vote-progress` | barra opcional de votació (`display: none` per defecte) |
| Resultats | `#correct-answer` | `resultadosRonda.resposta_correcta` |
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

## 5. Escalat

Les mides estan en píxels pensades per a `1920x1080` amb *Scale With Screen Size*; el disseny és
responsiu per flex (les pantalles fan servir `max-width` de 420/540/740 px), com al Vue.

## 6. Detalls de fidelitat

- **`.card__seam`** és el fill absolut que dibuixa la costura interior: si clones una targeta,
  copia'l també (és el primer fill) o no tindrà la línia daurada.
- **Comptador de ronda**: al CSS original va absolut (`left: calc(50% + 250px)`); USS no té
  `calc()`, així que el títol i el comptador formen una fila centrada (`#round-counter` amb
  `margin-left`).
- **INICIAR** surt actiu a la maqueta; al codi cal fer `btnStart.SetEnabled(todosListos)`.
- **Avatars**: en lloc de l'emoji 👤 hi ha la lletra inicial (`#avatar-initial`) i `#avatar-image`
  amagada; la insígnia 👑 és un `Label` `HOST` daurat.
- **`#error-label`** substitueix els `alert()` del Vue (amagat per defecte).

