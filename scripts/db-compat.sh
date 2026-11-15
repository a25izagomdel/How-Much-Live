#!/bin/sh
# Compatibilitat d'esquema per al desplegament.
#
# El codi de main (posterior al revert del 15/11/2026) no omple
# PARTICIPANTS.rejoin_token. Si el volum de MySQL ve del desplegament del 13/11,
# la columna és NOT NULL sense valor per defecte i l'INSERT de participants
# falla amb errno 1364: la web carrega, però no es pot crear ni entrar a cap
# sala.
#
# Aquest script fa la columna nullable abans de reconstruir el stack, així que
# l'ordre entre el desplegament i l'esquema ja no importa.
#
# L'executa .github/workflows/deploy.yml al servidor, des de l'arrel del
# repositori:
#   sh scripts/db-compat.sh
#
# Si no pot aplicar-ho, surt amb error: val més deixar el codi vell corrent que
# reemplaçar-lo per un que trencaria totes les altes de participants.

set -u

SQL="database/migrations/2026-11-15_compat_rejoin_token_nullable.sql"
CONTENIDOR="xampp_container2"

if [ ! -f "$SQL" ]; then
    echo "ERROR: no trobo $SQL; cal executar-ho des de l'arrel del repositori." >&2
    exit 1
fi

# Volum nou o primer desplegament: no hi ha contenidor i, per tant, res a migrar.
if ! docker inspect "$CONTENIDOR" >/dev/null 2>&1; then
    echo "==> $CONTENIDOR no existeix: compatibilitat no necessària."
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
    echo "==> Compatibilitat d'esquema aplicada."
    exit 0
fi

echo "ERROR: no s'ha pogut aplicar $SQL." >&2
echo "       El codi desplegat no omple PARTICIPANTS.rejoin_token; si la columna" >&2
echo "       és NOT NULL, crear sala i entrar fallaran (errno 1364)." >&2
echo "       Aplica'l a mà i torna a llançar el desplegament:" >&2
echo "         docker exec -i $CONTENIDOR /opt/lampp/bin/mysql -u root < $SQL" >&2
exit 1
