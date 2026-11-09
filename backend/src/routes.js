// TODO: CREATE THE ROUTES WITH EXPRESS:
//  HTTP
//    * - POST api/room (crear la sala)
//    * - GET api/questions (veure al navegador les preguntes)
//    * - GET api/room
//    * - GET api/room/:id (existeix la sala?)
//    * - GET api/health (veure l'estat del servidor)
const express = require("express")
const preguntas = require("./data/questions.json")
const partidaRoutes = require("./routes/partida.routes.js")
const rondaRoutes = require("./routes/ronda.routes.js")
const participantRoutes = require("./routes/participant.routes.js")
const respostaRoutes = require("./routes/resposta.routes.js")

function crearSala(rooms) {
    let id
    do {
        id = Math.random().toString(36).slice(2, 6).toUpperCase()
    } while (rooms.has(id));

    const sala = {id, jugadors: new Map(), estat: "esperant", ronda: -1}
    rooms.set(id, sala);
    return sala;
}

function createRouter(rooms) {
    const router = express.Router()

    router.use("/partidas", partidaRoutes)
    router.use("/rondes", rondaRoutes)
    router.use("/participants", participantRoutes)
    router.use("/respostes", respostaRoutes)

    router.get("/health", (req, res) => {
        res.json({ ok: true, rooms: rooms.size });
    });

    router.get("/preguntes", (req, res) => {
        res.json(preguntas.map(({answer, ...info}) => info)) //mostra les preguntes SENSE la resposta
    })

    router.post("/rooms", (req, res) => {
        const sala = crearSala(rooms)
        res.status(201).json({roomCode: sala.id})
    })

    router.get("/rooms/:id", (req, res) => {
        const sala = rooms.get(req.params.id.toUpperCase())
        if (!sala) return res.status(404).json({error: "La sala no existeix"})
        res.json({
            roomCode: sala.id,
            estat: sala.estat,
            count: sala.jugadors.size,
        }) 
    })
    return router;
}
module.exports = { crearSala, createRouter };
