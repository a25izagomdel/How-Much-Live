# Desplegament i operacions

## 1. Com es desplega

El desplegament és automàtic: qualsevol `push` a `main` dispara
`.github/workflows/deploy.yml`, que entra per SSH al servidor i executa:

```bash
cd "$DEPLOY_PATH"
git pull origin main
docker-compose up -d --build
```

Què implica:

| Pas | Motiu / conseqüència |
|---|---|
| `git pull origin main` | Si el directori de producció té canvis locals, el pull pot fallar o deixar un estat híbrid: comprova `git status` abans de desplegar |
| `up -d --build` | Reconstrueix les imatges i recrea els contenidors; els serveis estan caiguts o servint la versió vella mentre dura la construcció (1–3 min en una VM petita) |

El workflow **no** aplica migracions, **no** comprova la salut i **no** executa les proves. Les
migracions de `database/migrations/` s'han d'aplicar a mà (vegeu §3) i la verificació posterior és
manual (§6).

> **Nota històrica.** Entre el 13 i el 15 de novembre el workflow va portar migracions automàtiques,
> `--ff-only`, aturada prèvia del servei i un `healthcheck.sh`. Tot això es va revertir amb la resta
> dels canvis funcionals; si es vol recuperar, és al commit `ce18650`.

## 2. Requisits previs del servidor

- Directori de desplegament amb el repositori en `main` i **net** (`git status` buit).
- `.env` propi (no versionat) amb `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`,
  `DB_PASSWORD`, `NODE_ENV=production`.
- Base de dades inicialitzada alguna vegada:
  `docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/init.sql`.
- Docker i Docker Compose disponibles per a l'usuari SSH.

## 3. Migracions

- Viuen a `database/migrations/` i s'ordenen pel nom: `YYYY-MM-DD_descripcio.sql`.
- **No s'apliquen automàticament.** El workflow de desplegament no les executa: es llancen a mà
  contra el contenidor de MySQL.
- **Han de ser idempotents** igualment: consulten `information_schema` abans de fer DDL i es poden
  executar una vegada i una altra sense efecte.
- Aplicar-les:

  ```bash
  docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/migrations/FITXER.sql
  ```

- `database/init.sql` només s'executa en un volum nou. Un contenidor XAMPP ja creat
  **no** el torna a llegir encara que estigui muntat a `/docker-entrypoint-initdb.d`.

### 3.1 Migracions presents

| Fitxer | Què fa | Quan cal |
|---|---|---|
| `2026-11-15_rollback_rejoin_token.sql` | Elimina `PARTICIPANTS.rejoin_token` i el seu índex únic i torna `RESPUESTA.id_participant` a `RESTRICT` | Només en volums que es van migrar el 13/11 amb el token de reconnexió |

Ordre segur en un servidor que ja tenia el token i encara corre el codi del 13/11:

1. `ALTER TABLE PARTICIPANTS MODIFY rejoin_token VARCHAR(64) NULL DEFAULT NULL;` (el codi vell
   continua funcionant).
2. Desplegar el codi revertit.
3. Executar el script de rollback.

Fer-ho al revés trenca els `INSERT` de participants (`Field 'rejoin_token' doesn't have a default
value`).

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
| El deploy falla durant el `build` o el `up` | `docker compose up -d` al servidor arrenca amb les imatges anteriors si encara existeixen; si no, cal tornar a construir des del commit anterior |
| Cal tornar a una versió anterior del codi | `git revert` (o `git reset` sobre `main`) i deixar que el workflow desplegui. Com que no hi ha migracions automàtiques, l'esquema no canvia sol: revisa si la reversió toca `database/init.sql` |
| Vols recuperar la reconnexió amb token i el traspàs d'amfitrió | Els commits són `44dca52` (codi), `ce18650` (deploy + scripts) i `8aaa838`/`9f674c0` (retocs). `git revert 86cce07` restaura el conjunt |
| Un volum antic encara té `PARTICIPANTS.rejoin_token` | Executar `database/migrations/2026-11-15_rollback_rejoin_token.sql` (§3.1) |

Regla: **les migracions no s'esborren mai**; es corregeixen amb una de nova.

## 6. Verificació després del deploy

```bash
curl -fsS http://127.0.0.1:8080/api/health      # { ok: true, rooms: N }
curl -fsS http://127.0.0.1:8080/manager/health
# El WebSocket ha de respondre 101
curl -isS -o /dev/null -w '%{http_code}\n' \
  -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' \
  http://127.0.0.1:8080/ws
```

`/api/health` no toca la BD: que respongui `ok` no garanteix que l'esquema o el `.env` siguin
correctes. Per comprovar-ho, crea una sala o mira els logs de `game-service`.

Comprovacions manuals:

1. Crear una sala des del navegador i veure el codi.
2. Entrar-hi des d'una segona finestra (o des d'Unity quan existeixi).
3. Jugar una ronda completa i comprovar que la classificació coincideix a les dues pantalles.
4. Sortir del lobby i confirmar que el `DELETE` del participant funciona.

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
| `git pull origin main` falla | Canvis locals al servidor | `git status` al directori i reconciliar a mà; després tornar a llançar el workflow |
| `Unknown column 'rejoin_token'` | Codi del 13/11 amb el rollback ja aplicat | Desplegar el codi revertit (`main`) o revertir el rollback a mà |
| `Field 'rejoin_token' doesn't have a default value` | Volum migrat i codi revertit | Executar `database/migrations/2026-11-15_rollback_rejoin_token.sql` (§3.1) |
| `Cannot delete or update a parent row` en sortir del lobby | La FK `RESPUESTA.id_participant` és `RESTRICT` i el jugador ja ha respost | Comportament esperat: cal decidir si es torna a `ON DELETE CASCADE` o si el frontend deixa d'esborrar el participant |
| `/api/health` 502 | `game-service` no arrenca | `docker compose logs --tail=100 game-service` |
| `/api/health` respon `ok` però no es pot crear sala | `.env`, xampp aturat o esquema absent (l'endpoint no mira la BD) | `docker compose ps xampp`, revisar `DB_*` a `.env` i `docker compose logs game-service` |
| WebSocket no connecta darrere del proxy | Falten capçaleres `Upgrade`/`Connection` | Revisar `frontend/nginx.conf` |
| Nginx apunta a una IP vella de `game-service` | Nginx resol el DNS en arrencar | `docker compose restart frontend` |
