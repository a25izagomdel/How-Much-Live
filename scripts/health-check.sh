#!/bin/sh
# Verificació post-desplegament del stack. El crida .github/workflows/deploy.yml
# al servidor, després de `docker-compose up -d --build`:
#   sh scripts/health-check.sh
#
# Comprova, amb reintentacions acotades (30 intents x 2 s per endpoint):
#   - game-service a través de Nginx:  http://127.0.0.1:8080/api/health
#   - service-manager directe:         http://127.0.0.1:4000/health
#   - service-manager a través de /manager:
#                                      http://127.0.0.1:8080/manager/health
#   - handshake WebSocket a /ws:       http://127.0.0.1:8080/ws -> HTTP 101
#
# No llegeix .env ni cap secret. Surt amb codi diferent de zero si alguna
# comprovació falla, perquè el job de deploy falli visiblement.

set -u

MAX_INTENTS=30
INTERVAL=2

API_HEALTH='http://127.0.0.1:8080/api/health'
MANAGER_HEALTH='http://127.0.0.1:4000/health'
MANAGER_PROXY_HEALTH='http://127.0.0.1:8080/manager/health'
WS_URL='http://127.0.0.1:8080/ws'

comprova_api() {
    curl --noproxy '*' -fsS --max-time 5 "$API_HEALTH" >/dev/null 2>&1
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
    ws_resposta=$(curl --noproxy '*' -sS -i --max-time 3 \
        -H 'Connection: Upgrade' \
        -H 'Upgrade: websocket' \
        -H 'Sec-WebSocket-Version: 13' \
        -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' \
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
amb_reintents 'service-manager /health' comprova_manager || falla=1
amb_reintents 'service-manager /manager/health' comprova_manager_proxy || falla=1
amb_reintents 'WebSocket /ws (HTTP 101)' comprova_ws || falla=1

if [ "$falla" -ne 0 ]; then
    exit 1
fi

echo 'Totes les comprovacions de salut han passat.'
exit 0
