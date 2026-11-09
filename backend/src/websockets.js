// TODO: CREATE THE CONEXIONS FOR THE CLIENTS TO JOIN A ROOM, ...
// - Logica de la sala (DONE)
//  * Carregar las preguntas / respuestas
//  * Client entra / abandona
// - Logica de la ronda (Més tard)
//  * Comneça la ronda
//  * Servidor manda les preguntes
//  * Els clients envien la resposta
// - Logica de puntuació (Més tard)
//  * Es calcula les puntuacions
//  * Mostra els resultats
//  * Ranking final

const {WebSocketServer, WebSocket } = require("ws");
const preguntes = require("./data/questions.json");

function connect(server, rooms) {
    const wss = new WebSocketServer({server})

    let contador = 0;

    // Enviar missatge
    const enviar = (ws, payload) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload))
    }

    // Broadcast als jugadors
    const avisar = (sala, payload) => {
        for (const jugador of sala.jugadors.values()) enviar(jugador.ws, payload);
    };

    // DEBUG de l'esatat de la sala
    const estat = (sala) => ({
        type: "ROOM_STATE",
        payload: {
            roomCode: sala.id,
            count: sala.jugadors.size,
            jugadors: [...sala.jugadors.values()].map(j => ({ id: j.id, name: j.nom, puntos: j.puntos, role: j.role, listo: j.listo })),
        }
    });

    wss.on("connection", (ws) => {
        ws.jugador = null;
        ws.sala = null;
        
        ws.on("message", (raw) => {
            let msg;
            try {
                msg = JSON.parse(raw.toString())
            } catch {
                return enviar(ws, {type: "ERROR", payload: { code: "ERROR_JSON", message: "JSON invàlid"}})
            }
            console.log(`[WS] ${ws.jugador?.id ?? "?"} diu:`, msg);

            if (msg.type === "join") return onJoin(ws, msg);
            if (msg.type === "ready") return onReady(ws, msg);
            if (msg.type === "start_game") return onStartGame(ws);
            enviar(ws, { type: "ERROR", payload: {code: "MESSAGE_TYPE_ERROR", message: `Tipues de missatge inavlid: ${msg.type}`} });

        })

        ws.on("close", () => onClose(ws))
        ws.on("error", (err) => console.error("[WS] error:", err.message))
    })

    function onJoin(ws, msg){
        if (ws.sala) return enviar(ws, { type: "ERROR", payload: {code: "ROOM_ALREADY_JOIN", message: "Ja ets dins una sala"} });

        const code = String(msg.roomCode || "").toUpperCase();
        const sala = rooms.get(code)

        if (!sala) return enviar(ws, { type: "ERROR", payload: {code: "ROOM_NOT_FOUND", message: `La sala ${code} no existeix`}});

        const role = sala.jugadors.size === 0 ? "host" : "player";

        const jugador = {
            id: `p${++contador}`,
            nom: msg.name ? String(msg.name) : `Jugador ${contador}`,
            role,
            puntos: 0,
            listo: false,
            ws,
        }
        sala.jugadors.set(jugador.id, jugador)
        ws.jugador = jugador
        ws.sala = sala

        // Mostra quina sala s'ha conectat el jugador amb el tamany de la sala
        console.log(`[${sala.id}] entra ${jugador.nom} (${jugador.id}) → ${sala.jugadors.size} connectats`);

        enviar(ws, { type: "joined", payload: {playerId: jugador.id, roomCode: sala.id, role: jugador.role} });
        avisar(sala, estat(sala));
    }

    function onClose(ws) {
        const {sala, jugador} = ws
        if(!sala || !jugador) return

        sala.jugadors.delete(jugador.id)
        ws.sala = null;
        ws.jugador = null;
        

        console.log(`[${sala.id}] surt ${jugador.nom} (${jugador.id}) → queden ${sala.jugadors.size}`);

        if (sala.jugadors.size === 0) {
            rooms.delete(sala.id)
            return  console.log(`[${sala.id}] sala eliminada (buida)`);
        }
        avisar(sala, estat(sala))
    }
function onReady(ws, msg) {
    if (!ws.sala || !ws.jugador) return;

    if (typeof msg.ready !== "boolean") {
        return enviar(ws, {
            type: "ERROR",
            payload: {
                message: "Estado ready inválido"
            }
        });
    }

    ws.jugador.listo = msg.ready;

    console.log(
        `[${ws.sala.id}] ${ws.jugador.nom} listo: ${ws.jugador.listo}`
    );

    avisar(ws.sala, estat(ws.sala));
}
function onStartGame(ws) {
    const sala = ws.sala;
    const jugador = ws.jugador;
    
    if (!sala || !jugador) return;

    if (jugador.role !== "host") {
        return enviar(ws, {
            type: "ERROR",
            payload: {
                message: "Solo el host puede iniciar la partida"
            }
        });
    }

    const todosListos = [...sala.jugadors.values()]
        .every(j => j.listo === true);
    
    if(sala.jugadors.size === 0 || !todosListos) {
        return enviar(ws, {
            type: "ERROR",
            payload: {
                message: "Todos los jugadores deben estar listos para iniciar la partida"
            }
        });
    }

    if(sala.estat !== "esperant"){
        return enviar(ws,{
            type: "ERROR",
            payload: {
                message: "La partida ya ha comenzado"
            }
        });
    }
    const pregunta = preguntes[
        Math.floor(Math.random() * preguntes.length)
    ];
    if(!pregunta){
        return enviar(ws,{
            type: "ERROR",
            payload: {
                message: "No se pudo cargar una pregunta"
            }
        });
    }

    sala.estat = "jugant";
    sala.preguntaActual = pregunta;

    const { answer, ...preguntaPublica } = pregunta;

    avisar(sala, {
        type: "START_GAME",
        payload: {
            pregunta: preguntaPublica
        }
    });
    console.log(`[${sala.id}] partida iniciada`);
    }
    return wss
}

module.exports = { connect };
