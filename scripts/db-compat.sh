#!/bin/sh
# Migració d'esquema per al desplegament.
#
# El volum de MySQL pot venir de qualsevol estat anterior:
#   - abans del 13/11/2026: PARTICIPANTS no té rejoin_token;
#   - 13/11/2026: la té NOT NULL i amb índex únic;
#   - després del revert del 15/11: la pot tenir nullable gràcies a l'antic
#     pas de compatibilitat.
#
# El codi actual sempre genera i desa un rejoin_token, així que el desplegament
# aplica la migració definitiva: afegeix la columna si falta, omple els
# participants antics amb UUID(), la deixa NOT NULL i crea l'índex únic.
#
# L'executa .github/workflows/deploy.yml al servidor, des de l'arrel del
# repositori:
#   sh scripts/db-compat.sh
#
# Si no pot aplicar-ho, surt amb error: val més deixar el codi vell corrent que
# reemplaçar-lo per un que trencaria totes les altes de participants.

set -u

SQL="database/migrations/2026-11-17_rejoin_token.sql"
CONTENIDOR="xampp_container2"

if [ ! -f "$SQL" ]; then
    echo "ERROR: no trobo $SQL; cal executar-ho des de l'arrel del repositori." >&2
    exit 1
fi

# Volum nou o primer desplegament: no hi ha contenidor i, per tant, res a migrar.
# La imatge de XAMPP no executa database/init.sql automàticament: en un servidor
# nou cal inicialitzar la base de dades a mà (vegeu el README).
if ! docker inspect "$CONTENIDOR" >/dev/null 2>&1; then
    echo "==> $CONTENIDOR no existeix: migració no necessària."
    exit 0
fi

# Si el contenidor estava aturat, MySQL necessita uns segons per acceptar
# connexions. Al servidor ja en marxa això és immediat.
docker start "$CONTENIDOR" >/dev/null 2>&1 || true

intents=0
while ! docker exec -i "$CONTENIDOR" /opt/lampp/bin/mysqladmin -u root ping >/dev/null 2>&1; do
    intents=$((intents + 1))
    if [ "$intents" -ge 20 ]; then
        echo "ERROR: MySQL de $CONTENIDOR no respon després de 20 s." >&2
        exit 1
    fi
    sleep 1
done

if docker exec -i "$CONTENIDOR" /opt/lampp/bin/mysql -u root < "$SQL"; then
    echo "==> Migració de rejoin_token aplicada."
    exit 0
fi

echo "ERROR: no s'ha pogut aplicar $SQL." >&2
echo "       Aplica'l a mà i torna a llançar el desplegament:" >&2
echo "         docker exec -i $CONTENIDOR /opt/lampp/bin/mysql -u root < $SQL" >&2
exit 1
