# GRUP 2

## 1. Informació del grup

- **Nom del grup:** grup2
- **Projecte:** how much
- **Integrants:**
  - Izan Gomez
  - Erik Calvo
  - Jiashan Ye
  - David Quispe
  - Adrià Urbina

## 2. Descripció del projecte

**how much** és un joc de preguntes per a diversos jugadors, desenvolupat com a part del projecte de TR1-DAM.

Cada ronda planteja una pregunta amb resposta numèrica (per exemple, quants quilòmetres mesura l'equador). Els jugadors envien la seva estimació i el servidor puntua segons la proximitat a la resposta correcta. L'objectiu és oferir partides ràpides en temps real dins de sales, amb classificació per ronda i resultat final.

## 3. Estat actual del desenvolupament

**Estat:** En desenvolupament.

| Component | Estat |
|---|---|
| Aplicació Unity | Pendent (planificada, encara no al repositori) |
| Aplicació Electron | Pendent (planificada; el client actual és web) |
| Servidor | En desenvolupament |
| Base de dades | En desenvolupament |
| Desplegament Docker | En desenvolupament |
| Documentació tècnica | En desenvolupament |

## 4. Instruccions d'execució

### 4.1. Aplicació web (Vue 3 + Vite)

**Requisits:** Node.js `^22.18.0` o `>=24.12.0` i npm.

1. `cd frontend`
2. `npm install`
3. `npm run dev` → `http://localhost:5173`

Build de producció: `npm run build` (sortida a `frontend/dist`).

> El proxy de Vite apunta a `http://game-service:3000`, un nom que només resol dins la xarxa de Docker Compose. Per executar el frontend fora de Docker, canvia els `target` de `/api`, `/ws` i `/manager` a `http://localhost:3000`, `ws://localhost:3000` i `http://localhost:4000`.

### 4.2. Servei de joc (Node.js + Express + WebSocket)

**Requisits:** Node.js 22+ i una instància MySQL accessible.

1. `cd game-service`
2. `npm install`
3. Exporta les variables d'entorn (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `PORT`). El projecte no fa servir dotenv.
4. `npm run dev` (o `npm start`)

El servidor escolta a `PORT` (3000 per defecte), exposa `/api/...` i `/health`, i accepta WebSockets a `/ws`.

Proves d'integració (cal el stack en marxa):

```bash
cd game-service
npm test    # 23 proves de gestor + API HTTP + WebSocket
```

Per defecte apunten a `http://localhost:8080`. Es poden sobreescriure amb `API_BASE_TEST`, `MANAGER_VIA_NGINX` i `WS_URL_TEST` (per exemple, al stack de desenvolupament amb `http://localhost:5173`). Detalls a `doc/gestor_microservicios_cambios.md`.

Variables opcionals per al registre al gestor:

| Variable | Per defecte | Funció |
|---|---|---|
| `SERVICE_MANAGER_URL` | — | URL del gestor; si no s'informa, el registre es desactiva |
| `SERVICE_NAME` | `game` | Nom amb què es registra el servei |
| `SERVICE_URL` | `http://game-service:${PORT}` | URL interna que anuncia el servei |
| `SERVICE_HEALTH` | `/health` | Ruta de salut |
| `HEARTBEAT_MS` | `15000` | Interval de re-registre |

### 4.3. Gestor de microserveis

1. `cd service-manager`
2. `npm install`
3. `npm start` → `http://localhost:4000`

Variables opcionals:

| Variable | Per defecte | Funció |
|---|---|---|
| `PORT` | `4000` | Port del gestor |
| `HEALTH_INTERVAL_MS` | `15000` | Interval de comprovació de salut |
| `HEALTH_TIMEOUT_MS` | `2000` | Timeout de cada comprovació |
| `CORS_ORIGIN` | — | Activa CORS per a un origen concret |

API del gestor:

| Mètode | Ruta | Funció |
|---|---|---|
| `POST` | `/services/register` | Registra o refresca un servei (`name`, `url`, `health`) |
| `GET` | `/services` | Llista tots els serveis amb `status` i `lastSeen` |
| `GET` | `/services/:name` | Consulta un servei |
| `DELETE` | `/services/:name` | Elimina un servei |
| `GET` | `/health` | Salut del propi gestor |

El gestor és un **registre**, no un proxy: no enruta el tràfic del joc. Nginx és l'únic proxy invers.

### 4.4. Aplicació Unity (planificada)

Encara no hi ha cap carpeta `unity/` al repositori. Quan existeixi: obrir-la amb Unity Hub (`Add project from disk`), amb la versió de Unity indicada pel projecte, i executar amb `Play`.

### 4.5. Aplicació Electron (planificada)

Encara no hi ha cap carpeta `electron/`. Quan existeixi:

```bash
cd electron
npm install
npm start
```

## 5. Desplegament del servidor amb Docker Compose

**Requisits:** Docker i Docker Compose.

1. Clonar el repositori:

   ```bash
   git clone https://github.com/inspedralbes/tr1-dam-equip2.git
   cd tr1-dam-equip2
   ```

2. Configurar les variables d'entorn:

   ```bash
   cp .env_example .env
   ```

   Atenció: `.env_example` fa referència a `projecte`/`projecte_user`, mentre que `database/init.sql` crea la base de dades `HowMuch` i l'usuari `node_user`. Fes que `.env` coincideixi amb la BD que inicialitzis.

3. Inicialitzar la base de dades. La imatge XAMPP no executa automàticament `/docker-entrypoint-initdb.d`:

   ```bash
   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/init.sql
   ```

4. Iniciar els serveis:

   ```bash
   docker compose up -d --build
   docker compose ps
   ```

**Adreces en producció:** frontend i entrypoint únic a `http://localhost:8080`, gestor de microserveis a `http://127.0.0.1:4000`, MySQL a `127.0.0.1:3306`, panell XAMPP a `http://localhost:8081`. El servei de joc no publica el port 3000: només hi arriba nginx.

Nginx enruta:

| Ruta pública | Destí |
|---|---|
| `/api/...` | `http://game-service:3000/api/...` |
| `/ws` | `ws://game-service:3000/ws` |
| `/manager/...` | `http://service-manager:4000/...` |
| `/` | build estàtic del frontend |

`game-service` s'auto-registra al gestor en arrencar i reenvia el registre cada 15 s. El gestor comprova la salut de cada servei registrat i actualitza `status` (`online`/`offline`) i `lastSeen`. En aturar-se netament, `game-service` elimina la seva entrada del gestor.

**Desenvolupament amb hot reload:**

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
```

Frontend a `http://localhost:5173`.

**Aturar els serveis:**

```bash
docker compose down
```

No usis `docker compose down -v` si vols conservar el volum `xampp_mysql`.

## 6. Adreces del projecte

| Recurs | Adreça |
|---|---|
| Repositori Git | https://github.com/inspedralbes/tr1-dam-equip2 |
| Servidor desplegat | Pendent |
| Documentació tècnica | `doc/` |
| Documentació API | Pendent |

## 7. Prototips i wireframes

- **Prototip Penpot:** https://design.penpot.app/?screen=viewer&file-id=542abcb8-15f9-80f7-8008-e218ff318ec5&page-id=542abcb8-15f9-80f7-8008-e218ff318ec6&section=interactions&frame-id=3cf2c47a-ca39-80a0-8008-e21e23cfe49d&index=10
- **Exportació dels dissenys:** `doc/WireFrame.penpot`
- **Captures i esquema de BBDD:** `doc/`

## 8. Estructura del repositori

```text
tr1-dam-equip2/
├── game-service/         # API HTTP + WebSocket (Express, ws)
│   ├── Dockerfile
│   ├── Dockerfile.dev
│   └── tests/            # Proves d'integració (npm test)
├── service-manager/      # Registre de microserveis (Express)
│   └── dockerfile
├── frontend/             # Client web Vue 3 + Vite + Vuetify + Pinia
│   ├── Dockerfile
│   └── Dockerfile.dev
├── database/             # Esquema i dades de prova (MySQL)
├── doc/                  # Documentació, wireframes i esquema de BBDD
├── prueba/               # Scripts de prova antics (fora de l'aplicació)
├── docker-compose.yml
├── docker-compose.dev.yml
├── .env_example
└── README.md
```

**Components planificats (encara no presents):** `unity/` (client Unity) i `electron/` (client d'escriptori).

---

**Projecte desenvolupat per:** grup2  
**Curs acadèmic:** 2026-2027  
**Última actualització:** Novembre de 2026
