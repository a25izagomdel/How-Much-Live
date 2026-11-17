# Desplegament i operacions

## 1. Com es desplega

El desplegament és automàtic: qualsevol `push` a `main` dispara
`.github/workflows/deploy.yml`, que entra per SSH al servidor i executa:

```bash
cd "$DEPLOY_PATH"
git sparse-checkout set --no-cone '/*' '!/Unity/'
git pull origin main
sh scripts/db-compat.sh
docker-compose up -d --build
```

Què implica:

| Pas | Motiu / conseqüència |
|---|---|
| `git sparse-checkout set --no-cone '/*' '!/Unity/'` | Configura el working tree del servidor per excloure `Unity/`: el client d'escriptori es versiona a `develop`/`main`, però no s'ha de desplegar. És idempotent i s'executa abans del `pull` perquè la primera vegada el servidor encara no té res descarregat. La resta de fitxers (i els build de Docker) no canvien: cap Dockerfile fa servir `Unity/` com a context |
| `git pull origin main` | Si el directori de producció té canvis locals, el pull pot fallar o deixar un estat híbrid: comprova `git status` abans de desplegar. Amb sparse-checkout actiu, un `pull` que afegeix fitxers de `Unity/` no els escriu al disc ni genera canvis pendents |
| `db-compat.sh` | Fa nullable `PARTICIPANTS.rejoin_token` si el volum ve del 13/11. És l'**única** migració automàtica; si el contenidor no existeix no fa res i, si la columna no és `NOT NULL`, només imprimeix un avís. Si no pot aplicar-ho, el job falla i **no** es reconstrueix el stack, perquè el codi vell continua funcionant |
| `up -d --build` | Reconstrueix les imatges i recrea els contenidors; els serveis estan caiguts o servint la versió vella mentre dura la construcció (1–3 min en una VM petita) |

Per comprovar la exclusió al servidor: `git -C "$DEPLOY_PATH" sparse-checkout list` ha de mostrar
`/*` i `!/Unity/`. Per tornar a materialitzar el directori en un entorn que no sigui producció:
`git -C "$DEPLOY_PATH" sparse-checkout disable`.

Més enllà d'aquest pas de compatibilitat, el workflow **no** aplica migracions, **no** comprova la
salut i **no** executa les proves. Les migracions de `database/migrations/` s'han d'aplicar a mà
(vegeu §3) i la verificació posterior és manual (§6).

> **Nota històrica.** Entre el 13 i el 15 de novembre el workflow va portar migracions automàtiques,
> `--ff-only`, aturada prèvia del servei i un `healthcheck.sh`. Tot això es va revertir amb la resta
> dels canvis funcionals; si es vol recuperar, és al commit `ce18650`. El pas de compatibilitat
> (`db-compat.sh`) es va afegir després perquè el codi revertit no omple `rejoin_token` i, amb la
> columna `NOT NULL` heretada, no es podia crear ni entrar a cap sala.

## 2. Requisits previs del servidor

- Directori de desplegament amb el repositori en `main` i **net** (`git status` buit).
- `.env` propi (no versionat) amb `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`,
  `DB_PASSWORD`, `NODE_ENV=production`.
- Base de dades inicialitzada alguna vegada:
  `docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/init.sql`.
- Docker i Docker Compose disponibles per a l'usuari SSH.

## 3. Migracions

- Viuen a `database/migrations/` i s'ordenen pel nom: `YYYY-MM-DD_descripcio.sql`.
- **No s'apliquen automàticament**, amb una excepció: `scripts/db-compat.sh` executa
  `2026-11-15_compat_rejoin_token_nullable.sql` a cada desplegament. La resta es llancen a mà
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

| Fitxer | Què fa | Quan s'aplica |
|---|---|---|
| `2026-11-15_compat_rejoin_token_nullable.sql` | Fa nullable `PARTICIPANTS.rejoin_token`; no elimina res | **Automàticament** a cada desplegament, via `scripts/db-compat.sh`. Sense efecte si la columna ja és nullable o no existeix |
| `2026-11-15_rollback_rejoin_token.sql` | Elimina `PARTICIPANTS.rejoin_token` i el seu índex únic i torna `RESPUESTA.id_participant` a `RESTRICT` | Manual i opcional, només en volums que es van migrar el 13/11. El codi actual funciona igual amb la columna nullable present |

Gràcies al pas de compatibilitat, l'ordre entre desplegar i migrar ja no importa: qualsevol de les
dues versions del codi (amb token o sense) funciona amb la columna nullable. Si el job falla a
`db-compat.sh`, el stack **no** es reconstrueix: arregla el MySQL i torna a llançar el desplegament,
o aplica el fitxer a mà:

```bash
docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root \
  < database/migrations/2026-11-15_compat_rejoin_token_nullable.sql
```

Si vols l'esquema exactament igual que `init.sql` (sense columna), llança el rollback a mà. Té en
compte que amb `RESTRICT` el `DELETE /api/participants/:id` del lobby falla si el jugador ja ha
respost alguna cosa.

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
| El deploy falla a `db-compat.sh` | El stack **no** s'ha reconstruït i el codi vell continua servint. Arreglar MySQL (`docker start xampp_container2`, comprovar que root no demana contrasenya) i tornar a llançar el workflow |
| Cal tornar a una versió anterior del codi | `git revert` (o `git reset` sobre `main`) i deixar que el workflow desplegui. L'esquema no es migra sol (només el pas de compatibilitat), així que revisa si la reversió toca `database/init.sql` |
| Vols recuperar la reconnexió amb token i el traspàs d'amfitrió | Els commits són `44dca52` (codi), `ce18650` (deploy + scripts) i `8aaa838`/`9f674c0` (retocs). `git revert 86cce07` restaura el conjunt |
| Vols l'esquema igual que `init.sql` | Executar `database/migrations/2026-11-15_rollback_rejoin_token.sql` (§3.1) |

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
| `Unity/` apareix al directori de desplegament | sparse-checkout no configurat o desactivat a mà | El workflow el reaplica a cada deploy; per forçar-ho: `git -C "$DEPLOY_PATH" sparse-checkout set --no-cone '/*' '!/Unity/'` |
| `Unknown column 'rejoin_token'` | Codi del 13/11 amb el rollback ja aplicat | Desplegar el codi revertit (`main`) o revertir el rollback a mà |
| `Field 'rejoin_token' doesn't have a default value` | Volum migrat el 13/11 (`NOT NULL`) i codi actual, que no omple la columna | El desplegament ho arregla sol amb `scripts/db-compat.sh`; si el job ha fallat, llançar `sh scripts/db-compat.sh` al servidor o el fitxer de §3.1 a mà |
| `Cannot delete or update a parent row` en sortir del lobby | La FK `RESPUESTA.id_participant` és `RESTRICT` i el jugador ja ha respost | Comportament esperat: cal decidir si es torna a `ON DELETE CASCADE` o si el frontend deixa d'esborrar el participant |
| `/api/health` 502 | `game-service` no arrenca | `docker compose logs --tail=100 game-service` |
| `/api/health` respon `ok` però no es pot crear sala | `.env`, xampp aturat o esquema absent (l'endpoint no mira la BD) | `docker compose ps xampp`, revisar `DB_*` a `.env` i `docker compose logs game-service` |
| WebSocket no connecta darrere del proxy | Falten capçaleres `Upgrade`/`Connection` | Revisar `frontend/nginx.conf` |
| Nginx apunta a una IP vella de `game-service` | Nginx resol el DNS en arrencar | `docker compose restart frontend` |
