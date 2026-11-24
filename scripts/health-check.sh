#!/bin/sh
# Verificació post-desplegament del stack. El crida .github/workflows/deploy.yml
# al servidor, després de `docker-compose up -d --build`:
#   sh scripts/health-check.sh
#
# Comprova, amb reintentacions acotades (30 intents x 2 s per endpoint):
#   - game-service a través de Nginx:  http://127.0.0.1:8080/api/health
#     (ok i adminConfigured: cal ADMIN_TOKEN a producció)
#   - connexió a la BD (SELECT 1):     http://127.0.0.1:8080/api/health/db
#   - service-manager directe:         http://127.0.0.1:4000/health
#   - service-manager a través de /manager:
#                                      http://127.0.0.1:8080/manager/health
#     (/health i /manager/health són públics; les rutes de control
#     /services/:name/{start,stop,restart,status,logs,alerts} exigeixen la
#     capçalera x-manager-password i no es comproven aquí: cap secret al script)
#   - handshake WebSocket a /ws:       http://127.0.0.1:8080/ws -> HTTP 101,
#     amb un Origin permès per exercitar la verificació del servidor
#
# No llegeix .env ni cap secret. Surt amb codi diferent de zero si alguna
# comprovació falla, perquè el job de deploy falli visiblement.

set -u

MAX_INTENTS=30
INTERVAL=2

API_HEALTH='http://127.0.0.1:8080/api/health'
API_DB_HEALTH='http://127.0.0.1:8080/api/health/db'
MANAGER_HEALTH='http://127.0.0.1:4000/health'
MANAGER_PROXY_HEALTH='http://127.0.0.1:8080/manager/health'
WS_URL='http://127.0.0.1:8080/ws'
# Mateix hostname que l'Host de la petició: verifyClient l'accepta també amb
# NODE_ENV=production, on els orígens loopback no s'accepten automàticament.
WS_ORIGIN='http://127.0.0.1:8080'

comprova_api() {
    cos=$(curl --noproxy '*' -fsS --max-time 5 "$API_HEALTH" 2>/dev/null) || return 1
    printf '%s\n' "$cos" | grep -q '"ok"[[:space:]]*:[[:space:]]*true' || return 1
    # ADMIN_TOKEN és obligatori a producció per als endpoints d'administració.
    printf '%s\n' "$cos" | grep -q '"adminConfigured"[[:space:]]*:[[:space:]]*true' || return 1
}

comprova_api_db() {
    # L'endpoint fa SELECT 1: ha de respondre { "ok": true, ... }.
    cos=$(curl --noproxy '*' -fsS --max-time 5 "$API_DB_HEALTH" 2>/dev/null) || return 1
    printf '%s\n' "$cos" | grep -q '"ok"[[:space:]]*:[[:space:]]*true' || return 1
}

comprova_manager() {
    curl --noproxy '*' -fsS --max-time 5 "$MANAGER_HEALTH" >/dev/null 2>&1
}

comprova_manager_proxy() {
    curl --noproxy '*' -fsS --max-time 5 "$MANAGER_PROXY_HEALTH" >/dev/null 2>&1
}

comprova_ws() {
    # Amb una connexió 101 la socket es manté oberta: curl pot acabar per
    # timeout ( exit 28 ). Ens interessen només les capçaleres rebudes.
    # Origin explícit i permès perquè es comprovi la verificació d'origen del
    # servidor i no es doni per bona una connexió que només passa sense Origin.
    ws_resposta=$(curl --noproxy '*' -sS -i --max-time 3 \
        -H 'Connection: Upgrade' \
        -H 'Upgrade: websocket' \
        -H 'Sec-WebSocket-Version: 13' \
        -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' \
        -H "Origin: $WS_ORIGIN" \
        "$WS_URL" 2>/dev/null) || true

    case $ws_resposta in
        *' 101 '*) ;;
        *) return 1 ;;
    esac

    printf '%s\n' "$ws_resposta" | grep -qi '^Upgrade: websocket' || return 1
    printf '%s\n' "$ws_resposta" | grep -qi '^Connection: upgrade' || return 1
    printf '%s\n' "$ws_resposta" | grep -qi '^Sec-WebSocket-Accept:' || return 1
    return 0
}

amb_reintents() {
    nom=$1
    shift
    intent=1

    while [ "$intent" -le "$MAX_INTENTS" ]; do
        if "$@"; then
            echo "OK   $nom"
            return 0
        fi
        if [ "$intent" -eq "$MAX_INTENTS" ]; then
            break
        fi
        echo "...  $nom no respon (intent $intent/$MAX_INTENTS)"
        intent=$((intent + 1))
        sleep "$INTERVAL"
    done

    echo "ERROR: $nom no ha passat després de $MAX_INTENTS intents." >&2
    return 1
}

falla=0

amb_reintents 'game-service /api/health' comprova_api || falla=1
amb_reintents 'game-service /api/health/db (SELECT 1)' comprova_api_db || falla=1
amb_reintents 'service-manager /health' comprova_manager || falla=1
amb_reintents 'service-manager /manager/health' comprova_manager_proxy || falla=1
amb_reintents 'WebSocket /ws (HTTP 101)' comprova_ws || falla=1

if [ "$falla" -ne 0 ]; then
    exit 1
fi

echo 'Totes les comprovacions de salut han passat.'
exit 0
