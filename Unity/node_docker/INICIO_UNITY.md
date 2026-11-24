# Puesta en marcha del panel Unity (`Unity/node_docker/unity`)

Esta guía arranca la **app administrativa integrada** con el `service-manager/` del proyecto.
El servidor WS antiguo de este repo (`servidor.js`) y los contenedores de demo `api`/`worker`
**no se usan**: son referencia histórica. El panel habla REST con `/manager`.

## 1. Requisitos

- Unity **6000.6.0f1** (el que declara `unity/ProjectSettings/ProjectVersion.txt`). No uses otra
  versión instalada para evitar una actualización de proyecto no deseada.
- Node.js para arrancar el gestor real (no hace falta Docker para ver la interfaz).
- Opcional: Docker con el socket montado **solo** en `service-manager` si quieres ejecutar
  `start`/`stop`/`restart`/`logs` de verdad. La imagen incluye el CLI `docker` (paquete Alpine
  `docker-cli`). Si tu Docker es **rootless**, añade a `.env` la ruta real, por ejemplo
  `DOCKER_HOST_SOCKET=/run/user/1000/docker.sock`, y recrea el contenedor; si no, el montaje queda
  vacío y los botones responden "Docker no disponible".

## 2. Arranca el gestor (para ver datos)

Desde la raíz del repositorio:

```bash
cd service-manager
npm install
npm start          # escucha en http://127.0.0.1:4000
```

- `GET /health` y `GET /services` son públicos. Sin servicios registrados verás
  “Cap servei registrat al gestor.”
- Si arrancas el gestor con `NODE_ENV=production`, **define `MANAGER_PASSWORD`**; si no, las
  escrituras y el control responden 503 (fail-closed) y `game-service` no puede registrar su
  heartbeat. Escribe esa misma contraseña en el campo de la app Unity.
- Si no defines contraseña fuera de producción, la UI funciona igual; el campo puede quedar vacío.
- Para que el stack completo aparezca en la lista, arranca también `game-service` con
  `SERVICE_MANAGER_URL=http://127.0.0.1:4000` (y `SERVICE_MANAGER_PASSWORD` si usas password).

No hace falta arrancar `Unity/node_docker/servidor.js` ni `docker compose up` dentro de
`Unity/node_docker`.

## 3. Abre Unity

1. Unity Hub → **Add/Open** → carpeta `Unity/node_docker/unity` → editor **6000.6.0f1**.
2. Espera a que terminen la importación y la compilación (`Assembly-CSharp`).
3. Abre la escena **`Assets/Scenes/AdminPanel.unity`**. Está preparada y ya trae:
   - GameObject `menu`: `UIDocument` + `MenuController` con el UXML `Assets/UI/menu.uxml`.
   - GameObject `ws`: componente `WebSocketClient` (nombre histórico; hoy es cliente HTTP).
   - `PanelSettings` en vertical `1080×1920`, `Scale with Screen Size`.
   - Proyecto configurado en Portrait `1080×1920` sin autorrotación y `activeInputHandler: 1`.
4. En la pestaña **Game**, elige un aspecto 9:16 (p. ej. 1080×1920).
5. Pulsa **Play** (Ctrl+P). **No añadas EventSystem**: con UI Toolkit puro en esta versión Unity
   crea el event system por defecto; añadir uno de uGUI cambiaría la ruta de input.

`AdminPanel.unity` es la primera escena de Build Settings; `SampleScene.unity` se conserva
detrás, por si quieres comparar. Los scripts C# sí se han adaptado: `MenuController.cs`
refresca los estados automáticamente cada 5 s (y 1 s después de cada orden) y
`WebSocketClient.cs` es el cliente HTTP que envía `x-manager-password`.

## 4. Configuración de URL

`Assets/Resources/ServiceManagerConfig.asset`:

- **Local** (valor por defecto): `http://127.0.0.1:4000`.
- **Remot**: `https://grup2howmuch.dam.inspedralbes.cat/manager` (a través de Caddy + Nginx).

Cámbialo seleccionando el asset en el Project window y modificando `Entorn`. **No escribas la
contraseña en el asset**: se teclea en tiempo de ejecución y solo vive en memoria.
Para probar en local deja `Local`.

## 5. Qué deberías ver

Al arrancar: fondo gris azulado, título **“Gestor de serveis”**, campo **“Contrasenya del
gestor”**, botón **“Connectar / Actualitzar”**, estado **“Carregant serveis…”**, y dos paneles:
**“Serveis registrats”** y **“Logs i estat”**.

Tras cargar:

- Con gestor y servicios registrados: una fila por servicio con nombre, estado traducido
  (`En línia`, `En marxa`, `Aturat`, …) y botones `Iniciar / Parar / Reiniciar / Estat / Logs /
  Alertes`. Los nombres salen de `GET /services`, no están escritos a mano.
- Sin gestor: el estado se pone rojo con
  “No s'han pogut connectar amb el gestor de serveis. Comprova l'entorn i la URL base.”
  y aparece una línea con hora en “Logs i estat”. Es un error controlado: no debería haber
  excepción roja en Console.
- Gestor arrancado pero registro vacío: “Cap servei registrat al gestor.”

Las acciones de control envían la cabecera `x-manager-password`. Si la password es incorrecta
verás el mensaje del servidor en el panel, sin credenciales en los logs.

El indicador tiene dos fuentes: al cargar se muestra el `status` del registro (`GET /services`,
health del gestor cada 15 s → `En línia` / `Fora de línia`); el botón *Estat* y el refresco
automático usan `GET /services/:name/status`, que lee el estado real del contenedor con
`docker inspect` (`En marxa` / `Aturat` / …). Pueden divergir durante unos segundos.

## 6. Si algo falla

| Síntoma | Causa probable | Acción |
|---|---|---|
| `[ServiceManager] Falta la referència al UIDocument o al client HTTP a l'escena.` | Referencia rota en el GameObject `menu` | Comprueba que abriste `AdminPanel.unity` y que `menu` tiene ambos componentes |
| `[ServiceManager] No s'ha trobat Resources/ServiceManagerConfig.asset…` | Falta el asset de Resources | Debe existir `Assets/Resources/ServiceManagerConfig.asset`; usa el fallback local mientras tanto |
| `MissingReferenceException` / `The associated script can not be loaded` | Importación incompleta | Espera a que Unity termine de compilar y vuelve a abrir la escena |
| El panel carga pero los botones no responden | Input | No añadas EventSystem; comprueba que la pestaña Game tiene foco |
| Las órdenes `start`/`stop` responden 404 | Nombre fuera de la allowlist | Revisa `MANAGED_SERVICES_JSON` del gestor |
| Responden 401 o 503 | Password incorrecta o `MANAGER_PASSWORD` no configurada en producción | Revisa `.env` del servidor y vuelve a teclear la clave en la UI |
| "Docker no disponible" al pedir logs/estado | El socket montado no existe en el host (Docker rootless) | Añade `DOCKER_HOST_SOCKET=/run/user/<uid>/docker.sock` a `.env`, recrea `service-manager` y prueba `docker exec service_manager sh -lc 'ls -l /var/run/docker.sock'` |

## 7. Seguridad

El socket de Docker equivale a root del host: está montado **solo** en `service-manager`, con
password, allowlist, timeout y redacción de secretos en los logs. No pegues la contraseña en el
asset, en un `Debug.Log`, en un archivo versionado ni en `scripts/health-check.sh`.
