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


const server = http.createServer(app);
connect(server, rooms);
/*
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`HTTP   → http://backend:${PORT}/api/health`);
  console.log(`WS     → ws://backend:${PORT}`);
});
*/
const PORT = process.env.PORT || 3000;

// Comprovem la BD amb Sequelize (SENSE sync!) i després arrenquem el servidor
sequelize.authenticate()
  .then(() => {
    console.log("Connexió a la base de dades (Sequelize) establerta.");
    server.listen(PORT, () => {
      console.log(`HTTP   → http://localhost:${PORT}/api/health`);
      console.log(`WS     → ws://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Error connectant amb la base de dades:", err);
  });