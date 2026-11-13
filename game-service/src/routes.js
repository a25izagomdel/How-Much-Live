// TODO: CREATE THE ROUTES WITH EXPRESS:
//  HTTP
//    * - POST api/room (crear la sala)
//    * - GET api/questions (veure al navegador les preguntes)
//    * - GET api/room
//    * - GET api/room/:id (existeix la sala?)
//    * - GET api/health (veure l'estat del servidor)
const express = require("express");
const preguntas = require("./data/questions.json");
const partidaRoutes = require("./routes/partida.routes.js");
const rondaRoutes = require("./routes/ronda.routes.js");
const participantRoutes = require("./routes/participant.routes.js");
const respostaRoutes = require("./routes/resposta.routes.js");
const PartidaService = require("./services/partida.service.js");
const RondaRepository = require("./repositories/ronda.repository.js");
const { consulta } = require("./utils/pool.js");
const { enviarError } = require("./utils/http-error.js");
const { CrearPartidaDTO, PartidaResponseDTO } = require("./dtos/partida.dto.js");
const { RondaResponseDTO } = require("./dtos/ronda.dto.js");

// Categoria comodí creada a database/init.sql: qualsevol pregunta és vàlida.
const CATEGORIA_GENERAL = 8;

const partidaService = new PartidaService();
const rondaRepository = new RondaRepository();

const ALFABET_CODI = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

function generarCodiPartida() {
  let codi = "";
  for (let i = 0; i < 4; i++) {
    codi += ALFABET_CODI[Math.floor(Math.random() * ALFABET_CODI.length)];
  }
  return codi;
}

function crearSala(rooms) {
  let codi_partida;
  do {
    codi_partida = generarCodiPartida();
  } while (rooms.has(codi_partida));

  const sala = {
    codi_partida,
    jugadors: new Map(),
    estat: "esperant",
    ronda: 0,
    num_rondas: 5,
    preguntes: [],
    respostes: new Map(),
    config: { category: null },
    hostId: null,
    hostParticipantId: null,
    // Token privat del host per poder-lo reconnectar a la sala nova.
    hostToken: null,
    hostName: null,
    id_partida: null,
    timer: null,
    rondaTancada: false,
  };
  rooms.set(codi_partida, sala);
  return sala;
}

function errorValidacio(message, path = "body") {
  const error = new Error(message);
  error.name = "ValidationError";
  error.issues = [{ path: [path], message }];
  return error;
}

// Crea la partida (amb les seves rondes) i el participant del host.
async function crearPartida(body = {}, sala) {
  const nom = typeof body.nom === "string" ? body.nom.trim() : "";

  if (!nom) {
    throw errorValidacio("Cal indicar un nom d'amfitrió", "nom");
  }

  const partidaData = {
    estat: "esperant",
    codi_partida: sala.codi_partida,
    data_inici: new Date().toISOString().slice(0, 10),
    id_categoria: Number(body.id_categoria ?? CATEGORIA_GENERAL),
    num_rondas: Number(body.num_rondas ?? 5),
    num_participants: Number(body.num_participants ?? 5),
  };

  const validation = CrearPartidaDTO.safeParse(partidaData);

  if (!validation.success) {
    const error = new Error("Datos de partida no válidos");
    error.name = "ValidationError";
    error.issues = validation.error.issues;
    throw error;
  }

  const partida = await partidaService.create(validation.data, nom);

  sala.id_partida = partida.id_partida;
  sala.hostParticipantId = partida.host?.id_participant ?? null;
  sala.hostToken = partida.host?.rejoin_token ?? null;
  sala.hostName = nom;
  sala.num_rondas = partida.num_rondas;

  // Carrega les preguntes que el WebSocket farà servir durant la partida.
  const files = await rondaRepository.findPreguntesByPartida(sala.codi_partida);

  sala.preguntes = files.map((p) => ({
    id_pregunta: p.id_pregunta,
    id_ronda: p.id_ronda,
    enunciat: p.enunciat,
    unitat: p.unitat,
    minimo: p.minimo,
    maximo: p.maximo,
    resposta_correcta: p.resposta_correcta,
  }));

  const resposta = PartidaResponseDTO(partida);
  resposta.rondes = partida.rondes.map(RondaResponseDTO);

  return { partida: resposta, host: partida.host };
}

function createRouter(rooms) {
  const router = express.Router();
  router.use("/partidas", partidaRoutes);
  router.use("/rondes", rondaRoutes);
  router.use("/participants", participantRoutes);
  router.use("/respostes", respostaRoutes);

  // Salut del servei. Comprova també la BD: un desplegament amb el .env
  // o l'esquema equivocats ha de fer fallar el healthcheck del deploy.
  router.get("/health", async (req, res) => {
    let temporitzador;
    try {
      await Promise.race([
        consulta("SELECT 1"),
        new Promise((_, reject) => {
          temporitzador = setTimeout(
            () => reject(new Error("temps d'espera exhaurit")),
            3000
          );
        }),
      ]);
      res.json({ ok: true, db: "ok", rooms: rooms.size });
    } catch (e) {
      console.error("[health] la BD no respon:", e.message);
      res.status(503).json({ ok: false, db: "error", rooms: rooms.size });
    } finally {
      clearTimeout(temporitzador);
    }
  });

  router.get("/preguntes", (req, res) => {
    res.json(preguntas.map(({ answer, ...info }) => info)); // mostra les preguntes SENSE la resposta
  });

  router.get("/categoria", async (req, res) => {
    try {
      // num_preguntes permet al frontend oferir només rondes jugables
      // (les preguntes d'una partida no es repeteixen). La categoria
      // General (8) és un comodí: compta totes les preguntes.
      const categories = await consulta(
        `SELECT c.id_categoria,
                c.nom_categoria,
                CASE WHEN c.id_categoria = ?
                     THEN (SELECT COUNT(*) FROM PREGUNTA)
                     ELSE COUNT(p.id_pregunta)
                END AS num_preguntes
         FROM CATEGORIA c
         LEFT JOIN PREGUNTA p ON p.id_categoria = c.id_categoria
         GROUP BY c.id_categoria, c.nom_categoria
         ORDER BY c.id_categoria`,
        [CATEGORIA_GENERAL]
      );
      res.json(categories);
    } catch (error) {
      enviarError(res, error);
    }
  });

  // Crea la sala en memòria + la partida, les rondes i el participant host a BD.
  router.post("/rooms", async (req, res) => {
    const sala = crearSala(rooms);

    try {
      const { partida, host } = await crearPartida(req.body ?? {}, sala);

      res.status(201).json({
        codi_partida: sala.codi_partida,
        id_participant: host?.id_participant ?? null,
        // Token privat per reconnectar-se com a host.
        token: host?.rejoin_token ?? null,
        partida,
      });
    } catch (error) {
      rooms.delete(sala.codi_partida);

      if (error.name === "ValidationError") {
        return res.status(400).json({ errors: error.issues });
      }

      console.error(error);
      return enviarError(res, error);
    }
  });

  router.get("/rooms/:id", (req, res) => {
    const sala = rooms.get(req.params.id.toUpperCase());
    if (!sala) return res.status(404).json({ error: "La sala no existeix" });
    res.json({
      codi_partida: sala.codi_partida,
      estat: sala.estat,
      count: sala.jugadors.size,
      hostId: sala.hostId,
    });
  });
  return router;
}

module.exports = { crearSala, createRouter };
