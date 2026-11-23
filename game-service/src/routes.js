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
const imageRoutes = require("./routes/image.routes.js");
const PartidaService = require("./services/partida.service.js");
const RondaRepository = require("./repositories/ronda.repository.js");

const categoryRoutes = require("./routes/category.routes.js");
const preguntaRoutes = require("./routes/pregunta.routes.js");

const { consulta } = require("./utils/pool.js");
const { enviarError } = require("./utils/http-error.js");
const AppError = require("./utils/app-error.js");
const { adminConfigured } = require("./middleware/admin.js");
const { CrearPartidaDTO, PartidaResponseDTO } = require("./dtos/partida.dto.js");
const { RondaResponseDTO } = require("./dtos/ronda.dto.js");
const { MODE_PER_DEFECTE, esModeValid } = require("./utils/modes.js");

// Categoria comodí creada a database/init.sql: qualsevol pregunta és vàlida.
const CATEGORIA_GENERAL = 8;

const partidaService = new PartidaService();
const rondaRepository = new RondaRepository();

function crearSala(rooms) {
  let codi_partida;
  do {
    codi_partida = Math.random().toString(36).slice(2, 6).toUpperCase();
  } while (rooms.has(codi_partida));

  const sala = {
    codi_partida,
    jugadors: new Map(),
    estat: "esperant",
    ronda: 0,
    num_rondas: 5,
    preguntes: [],
    respostes: new Map(),
    mode: MODE_PER_DEFECTE,
    impostorId: null,
    config: { category: null },
    hostId: null,
    hostParticipantId: null,
    // Token privat del host per poder-lo reconnectar a la sala nova.
    hostToken: null,
    hostName: null,
    id_partida: null,
    timer: null,
    timerVot: null,
    deadlineVot: null,
    duradaVot: null,
    deadlineResultats: null,
    duradaResultats: null,
    timerBuidor: null,
    rondaTancada: false,
    tancantRonda: false,
    ultimsResultats: null,
    classificacioFinal: null,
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

  const mode = body.mode ?? MODE_PER_DEFECTE;

  if (!esModeValid(mode)) {
    throw errorValidacio("Mode de joc no vàlid", "mode");
  }

  // El mode és configuració de la sala en memòria, igual que la categoria;
  // no es desa a BD perquè les sales tampoc sobreviuen a un reinici.
  sala.mode = mode;
  sala.impostorId = null;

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
    nom_categoria: p.nom_categoria ?? null,
    imagen_url: p.imagen_url ?? null,
    imagen_keyword: p.imagen_keyword ?? null,
    imagen_alt: p.imagen_alt ?? null,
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
  router.use("/images", imageRoutes);

  router.get("/health", (req, res) => {
    res.json({
      ok: true,
      rooms: rooms.size,
      // False només en producció sense ADMIN_TOKEN: les rutes d'admin
      // estan llavors tancades i el desplegament ha de fallar visiblement.
      adminConfigured: adminConfigured()
    });
  });

  // Comprovació de BD a banda: /health continua sent barat i no toca MySQL.
  router.get("/health/db", async (req, res) => {
    try {
      await consulta("SELECT 1 AS ok");
      return res.json({ ok: true });
    } catch (error) {
      console.error("[API] error en la comprovació de BD:", error.code ?? error.name);
      return enviarError(res, new AppError(503, "La base de dades no està disponible"));
    }
  });

  // Es manté /preguntas (guionet baix) per compatibilitat i s'afegeix l'àlies
  // /preguntes, que és el que fa servir la documentació. La ruta estàtica
  // /preguntes es registra abans per no revelar respostes correctes.
  router.use("/preguntas", preguntaRoutes);
  router.use("/categories", categoryRoutes);

  router.get("/preguntes", (req, res) => {
    res.json(preguntas.map(({ answer, ...info }) => info)); // mostra les preguntes SENSE la resposta
  });

  router.use("/preguntes", preguntaRoutes);

  router.get("/categoria", async (req, res) => {
    try {
      // num_preguntas indica quantes rondes pot demanar l'amfitrió com a màxim.
      const categories = await consulta(
        `SELECT c.id_categoria, c.nom_categoria,
                COUNT(p.id_pregunta) AS num_preguntas
         FROM CATEGORIA c
         LEFT JOIN PREGUNTA p ON p.id_categoria = c.id_categoria
         GROUP BY c.id_categoria, c.nom_categoria
         ORDER BY c.id_categoria`
      );

      // La categoria General és un comodí: pot fer servir qualsevol pregunta.
      const [{ total }] = await consulta(
        "SELECT COUNT(*) AS total FROM PREGUNTA"
      );

      res.json(
        categories.map((categoria) => ({
          ...categoria,
          num_preguntas:
            categoria.id_categoria === CATEGORIA_GENERAL
              ? Number(total)
              : Number(categoria.num_preguntas),
        }))
      );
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
        mode: sala.mode,
        partida,
      });
    } catch (error) {
      rooms.delete(sala.codi_partida);

      if (error.name === "ValidationError") {
        return res.status(400).json({ errors: error.issues });
      }

      console.error("[API] error en crear sala:", error.status ?? error.code ?? error.name);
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
      mode: sala.mode,
    });
  });
  return router;
}

module.exports = { crearSala, createRouter };