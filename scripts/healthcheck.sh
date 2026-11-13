#!/usr/bin/env bash
# Espera que game-service respongui /health després d'un desplegament.
# Si no ho aconsegueix, mostra els logs i surt amb error perquè el
# workflow de GitHub Actions quedi en vermell.
#
# Ús:
#   ./scripts/healthcheck.sh

set -euo pipefail

cd "$(dirname "$0")/.."

INTENTS=30
ESPERA=2

for i in $(seq 1 "$INTENTS"); do
    if docker compose exec -T game-service \
        node -e "fetch('http://localhost:3000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))" \
        >/dev/null 2>&1; then
        echo "game-service respon correctament (intent ${i}/${INTENTS})."
        exit 0
    fi
    sleep "$ESPERA"
done

echo "ERROR: game-service no respon després de $((INTENTS * ESPERA)) segons." >&2
docker compose ps >&2 || true
docker compose logs --tail=80 game-service >&2 || true
exit 1
