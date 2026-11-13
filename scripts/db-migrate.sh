#!/usr/bin/env bash
# Aplica en ordre totes les migracions de database/migrations/*.sql
# contra el contenidor MySQL de Docker Compose.
#
# Requisit: cada migració ha de ser idempotent, perquè aquest script
# s'executa a cada desplegament.
#
# Ús:
#   ./scripts/db-migrate.sh
#
# Si la base de dades encara no existeix (volum nou sense inicialitzar),
# la migració aborta amb un error explícit. Inicialitza-la abans amb:
#   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/init.sql

set -euo pipefail

cd "$(dirname "$0")/.."

shopt -s nullglob
migracions=(database/migrations/*.sql)

if [ ${#migracions[@]} -eq 0 ]; then
    echo "Cap migració pendent."
    exit 0
fi

for fitxer in "${migracions[@]}"; do
    echo "==> Aplicant ${fitxer}"
    docker compose exec -T xampp /opt/lampp/bin/mysql -u root < "${fitxer}"
done

echo "Migracions aplicades: ${#migracions[@]}"
