# HOW MUCH?! LIVE — Código y tecnologías del proyecto

Documento de lectura técnica: **qué código hay, dónde está y con qué tecnologías está hecho**.
Describe el estado real del repositorio a 22 de noviembre de 2026, tras integrar `develop` en
`integration/cambios-varios` (podio y gráfico final, imágenes por pregunta y capa visual `app-bubble`),
no el estado deseado. El plano de control REST de `service-manager` y el recuento real de pruebas se
actualizan a 24 de noviembre de 2026 (sección 6 y §9.4).

> **State of truth:** [`00-auditoria-i-pla.md`](00-auditoria-i-pla.md) — matriz de cumplimiento, bugs
> conocidos y prioridades. Cuando este documento y la auditoría discrepen, manda la auditoría.
>
> **Idioma:** la prosa de este documento es española, pero los identificadores de código, los
> nombres de columna SQL y los valores de los enums son **catalanes** (`codi_partida`, `punts`,
> `esperant|en curs|acabada`, `en espera|oberta|tancada`). Forman parte del contrato de la API y de
> la base de datos: no se traducen.

---

## Índice

1. [Visión general del sistema](#1-visión-general-del-sistema)
2. [Stack tecnológico](#2-stack-tecnológico)
3. [Mapa del repositorio](#3-mapa-del-repositorio)
4. [Cliente web: `frontend/`](#4-cliente-web-frontend)
5. [Servicio de juego: `game-service/`](#5-servicio-de-juego-game-service)
6. [Gestor de microservicios: `service-manager/`](#6-gestor-de-microservicios-service-manager)
7. [Base de datos: `database/`](#7-base-de-datos-database)
8. [Cliente Unity: `Unity/My project/`](#8-cliente-unity-unitymy-project)
9. [Infraestructura, proxy y despliegue](#9-infraestructura-proxy-y-despliegue)
10. [Protocolo y flujo de una partida](#10-protocolo-y-flujo-de-una-partida)
11. [Comandos rápidos](#11-comandos-rápidos)
12. [Lo que todavía no existe](#12-lo-que-todavía-no-existe)
13. [Convenciones y seguridad](#13-convenciones-y-seguridad)
14. [Referencias](#14-referencias)
15. [IDEA PARTY (Fases 0–6 en código, Fase 7 pendiente)](#15-idea-party-fases-06-en-código-fase-7-pendiente)

---

## 1. Visión general del sistema

**HOW MUCH?! LIVE** es un quiz de estimación numérica multijugador en tiempo real. En cada ronda
todos los jugadores responden a la vez con una estimación; el servidor puntúa según la distancia
absoluta al valor correcto, muestra el progreso de votación en directo y una clasificación por
ronda y final.

```text
   Navegador (Vue 3 SPA)  ──┐
   Electron                ──┼── HTTPS + WSS
   Unity 6000.3.28f1       ──┘        │
                                      ▼
             ┌───────────────────────────────────────────┐
             │ Caddy 2 (Caddyfile): termina TLS y hace   │
             │ reverse_proxy frontend:80                 │
             └─────────────────────┬─────────────────────┘
                                   ▼
             ┌───────────────────────────────────────────┐
             │ Nginx (dentro del contenedor frontend):   │
             │ sirve el SPA y proxya /api, /ws, /manager │
             └──────┬──────────────────────────┬─────────┘
                    │                          │
     ┌──────────────▼───────┐      ┌───────────▼──────────────┐
     │ game-service/        │      │ service-manager/         │◀── REST /manager
     │ Express 5 + ws /ws   │      │ Express 5 (registro +    │
     │ rooms Map (memoria)  │<---->│ registry + control +     │    (app admin Unity)
     │ CLOSE_ROUND + timeout│      └───────────▲──────────────┘
     └──────────┬───────────┘                  │ POST /services/register
                │ mysql2 (FOR UPDATE)          │ + heartbeat ~15 s (autenticado)
     ┌──────────▼───────────┐                  │
     │ MySQL / XAMPP 8      │                  │
     │ HowMuch (6 tablas)   │                  │
     └──────────────────────┘                  │
                                               │
   CI: ci.yml ──workflow_run (push a main, success)──▶ deploy.yml
   → environment production (Required reviewers) → health-check.sh
```

### Decisiones de diseño que conviene conocer antes de leer el código

1. **HTTP para configurar, WebSocket para jugar.** `POST /api/rooms` crea la sala y devuelve un
   código de 4 caracteres; a partir de ahí el flujo de juego vive en `/ws`. El registro REST existe
   (`/api/partidas`, `/api/rondes`, `/api/participants`, `/api/respostes`) pero la UI no lo usa para
   la partida en directo.
2. **Estado dividido.** La fuente de verdad de una sala abierta es el `Map` en memoria `rooms` de
   `game-service`. Cada paso importante se persiste en MySQL (crear partida, unirse, abrir ronda,
   responder, cerrar ronda). Si el proceso se reinicia, las filas siguen pero las salas desaparecen.
3. **Identidad de reconexión con token secreto.** `POST /api/rooms` genera un `rejoin_token`
   (`crypto.randomUUID()`) para el anfitrión y lo devuelve una sola vez. Los demás participantes lo
   reciben en el mensaje `joined`. Para reconectarse hay que enviar `id_participant` **y** token en
   `JOIN_ROOM`; el cliente nunca puede elegir el token.
4. **Dos clientes, un mismo protocolo.** Vue y Unity consumen exactamente los mismos endpoints y
   mensajes. Unity no tiene servidor propio.
5. **El gestor no es un proxy del juego, pero sí un plano de control.** `service-manager` mantiene
   el registro en memoria, comprueba `/health` y ofrece una REST protegida para arrancar, parar,
   reiniciar, consultar estado, logs y alertas de los contenedores de una allowlist, usando el
   socket Docker montado solo en ese servicio. Caddy termina TLS y hace `reverse_proxy frontend:80`;
   Nginx, dentro del contenedor `frontend`, es el único proxy de aplicación (`/api`, `/ws`,
   `/manager`). La app admin Unity (`Unity/node_docker/unity`) usa esa REST con `UnityWebRequest`;
   su protocolo no es el del juego y la adaptación antigua de `Assets/Admin/NodeDocker/` queda como
   referencia histórica.
6. **Cierre de ronda transaccional.** Las tres vías de cierre (todos han respondido, `CLOSE_ROUND`
   del host y timeout de `VOTE_TIMEOUT_MS`) pasan por `RondaService.tancar()`, con bloqueo
   `RONDA → PARTIDA → RESPUESTA`. El temporizador de voto vive en memoria y se reprograma si falla
   la BD.

---

## 2. Stack tecnológico

### Cliente web (`frontend/`)

| Tecnología | Versión declarada | Para qué sirve aquí |
|---|---|---|
| Vue | `^3.5.42` | Components SFC, reactividad, `watch` para navegación entre vistas |
| Vuetify | `^4.3.1` | Sistema de componentes y estilos; registrado globalmente en `main.js` |
| Pinia | `^4.0.3` | Store único `game` con toda la sesión y el socket |
| vue-router | `^5.3.1` | 4 rutas + guard `beforeEach` de restauración de sesión |
| Vite | `^8.2.2` | Dev server y build de producción |
| `@vitejs/plugin-vue` | `^6.0.8` | Compilación de `.vue` |
| `vite-plugin-vue-devtools` | `^8.2.1` | Depuración en desarrollo |
| `ws` | `^8.22.1` | Dependencia declarada; el store usa el `WebSocket` nativo del navegador |
| `chart.js` | `^4.6.1` | Gráfico de barras de la clasificación final (`FinalPointsChart.vue`) |
| `vue-chartjs` | `^5.3.4` | Puente Vue para `chart.js` |

Requisito declarado: Node `^22.18.0 || >=24.12.0`. El CI usa **Node 24.12** para alinearse con las
imágenes `node:24-alpine` de los Dockerfiles.

### Cliente Electron (`electron/`)

| Tecnología | Versión declarada | Para qué sirve aquí |
|---|---|---|
| Electron Forge | `^8.0.1` | CLI, empaquetado (`package`, `make`) y plugin de fuses |
| Electron | `^45.4.1` | `BrowserWindow` que carga la SPA con `loadURL(APP_URL)` |
| `electron-squirrel-startup` | `^1.0.1` | Arranque en Windows (Squirrel) |
| `@electron-forge/maker-squirrel` | `^8.0.1` | Instalador Windows (`.exe`) |
| `@electron-forge/maker-zip` | `^8.0.1` | ZIP portable/alternativo (Linux/Windows/macOS) |
| `@electron-forge/maker-deb` | `^8.0.1` | Paquete DEB para Linux |
| `@electron-forge/maker-dmg` | `^8.0.1` | DMG para macOS |

`main.js` no incluye UI propia: mantiene `webSecurity`, `contextIsolation` y `sandbox` activados y
carga la SPA servida por Vite/Nginx. `HOW_MUCH_URL` elige el origen (producción por defecto; en
desarrollo se puede fijar a `http://localhost:5173`); así se evitan CORS, `file://` y cambios en Vue.
`forge.config.js` activa `asar` y selecciona makers por plataforma. La publicación automática se hace
con `.github/workflows/release-electron.yml` al crear tags `v*`.

### Servicio de juego (`game-service/`)

| Tecnología | Versión declarada | Para qué sirve aquí |
|---|---|---|
| Express | `^5.1.0` | API REST y endpoints de salud |
| `ws` | `^8.18.3` | `WebSocketServer` nativo compartido con el servidor HTTP |
| `mysql2` | `^3.14.0` | Pool de conexiones (`mysql2/promise`), `execute()` parametrizado y transacciones |
| zod | `^4.6.7` | DTOs de entrada (`safeParse`) y respuestas tipadas |

CommonJS, sin `"type": "module"`. Arranca con `node src/server.js`; `npm run dev` usa `node --watch`.

### Gestor de microservicios (`service-manager/`)

| Tecnología | Versión declarada | Para qué sirve aquí |
|---|---|---|
| Express | `^5.0.0` | API del registro (`/services/*`), plano de control REST y `/health` |

CommonJS. Usa `fetch` y `AbortSignal.timeout` nativos de Node (sin dependencias HTTP extra). Las
órdenes Docker pasan por una capa adaptadora con un Docker falso en las pruebas unitarias, así que
`npm --prefix service-manager test` no necesita Docker real.

### Datos

| Tecnología | Uso |
|---|---|
| MySQL 8 vía imagen `tomsik68/xampp:8` | Base de datos `HowMuch`, 6 tablas, usuario `node_user` |
| SQL crudo con `mysql2` | Capa de acceso real (repositorios) |
| Transacciones `BEGIN / COMMIT / ROLLBACK` | Operaciones atómicas (crear partida, unirse, responder, cerrar ronda) |
| Sequelize 6.37.8 | RAD-2: modelos `Categoria`/`Pregunta`, asociación 1-N, CRUD y transacciones en `game-service/`; sin `sync()` |

### Cliente Unity (`Unity/My project/`)

| Tecnología | Versión | Para qué sirve aquí |
|---|---|---|
| Unity | `6000.3.28f1` (6.3 LTS) | Editor y runtime; versión exacta en `ProjectSettings/ProjectVersion.txt` |
| UI Toolkit (UXML + USS) | módulo integrado | 4 pantallas y 4 componentes, sin `Canvas` de uGUI |
| `com.endel.nativewebsocket` | Git `#upm` | Cliente WebSocket multiplataforma |
| `com.unity.nuget.newtonsoft-json` | `3.2.2` | Deserializa arrays en la raíz (`/api/categoria`) y campos `long?` |
| URP | `17.3.0` | Pipeline de renderizado |
| Input System | `1.20.1` | Entrada |
| `UnityWebRequest` | módulo integrado | Llamadas HTTP asíncronas |

### Infraestructura y calidad

| Tecnología | Uso |
|---|---|
| Docker + Docker Compose | 5 servicios (`xampp`, `game-service`, `service-manager`, `frontend`, `reverse-proxy`) |
| Node `24-alpine` | Imagen de build de los servicios Node |
| Nginx `alpine` | Sirve el build estático y hace de proxy `/api`, `/ws`, `/manager` |
| Caddy `2-alpine` | Reverse proxy HTTPS delante del frontend |
| GitHub Actions | Dos workflows: `ci.yml` (comprobaciones + pruebas) y `deploy.yml` (`workflow_run` de CI + SSH) |
| Pruebas de integración | 43 `await test(` en `game-service/tests/microservices.test.js`, `npm test`; `ci.yml` las ejecuta con MySQL 8 efímero en cada push/PR a `main`/`develop` |
| Pruebas del gestor | `npm --prefix service-manager test` (Node `node:test` con Docker falso; sin Docker real), también en `ci.yml` |

> El `package.json` de la raíz solo contiene una dependencia `zod` suelta; **cada subproyecto
> tiene su propio `npm install`**. No hay linter, formatter ni typecheck.

---

## 3. Mapa del repositorio

```text
tr1-dam-equip2/
├── frontend/                    Cliente web (Vue 3)
│   ├── src/
│   │   ├── main.js              Arranque: Pinia + router + Vuetify
│   │   ├── config.js            API_BASE y WS_URL
│   │   ├── router/index.js      4 rutas + beforeEach de sesión
│   │   ├── stores/game.js       Toda la lógica de cliente y el socket
│   │   ├── views/               Home, Lobby, Question, Results
│   │   ├── components/          Leaderboard, TimerBar, FinalPointsChart
│   │   │                       (+ restos del starter de Vue)
│   │   └── assets/              estilo.css, base.css, logo
│   ├── public/characters/       PNG decorativos de la capa visual
│   ├── nginx.conf               Proxy inverso dentro del contenedor
│   ├── Dockerfile / Dockerfile.dev
│   └── vite.config.js           Proxy a game-service:3000 y manager:4000
├── game-service/                API REST + WebSocket + reglas de juego
│   ├── src/
│   │   ├── server.js            Entrypoint (Express + http + ws + rooms)
│   │   ├── routes.js            Router raíz /api + crearSala()
│   │   ├── routes/              Subrouters de partidas/rondas/participants/respostes/images
│   │   ├── controllers/         Manejo HTTP, zod y enviarError
│   │   ├── dtos/                Esquemas zod y DTOs de respuesta
│   │   ├── services/            Reglas de negocio, transacciones y UnsplashService
│   │   ├── repositories/        SQL crudo contra MySQL
│   │   ├── utils/               pool, puntuación, errores
│   │   ├── config/database.js   Config desde variables de entorno
│   │   ├── data/questions.json  Preguntas estáticas de /api/preguntes
│   │   ├── websockets.js        Motor de salas, rondas y reconexión
│   │   └── register.js          Alta y heartbeat en service-manager
│   ├── tests/microservices.test.js   43 pruebas de integración
│   └── Dockerfile / Dockerfile.dev
├── service-manager/             Registro + plano de control REST
│   ├── src/                    Arranque, rutas, registro, health, control y Docker
│   └── tests/                   Pruebas con Docker falso (node:test)
├── database/
│   ├── init.sql                 Esquema + categorías + 15 preguntas con imagen
│   │                            (imagen_url/keyword/alt; fuente de verdad)
│   ├── migrations/              5 scripts SQL (3 vigentes, 2 históricos)
│   └── preguntas.sql            467 preguntas opcionales (no se aplican en deploy)
├── Unity/My project/
│   ├── Assets/UI/               Screens/, Components/, Styles/, Textures/, NetworkConfig.asset
│   ├── Assets/Scripts/          Network/, Models/, Services/, Managers/, Controllers/, UI/
│   ├── Assets/Scenes/SampleScene.unity   Escena con GameObject GameApp
│   ├── Packages/manifest.json   Dependencias (NativeWebSocket, Newtonsoft.Json…)
│   ├── Assets/Admin/NodeDocker/ Referencia histórica local, no versionada en este port
│   └── ProjectSettings/         ProjectVersion.txt (6000.3.28f1)
├── Unity/node_docker/           Copia de referencia + app admin integrada con REST
│   └── unity/                   Proyecto Unity del panel de control (/manager)
├── docs/                        Entregables y auditoría (esta carpeta)
├── doc/                         Documentación operativa anterior y wireframes
├── scripts/
│   ├── db-compat.sh             Migraciones automáticas en deploy (7: token, 2× BIGINT, imágenes, UNIQUE, 2× IDEA)
│   ├── db-compat-check.sql      Verificación de forma del esquema IDEA_* (solo lectura)
│   └── health-check.sh          Verificación post-deploy (/api, /manager, /ws)
├── .github/workflows/
│   ├── ci.yml                   node --check, build, pruebas del gestor y 43 pruebas con MySQL efímero
│   └── deploy.yml               workflow_run de CI + SSH + environment production
├── docker-compose.yml / docker-compose.dev.yml
├── Caddyfile                    reverse_proxy frontend:80
├── README.md / EXPLICACION_PROYECTO.md
├── backend/                     Vacío, resto del refactor a microservicios
├── prueba/                      Scripts de diagnóstico antiguos (fuera de la app)
└── electron/                    Cliente de escritorio: abre la SPA por HTTP con HOW_MUCH_URL
```

---

## 4. Cliente web: `frontend/`

### 4.1 Arranque

`src/main.js` crea la app en este orden: importa estilos de Vuetify, crea la instancia con todos los
componentes y directivas, registra **Pinia**, **vue-router** y **Vuetify**, y monta en `#app`.
Desde el 25/11 define el tema oscuro/dorado `howMuchTheme`, valores por defecto de Vuetify
(botones `pill`, campos con color `primary`) y la transición global `dialog-bottom-transition` para
`VDialog`. El CSS principal es `src/assets/estilo.css` (el `main.css` del starter está comentado);
incluye estilos de diálogos, botones y animaciones de entrada.

### 4.2 Configuración de direcciones

`src/config.js` es deliberadamente corto y muy importante:

```js
export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')
export const WS_URL = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`
```

Todas las peticiones REST son **relativas** (`/api/...`), y el WebSocket elige `ws:` o `wss:`
según el protocolo de la página. Eso permite que el mismo build funcione detrás de Nginx/Caddy sin
recompilar. Fuera de Docker hay que cambiar los `target` del proxy en `vite.config.js` de
`game-service:3000` / `service-manager:4000` a `localhost:3000` / `localhost:4000`.

### 4.3 Rutas y navegación

`src/router/index.js` define:

| Ruta | Vista | Papel |
|---|---|---|
| `/` | `HomeView.vue` | Crear sala o unirse con código |
| `/lobby` | `LobbyView.vue` | Código, jugadores, *listo*, botón de inicio del host |
| `/question` | `QuestionView.vue` | Enunciado, slider, envío de estimación, progreso |
| `/results` | `ResultsView.vue` | Respuesta correcta, detalle y clasificación |
| `/:pathMatch(.*)*` | redirect a `/` | Rutas desconocidas |

El guard `router.beforeEach` llama a `restaurarSession()` del store antes de mostrar la vista.
Eso evita tanto perder la partida al pulsar F5 como entrar a mano en `/lobby` sin estar en una sala.

La navegación entre fases **no** la hace el router directamente: los `watch` de `LobbyView`,
`QuestionView` y `ResultsView` reaccionan a cambios de `preguntaActual` / `resultadosRonda` y hacen
`push` a la ruta correspondiente.

### 4.4 Store de Pinia (`src/stores/game.js`)

Es el corazón del cliente: guarda la sesión (`codi_partida`, `nom`, `id_participant`,
`rejoin_token`), los jugadores, las preguntas, la pregunta actual, los resultados, la conexión y el
socket (que se mantiene fuera de la reactividad, en una variable local). Desde el 25/11
`configuracio` incluye `nomPartida`, `idCategoria`, `numQuestions`, `numParticipants`,
`tempsVotSegons` y `tempsResultatsSegons`, y la acción `actualizarPartida()` envía el `PUT` con la
cabecera `x-rejoin-token`.

- **Persistencia:** la sesión se guarda en `sessionStorage` bajo la clave `howmuch:session`.
  Sobrevive a un F5 y a la navegación interna, pero no a cerrar la pestaña.
- **Reconexión:** `restaurarSession()` reenvía `JOIN_ROOM` con `id_participant` + `token`; el
  mensaje `joined` trae un *snapshot* (`estat`, `ronda`, `num_rondas`, `pregunta`, `jaHaRespost`,
  `resultats`, `classificacioFinal`) que reconstruye la vista donde estaba el jugador.
- **Errores:** `errorSeq` se incrementa en cada `ERROR` para que las vistas reaccionen incluso si el
  texto del error es idéntico al anterior.

### 4.5 Vistas y componentes

- `HomeView.vue` — formularios de creación/unirse; ofrece «Tornar a la partida» si hay sesión.
- `LobbyView.vue` — resumen de configuración (categoría, rondas, modo, aforamiento y tiempos), lista
  de jugadores con estado *listo*, botón «Editar partida» solo para el host y botón de inicio.
- `EditGameDialog.vue` — nuevo el 25/11; edita nombre, categoría, rondas, modo, aforamiento, tiempos
  y preguntas concretas, y llama a `store.actualizarPartida()` (`PUT /api/rooms/:codi`).
- `QuestionView.vue` — slider entre `minimo` y `maximo`, envío único por ronda, `TimerBar` con el
  deadline del servidor, `v-alert` de errores, botón de cierre del host y foto de la pregunta
  (`imagen_url` de Unsplash, con `imatge` como alternativa local).
- `ResultsView.vue` — resultados por ronda con barras de `distancia`, `puntsRonda`, `TimerBar` de la
  siguiente pregunta y, al terminar, corona/podio animado con puntos contados.
- `Leaderboard.vue` — tabla de clasificación por ronda y final.
- `TimerBar.vue` — barra de tiempo derivada de los deadlines absolutos enviados por el servidor.
- `FinalPointsChart.vue` — gráfico `chart.js` de la clasificación final; usa
  `game.clasificacionFinal` y resalta al jugador local mediante `playerId`. Convive con el
  `Leaderboard` final, que conserva los `puntsRonda`.
- `estilo.css` incluye la capa visual `app-bubble` (burbuja, personajes decorativos y podio).
- `src/components/` aún conserva componentes sin usar del starter de Vue (`TheWelcome.vue`,
  `WelcomeItem.vue`, iconos).

> Deuda DI: estilos HTML/CSS escritos a mano mezclados con Vuetify y transiciones solo de
> diálogos/formularios/listas (no entre rutas); `alert()` sigue en `HomeView.vue` y
> `QuestionView.vue`, aunque el lobby, la administración y el editor usan `v-snackbar`. Ver auditoría.

### 4.6 Servicio y proxy

`Dockerfile` es multietapa: `node:24-alpine` ejecuta `npm install` y `npm run build`, y la segunda
etapa copia `dist/` a una imagen `nginx:alpine` junto con `nginx.conf`. Nginx resuelve el SPA
(`try_files ... /index.html`) y proxya `/api/`, `/ws` (con cabeceras `Upgrade`/`Connection`) y
`/manager/` a los contenedores internos.

---

## 5. Servicio de juego: `game-service/`

### 5.1 Entrypoint (`src/server.js`)

```text
express()  → express.json() → express.static('public') → /api (createRouter(rooms))
                                                       → GET /health
http.createServer(app) → WebSocketServer (connect(server, rooms))
server.listen(PORT || 3000, '0.0.0.0')
```

La constante `rooms = new Map()` se crea aquí y se comparte con el router HTTP y con el módulo
WebSocket: es el estado en memoria de todas las salas. Al arrancar, `src/register.js` se registra en
el gestor si está definida `SERVICE_MANAGER_URL`.

### 5.2 Router raíz (`src/routes.js`)

| Método | Ruta | Función |
|---|---|---|
| `GET` | `/api/health` | `{ ok: true, rooms: rooms.size }` |
| `GET` | `/api/preguntes` | Preguntas del JSON estático, **sin** el campo `answer` |
| `GET` | `/api/categoria` | Categorías con `COUNT` de preguntas (`GROUP BY`); la categoría 8 (General) informa del total |
| `POST` | `/api/rooms` | Crea sala en memoria + `PARTIDA` + `RONDA`s + participante host en BD; acepta `mode` y `nom_partida` opcionales |
| `GET` | `/api/rooms/:id` | Estado de una sala en memoria: `estat`, `count`, `hostId`, `mode`, `nom_partida`, `id_categoria`, `num_rondas`, `num_participants`, `temps_vot_segons`, `temps_resultats_segons` |
| `PUT` | `/api/rooms/:id` | Edita la configuración en `esperant`; exige `x-rejoin-token` del host, valida límites y regenera las rondas en transacción; emite `ROOM_STATE` |

`crearSala()` genera un código alfanumérico de 4 caracteres único en el `Map` y inicializa la
estructura: `jugadors`, `respostes`, `estat`, `ronda`, `nom_partida`, `id_categoria`, `num_rondas`,
`num_participants`, `preguntes`, `config`, `hostId`, `hostParticipantId`, `hostToken`,
`tempsVotMs`, `tempsResultatsMs`, temporizadores y resultados. `crearPartida()` valida el cuerpo con
zod, delega en `PartidaService.create()` y carga las preguntas ya asignadas a las rondas desde MySQL.

> Ojo: `/api/preguntes` lee `src/data/questions.json`, pero las rondas reales eligen filas de la
> tabla `PREGUNTA`. Para cambiar las preguntas jugables hay que tocar `database/init.sql` o usar el
> importador RAD-5 (protegido con `x-admin-token`), no ese JSON. Los GET públicos no devuelven
> `resposta_correcta`.

### 5.3 Arquitectura en capas

```text
routes/*.routes.js  →  controllers/*.controller.js  →  services/*.service.js
        →  repositories/*.repository.js  →  utils/pool.js  →  MySQL
```

| Capa | Archivos | Responsabilidad |
|---|---|---|
| `routes/` | `partida`, `ronda`, `participant`, `resposta` | Declarar los endpoints REST |
| `dtos/` | 4 archivos | `CrearPartidaDTO` y `ActualitzarPartidaDTO` con zod (`z.object`, `z.enum`, `z.iso.date()`) y funciones de respuesta |
| `controllers/` | 4 clases estáticas | `safeParse`, llamar al servicio, `enviarError(res, error)` |
| `services/` | 4 clases | Reglas de negocio y transacciones con `obtenirConnexio()` |
| `repositories/` | 4 clases | SQL parametrizado, `consulta(sql, params, connexio)` |
| `utils/` | `pool`, `puntuacio`, `app-error`, `http-error` | Conexiones, scoring y mapeo de errores a HTTP |

Endpoints REST de los subrouters:

| Recurso | Endpoints |
|---|---|
| `/api/partidas` | `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `PATCH /:id/estat`, `DELETE /:id`. El `PUT` usa `ActualitzarPartidaDTO`, actualiza la BD y recrea rondas, pero no exige token de host ni sincroniza la sala en memoria (riesgo abierto, auditoría §3.2.13) |
| `/api/rondes` | CRUD de rondas |
| `/api/participants` | Alta (bloquea `PARTIDA`, exige `esperant`, **sin token** en la respuesta), consulta y baja; `PATCH`/`DELETE` requieren `x-rejoin-token` |
| `/api/respostes` | Consulta por ronda/participante y creación transaccional (`FOR UPDATE` sobre `RONDA`) |
| `/api/images/search?q=` | Búsqueda de imágenes en Unsplash (sin clave en la respuesta; sin autenticación ni *rate limit*) |

`RondaService.tancar()` cierra la ronda en una transacción con el orden de bloqueo
`RONDA → PARTIDA → RESPUESTA`, valida `oberta → tancada`, recalcula puntos y devuelve las filas
actualizadas. `PartidaService.update()` (editor del lobby) bloquea `PARTIDA` con `FOR UPDATE`,
comprueba `esperant` y aforamiento, actualiza la fila y borra/recrea todas las rondas en la misma
transacción. Los errores 500 se devuelven con el mensaje genérico `Error intern del servidor`.

Quedan restos sin uso (`utils/db.js`, `utils/errors.js`, `src/diagnostic.js`) del acceso a datos anterior.

### 5.4 Motor de juego (`src/websockets.js`)

Es el archivo más importante del backend. Mantiene `rooms`, gestiona la conexión/desconexión y
persiste cada paso.

**Mensajes del cliente al servidor**

| Mensaje | Cuándo | Payload relevante |
|---|---|---|
| `JOIN_ROOM` | Entrar o reconectar | `codi_partida`, `nom`; en rejoin añade `id_participant` + `token` |
| `ready` / `READY` | Marcar preparado | `ready: boolean` |
| `START_ROUND` | El host inicia ronda | — |
| `SET_MODE` | El host cambia el modo en `esperant`; el lobby Vue usa `PUT /api/rooms/:id` desde el 25/11 | `mode` |
| `SUBMIT_ANSWER` | Enviar estimación | `valor_estimat` |
| `CLOSE_ROUND` | El host cierra la ronda abierta | — (`NOT_HOST` / `ROUND_NOT_ACTIVE` si no procede) |
| `NEW_GAME` | El host crea otra partida | Configuración de la sala nueva |

**Mensajes del servidor al cliente**

| Mensaje | Contenido |
|---|---|
| `joined` | Identidad, `role`, `token`, snapshot de reconexión y, desde el 25/11, configuración (`nom_partida`, `id_categoria`, `num_participants`, `temps_vot_segons`, `temps_resultats_segons`) |
| `ROOM_STATE` | Jugadores (con `haRespost`), `answered`, roles, estado de la sala y la configuración ampliada (`nom_partida`, `id_categoria`, `num_rondas`, `num_participants`, `temps_*_segons`) |
| `ROUND_STARTED` | Pregunta, `minimo`, `maximo`, `unitat`, `imagen_url`/`imagen_alt` (aditivos), número de ronda y deadline de votación |
| `ANSWER_RECEIVED` | Confirmación al jugador |
| `VOTE_PROGRESS` | `answered` / `total` en directo y deadline de votación |
| `ROUND_RESULTS` | Respuesta correcta, posiciones, puntos y deadline de la siguiente pregunta |
| `GAME_FINISH` | Clasificación final |
| `NEW_GAME` | Código y token de la sala nueva |
| `ERROR` | Código (`ROOM_NOT_FOUND`, `TOKEN_REQUIRED`, `NAME_IN_USE`, …) y mensaje |

**Ciclo de vida y temporizadores**

- Unirse por nombre solo se permite mientras `estat === 'esperant'`; un nombre repetido devuelve
  `NAME_IN_USE` en lugar de reutilizar la fila. La reconexión exige token y comprueba que el
  participante pertenezca a esa sala.
- La ronda se cierra de tres formas: cuando `respostes.size === jugadors.size`, con `CLOSE_ROUND`
  del host y por timeout (`VOTE_TIMEOUT_MS`, 60 s; `CONTRARELLOTGE_TIMEOUT_MS`, 8 s; o
  `sala.tempsVotMs`, 5–300 s, configurado en el editor del 25/11). Las tres llaman a
  `finalitzarRonda()`, que usa `sala.tancantRonda` como guard y delega en
  `RondaService.tancar()`. Si la BD falla, deja la ronda abierta, reprograma el timeout y envía un
  `ERROR` con mensaje genérico. Los resultados avanzan solos al cabo de `TEMPS_RESULTATS` (8 s) o
  de `sala.tempsResultatsMs` (3–60 s). Ambos temporizadores se pausan si la sala queda vacía y se
  reanudan al volver alguien; viven en memoria (no hay columnas `RONDA.temps_limit` ni
  `RESPUESTA.created_at`).
- El servidor escucha WebSocket solo en `/ws` y `verifyClient` comprueba el `Origin`: se aceptan
  peticiones sin `Origin` (nativas y tests), el mismo *hostname* y la lista `WS_ALLOWED_ORIGINS`; el
  resto recibe 403. Los orígenes loopback (`localhost`, `127.0.0.1`, `::1`) solo se aceptan
  automáticamente cuando `NODE_ENV !== 'production'`.
- Al marcharse el último socket, la sala sobrevive `TEMPS_GRACIA` (60 s). Si el host original vuelve
  con su token, se cancela el temporáneo y conserva el rol; si no, `transferirHost()` lo pasa al
  primer jugador conectado y emite un `ROOM_STATE` con el `role` actualizado. Durante la ventana no
  se pueden abrir rondas.

**Puntuación (`utils/puntuacio.js`)**

`distancia = |valor_estimat - resposta_correcta|`. El puesto es `1 + número de respuestas con
distancia estrictamente menor` (ranking de competición: 1, 2, 2, 4), de modo que los empates
comparten puesto y puntos. Puntos por puesto: 1.º → 3, 2.º → 2, 3.º → 1, resto → 0. Respuesta
exacta: +2.

### 5.5 Registro en el gestor (`src/register.js`)

Si `SERVICE_MANAGER_URL` existe, envía `POST {name, url, health}` a `/services/register` al arrancar
y repite el registro cada `HEARTBEAT_MS` (15 000 ms). Compose le pasa la misma clave del gestor como
`SERVICE_MANAGER_PASSWORD` (`${MANAGER_PASSWORD}`) para que el heartbeat pueda autenticarse con
`x-manager-password`. Al apagarse limpiamente hace `DELETE` de su entrada. Si `SERVICE_MANAGER_URL`
no está definida, el registro se desactiva con un aviso en consola.

---

## 6. Gestor de microservicios: `service-manager/`

Servicio Express en el puerto 4000: registro en memoria, monitorización y, desde el plano de control
M9, gestión de los contenedores autorizados. Sigue sin ser un proxy del tráfico del juego.

| Pieza | Responsabilidad |
|---|---|
| `src/index.js` | Arranque, `express.json()`, CORS opcional (`CORS_ORIGIN`), rutas y 404 en JSON |
| `src/routes/service.routes.js` | Mapeo de los endpoints de registro y de control |
| `src/controllers/service.controller.js` | Validación, autenticación y respuestas |
| `src/registry/service.registry.js` | `Map` en memoria: `registerService`, `setStatus`, `getService`, `getAllServices`, `removeService` |
| `src/health/health-checker.js` | `fetch(`${base}${health}`)` con `AbortSignal.timeout`, cada 15 s |
| Capa de control y adaptador Docker (en `src/`) | `x-manager-password`, allowlist, órdenes al socket y alertas; las pruebas sustituyen el adaptador por un Docker falso |

API de registro: `GET /services`, `GET /services/:name` y `GET /health` son públicos;
`POST /services/register` y `DELETE /services/:name` también exigen `x-manager-password`. Sin la clave
y con `NODE_ENV=production` responden 503; el Compose base fija ese `NODE_ENV`, así que el stack de
desarrollo que lo hereda necesita `MANAGER_PASSWORD` para que `game-service` pueda registrarse. La CI
no define `NODE_ENV` y usa el *fallback* de desarrollo.

API de control (protegida con la cabecera **`x-manager-password`**):

| Método | Ruta | Acción |
|---|---|---|
| `POST` | `/services/:name/start` | Arranca el contenedor |
| `POST` | `/services/:name/stop` | Lo para |
| `POST` | `/services/:name/restart` | Lo reinicia |
| `GET` | `/services/:name/status` | Estado del contenedor |
| `GET` | `/services/:name/logs` | Últimas líneas del log |
| `GET` | `/services/:name/alerts` | Alertas registradas del servicio |

El `:name` debe estar en la **allowlist** `MANAGED_SERVICES_JSON`; cualquier otro nombre se rechaza
aunque la password sea correcta. `GET /health` (y `/manager/health` a través de Nginx) sigue siendo
público: de los endpoints del gestor, `scripts/health-check.sh` solo comprueba las variantes de
`/health` y nunca envía la clave.

Variables del gestor:

| Variable | Uso |
|---|---|
| `MANAGER_PASSWORD` | Clave obligatoria en producción para las rutas de control; Compose la reutiliza en `game-service` como `SERVICE_MANAGER_PASSWORD` para el heartbeat |
| `MANAGED_SERVICES_JSON` | JSON con los contenedores que se pueden gestionar (allowlist) |
| `DOCKER_COMMAND_TIMEOUT_MS` | Timeout opcional de las órdenes Docker (5000 ms por defecto, rango 5000–60000) |
| `LOG_TAIL_LINES` | Número opcional de líneas devueltas por `logs` (30 por defecto, máximo 1000) |

`docker-compose.yml` monta `/var/run/docker.sock` **solo** en `service-manager`, sin `privileged`,
sin nuevos puertos publicados. El socket equivale a root del host: password + allowlist y el hecho de
no exponerlo son parte del diseño; no se debe montar en otros contenedores. Detalles operativos y
advertencias en [`06-desplegament-i-operacions.md`](06-desplegament-i-operacions.md#21-pla-de-control-del-gestor-m9).

La app admin integrada con esta REST es el cliente Unity de `Unity/node_docker/unity` (Unity
`6000.6.0f1`): usa `UnityWebRequest`, la configuración de entorno vive en
`Assets/Resources/ServiceManagerConfig.asset` y la interfaz en `Assets/UI/menu.uxml`. El servidor WS
de demostración `servidor.js` y la adaptación antigua en
`Unity/My project/Assets/Admin/NodeDocker/` son referencia histórica: no deben arrancarse contra el
Docker de producción ni sustituir a `service-manager/`.

---

## 7. Base de datos: `database/`

### 7.1 Arquitectura

`init.sql` crea la BD `HowMuch` (utf8mb4), el usuario `node_user` / `node_pass` y seis tablas.
La imagen XAMPP **no ejecuta** `/docker-entrypoint-initdb.d`, así que hay que inicializarla a mano:

```bash
docker compose up -d xampp
docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/init.sql
```

| Tabla | Columnas clave | Relaciones |
|---|---|---|
| `CATEGORIA` | `id_categoria`, `nom_categoria` | — |
| `PARTIDA` | `estat` enum, `codi_partida` **UNIQUE**, `id_categoria`, `num_rondas` | → `CATEGORIA` |
| `PARTICIPANTS` | `nom`, `codi_partida`, `rejoin_token` **UNIQUE** | → `PARTIDA(codi_partida)`; único `(codi_partida, nom)` |
| `PREGUNTA` | `enunciat`, `resposta_correcta BIGINT`, `minimo/maximo BIGINT`, `unitat`, `imagen_url`, `imagen_keyword`, `imagen_alt` | → `CATEGORIA` |
| `RONDA` | `nombre_ronda`, `estat` enum, `codi_partida`, `id_pregunta` | → `PARTIDA`, → `PREGUNTA` |
| `RESPUESTA` | `valor_estimat`, `posicio`, `punts` | → `PARTICIPANTS`, → `RONDA`; único `(id_participant, id_ronda)` |

Enums: partida `esperant|en curs|acabada`, ronda `en espera|oberta|tancada`.
La categoría **8 (General)** es comodín: cualquier pregunta es válida.
No hay restricciones `CHECK` (RAD-1 incompleto).
La FK de `RESPUESTA.id_participant` es `RESTRICT`: no se puede borrar un participante que ya ha
respondido (por eso el frontend solo hace el `DELETE` al salir del lobby).

### 7.2 Migraciones

| Script | Estado |
|---|---|
| `2026-11-17_rejoin_token.sql` | **Vigente e idempotente.** Añade `rejoin_token`, rellena con `UUID()`, `NOT NULL` e índice único. Lo aplica `scripts/db-compat.sh` en cada deploy |
| `2026-11-17_bigint_preguntas.sql` | **Vigente e idempotente.** Amplía a `BIGINT` los campos de `PREGUNTA`. Lo aplica `scripts/db-compat.sh` en cada deploy, después del token |
| `2026-11-19_pregunta_imagen.sql` | **Vigente e idempotente.** Añade `imagen_url`, `imagen_keyword` e `imagen_alt` y rellena metadatos de las 15 preguntas iniciales. Lo aplica `scripts/db-compat.sh` en tercer lugar |
| `2026-11-22_pregunta_duplicados_unique.sql` | **Vigente e idempotente.** Reasigna las `RONDA` de duplicados exactos y añade `UNIQUE (enunciat(190), id_categoria)`. Lo aplica `db-compat.sh` en cuarto lugar; aborta si hay colisiones de prefijo |
| `2026-11-22_respuesta_valor_bigint.sql` | **Vigente e idempotente.** Amplía `RESPUESTA.valor_estimat` a `BIGINT`. Lo aplica `db-compat.sh` en quinto lugar |
| `2026-11-25_idea_party_fase2.sql` | **Vigente e idempotente.** Crea cuatro tablas `IDEA_*` con `IF NOT EXISTS`. Lo aplica `db-compat.sh` en sexto lugar (D-20) |
| `2026-11-25_idea_party_fase3.sql` | **Vigente e idempotente.** Crea tres tablas `IDEA_*` con `IF NOT EXISTS`. Lo aplica `db-compat.sh` en séptimo y último lugar (D-20); depende de Fase 2 por las FK |
| `2026-11-24_rangos_preguntas_descentradas.sql` | **Manual.** Cambio de datos que exige una ventana sin partidas activas; D-20 no lo incluye en el despliegue automático |
| `scripts/db-compat-check.sql` | No es una migración: verifica 7 tablas, 5 columnas `BIGINT`, `rejoin_token` NOT NULL con índice único y 7 FK internas antes de permitir el build |
| `2026-11-15_compat_rejoin_token_nullable.sql` | Histórico; no aplicar con el código actual |
| `2026-11-15_rollback_rejoin_token.sql` | Histórico; **no aplicar**, dejaría al código sin columna donde guardar el token |

Todas las migraciones, incluso las automáticas, tienen que ser idempotentes porque `init.sql` solo
se lee con un volumen nuevo: un contenedor en marcha nunca vuelve a ejecutarlo.

Otros ficheros: `preguntas.sql` es un extra opcional de preguntas (IDs 16–499, `INSERT IGNORE`,
sin categoría General) que el deploy no aplica. Todas las respuestas y rangos son enteros y
respetan el tipo `BIGINT` de `init.sql`: el script ya no altera el esquema de `PREGUNTA`. Los
valores fraccionarios originales se redondearon al entero más cercano y las dos preguntas
sub-unidad (IDs 269 y 284) se expresan ahora en mil·litres. Los rangos están descentrados de forma
determinista (ID par → respuesta al ~25 % del rango; ID impar → ~75 %) sin tocar la respuesta
correcta; la migración manual `2026-11-24_rangos_preguntas_descentradas.sql` aplica el mismo ajuste
a una base ya creada. `datos_prueba.sql` y `script_BBDD.sql` están obsoletos.

---

## 8. Cliente Unity: `Unity/My project/`

### 8.1 Interfaz (UI Toolkit)

`Assets/UI/` replica las pantallas web con UXML/USS:

```text
Screens/      AccessScreen, LobbyScreen, QuestionScreen, ResultsScreen
Components/   PlayerCard, PlayerCardHost, LeaderboardRow, ResultRow
Styles/       main.uss, theme.uss, components.uss, screens.uss, status.uss
Textures/     bg-gradient.png
NetworkConfig.asset   URLs centralizadas (Local / Remot)
```

USS no soporta todo el CSS del frontend: el degradado radial es un PNG, no hay `box-shadow`,
`gap`, `border-style: dashed` ni `calc()`, y los emojis se sustituyeron por una inicial y una
insignia `HOST`. La tabla completa de equivalentes está en `Assets/UI/README.md`.

El cliente está diseñado específicamente para **móvil en orientación vertical**, no como una
interfaz de escritorio reducida: `New Panel Settings.asset` usa *Scale With Screen Size* con
referencia `1080 x 1920` y `Match 0.5`, y `ProjectSettings.asset` fija Portrait sin
autorrotación a landscape. Las cuatro pantallas se recomponen en una sola columna alineada
arriba, con objetivos táctiles de `48 px`, filas apiladas y `ScrollView` selectivo (formulario
de acceso, listas del lobby y resultados, enunciado de la pregunta); el slider y `RESPONDRE`
quedan fuera del scroll. `ScreenManager` aplica `Screen.safeArea` a la raíz, al chip de conexión
y al toast, y enlaza las hojas USS a la raíz del `UIDocument` para que esos overlays creados en
C# reciban los estilos. La identidad visual (paleta, tipografía, tarjetas) y el protocolo siguen
siendo los del cliente Vue. Sin validar en Play todavía (ver nota al final de la sección).

### 8.2 Código C# por capas

```text
Network/      NetworkConfig, HttpClient, ApiJson, WebSocketClient
Models/       GameModels (DTOs REST + payloads WS)
Services/     GameApiService, GameSocketService
Managers/     GameState, GameManager
Controllers/  ScreenController, Access/Lobby/Question/ResultsController
UI/           ScreenManager, UiExtensions, AsyncUtil
```

- `HttpClient` envuelve `UnityWebRequest` en `TaskCompletionSource` con `CancellationToken` y sabe
  leer los dos formatos de error del backend (`{error}` y `{errors:[...]}` de zod).
- `WebSocketClient` usa `NativeWebSocket` y llama a `DispatchMessageQueue()` en `Update()` para que
  los callbacks lleguen al hilo principal y puedan tocar la UI. Evita sockets duplicados y **nunca
  imprime payloads completos** (el `JOIN_ROOM` contiene el token).
- `GameState` es la única fuente de verdad de la sesión; guarda el token recibido en `joined` y lo
  reenvía en los reintentos de reconexión (1 s, 2 s, 4 s). El snapshot de `joined` restaura
  `estat`, `ronda`, `num_rondas`, `pregunta`, `jaHaRespost`, `resultats` y `classificacioFinal`;
  `ROOM_STATE` aporta `answered` y `jugadores[].haRespost`. Los errores de token son definitivos y
  devuelven a la pantalla de acceso.
- `GameManager` orquesta API/WS y la navegación por eventos; `ScreenManager` gestiona el `UIDocument`
  único, el chip de conexión y los avisos. El cliente envía `CLOSE_ROUND` (solo host) y respeta el
  timeout del servidor; el cierre de la ronda no depende de un temporizador local.
- `ROUND_STARTED`, `VOTE_PROGRESS`, `ROUND_RESULTS` y el snapshot `joined` llevan `deadline_*`,
  `durada_*_ms` y `ara_servidor_ms`. `GameState` guarda el instante local monótono de recepción y
  los controladores actualizan las barras con `schedule.Execute(...).Every(250)`; Vue usa
  `TimerBar.vue` con el mismo cálculo. Son indicadores: ningún cliente cierra una ronda por tiempo.
- Las bajas usan `DELETE /api/participants/:id` con la cabecera `x-rejoin-token`.

### 8.3 Configuración y ejecución

`NetworkConfig.asset` centraliza las direcciones: en `Local`, `http://localhost:5173/api` y
`ws://localhost:5173/ws`; en `Remot`, `https://grup2howmuch.dam.inspedralbes.cat/api` y
`wss://.../ws`. La escena `Assets/Scenes/SampleScene.unity` ya trae el GameObject `GameApp` con
`UIDocument`, `WebSocketClient`, `GameManager` y todos los assets enlazados.

Endpoints usados: `GET /api/health`, `GET /api/categoria`, `POST /api/rooms`,
`DELETE /api/participants/:id`. Mensajes WS: los mismos que el frontend (sección 10).

> El cliente está implementado pero **pendiente de validar en Play** con Unity Hub
> `6000.3.28f1`, incluida la composición portrait (dos proporciones de pantalla), la
> `safeArea` real, el teclado virtual y el scroll. Los DTO usan `long` para los campos
> `BIGINT`, pero `SliderInt` solo admite `int`, así que `QuestionController` recorta el
> rango para la interfaz.

### 8.4 Panel administrativo: `Unity/node_docker/unity`

La app admin integrada con el gestor tiene su propia escena preparada,
`Assets/Scenes/AdminPanel.unity` (copia de `SampleScene` con GUID propio y primera en Build
Settings). Ya trae el `UIDocument` + `MenuController` y el cliente HTTP `WebSocketClient`
(nombre histórico, semántica REST) cableados, `PanelSettings` vertical `1080×1920` y el
proyecto en Portrait sin autorrotación. No se añade `EventSystem`: con UI Toolkit puro en
Unity `6000.6.0f1` el editor crea el event system por defecto.

Para arrancarla: abrir `Unity/node_docker/unity` con **Unity `6000.6.0f1`**, abrir
`AdminPanel.unity`, poner la vista Game en 9:16 y pulsar Play. La URL sale de
`Assets/Resources/ServiceManagerConfig.asset` (Local `http://localhost:4000`, Remot
`https://grup2howmuch.dam.inspedralbes.cat/manager`); la contraseña se teclea en tiempo de ejecución y
nunca se guarda en el asset. La guía completa, mensajes esperados y resolución de problemas
están en [`INICIO_UNITY.md`](../Unity/node_docker/INICIO_UNITY.md). Pendiente de validar en
Play: compilación, input táctil y composición real en dos proporciones de pantalla.

---

## 9. Infraestructura, proxy y despliegue

### 9.1 Servicios de `docker-compose.yml`

| Servicio | Imagen / build | Red y puertos |
|---|---|---|
| `xampp` | `tomsik68/xampp:8` | `backend_network`; publica `127.0.0.1:3306` (MySQL) y `127.0.0.1:8081` (panel); volumen `xampp_mysql` |
| `service-manager` | `./service-manager` (`dockerfile`, en minúsculas) | `127.0.0.1:4000`; healthcheck propio cada 10 s; **único** con `/var/run/docker.sock` montado; variables `MANAGER_PASSWORD` / `MANAGED_SERVICES_JSON` |
| `game-service` | `./game-service` (`Dockerfile`) | Solo `expose: 3000`; `env_file: .env`; `SERVICE_MANAGER_PASSWORD` para el heartbeat; depende de xampp y de manager *healthy* |
| `frontend` | `./frontend` (`Dockerfile`) | Publica `8080:80`; sirve SPA + Nginx proxy |
| `reverse-proxy` | `caddy:2-alpine` | Publica `80:80` y `443:443`; monta `Caddyfile`; volúmenes `caddy_data` / `caddy_config` |

`Caddyfile` hace `reverse_proxy frontend:80` para `grup2howmuch.dam.inspedralbes.cat` con
compresión `zstd gzip`.

### 9.2 Enrutado (Nginx dentro de `frontend`)

| Ruta pública | Destino interno |
|---|---|
| `/` | Build estático de Vue (`try_files` → `index.html`) |
| `/api/...` | `http://game-service:3000/api/...` |
| `/ws` | `http://game-service:3000/ws` con `Upgrade`/`Connection` |
| `/manager/...` | `http://service-manager:4000/...` |

### 9.3 Modo desarrollo

`docker-compose.dev.yml` se superpone al archivo base: usa `Dockerfile.dev`, `command: npm run dev`,
hace bind-mount de `src`/`frontend` y publica el frontend en `5173`.

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
```

Los Dockerfiles usan `npm install` (no `npm ci`) para que funcionen clones sin lockfiles; hay que
**reconstruir las imágenes** después de cambiar un `package.json`.

### 9.4 CI y deploy

Hay **dos** workflows:

- `.github/workflows/ci.yml` (`name: CI`): se dispara con `push` y `pull_request` a `main`/`develop`.
  El job `build` pasa `node --check` a todos los `.js` de `game-service/src`, `game-service/tests`,
  `service-manager/src` y `service-manager/tests`, ejecuta `npm --prefix service-manager test`
  (Docker falso, sin Docker real) y `npm run build` en `frontend`. El job `integration` arranca MySQL 8
  efímero con `database/init.sql`, `service-manager` y `game-service`, y ejecuta `npm test` (43
  pruebas de integración). No contiene pasos de deploy ni secretos de producción.
- `.github/workflows/deploy.yml`: **ya no escucha `push` directo**. Usa `workflow_run` del workflow
  `CI` y solo continúa si `conclusion == success`, `event == push` y `head_branch == main`. Declara
  `environment: production` (URL: `secrets.PRODUCTION_URL` o, si falta,
  `https://grup2howmuch.dam.inspedralbes.cat`), `concurrency: production-deploy` sin cancelación en
  curso y `timeout-minutes: 20`. **La aprobación manual no la impone el YAML**: hay que configurar
  *Required reviewers* en GitHub → Settings → Environments → production.

La orden remota es:

```bash
cd "$DEPLOY_PATH" && git sparse-checkout set --no-cone '/*' '!/Unity/' \
  && git fetch origin main && git checkout "$HEAD_SHA" \
  && sh scripts/db-compat.sh \
  && docker-compose up -d --build && sh scripts/health-check.sh
```

`scripts/db-compat.sh` aplica, en orden y con fail-fast, siete migraciones idempotentes: las tres
del 17/11 (token, `BIGINT` de `PREGUNTA` e imágenes), las dos del 22/11 (`UNIQUE` de pregunta por
categoría y `BIGINT` de `RESPUESTA`) y las dos de IDEA PARTY del 25/11 (Fase 2 y Fase 3, D-20). A
continuación ejecuta `scripts/db-compat-check.sql`, de solo lectura, que aborta el despliegue
si la forma del esquema `IDEA_*` no coincide con `init.sql`. Las dos migraciones históricas del
15/11 siguen sin aplicarse.
`scripts/health-check.sh` verifica con reintentos `/api/health` (`adminConfigured`), `/api/health/db`
(`SELECT 1`), `/health`, `/manager/health` y el handshake `/ws` (HTTP 101) con un `Origin` permitido;
si falla, el deploy falla visiblemente. No comprueba las rutas de control del gestor porque exigen
`x-manager-password` y el script no maneja secretos. El recuento actual es 43 pruebas de integración
en `microservices.test.js`; el CI las ejecuta con MySQL 8 efímero. Las pasadas registradas son
**38/38 OK** del conjunto anterior (18/11 y 22/11) y **43/43 OK** de la suite ampliada (23/11).
Los commits del editor del 25/11 no añadieron casos de prueba ni tienen una pasada completa
registrada aquí. No se ha validado el despliegue en producción.

### 9.5 Entornos y direcciones

| Entorno | API | WebSocket |
|---|---|---|
| Frontend con Vite en host | proxy `localhost:5173/api` | `ws://localhost:5173/ws` |
| Compose dev | `http://localhost:5173/api` | `ws://localhost:5173/ws` |
| Compose producción local | `http://localhost:8080/api` | `ws://localhost:8080/ws` |
| `game-service` directo | `http://localhost:3000/api` | `ws://localhost:3000/ws` |
| Servidor desplegado | URL de `secrets.PRODUCTION_URL` (fallback: `https://grup2howmuch.dam.inspedralbes.cat`) + `/api` | `wss://<mismo host>/ws` |
| Electron (mismo origen) | `APP_URL + /api`, donde `APP_URL = HOW_MUCH_URL` o `http://localhost:5173` | El `ws://` o `wss://` correspondiente a `APP_URL` + `/ws` |

---

## 10. Protocolo y flujo de una partida

Máquina de estados: partida `esperant → en curs → acabada`; ronda `en espera → oberta → tancada`.

```text
1. Host: POST /api/rooms {nom, id_categoria, num_rondas}
   ← {codi_partida, id_participant, token, partida}
   BD: PARTIDA + RONDA(s) + PARTICIPANTS(host). Memoria: rooms.set(codi, sala).

2. Todos: WS /ws → JOIN_ROOM {codi_partida, nom} (+ id_participant y token al reconectar)
   ← joined {id_participant, token, role, snapshot...} + ROOM_STATE
   BD: nuevos PARTICIPANTS. El socket queda asociado a ws.jugador y ws.sala.
   El alta REST alternativa no devuelve token; PATCH/DELETE exigen x-rejoin-token.

3. Host (opcional, solo en `esperant`): PUT /api/rooms/:codi con `x-rejoin-token`
   {nom_partida, id_categoria, num_rondas, mode, num_participants, temps_*_segons, preguntes_ids?}
   ← configuración + `partida.rondes`, y `ROOM_STATE` ampliado a todos.
   BD: UPDATE PARTIDA + DELETE/INSERT RONDA en una transacción con `FOR UPDATE`; se sustituye
   `sala.preguntes` con las rondas regeneradas.

4. Jugadores: ready {ready:true}  →  ROOM_STATE con `answered`/lista de listos.

5. Host: START_ROUND
   BD: ronda pasa a `oberta`. Si no hay `imagen_url`, se intenta resolver con Unsplash
   (best-effort, máximo 4 s); el deadline se fija **después** de esa espera.
   ← ROUND_STARTED {pregunta (con imagen_url/imagen_alt), minimo, maximo, unitat, ronda,
                     deadline_vot, durada_vot_ms, ara_servidor_ms}

6. Jugadores: SUBMIT_ANSWER {valor_estimat}  (o host: CLOSE_ROUND)
   → ANSWER_RECEIVED + VOTE_PROGRESS {answered, total, deadline_vot, durada_vot_ms, ara_servidor_ms}
   BD: RESPUESTA + posición/puntos (transacción con RONDA → PARTIDA → RESPUESTA).

7. Servidor: cierra la ronda por answered === connected, por CLOSE_ROUND o por timeout
   (VOTE_TIMEOUT_MS, CONTRARELLOTGE_TIMEOUT_MS o `sala.tempsVotMs`; guard local `tancantRonda`).
   RondaService.tancar() valida oberta → tancada, recalcula puntos y devuelve las filas
   ← ROUND_RESULTS {resposta_correcta, results[], deadline_resultats, durada_resultats_ms, ara_servidor_ms}
   Tras 8 s o `sala.tempsResultatsMs` (si la sala no está vacía) abre la ronda siguiente. El timeout se detiene con la sala
   vacía y se reanuda al reconectar; vive en memoria.

8. Última ronda → GAME_FINISH {classificacioFinal}.
   El host puede enviar NEW_GAME y toda la sala salta a la sala nueva.

F5 / pérdida de red: JOIN_ROOM {codi_partida, id_participant, token}
   → joined con snapshot; si era el host, se cancela el temporizador de traspàs.
```

La tabla completa de campos de cada mensaje está en
[`03-arquitectura-i-protocol.md`](03-arquitectura-i-protocol.md).

---

## 11. Comandos rápidos

```bash
# Cliente web
cd frontend && npm install && npm run dev      # http://localhost:5173
npm run build                                  # → frontend/dist

# Servicio de juego (sin dotenv: exportar variables)
cd game-service && npm install
DB_HOST=127.0.0.1 DB_PORT=3306 DB_NAME=HowMuch \
DB_USER=node_user DB_PASSWORD=node_pass PORT=3000 npm start
npm test                                       # 43 pruebas de integración (requiere stack + MySQL)

# Gestor de microservicios
cd service-manager && npm install && npm start # http://localhost:4000
npm --prefix service-manager test              # pruebas con Docker falso (sin Docker real)

# Stack completo
docker compose up -d --build                                                   # prod :8080
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build   # dev  :5173
docker compose ps
docker compose down                            # NUNCA con -v si quieres conservar los datos

# Inicialización (solo volumen nuevo) y 5 migraciones vigentes (ya las aplica db-compat.sh)
docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/init.sql
docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/2026-11-17_rejoin_token.sql
docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/2026-11-17_bigint_preguntas.sql
```

Si el stack no publica el 8080, las pruebas pueden apuntar al proxy de Vite. Con el gestor abierto
de CI/desarrollo:

```bash
API_BASE_TEST=http://localhost:5173 WS_URL_TEST=ws://localhost:5173/ws \
MANAGER_VIA_NGINX=http://localhost:5173/manager npm test
```

Si el gestor exige `x-manager-password`, hay que indicar dónde está y enviar su valor real (el mismo
`MANAGER_PASSWORD` del proceso del gestor):

```bash
MANAGER_TEST_URL=http://127.0.0.1:4000 MANAGER_TEST_PASSWORD=<valor_de_MANAGER_PASSWORD> \
API_BASE_TEST=http://localhost:5173 WS_URL_TEST=ws://localhost:5173/ws \
MANAGER_VIA_NGINX=http://localhost:5173/manager npm test
```

---

## 12. Lo que todavía no existe

No dar por hechas estas filas. Detalle y plan en
[`00-auditoria-i-pla.md`](00-auditoria-i-pla.md).

| Requisito | Estado real | Impacto |
|---|---|---|
| CI con pruebas y gate de deploy (B05) | ✅ | `ci.yml` ejecutará las 43 pruebas de integración, las 16 de datos y las del gestor con Docker falso; `deploy.yml` exige CI exitoso en `main` y `health-check.sh` posterior. Aprobación manual vía *Required reviewers* (configuración de GitHub, no del YAML) |
| `FOR UPDATE` al responder y orden de bloqueo (B01) | ✅ | `RONDA → PARTIDA → RESPUESTA`; `tancar()` valida la transición y devuelve las filas puntuadas |
| REST/WS seguros (B02) | ✅ | Alta REST con `esperant` y sin token, `x-rejoin-token` en PATCH/DELETE, errores 500 opacos, `/ws` con verificación de `Origin` |
| `CLOSE_ROUND` y timeout de voto (B04) | ✅ | Tres vías de cierre con guard `tancantRonda`; `VOTE_TIMEOUT_MS` (60 s por defecto), `CONTRARELLOTGE_TIMEOUT_MS` (8 s), tiempos por sala del editor (5–300 s / 3–60 s), temporizador en memoria y compensación si falla la BD |
| Editor de partida en el lobby (25/11) | 🟡 | `EditGameDialog.vue` + `PUT /api/rooms/:id` con `x-rejoin-token`, regeneración transaccional de rondas y campos WS aditivos; sin pruebas nuevas y con los dos riesgos de autorización/consistencia descritos en la auditoría §3.2.13 |
| Electron (`electron/`) | 🟡 | Cliente con Forge que abre la SPA por HTTP (`HOW_MUCH_URL`); release por tag `v*` en GitHub Actions, pendiente firma/notarización y validación final de instaladores |
| Sequelize (RAD-2) | 🟡 | Modelos `Categoria`/`Pregunta` sin `sync()`, CRUD, DTOs zod, asociación 1-N y borrado transaccional con `FOR UPDATE`. 12 unitarias OK (12/12); 4 REST en CI y local (16/16) |
| Importación/exportación JSON y CSV (RAD-5) | 🟡 | `validarPregunta()`, `fs.promises`, `csv-parse`/`csv-stringify`, una transacción por importación, duplicados y errores por fila. Endpoint de partida CSV/JSON y del banco |
| Gestor M9 completo | 🟡 | Registro + health y plano de control REST: `x-manager-password`, allowlist, `start`/`stop`/`restart`/`status`/`logs`/`alerts` y socket Docker solo en el gestor; validación en producción pendiente |
| Clasificación SQL (RAD-3) | 🟡 | `GET /api/partidas/:id/classificacio` con `JOIN`/`SUM`/`GROUP BY`; el WS sigue usando la clasificación en memoria para la partida en directo |
| Restricciones `CHECK` (RAD-1) | ❌ | Faltan validaciones a nivel de esquema |
| Distancia, gráfico y podio en resultados | ✅ | `ROUND_RESULTS` envía `distancia`; `ResultsView.vue` pinta barras, `puntsRonda`, podio y `FinalPointsChart` |
| Imágenes por pregunta (Unsplash) | 🟡 | Columnas `imagen_*`, `UnsplashService` best-effort y foto en `QuestionView`; sin `UNSPLASH_ACCESS_KEY` la ronda sigue sin foto. `/api/images/search` queda público |
| `BIGINT` / `SliderInt` en Unity | 🟡 | DTO con `long`, slider limitado a `int`; el controlador recorta el rango |
| Validación de Unity en Play | 🟡 | Código, escena y snapshot implementados; requiere Unity Hub `6000.3.28f1` |

✅ significa «implementado en el código», no «verificado en este entorno». Las 12 pruebas
unitarias de `game-service/tests/dades.test.js` se ejecutaron en local (**12/12 OK**); la suite de
integración tiene **43 `await test(`**. Las pasadas completas registradas son **38/38 OK** el 22/11
con la tanda fase 1+2 y **43/43 OK** el 23/11 con el tercer modo (antes, 37/38 en una pasada por el
health-check del manager en Docker contra el host); la combinación de 43 + 10 tras esta fusión no se
ha reejecutado aquí.
Las 4 REST de RAD-2/3/5 (`DADES_INTEGRATION=1`) dieron **16/16** en total (12
unitarias + 4 REST) tras aplicar las cinco migraciones al volumen local. El token de administración
(`x-admin-token`) protege todas las escrituras y los GET públicos no filtran `resposta_correcta`.
Orden pendiente: **icono y paquete de Electron + validación del gestor M9 en producción → CHECK y validación en Play de los clientes Unity**.

---

## 13. Convenciones y seguridad

- **CommonJS** en `game-service` y `service-manager`; **ESM** en `frontend`. No añadir
  `"type": "module"` a los servicios.
- Los identificadores SQL y los enum strings son contrato: no «arreglar» su catalán.
- Los servicios lanzan `AppError(status, message)`; `utils/http-error.js` traduce códigos de MySQL a
  HTTP. Los controladores son clases estáticas.
- **Nunca registrar mensajes WebSocket completos.** `JOIN_ROOM` lleva `id_participant` y el token
  privado; solo se registran `type`, `codi_partida` e `id_participant`.
- `.env` nunca se versiona; `.env_example` coincide con `init.sql`, incluye `UNSPLASH_ACCESS_KEY` y
  deja `MANAGER_PASSWORD` **comentado y sin valor** (obligatorio en producción). Ninguna clave se
  escribe en YAML ni en logs. `UnsplashService` usa su clave con `fetch` y timeout de 4 s; sin clave
  o sin red la imagen se omite y la ronda continúa. Nunca loguear la clave ni los headers.
- El plano de control del gestor exige `x-manager-password` y una allowlist (`MANAGED_SERVICES_JSON`).
  `/health` y `/manager/health` son públicos; `scripts/health-check.sh` no envía credenciales.
- `/var/run/docker.sock` se monta solo en `service-manager`, sin `privileged` ni puertos nuevos:
  equivale a root del host. Nunca montarlo en `game-service`, el frontend ni la demo, ni usar el
  servidor WS de `Unity/node_docker/` contra el Docker de producción.
- Migraciones idempotentes; `db-compat.sh` aplica en deploy las siete vigentes (token y `BIGINT`
  del 17/11, imágenes del 19/11, `UNIQUE` de pregunta y `BIGINT` de respuesta del 22/11, y Fase 2 y
  Fase 3 de IDEA PARTY) y valida la forma con `db-compat-check.sql`. No aplicar la migración de
  *rollback* del 15/11.
- Un `POST /api/rooms` solo devuelve el token una vez; ni las consultas de participantes ni
  `POST /api/participants` lo exponen. `PATCH`/`DELETE` requieren `x-rejoin-token`.
- Verificar siempre en servidor el estado de la partida, el rol del host y el permiso del token: la
  UI no es una garantía. Los errores 500 no filtran mensajes internos.
- No usar `docker compose down -v` salvo que se quiera borrar el volumen `xampp_mysql`.
- Verificación disponible aquí: `npm run build` (frontend, ejecutado en el contenedor),
  `node --check <archivo>` o `node -e "require('./src/routes.js')"` (servicios), `npm test`
  (43 pruebas con el stack en marcha; **43/43 OK** el 23/11 con el tercer modo, además del
  **38/38 OK** del conjunto anterior los días 18 y 22/11; sin pasada registrada tras los commits
  del editor del 25/11), `npm --prefix service-manager test`
  (10 pruebas con Docker falso, **10/10** el 24/11), `npm run test:dades` (12 unitarias, **12/12**)
  y con `DADES_INTEGRATION=1` (**16/16**, 4 REST). El CI ejecuta todas con MySQL 8 efímero. Unity
  requiere validación en Play; Electron se ha arrancado contra el stack local, pero su paquete e
  icono no se han validado aquí.

---

## 14. Referencias

| Documento | Contenido |
|---|---|
| [`README.md`](../README.md) | Instrucciones de ejecución y estado general |
| [`00-auditoria-i-pla.md`](00-auditoria-i-pla.md) | Cumplimiento, bugs y prioridades (state of truth) |
| [`01-visio-i-abast.md`](01-visio-i-abast.md) | MVP y decisiones de mecánica |
| [`02-ux-ui.md`](02-ux-ui.md) | Flujo de usuario y diseño de pantallas |
| [`03-arquitectura-i-protocol.md`](03-arquitectura-i-protocol.md) | Arquitectura y tablas del protocolo WS |
| [`04-acces-a-dades.md`](04-acces-a-dades.md) | Modelo ER y capa de datos |
| [`05-product-backlog.md`](05-product-backlog.md) | Historias de usuario |
| [`06-desplegament-i-operacions.md`](06-desplegament-i-operacions.md) | Deploy, migraciones y rollback |
| [`../EXPLICACION_PROYECTO.md`](../EXPLICACION_PROYECTO.md) | Explicación centrada en el cliente Unity |
| [`../Unity/My project/Assets/UI/README.md`](../Unity/My%20project/Assets/UI/README.md) | UXML, endpoints y configuración de Unity |

---

## 15. IDEA PARTY (Fases 0–6 en código, Fase 7 pendiente)

A 26 de noviembre IDEA PARTY tiene servicio propio, cliente Vue, esquema `IDEA_*` e infraestructura
de Fase 6 en el repositorio. Sigue **sin desplegar en producción**, sin secretos de catálogo
configurados en el servidor y sin partida completa verificada en dos pantallas. Esta sección es una
guía de lectura del código y del estado real; Unity y Electron no han cambiado.

**Fuente de verdad:** [`IDEA_PARTY.md`](IDEA_PARTY.md) (visión, arquitectura, reglas, API, datos,
plan y decisiones D-01…D-15) y [`IDEA_PARTY_PROGRESS.md`](IDEA_PARTY_PROGRESS.md) (estado, tareas y
`CONTINUAR DESDE AQUÍ`).

### 15.1 Frontera con el código existente

- La derivación se hace **desde Home**: `HomeView.vue` crea o une la sala del servicio nuevo y el
  guard de `router/index.js` elige el store por el prefijo `/idea-party/`. La sesión, el store, el
  token y el socket son propios (`howmuch:idea-party-session`). `game-service/src/utils/modes.js`
  sigue cerrado en `clasic|impostor|contrarellotge`; no se añade `idea`.
- `idea-party-service` es CommonJS, con `package.json`, `Dockerfile`, `Dockerfile.dev`, `src/` y
  `tests/` propios. Sigue el patrón `routes → controllers → services → repositories → pool/mysql2`,
  DTO zod, `AppError`, errores 500 opacos, un único pool con `supportBigNumbers`/`bigNumberStrings`,
  SQL parametrizado y transacciones con `commit`/`rollback`/`release` en `finally`. Fase 6 lo define
  también en `docker-compose.yml` (override de dev incluido) y lo registra en el gestor.
- No importa ni llama a `game-service`, no usa su `Map rooms`, sus DTO ni `utils/puntuacio.js`, y no
  escribe en `PARTIDA`, `RONDA`, `RESPUESTA` ni `PARTICIPANTS`. Debe funcionar con `game-service`
  parado (Fase 7). Comparte solo infraestructura: red, MariaDB con tablas propias, catálogo en
  lectura, Nginx/Vite, gestor y convenciones de CI.
- El adaptador de catálogo hace `SELECT` de columnas concretas sobre `PREGUNTA`/`CATEGORIA` y no expone
  `resposta_correcta`. D-13 se cerró con un usuario dedicado (`CATALOG_DB_*`), pero por decisión
  explícita del operador de 26/11 Compose usa `DB_USER`/`DB_PASSWORD` de `game-service`; el adaptador
  sigue siendo de solo lectura. Los valores `BIGINT` viajan como cadenas decimales y se comparan con
  `BigInt`. Sin credenciales de catálogo, `START_GAME` falla cerrado con `CATALOG_UNAVAILABLE`.

### 15.2 Contratos implementados y superficie de infraestructura

| Superficie | Valor | Estado |
|---|---|---|
| REST | `/idea-party/api/health`, `/health/db`, `/rooms`, `/catalog/...` | ✅ implementado; catálogo dependiente de secretos |
| WebSocket | `/idea-party/ws`, cliente plano y servidor `{ type, payload }` | ✅ implementado y expuesto en Fase 6 |
| Eventos propios | `GAME_STARTED`, `QUESTION_STARTED`, `QUESTION_RESULTS`, `DICE_ROLLED`, `PLAYER_MOVED`, `EFFECT_APPLIED`, `TURN_STARTED`, `GAME_FINISH` | ✅ implementados; `GAME_RESET` no existe (IP-14 pendiente) |
| Datos | `IDEA_PARTIDA`, `IDEA_JUGADOR`, `IDEA_TABLERO`, `IDEA_CASILLA`, `IDEA_TURNO`, `IDEA_PREGUNTA`, `IDEA_RESPUESTA` | ✅ en `init.sql` y migraciones locales; ❌ sin `IDEA_EFECTO` |
| Infraestructura | servicio `:3100`, proxy en Nginx/Vite, allowlist `idea-party`, build secuencial en deploy | ✅ en el repo; pendiente de desplegar y verificar en producción |

El dau, el movimiento, los efectos y la victoria los decide el servidor; el cliente solo recibe y
anima el resultado. El token de reconexión es propio del nuevo servicio y nunca se registra en logs.

### 15.3 Convenciones conservadas y deuda

CommonJS en servicios Node, ESM en Vue; identificadores SQL y enums en catalán; nunca `sync()` de
Sequelize para alterar el esquema; migraciones IDEA idempotentes, **incluidas en `db-compat.sh`
desde D-20** con verificación de forma (la migración de datos del 24/11 sigue siendo manual); `SliderInt` de Unity limitado a `int` frente a DTO `long`; y paridad de
nombres de evento entre Vue y Unity si se decide ampliar esos clientes (D-15). Cualquier cambio de
contrato debe documentarse primero en `IDEA_PARTY.md` y `03-arquitectura-i-protocol.md`.

Las comprobaciones reales de Fase 6 son locales: sintaxis de Compose, `node --check`, `sh -n`,
`nginx -t`, tests del servicio, build del frontend y smoke HTTP/WS con Compose. No se han ejecutado
el CI remoto, el deploy, la migración de volúmenes desplegados ni la validación en dos pantallas.
