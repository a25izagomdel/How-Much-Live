// TODO: CREATE THE ROUTES WITH EXPRESS:
//  HTTP
//    * - POST api/room (crear la sala)
//    * - GET api/questions (veure al navegador les preguntes)
//    * - GET api/room
//    * - GET api/room/:id (existeix la sala?)
//    * - GET api/health (veure l'estat del servidor)
const express = require("express");
const preguntas = require("./data/questions.json");

function crearSala(rooms) {
  let id;
  do {
    id = Math.random().toString(36).slice(2, 6).toUpperCase();
  } while (rooms.has(id));

  const sala = {
    id,
    jugadors: new Map(),
    estat: "esperant",
    ronda: 0,
    totalRondes: 5,
    preguntes: [],
    respostes: new Map(),
    config: { category: null },
    hostId: null,
    timer: null,
    rondaTancada: false,
  };
  rooms.set(id, sala);
  return sala;
}

function createRouter(rooms) {
  const router = express.Router();

  router.get("/health", (req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  router.get("/preguntes", (req, res) => {
    res.json(preguntas.map(({ answer, ...info }) => info)); //mostra les preguntes SENSE la resposta
  });

  router.get("/categoria", (req, res) => {
    const categoria = [
      ...new Set(
        questions.map((p) => p.category ?? p.categoria).filter(Boolean),
      ),
    ].sort((a, b) => a.localeCompare(b));

    res.json(categoria); //mostra les preguntes SENSE la resposta
  });

  router.post("/rooms", (req, res) => {
    const sala = crearSala(rooms);
    res.status(201).json({ roomCode: sala.id });
  });

  router.get("/rooms/:id", (req, res) => {
    const sala = rooms.get(req.params.id.toUpperCase());
    if (!sala) return res.status(404).json({ error: "La sala no existeix" });
    res.json({
      roomCode: sala.id,
      state: sala.estat,
      totalPlayers: sala.jugadors.size,
      hostId: sala.hostId,
    });
  });
  return router;
}
module.exports = { crearSala, createRouter };
