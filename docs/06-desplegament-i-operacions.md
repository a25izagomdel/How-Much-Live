# Desplegament i operacions

## 1. Com es desplega

El desplegament és automàtic: qualsevol `push` a `main` dispara
`.github/workflows/deploy.yml`, que entra per SSH al servidor i executa:

```bash
cd "$DEPLOY_PATH"
git pull --ff-only origin main
docker compose build
docker compose stop game-service        # || true al primer desplegament
docker stop node_container              # només si encara hi ha el backend vell
./scripts/db-migrate.sh
docker compose up -d --remove-orphans
./scripts/healthcheck.sh
```

Per què en aquest ordre:

| Pas | Motiu |
|---|---|
| `--ff-only` | Si el directori de producció té canvis locals o commits divergents, el deploy falla en comptes de deixar un estat híbrid |
| `build` abans de parar | El codi vell continua servint mentre es construeixen les imatges (1–3 min en una VM petita) |
| `stop game-service` | Garanteix que ningú no escriu a la BD mentre s'aplica el DDL. Al **primer** desplegament el servei encara no existeix: l'ordre porta `\|\| true` |
| `docker stop node_container` | Al primer desplegament el que hi ha és el backend vell (`container_name: node_container`); s'atura igualment perquè no escrigui durant la migració |
| `db-migrate.sh` | Aplica `database/migrations/*.sql` en ordre; totes han de ser idempotents |
| `up -d --remove-orphans` | Arrenca el stack i elimina el `node_container` del `backend` vell, que ja no és cap servei del compose |
| `healthcheck.sh` | Verifica `/health`; l'endpoint fa un `SELECT 1`, així que també detecta un `.env` o un esquema equivocats. Si no respon en 60 s, el job queda en vermell i s'imprimeixen els logs |

Caiguda visible: la migració més l'arrencada, normalment **5–15 segons**.
El `git pull` i el `build` no aturen res.

> **Primer desplegament d'aquest `main`.** El servidor encara corre el monopòlit
> (`backend` + `node_container`). El compose nou no declara aquest servei, i per això el
> workflow l'atura pel nom del contenidor i després el retira amb `--remove-orphans`.
> No cal fer res a mà.

## 2. Requisits previs del servidor

- Directori de desplegament amb el repositori en `main` i **net** (`git status` buit).
- `.env` propi (no versionat) amb `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`,
  `DB_PASSWORD`, `NODE_ENV=production`.
- Base de dades inicialitzada alguna vegada:
  `docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/init.sql`.
- Docker i Docker Compose disponibles per a l'usuari SSH.

## 3. Migracions

- Viuen a `database/migrations/` i s'ordenen pel nom: `YYYY-MM-DD_descripcio.sql`.
- **Han de ser idempotents**: consulten `information_schema` abans de fer DDL i es poden
  executar una vegada i una altra sense efecte.
- S'executen a cada deploy. Una migració que no sigui idempotent trencarà el segon deploy.
- Si la BD encara no existeix, la migració actual aborta amb un error explícit
  (`MIGRACIO_ABORTADA_FALTEN_TAULES`): inicialitza primer amb `init.sql`.
- `database/init.sql` només s'executa en un volum nou. Un contenidor XAMPP ja creat
  **no** el torna a llegir encara que estigui muntat a `/docker-entrypoint-initdb.d`.

## 4. Recrear la base de dades (entorn de prova)

Aquest entorn és de demostració i les dades no són importants. Si el esquema ha derivat
o una migració falla, és més ràpid recrear-lo que depurar-lo:

```bash
cd "$DEPLOY_PATH"
docker compose exec -T xampp /opt/lampp/bin/mysql -u root -e "DROP DATABASE IF EXISTS HowMuch;"
docker compose exec -T xampp /opt/lampp/bin/mysql -u root < database/init.sql
docker compose up -d
```

Conseqüències: es perden partides, participants i respostes. Les sales actives viuen a la
memòria de `game-service`, així que els jugadors connectats no cauen, però les partides en
curs queden sense files a la BD. No fer-ho amb gent jugant.

## 5. Rollback

| Escenari | Acció |
|---|---|
| El deploy falla abans de `up -d` | `docker compose up -d` al servidor arrenca amb el codi anterior (la imatge nova encara no s'ha creat) |
| El deploy falla després de la migració | No es pot tornar al codi vell: `init.sql` defineix `PARTICIPANTS.rejoin_token` com a `NOT NULL`. Cal tirar endavant o recrear la BD |
| Cal tornar a una versió anterior del codi | `git revert` a `main` i deixar que el workflow desplegui; si la migració és additiva, el codi vell pot conviure amb el esquema nou només si la columna admet `NULL` |

Regla: **les migracions no s'esborren mai**; es corregeixen amb una de nova.

## 6. Verificació després del deploy

```bash
curl -fsS http://127.0.0.1:8080/api/health
curl -fsS http://127.0.0.1:8080/manager/health
# El WebSocket ha de respondre 101
curl -isS -o /dev/null -w '%{http_code}\n' \
  -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' \
  http://127.0.0.1:8080/ws
```

Comprovacions manuals:

1. Crear una sala des del navegador i veure el codi.
2. Entrar-hi des d'una segona finestra (o des d'Unity quan existeixi).
3. Jugar una ronda completa i comprovar que la classificació coincideix a les dues pantalles.
4. F5 enmig de partida: la sessió s'ha de restaurar amb el token.

## 7. Stack de demostració en paral·lel (opcional)

Per provar una versió abans de fusionar-la a `main` sense tocar el stack viu, es pot
muntar un segon stack en un directori germà. No s'ha de versionar.

`docker-compose.demo.yml` (al directori de demo, no al repositori):

```yaml
services:
  xampp:
    image: tomsik68/xampp:8
    container_name: xampp_demo
    volumes: ["howmuch_demo_mysql:/opt/lampp/var/mysql"]
    networks: [demo_network]
  service-manager:
    build: ./service-manager
    container_name: sm_demo
    environment: { PORT: 4000 }
    networks: [demo_network]
  game-service:
    build: ./game-service
    container_name: gs_demo
    env_file: [.env]
    environment:
      SERVICE_MANAGER_URL: http://service-manager:4000
      SERVICE_NAME: game-demo
    depends_on: [xampp, service-manager]
    networks: [demo_network]
  frontend:
    build: { context: ./frontend, args: { VITE_API_BASE_URL: /api } }
    container_name: fe_demo
    ports: ["127.0.0.1:8082:80"]   # només local: s'hi accedeix per túnel SSH
    depends_on: [game-service, service-manager]
    networks: [demo_network]
volumes:
  howmuch_demo_mysql: { name: howmuch_demo_mysql }
networks:
  demo_network: { driver: bridge }
```

Detalls que eviten desastres:

- Noms de contenidor i volum **distints** de producció.
- **No** publica 3306, 4000 ni 8081; només `127.0.0.1:8082`, que no és accesible des de fora.
- `COMPOSE_FILE=docker-compose.demo.yml` dins del `.env` del directori, perquè un
  `docker compose up` executat per error no arrenqui el `docker-compose.yml` de producció.
- El `.env` apunta a `DB_HOST=xampp_demo` o al nom del servei.

Accés des del teu equip:

```bash
ssh -L 8082:127.0.0.1:8082 usuari@host
# http://localhost:8082
```

Suite d'integració contra el stack de demo:

```bash
API_BASE_TEST=http://localhost:8082 \
WS_URL_TEST=ws://localhost:8082/ws \
MANAGER_VIA_NGINX=http://localhost:8082/manager \
npm test
```

Aturada i neteja:

```bash
docker compose -f docker-compose.demo.yml down
# El volum es conserva; per esborrar-lo: docker volume rm howmuch_demo_mysql
```

## 8. Problemes habituals

| Símptoma | Causa | Solució |
|---|---|---|
| `git pull --ff-only` falla | Canvis locals o branca divergent al servidor | `git status` al directori i reconciliar a mà; després tornar a llançar el workflow |
| `Unknown column 'rejoin_token'` | Migració no aplicada | Executar `./scripts/db-migrate.sh` |
| `Field 'rejoin_token' doesn't have a default value` | Codi vell amb esquema nou | Desplegar el codi nou (`main`) o recrear la BD |
| `MIGRACIO_ABORTADA_HI_HA_RESPOSTES_ORFENES` | Respostes sense participant | Recrear la BD (entorn de prova) |
| `/api/health` 502 | `game-service` no arrenca | `docker compose logs --tail=100 game-service` |
| `/api/health` 503 amb `db: "error"` | La BD no respon: `.env` equivocat, xampp aturat o esquema absent | `docker compose ps xampp`, revisar `DB_*` a `.env` i `docker compose logs game-service` |
| WebSocket no connecta darrere del proxy | Falten capçaleres `Upgrade`/`Connection` | Revisar `frontend/nginx.conf` |
| Nginx apunta a una IP vella de `game-service` | Nginx resol el DNS en arrencar | `docker compose restart frontend` |
