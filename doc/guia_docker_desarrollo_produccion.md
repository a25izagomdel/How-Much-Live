# Docker del proyecto TR1-DAM-EQUIP2

## 1. ¿Qué contiene la infraestructura?

El proyecto utiliza Docker Compose para ejecutar cuatro servicios:

-   **XAMPP / MySQL (`xampp`)**: almacena los datos de la aplicación.
-   **Servicio de juego (`game-service`)**: servidor Node.js + Express y
    WebSocket con la lógica de partidas.
-   **Gestor de microservicios (`service-manager`)**: registro de
    servicios y comprobación de salud.
-   **Frontend (`frontend`)**: aplicación Vue compilada y servida por
    Nginx en producción; Vite en desarrollo.

Los contenedores se comunican mediante la red privada `backend_network`.
`game-service` accede a MySQL usando `DB_HOST=xampp_container`, y
Nginx/Vite envían las peticiones `/api` y `/ws` a `game-service`. La ruta
`/manager` se reenvía a `service-manager`.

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
  Web (Nginx o Vite)                  `http://localhost` en producción /
                                      `http://localhost:5173` en
                                      desarrollo

  Apache de XAMPP                     `http://localhost:8081`

  MySQL                               `localhost:3306`

  Servicio de juego                   Puerto `3000` interno de Docker; no
                                      se publica directamente

  Gestor de microservicios            `http://127.0.0.1:4000`
  -----------------------------------------------------------------------

Los puertos `3306` y `8081` de XAMPP están vinculados a `127.0.0.1`, por
lo que solo son accesibles desde el propio equipo. El puerto 80 del
frontend se publica en todas las interfaces de red del host.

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

`init.sql` solo se aplica en volúmenes nuevos. Si el volumen ya existía y se
migró el 13/11 con el token de reconexión y la FK `ON DELETE CASCADE`, y
ahora despliegas el código revertido, aplica una sola vez el rollback:

``` bash
docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root \
  < database/migrations/2026-11-15_rollback_rejoin_token.sql
```

Las migraciones **no** se aplican automáticamente en el despliegue: se lanzan
a mano y deben ser idempotentes.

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

La configuración descrita sirve HTTP; no incluye HTTPS. Antes de exponer
la aplicación públicamente, configurar un dominio, TLS (por ejemplo,
mediante Caddy o Nginx con certificados), firewall y secretos seguros.

No exponer MySQL ni el panel de XAMPP públicamente. Para un despliegue
de producción crítico, valorar sustituir XAMPP por una imagen oficial de
MySQL o MariaDB y mantener únicamente los servicios necesarios.
