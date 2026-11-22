# Docker del proyecto TR1-DAM-EQUIP2

## 1. ¿Qué contiene la infraestructura?

El proyecto utiliza Docker Compose para ejecutar cinco servicios:

-   **XAMPP / MySQL (`xampp`)**: almacena los datos de la aplicación.
-   **Servicio de juego (`game-service`)**: servidor Node.js + Express y
    WebSocket (`/ws`) con la lógica de partidas.
-   **Gestor de microservicios (`service-manager`)**: registro de
    servicios y comprobación de salud.
-   **Frontend (`frontend`)**: aplicación Vue compilada y servida por
    Nginx en producción; Vite en desarrollo.
-   **Proxy inverso (`reverse-proxy`)**: Caddy 2, termina TLS y hace
    `reverse_proxy frontend:80` según `Caddyfile`.

Los contenedores se comunican mediante la red privada `backend_network`.
`game-service` accede a MySQL usando `DB_HOST=xampp_container`, y
Nginx/Vite envían las peticiones `/api` y `/ws` a `game-service`. La ruta
`/manager` se reenvía a `service-manager`. Caddy no enruta esas rutas: solo
termina TLS y envía todo el tráfico al contenedor `frontend`.

## 2. Estructura relevante

``` text
TR1-DAM-EQUIP2/
├── game-service/
│   ├── src/
│   ├── tests/
│   ├── Dockerfile
│   ├── Dockerfile.dev
│   └── package.json
├── service-manager/
│   ├── src/
│   ├── dockerfile
│   └── package.json
├── frontend/
│   ├── src/
│   ├── Dockerfile
│   ├── Dockerfile.dev
│   ├── nginx.conf
│   ├── vite.config.js
│   ├── package.json
│   └── package-lock.json
├── database/
│   ├── init.sql
│   └── migrations/
├── scripts/
│   ├── db-compat.sh
│   └── health-check.sh
├── .github/workflows/
│   ├── ci.yml
│   └── deploy.yml
├── Caddyfile
├── .env
├── .env_example
├── .dockerignore
├── docker-compose.yml
└── docker-compose.dev.yml
```

Los comandos de esta guía se ejecutan desde la carpeta raíz del
proyecto.

## 3. Puertos

  -----------------------------------------------------------------------
  Servicio                            Acceso desde el equipo
  ----------------------------------- -----------------------------------
  Web (Nginx o Vite)                  `http://localhost:8080` en producción /
                                      `http://localhost:5173` en
                                      desarrollo

  Apache de XAMPP                     `http://localhost:8081`

  MySQL                               `localhost:3306`

  Servicio de juego                   Puerto `3000` interno de Docker; no
                                      se publica directamente

  Gestor de microservicios            `http://127.0.0.1:4000`
  -----------------------------------------------------------------------

Los puertos `3306` y `8081` de XAMPP están vinculados a `127.0.0.1`, por
lo que solo son accesibles desde el propio equipo. El puerto `8080` del
frontend y los puertos `80`/`443` de Caddy se publican en todas las
interfaces del host. Caddy usa `Caddyfile` para terminar TLS y hacer
`reverse_proxy frontend:80`; Nginx, dentro de `frontend`, es quien
reenvía `/api`, `/ws` y `/manager` a los servicios internos.

## 4. Preparación inicial

1.  Instalar Docker Engine y el complemento Docker Compose.
2.  Crear el archivo `.env` en la raíz a partir de `.env_example`.
3.  Completar las credenciales y el nombre de la base de datos. No subir
    `.env` al repositorio.
4.  Comprobar que `game-service/`, `service-manager/` y `frontend/`
    tienen su `package.json`.
5.  Comprobar que existe `game-service/src/server.js` y que los scripts
    del servicio incluyen `start` y `dev`.
6.  Verificar que Vite tiene configurado el proxy `/api` hacia
    `http://game-service:3000`, `/ws` hacia `ws://game-service:3000` y
    `/manager` hacia `http://service-manager:4000`.

Ejemplo de variables de entorno:

``` env
DB_HOST=xampp_container
DB_PORT=3306
DB_NAME=HowMuch
DB_USER=node_user
DB_PASSWORD=node_pass
PORT=3000
NODE_ENV=production
# Opcionales en game-service:
# WS_ALLOWED_ORIGINS=https://origen1,https://origen2
# VOTE_TIMEOUT_MS=60000
```

El usuario de MySQL debe existir y tener permisos sobre la base de datos
indicada. La imagen XAMPP puede requerir configuración adicional para
aceptar conexiones desde otros contenedores.

## 5. Trabajar en desarrollo

El archivo `docker-compose.dev.yml` complementa el Compose principal y
sustituye los Dockerfiles de producción por los Dockerfiles de
desarrollo.

Arrancar desarrollo:

``` bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
```

-   **Frontend:** Vite en `http://localhost:5173`, con recarga
    automática.
-   **Servicio de juego:** `node --watch`, que reinicia Node cuando
    cambian los archivos de `game-service/src`.
-   **Base de datos:** se reutiliza el servicio XAMPP y el mismo volumen
    persistente.

Ver los registros:

``` bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml logs -f
```

Detener desarrollo:

``` bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml down
```

Los cambios de código en `frontend/` y `game-service/src/` se reflejan
mediante los volúmenes montados. Si cambias dependencias
(`package.json`), reconstruye el servicio correspondiente con `--build`.

## 6. Trabajar en producción

Producción utiliza únicamente `docker-compose.yml`:

``` bash
docker compose up -d --build
```

-   Vite compila Vue durante la construcción de la imagen.
-   Nginx sirve los archivos estáticos del frontend en el puerto 80.
-   Express se ejecuta en modo producción dentro de `game-service`.
-   `game-service` no publica el puerto 3000 al host; Nginx lo alcanza
    por la red Docker.
-   `service-manager` se publica solo en `127.0.0.1:4000`.

Ver estado y registros:

``` bash
docker compose ps
docker compose logs -f
docker compose logs -f game-service
```

Actualizar las imágenes después de cambios:

``` bash
docker compose up -d --build
```

Detener producción:

``` bash
docker compose down
```

## 7. Volumen de MySQL y persistencia

El Compose declara el volumen `xampp_mysql` sin `external: true`. Docker
Compose lo crea automáticamente si no existe y lo reutiliza si ya
existe.

Esto permite conservar los datos de MySQL aunque se eliminen y vuelvan a
crear los contenedores.

**No ejecutar `docker compose down -v` salvo que se quiera borrar
también el volumen y sus datos.** Para comprobar el volumen:

``` bash
docker volume ls
docker volume inspect xampp_mysql
```

El archivo `database/` no se importa automáticamente en XAMPP por el
mero hecho de existir. La creación/importación del esquema SQL debe
realizarse mediante el procedimiento de inicialización de base de datos
del proyecto:

``` bash
docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/init.sql
```

`init.sql` solo se aplica en volúmenes nuevos. Para un volumen creado antes
del 17/11 hay dos migraciones idempotentes de esa fecha:

``` bash
# Participantes.rejoin_token (la aplica sola scripts/db-compat.sh en cada deploy)
docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root \
  < database/migrations/2026-11-17_rejoin_token.sql

# PREGUNTA.resposta_correcta / minimo / maximo a BIGINT (la aplica sola scripts/db-compat.sh)
docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root \
  < database/migrations/2026-11-17_bigint_preguntas.sql
```

**No aplicar** `database/migrations/2026-11-15_rollback_rejoin_token.sql`
con el código actual: elimina `PARTICIPANTS.rejoin_token` y el código ya no
puede guardar el token de reconexión. Las migraciones **no** se aplican
automáticamente salvo `scripts/db-compat.sh`, que aplica las dos del 17/11
(token y `BIGINT`); el resto se lanzan a mano y deben ser idempotentes.
Después de `docker compose up -d --build`, ejecuta
`sh scripts/health-check.sh` (o comprueba que el workflow de deploy lo haya
hecho): verifica `/api/health`, `/health`, `/manager/health` y el handshake
`/ws` con reintentos.

## 8. Comprobaciones y solución de problemas

Validar la configuración:

``` bash
docker compose config
docker compose -f docker-compose.yml -f docker-compose.dev.yml config
```

Ver contenedores:

``` bash
docker compose ps
```

Si falla una construcción, comprobar que las rutas `context` y
`dockerfile` coinciden con la estructura del repositorio y que existen
los archivos `package.json` y `game-service/src`.

Si un puerto está ocupado, identificar qué proceso lo utiliza antes de
cambiar el mapeo. El puerto 80 necesita estar libre para la web en
producción.

`depends_on` establece el orden de arranque, pero no garantiza que MySQL
esté listo para aceptar conexiones. `game-service` debe reintentar la
conexión o utilizar un mecanismo de comprobación de disponibilidad.

## 9. Consideraciones antes de publicar en Internet

El stack ya incluye Caddy 2 (`Caddyfile`) como proxy con HTTPS/TLS para
`grup2howmuch.dam.inspedralbes.cat`: termina TLS y hace
`reverse_proxy frontend:80`. Antes de exponer la aplicación públicamente,
verificar el dominio y los certificados, el firewall y los secretos seguros.
El despliegue solo se ejecuta tras un CI exitoso en `main`, con aprobación
manual configurada como *Required reviewers* en el entorno `production` de
GitHub, y termina con `scripts/health-check.sh`.

No exponer MySQL ni el panel de XAMPP públicamente. Para un despliegue
de producción crítico, valorar sustituir XAMPP por una imagen oficial de
MySQL o MariaDB y mantener únicamente los servicios necesarios.
