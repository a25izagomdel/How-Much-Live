// TODO: INICIAR ELS SERVIDORS EXPRESS I WEBSOCKETS
// * Express = configura/consulta
// * WebSockets = la partida (join, start, asnwer)

const express = require("express")
const http = require(http)
const { crearRouter } = require("./routes");
const { conectarsePartida } = require("./websockets");

const app = express()
const rooms = new Map();

app.use(express.json())
app.use("/api", crearRouter(rooms))

const server = http.createServer(app)

const PORT = process.env.PORT || 3000
server.listen(PORT, () => {
    console.log(`HTTP   → http://localhost:${PORT}/api/health`);
    console.log(`WS     → ws://localhost:${PORT}`);
})
