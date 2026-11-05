# Docker del proyecto TR1-DAM-EQUIP2

## 1. ¿Qué contiene la infraestructura?

El proyecto utiliza Docker Compose para ejecutar tres servicios:

-   **XAMPP / MySQL (`xampp`)**: almacena los datos de la aplicación.
-   **Backend (`backend`)**: servidor Node.js + Express y WebSocket.
-   **Frontend (`frontend`)**: aplicación Vue compilada y servida por
    Nginx en producción; Vite en desarrollo.

Los contenedores se comunican mediante la red privada `backend_network`.
El backend accede a MySQL usando `DB_HOST=xampp_container`, y Nginx/Vite
envían las peticiones `/api` y `/ws` al backend.

## 2. Estructura relevante

``` text
TR1-DAM-EQUIP2/
├── backend/
│   ├── src/
│   ├── package.json
│   └── package-lock.json
├── frontend/
│   ├── src/
│   ├── nginx.conf
│   ├── vite.config.js
│   ├── package.json
│   └── package-lock.json
├── database/
├── docker/
│   ├── Back/
│   │   ├── Dockerfile
│   │   └── Dockerfile.dev
│   └── Front/
│       ├── Dockerfile
│       └── Dockerfile.dev
├── .env
├── .env.example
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

  Backend                             Puerto `3000` interno de Docker; no
                                      se publica directamente
  -----------------------------------------------------------------------

Los puertos `3306` y `8081` de XAMPP están vinculados a `127.0.0.1`, por
lo que solo son accesibles desde el propio equipo. El puerto 80 del
frontend se publica en todas las interfaces de red del host.

## 4. Preparación inicial

1.  Instalar Docker Engine y el complemento Docker Compose.
2.  Crear el archivo `.env` en la raíz a partir de `.env.example`.
3.  Completar las credenciales y el nombre de la base de datos. No subir
    `.env` al repositorio.
4.  Comprobar que `backend/` y `frontend/` tienen sus `package.json` y
    `package-lock.json`.
5.  Comprobar que existe `backend/src/server.js` y que los scripts del
    backend incluyen `start` y `dev`.
6.  Verificar que Vite tiene configurado el proxy `/api` hacia
    `http://backend:3000` y `/ws` hacia `ws://backend:3000`.

Ejemplo de variables de entorno:

``` env
DB_HOST=xampp_container
DB_PORT=3306
DB_NAME=projecte
DB_USER=projecte_user
DB_PASSWORD=CAMBIAR_POR_UNA_CLAVE_SEGURA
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
-   **Backend:** `node --watch`, que reinicia Node cuando cambian los
    archivos de `backend/src`.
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

Los cambios de código en `frontend/` y `backend/src/` se reflejan
mediante los volúmenes montados. Si cambias dependencias (`package.json`
o `package-lock.json`), reconstruye el servicio correspondiente con
`--build`.

## 6. Trabajar en producción

Producción utiliza únicamente `docker-compose.yml`:

``` bash
docker compose up -d --build
```

-   Vite compila Vue durante la construcción de la imagen.
-   Nginx sirve los archivos estáticos del frontend en el puerto 80.
-   Express se ejecuta en modo producción dentro del contenedor backend.
-   El backend no publica el puerto 3000 al host; Nginx lo alcanza por
    la red Docker.

Ver estado y registros:

``` bash
docker compose ps
docker compose logs -f
docker compose logs -f backend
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
del proyecto.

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
los archivos `package*.json` y `backend/src`.

Si un puerto está ocupado, identificar qué proceso lo utiliza antes de
cambiar el mapeo. El puerto 80 necesita estar libre para la web en
producción.

`depends_on` establece el orden de arranque, pero no garantiza que MySQL
esté listo para aceptar conexiones. El backend debe reintentar la
conexión o utilizar un mecanismo de comprobación de disponibilidad.

## 9. Consideraciones antes de publicar en Internet

La configuración descrita sirve HTTP; no incluye HTTPS. Antes de exponer
la aplicación públicamente, configurar un dominio, TLS (por ejemplo,
mediante Caddy o Nginx con certificados), firewall y secretos seguros.

No exponer MySQL ni el panel de XAMPP públicamente. Para un despliegue
de producción crítico, valorar sustituir XAMPP por una imagen oficial de
MySQL o MariaDB y mantener únicamente los servicios necesarios.
