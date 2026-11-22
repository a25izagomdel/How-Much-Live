// TODO: INICIAR ELS SERVIDORS EXPRESS I WEBSOCKETS
// * Express = configura/consulta
// * WebSockets = la partida (join, start, asnwer)

const express = require("express");
const http = require("http");
const { createRouter } = require("./routes");
const { connect } = require("./websockets");
const sequelize = require("./config/sequelize.js");

const app = express();
const rooms = new Map();

app.use(express.json());
app.use(express.static("public"));
app.use("/api", createRouter(rooms));

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    service: "game-service"
  });
});

const server = http.createServer(app);
const wss = connect(server, rooms);

const PORT = process.env.PORT || 3000;

//Se registra en el gestor de microservicios
const {
  startHeartbeat,
  stopHeartbeat,
  deregisterService
} = require("./register");

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Game Service iniciado en puerto ${PORT}`);
  console.log(`HTTP   → http://game-service:${PORT}/api/health`);
  console.log(`WS     → ws://game-service:${PORT}`);

  startHeartbeat();

  // Comprovació no bloquejant: el servei pot arrencar encara que la BD falli,
  // igual que Passa amb el pool de mysql2. No es fa sync(): l'esquema és de init.sql.
  sequelize.authenticate()
    .then(() => console.log("Sequelize connectat a la base de dades"))
    .catch((error) => console.error("Sequelize no ha pogut connectar:", error.message));
});

let cerrando = false;

async function shutdown(signal) {
  if (cerrando) return;
  cerrando = true;
  console.log(`Recibido ${signal}; cerrando Game Service...`);

  stopHeartbeat();

  for (const cliente of wss.clients) {
    cliente.close(1001, "servidor cerrando");
  }

  await deregisterService();

  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
