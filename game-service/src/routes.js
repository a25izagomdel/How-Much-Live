// TODO: CREATE THE ROUTES WITH EXPRESS:
//  HTTP
//    * - POST api/room (crear la sala)
//    * - GET api/questions (veure al navegador les preguntes)
//    * - GET api/room
//    * - GET api/room/:id (existeix la sala?)
//    * - GET api/health (veure l'estat del servidor)
const express = require("express");
const { WebSocket } = require("ws");
const preguntas = require("./data/questions.json");
const partidaRoutes = require("./routes/partida.routes.js");
const rondaRoutes = require("./routes/ronda.routes.js");
const participantRoutes = require("./routes/participant.routes.js");
const respostaRoutes = require("./routes/resposta.routes.js");
const imageRoutes = require("./routes/image.routes.js");
const PartidaService = require("./services/partida.service.js");
const ParticipantService = require("./services/participant.service.js");
const RondaRepository = require("./repositories/ronda.repository.js");

const categoryRoutes = require("./routes/category.routes.js");
const preguntaRoutes = require("./routes/pregunta.routes.js");

const { consulta } = require("./utils/pool.js");
const { enviarError } = require("./utils/http-error.js");
const AppError = require("./utils/app-error.js");
const { adminConfigured } = require("./middleware/admin.js");
const {
  CrearPartidaDTO,
  ActualitzarPartidaDTO,
  PartidaResponseDTO,
} = require("./dtos/partida.dto.js");
const { RondaResponseDTO } = require("./dtos/ronda.dto.js");
const { MODE_PER_DEFECTE, esModeValid } = require("./utils/modes.js");
const { generarCodiPartida } = require("./utils/codi.js");

// Categoria comodí creada a database/init.sql: qualsevol pregunta és vàlida.
const CATEGORIA_GENERAL = 8;

const partidaService = new PartidaService({ generarCodi: generarCodiPartida });
const participantService = new ParticipantService();
const rondaRepository = new RondaRepository();

function crearSala(rooms) {
  let codi_partida;
  do {
    codi_partida = generarCodiPartida();
  } while (rooms.has(codi_partida));

  const sala = {
    codi_partida,
    nom_partida: "",
    jugadors: new Map(),
    estat: "esperant",
    ronda: 0,
    num_rondas: 5,
    id_categoria: CATEGORIA_GENERAL,
    num_participants: 5,
    preguntes: [],
    respostes: new Map(),
    mode: MODE_PER_DEFECTE,
    impostorId: null,
    config: { category: CATEGORIA_GENERAL },
    tempsVotMs: null,
    tempsResultatsMs: null,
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

// El servei pot acabar triant un codi diferent del provisional en reservar-lo
// a BD: movem la clau del Map perquè la sala continuï sent trobable.
function sincronitzarCodiSala(rooms, sala, codiInicial) {
  if (sala.codi_partida === codiInicial) return;
  // Una altra sala pot estar encara amb aquest codi com a provisional: només
  // esborrem la clau si encara apunta a la nostra sala i no sobreescrivim una
  // clau ja ocupada per una creació concurrent.
  if (rooms.get(codiInicial) === sala) rooms.delete(codiInicial);
  if (!rooms.has(sala.codi_partida)) rooms.set(sala.codi_partida, sala);
}

function difondreEstatSala(sala) {
  const payload = {
    type: "ROOM_STATE",
    payload: {
      codi_partida: sala.codi_partida,
      nom_partida: sala.nom_partida ?? "",
      id_categoria: sala.id_categoria ?? CATEGORIA_GENERAL,
      num_rondas: sala.num_rondas,
      num_participants: sala.num_participants ?? 5,
      temps_vot_segons: sala.tempsVotMs ? Math.round(sala.tempsVotMs / 1000) : null,
      temps_resultats_segons: sala.tempsResultatsMs
        ? Math.round(sala.tempsResultatsMs / 1000)
        : null,
      count: sala.jugadors.size,
      answered: sala.respostes.size,
      mode: sala.mode ?? MODE_PER_DEFECTE,
      jugadors: [...sala.jugadors.values()].map((j) => ({
        playerId: j.id,
        id_participant: j.id_participant,
        nom: j.nom,
        role: j.role,
        listo: j.listo ?? false,
        punts: j.punts ?? 0,
        haRespost: j.resposta != null,
      })),
    },
  };

  const missatge = JSON.stringify(payload);
  for (const jugador of sala.jugadors.values()) {
    if (jugador.ws && jugador.ws.readyState === WebSocket.OPEN) {
      jugador.ws.send(missatge);
    }
  }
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
    const error = new Error("Dades de partida no vàlides");
    error.name = "ValidationError";
    error.issues = validation.error.issues;
    throw error;
  }

  // El codi definitiu només es coneix després de la reserva transaccional.
  const partida = await partidaService.create(validation.data, nom, {
    reservarCodi: true
  });

  sala.codi_partida = partida.codi_partida;
  sala.id_partida = partida.id_partida;
  sala.nom_partida = typeof body.nom_partida === "string" ? body.nom_partida.trim().slice(0, 60) : "";
  sala.id_categoria = partida.id_categoria;
  sala.config.category = partida.id_categoria;
  sala.num_participants = partida.num_participants;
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
    // La clau provisional és la que cal esborrar si la creació falla o si el
    // servei acaba triant un codi diferent.
    const codiInicial = sala.codi_partida;

    try {
      const { partida, host } = await crearPartida(req.body ?? {}, sala);
      sincronitzarCodiSala(rooms, sala, codiInicial);

      res.status(201).json({
        codi_partida: sala.codi_partida,
        id_participant: host?.id_participant ?? null,
        // Token privat per reconnectar-se com a host.
        token: host?.rejoin_token ?? null,
        mode: sala.mode,
        partida,
      });
    } catch (error) {
      rooms.delete(codiInicial);

      if (error.name === "ValidationError") {
        return res.status(400).json({ errors: error.issues });
      }

      // Les dades de domini (AppError) són segures de loguejar; els errors de
      // BD només exposen codi i stack, mai SQL ni valors ni tokens.
      const codi = error.status ?? error.code ?? error.parent?.code ?? error.original?.code ?? error.name;
      const missatge = error instanceof AppError ? error.message : "error intern (detalls ocults)";
      console.error("[API] error en crear sala:", codi, missatge, error.stack ?? "");
      return enviarError(res, error);
    }
  });

  router.get("/rooms/:id", (req, res) => {
    const sala = rooms.get(req.params.id.toUpperCase());
    if (!sala) return res.status(404).json({ error: "La sala no existeix" });
    res.json({
      codi_partida: sala.codi_partida,
      nom_partida: sala.nom_partida ?? "",
      estat: sala.estat,
      count: sala.jugadors.size,
      hostId: sala.hostId,
      mode: sala.mode,
      id_categoria: sala.id_categoria ?? CATEGORIA_GENERAL,
      num_rondas: sala.num_rondas,
      num_participants: sala.num_participants ?? 5,
      temps_vot_segons: sala.tempsVotMs ? Math.round(sala.tempsVotMs / 1000) : null,
      temps_resultats_segons: sala.tempsResultatsMs
        ? Math.round(sala.tempsResultatsMs / 1000)
        : null,
    });
  });

  // Actualitza la configuració de la sala i de la partida a BD mentre està en espera.
  router.put("/rooms/:id", async (req, res) => {
    try {
      const codi = req.params.id.toUpperCase();
      const sala = rooms.get(codi);
      if (!sala) {
        return res.status(404).json({ error: "La sala no existeix" });
      }

      if (sala.estat !== "esperant") {
        return res.status(409).json({
          error: "Només es pot editar la partida abans de començar",
        });
      }

      const token = String(req.headers["x-rejoin-token"] || "").trim();
      let esHostAutoritzat = Boolean(token && sala.hostToken && token === sala.hostToken);

      // Si el rol d'amfitrió s'ha transferit a un altre jugador, validem el seu token.
      if (!esHostAutoritzat && token && sala.hostId) {
        const hostActual = sala.jugadors.get(sala.hostId);
        if (hostActual?.id_participant) {
          const participantHost = await participantService.getById(hostActual.id_participant);
          esHostAutoritzat = Boolean(
            participantHost?.rejoin_token && participantHost.rejoin_token === token
          );
        }
      }

      if (!esHostAutoritzat) {
        return res.status(403).json({
          error: "Només l'amfitrió pot editar la partida",
        });
      }

      const body = req.body ?? {};
      const mode = body.mode ?? sala.mode ?? MODE_PER_DEFECTE;
      if (!esModeValid(mode)) {
        return res.status(400).json({ error: "Mode de joc no vàlid" });
      }

      const nomPartida =
        body.nom_partida !== undefined
          ? String(body.nom_partida ?? "").trim()
          : (sala.nom_partida ?? "");

      if (nomPartida.length > 60) {
        return res.status(400).json({
          error: "El nom de la partida no pot superar els 60 caràcters",
        });
      }

      let tempsVotMs = sala.tempsVotMs ?? null;
      if (body.temps_vot_segons !== undefined) {
        if (body.temps_vot_segons === null || body.temps_vot_segons === "") {
          tempsVotMs = null;
        } else {
          const segons = Number(body.temps_vot_segons);
          if (!Number.isInteger(segons) || segons < 5 || segons > 300) {
            return res.status(400).json({
              error: "El temps per pregunta ha de ser un enter entre 5 i 300 segons",
            });
          }
          tempsVotMs = segons * 1000;
        }
      }

      let tempsResultatsMs = sala.tempsResultatsMs ?? null;
      if (body.temps_resultats_segons !== undefined) {
        if (body.temps_resultats_segons === null || body.temps_resultats_segons === "") {
          tempsResultatsMs = null;
        } else {
          const segons = Number(body.temps_resultats_segons);
          if (!Number.isInteger(segons) || segons < 3 || segons > 60) {
            return res.status(400).json({
              error: "El temps de resultats ha de ser un enter entre 3 i 60 segons",
            });
          }
          tempsResultatsMs = segons * 1000;
        }
      }

      const dadesBD = {
        id_categoria: Number(body.id_categoria ?? sala.id_categoria ?? CATEGORIA_GENERAL),
        num_rondas: Number(body.num_rondas ?? sala.num_rondas ?? 5),
        num_participants: Number(body.num_participants ?? sala.num_participants ?? 5),
        ...(Array.isArray(body.preguntes_ids)
          ? { preguntes_ids: body.preguntes_ids.map(Number) }
          : {}),
      };

      const validation = ActualitzarPartidaDTO.safeParse(dadesBD);
      if (!validation.success) {
        return res.status(400).json({ errors: validation.error.issues });
      }

      if (validation.data.num_participants < sala.jugadors.size) {
        return res.status(400).json({
          error: `El màxim de participants no pot ser menor que els jugadors connectats (${sala.jugadors.size}).`,
        });
      }

      const partidaActualitzada = await partidaService.update(
        sala.id_partida,
        validation.data
      );

      const files = await rondaRepository.findPreguntesByPartida(sala.codi_partida);

      sala.nom_partida = nomPartida;
      sala.id_categoria = partidaActualitzada.id_categoria;
      sala.config.category = partidaActualitzada.id_categoria;
      sala.num_rondas = partidaActualitzada.num_rondas;
      sala.num_participants = partidaActualitzada.num_participants;
      sala.mode = mode;
      sala.impostorId = null;
      sala.tempsVotMs = tempsVotMs;
      sala.tempsResultatsMs = tempsResultatsMs;
      clearTimeout(sala.timerVot);
      sala.timerVot = null;
      sala.deadlineVot = null;
      sala.duradaVot = null;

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

      difondreEstatSala(sala);

      const respostaPartida = PartidaResponseDTO(partidaActualitzada);
      respostaPartida.rondes = partidaActualitzada.rondes.map(RondaResponseDTO);

      return res.json({
        codi_partida: sala.codi_partida,
        nom_partida: sala.nom_partida,
        mode: sala.mode,
        id_categoria: sala.id_categoria,
        num_rondas: sala.num_rondas,
        num_participants: sala.num_participants,
        temps_vot_segons: sala.tempsVotMs ? Math.round(sala.tempsVotMs / 1000) : null,
        temps_resultats_segons: sala.tempsResultatsMs
          ? Math.round(sala.tempsResultatsMs / 1000)
          : null,
        partida: respostaPartida,
      });
    } catch (error) {
      console.error("[API] error en actualitzar sala:", error.status ?? error.code ?? error.name);
      return enviarError(res, error);
    }
  });
  return router;
}

module.exports = { crearSala, sincronitzarCodiSala, createRouter };