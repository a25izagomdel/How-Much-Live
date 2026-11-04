// TODO: CREATE THE ROUTES WITH EXPRESS:
//  HTTP
//    * - POST api/room (crear la sala)
//    * - GET api/questions (veure al navegador les preguntes)
//    * - GET api/room
//    * - GET api/room/:id (existeix la sala?)
//    * - GET
const express = require("express")
const preguntas = require("./data/questions.json")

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

    router.get("/preguntes", (req, res) => {
        res.json(preguntas.map(({answer, ...info}) => info)) //mostra les preguntes SENSE la resposta
    })

    router.get("/rooms", (req, res) => {
        const sala = crearSala(rooms)
        res.status(201).json({roomCode: sala.codi})
    })

    router.get("/rooms/:id", (req, res) => {
        const sala = rooms.get(params.id.toUpperCase())
        if (!sala) return res.status(404).json({error: "La sala no existeix"})
        res.json({
            roomCode: sala.id,
            estat: sala.estat,
            // Mostrar els jugadors de la sala si es que n'hi ha.
            // juagadors: [...sala.juagadors.values()].map((j) => ({
            //     name: j.nom, score: j.score, host: j.host,
            // }))
        }) 
    })
    return router;
}
module.exports = { crearSala, createRouter };
