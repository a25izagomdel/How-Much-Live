#!/bin/sh
# Migracions d'esquema idempotents per al desplegament.
#
# El volum de MySQL pot venir de qualsevol estat anterior:
#   - abans del 13/11/2026: PARTICIPANTS no té rejoin_token;
#   - 13/11/2026: la té NOT NULL i amb índex únic;
#   - després del revert del 15/11: la pot tenir nullable gràcies a l'antic
#     pas de compatibilitat;
#   - abans del 17/11/2026: PREGUNTA.resposta_correcta/minimo/maximo són INT;
#   - abans del 19/11/2026: PREGUNTA no té imagen_url/imagen_keyword/imagen_alt.
#   - abans del 22/11/2026: PREGUNTA pot tenir enunciats duplicats i
#     RESPUESTA.valor_estimat encara és INT.
#
# El codi actual sempre genera i desa un rejoin_token, així que el desplegament
# aplica, en aquest ordre i amb fail-fast, les cinc migracions vigents:
#   1. rejoin_token: afegeix la columna si falta, omple els participants antics
#      amb UUID(), la deixa NOT NULL i crea l'índex únic.
#   2. BIGINT de PREGUNTA: eixampla resposta_correcta, minimo i maximo a BIGINT.
#   3. imatges de PREGUNTA: afegeix imagen_url, imagen_keyword i imagen_alt i
#      omple els metadats de les 15 preguntas inicials. El servei d'imatges és
#      best-effort, però així el volum antic coincideix amb init.sql.
#   4. duplicats de PREGUNTA: crea l'índex únic que evita preguntes repetides.
#   5. BIGINT de RESPUESTA: eixampla valor_estimat a BIGINT.
#
# Totes cinc són idempotents (comproven information_schema abans de cada DDL),
# no eliminen columnes ni taules i no toquen les migracions històriques del
# 15/11 (rollback i compatibilitat nullable), que són incompatibles amb el codi
# actual. No es modifica database/init.sql.
#
# L'executa .github/workflows/deploy.yml al servidor, des de l'arrel del
# repositori:
#   sh scripts/db-compat.sh
#
# Si no pot aplicar-les, surt amb error i el workflow no reconstrueix el stack:
# val més deixar el codi vell corrent que reemplaçar-lo per un que trencaria
# les altes de participants.

set -u

SQL_TOKEN="database/migrations/2026-11-17_rejoin_token.sql"
SQL_BIGINT="database/migrations/2026-11-17_bigint_preguntas.sql"
SQL_IMAGEN="database/migrations/2026-11-19_pregunta_imagen.sql"
SQL_DUPLICADOS="database/migrations/2026-11-22_pregunta_duplicados_unique.sql"
SQL_RESPUESTA_BIGINT="database/migrations/2026-11-22_respuesta_valor_bigint.sql"
CONTENIDOR="xampp_container2"

for SQL in "$SQL_TOKEN" "$SQL_BIGINT" "$SQL_IMAGEN" "$SQL_DUPLICADOS" "$SQL_RESPUESTA_BIGINT"; do
    if [ ! -f "$SQL" ]; then
        echo "ERROR: no trobo $SQL; cal executar-ho des de l'arrel del repositori." >&2
        exit 1
    fi
done

# Volum nou o primer desplegament: no hi ha contenidor i, per tant, res a migrar.
# La imatge de XAMPP no executa database/init.sql automàticament: en un servidor
# nou cal inicialitzar la base de dades a mà (vegeu el README).
if ! docker inspect "$CONTENIDOR" >/dev/null 2>&1; then
    echo "==> $CONTENIDOR no existeix: migracions no necessàries."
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

aplicar_migracio() {
    fitxer=$1
    if docker exec -i "$CONTENIDOR" /opt/lampp/bin/mysql -u root < "$fitxer"; then
        echo "==> Migració aplicada (o ja era present): $fitxer"
        return 0
    fi

    echo "ERROR: no s'ha pogut aplicar $fitxer." >&2
    echo "       El stack no s'ha reconstruït. Aplica'l a mà i torna a llançar el desplegament:" >&2
    echo "         docker exec -i $CONTENIDOR /opt/lampp/bin/mysql -u root < $fitxer" >&2
    return 1
}

# Ordre: primer el token (el codi actual no pot inserir participants sense la
# columna), després els BIGINT de PREGUNTA, les columnes d'imatge, l'índex de
# duplicats i finalment el BIGINT de RESPUESTA. Si una falla, no s'intenten les
# següents i el desplegament s'atura.
aplicar_migracio "$SQL_TOKEN" || exit 1
aplicar_migracio "$SQL_BIGINT" || exit 1
aplicar_migracio "$SQL_IMAGEN" || exit 1
aplicar_migracio "$SQL_DUPLICADOS" || exit 1
aplicar_migracio "$SQL_RESPUESTA_BIGINT" || exit 1

echo "==> Migracions de compatibilitat verificades."
exit 0
