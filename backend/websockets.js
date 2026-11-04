// TODO: CREATE THE CONEXIONS FOR THE CLIENTS TO JOIN A ROOM, ...
// - Logica de la sala
//  * Carregar las preguntas / respuestas
//  * Client entra / abandona
// - Logica de la ronda
//  * Comneça la ronda
//  * Servidor manda les preguntes
//  * Els clients envien la resposta
// - Logica de puntuació
//  * Es calcula les puntuacions
//  * Mostra els resultats
//  * Ranking final

const {WebSocketServer, WebSocket } = require("ws");
const {crearSala} = require("./routes")
const preguntas = require("./data/questions.json")

function connect(ws, payload) {
    const wss = new WebSocketServer({server})

}

module.exports = { conectarsePartida };
