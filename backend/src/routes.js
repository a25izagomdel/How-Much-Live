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
const PartidaService = require("./services/partida.service.js")
const { CrearPartidaDTO, PartidaResponseDTO } = require("../dtos/partida.dto.js");
const { RondaResponseDTO } = require("../dtos/ronda.dto.js");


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

async function crearPartida(body, sala) {

    const partidaData = {
        ...body,
        codigo_partida: sala.id,
        estat: sala.estat,
        id_categoria: null,
        data_inici: new date

    };

    const validation = CrearPartidaDTO.safeParse(partidaData);

    if (!validation.success) {
        const error = new Error("Datos de partida no válidos");
        error.name = "ValidationError";
        error.issues = validation.error.issues;

        throw error;
    }

    const partida = await PartidaService.create(validation.data);

    const respuesta = PartidaResponseDTO(partida);

    if (partida.rondes) {
        respuesta.rondes = partida.rondes.map(RondaResponseDTO);
    }

    return respuesta;
}
 
function createRouter(rooms) {
  const router = express.Router();
    router.use("/partidas", partidaRoutes)
    router.use("/rondes", rondaRoutes)
    router.use("/participants", participantRoutes)
    router.use("/respostes", respostaRoutes)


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

  router.post("/rooms", async (req, res) => {
        try {
            const sala = crearSala(rooms);

            const partida = await crearPartida(req.body, sala);

            res.status(201).json({
                roomCode: sala.id,
                partida
            });

        } catch (error) {
            if (error.name === "ValidationError") {
                return res.status(400).json({
                    errors: error.issues
                });
            }
             if (sala) {
                rooms.delete(sala.id);
            }

            console.error(error);

            res.status(500).json({
                error: "Error al crear la partida"
            });
        }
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


