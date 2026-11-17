// Lògica de la sala i de la partida per WebSocket.
// La sala viu en memòria, però cada pas important es persisteix a la BD:
//   - POST /api/rooms crea PARTIDA + RONDA + participant del host
//   - JOIN_ROOM crea la resta de PARTICIPANTS
//   - START_ROUND / ready obre la RONDA a BD
//   - SUBMIT_ANSWER crea RESPUESTA i calcula punts
//   - en tancar la RONDA es llegeixen posicions i punts de RESPUESTA

const { WebSocketServer, WebSocket } = require("ws");
const PartidaService = require("./services/partida.service.js");
const ParticipantService = require("./services/participant.service.js");
const RondaService = require("./services/ronda.service.js");
const RespostaService = require("./services/resposta.service.js");
const RespostaRepository = require("./repositories/resposta.repository.js");

function connect(server, rooms) {
  const wss = new WebSocketServer({ server });

  const partidaService = new PartidaService();
  const participantService = new ParticipantService();
  const rondaService = new RondaService();
  const respostaService = new RespostaService();
  const respostaRepository = new RespostaRepository();

  let contador = 0;

  // Enviar missatge
  const enviar = (ws, payload) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
  };

  // Broadcast als jugadors
  const avisar = (sala, payload) => {
    for (const jugador of sala.jugadors.values()) enviar(jugador.ws, payload);
  };

  function error(ws, code, message) {
    enviar(ws, { type: "ERROR", payload: { code, message } });
  }

  // Estat de la sala que rep el frontend
  const estat = (sala) => ({
    type: "ROOM_STATE",
    payload: {
      codi_partida: sala.codi_partida,
      count: sala.jugadors.size,
      jugadors: [...sala.jugadors.values()].map((j) => ({
        playerId: j.id,
        id_participant: j.id_participant,
        nom: j.nom,
        role: j.role,
        listo: j.listo ?? false,
        punts: j.punts ?? 0,
        haRespost: j.resposta != null
      })),
    },
  });

  const classificacio = (sala) =>
    [...sala.jugadors.values()]
      .sort((a, b) => b.punts - a.punts)
      .map((j, i) => ({
        posicio: i + 1,
        playerId: j.id,
        id_participant: j.id_participant,
        nom: j.nom,
        punts: j.punts,
      }));

  wss.on("connection", (ws) => {
    ws.jugador = null;
    ws.sala = null;

    ws.on("message", async (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return enviar(ws, {
          type: "ERROR",
          payload: { code: "ERROR_JSON", message: "JSON invàlid" },
        });
      }

      console.log(`[WS] ${ws.jugador?.id ?? "?"} diu:`, msg);

      try {
        if (msg.type === "JOIN_ROOM") return await onJoin(ws, msg);
        if (msg.type === "ready" || msg.type === "READY")
          return await onReady(ws, msg);
        if (msg.type === "START_ROUND") return await onStart(ws);
        if (msg.type === "SUBMIT_ANSWER") return await onAnswer(ws, msg);
        if (msg.type === "NEW_GAME") return onNewGame(ws, msg);

        error(ws, "MESSAGE_TYPE_ERROR", `Tipus de missatge invàlid: ${msg.type}`);
      } catch (e) {
        console.error("[WS] error:", e);
        error(ws, "SERVER_ERROR", e.message);
      }
    });

    ws.on("close", () => {
      onClose(ws).catch((e) => console.error("[WS] close error:", e.message));
    });
    ws.on("error", (err) => console.error("[WS] error:", err.message));
  });

  async function onJoin(ws, msg) {
    if (ws.sala) {
      return error(ws, "ROOM_ALREADY_JOIN", "Ja ets dins una sala");
    }

    const codi_partida = String(msg.codi_partida || "").toUpperCase();
    const sala = rooms.get(codi_partida);

    if (!sala) {
      return error(
        ws,
        "ROOM_NOT_FOUND",
        `La sala ${codi_partida} no existeix`
      );
    }

    if (sala.estat === "acabada") {
      return error(ws, "GAME_FINISHED", "La partida ja ha acabat");
    }

    const nom = msg.nom ? String(msg.nom).trim() : "";
    if (!nom && !msg.id_participant) {
      return error(ws, "NAME_REQUIRED", "Cal indicar un nom");
    }

    let participant;
    let esRejoin = false;

    try {
      if (msg.id_participant) {
        // El host ja es va crear a POST /api/rooms.
        participant = await participantService.getById(
          Number(msg.id_participant)
        );

        if (participant.codi_partida !== sala.codi_partida) {
          return error(
            ws,
            "PARTICIPANT_MISMATCH",
            "El participant no pertany a aquesta sala"
          );
        }
        esRejoin = true;
      } else {
        const existeix = await participantService.getByNom(sala.codi_partida, nom)

        if (existeix) {
          participant = existeix
          esRejoin = true
        } else {
          if (sala.estat !== "esperant") {
            return error(ws, "GAME_STARTED", "La partida ja ha començat")
          }
          participant = await participantService.create({
            nom,
            codi_partida: sala.codi_partida,
          });
        }
      }
    } catch (e) {
      return error(ws, "JOIN_ERROR", e.message);
    }

    let anterior = null

    // Si el participant ja tenia una connexió oberta, la substituïm.
    for (const [id, j] of sala.jugadors) {
      if (j.id_participant === participant.id_participant) {
        anterior = j
        sala.jugadors.delete(id);
        break;
      }
    }

    const role =
      participant.id_participant === sala.hostParticipantId ? "host" : "player";

    const jugador = {
      id: anterior?.id ?? `p${++contador}`,
      id_participant: participant.id_participant,
      nom: participant.nom,
      role,
      listo: anterior?.listo ?? false,
      punts: anterior?.punts ?? 0,
      resposta: anterior?.resposta ?? null,
      ws,
    };

    sala.jugadors.set(jugador.id, jugador);
    if (role === "host") sala.hostId = jugador.id;

    ws.jugador = jugador;
    ws.sala = sala;

    // Tanquem la connexió anterior i el canviem pel nou
    if (anterior?.ws && anterior.ws !== ws) {
      anterior.ws.jugador = null
      anterior.ws.sala = null

      try {
        anterior.ws.close()
      } catch {}
    }

    console.log(
      `[${sala.codi_partida}] ${esRejoin ? "reentra" : "entra"} ${jugador.nom} (${jugador.id}) → ${sala.jugadors.size} connectats`
    );

    enviar(ws, {
      type: "joined",
      payload: {
        playerId: jugador.id,
        id_participant: jugador.id_participant,
        codi_partida: sala.codi_partida,
        role: jugador.role,
        punts: jugador.punts,
        listo: jugador.listo,
      },
    });
    avisar(sala, estat(sala));
  }

  function onNewGame(ws, msg) {
  const salaAnterior = ws.sala;
  const jugador = ws.jugador;

  if (!salaAnterior || !jugador) {
    return error(ws, "NOT_IN_ROOM", "No estàs dins cap sala");
  }

  if (jugador.role !== "host") {
    return error(ws, "NOT_HOST", "Només l'amfitrió pot crear una nova partida");
  }

  const nuevoCodigo = String(msg.codi_partida || "").toUpperCase();
  const nuevaSala = rooms.get(nuevoCodigo);

  if (!nuevaSala || nuevaSala.estat !== "esperant") {
    return error(ws, "NEW_ROOM_NOT_FOUND", "La nova sala no existeix");
  }

  avisar(salaAnterior, {
    type: "NEW_GAME",
    payload: {
      codi_partida: nuevoCodigo,
      id_participant_host: nuevaSala.hostParticipantId
    }
  });

  console.log(
    `[${salaAnterior.codi_partida}] nova partida creada: ${nuevoCodigo}`
  );
}

  async function onReady(ws, msg) {
    const { sala, jugador } = ws;

    if (!sala || !jugador) {
      return error(ws, "MUST_ROOM", "Has d'unir-te a una sala");
    }

    if (sala.estat !== "esperant") return;

    jugador.listo = Boolean(msg.ready);
    avisar(sala, estat(sala));

    const jugadors = [...sala.jugadors.values()];
    const hiHaHost = jugadors.some((j) => j.role === "host");

    if (hiHaHost && jugadors.length > 0 && jugadors.every((j) => j.listo)) {
      await iniciarPartida(sala);
    }
  }

  async function iniciarPartida(sala) {
    if (sala.estat !== "esperant") return;
    if (sala.preguntes.length === 0) {
      return avisar(sala, {
        type: "ERROR",
        payload: {
          code: "EMPTY_QUESTION",
          message: "No hi ha preguntes per aquesta categoria",
        },
      });
    }

    sala.estat = "en curs";
    sala.ronda = -1;

    try {
      await partidaService.actualitzarEstat(sala.id_partida, "en curs");
    } catch (e) {
      console.error("[DB] no s'ha pogut iniciar la partida:", e.message);
    }

    await seguentRonda(sala);
  }

  async function onStart(ws) {
    const { sala, jugador } = ws;

    if (!sala || !jugador) {
      return error(ws, "MUST_ROOM", "Has d'unir-te a una sala");
    }
    if (jugador.role !== "host") {
      return error(ws, "NOT_HOST", "Només l'amfitrió pot iniciar la partida");
    }
    if (sala.estat !== "esperant") {
      return error(ws, "GAME_INIT", "La partida ja està començada");
    }

    await iniciarPartida(sala);
  }

  async function seguentRonda(sala) {
    sala.ronda++;

    if (sala.ronda >= sala.preguntes.length) {
      return acabarPartida(sala);
    }

    sala.respostes = new Map();
    sala.rondaTancada = false;

    for (const j of sala.jugadors.values()) j.resposta = null;

    // Avisem al front que tornem a estar en "pendents" abans de la nova pregunta
    avisar(sala, estat(sala));

    const p = sala.preguntes[sala.ronda];

    try {
      await rondaService.actualitzarEstat(p.id_ronda, "oberta");
    } catch (e) {
      console.error("[DB] no s'ha pogut obrir la ronda:", e.message);
    }

    avisar(sala, {
      type: "ROUND_STARTED",
      payload: {
        nombre_ronda: sala.ronda + 1,
        num_rondas: sala.preguntes.length,
        question: {
          id_pregunta: p.id_pregunta,
          enunciat: p.enunciat,
          minimo: p.minimo,
          maximo: p.maximo,
          unitat: p.unitat,
        },
      },
    });
  }

  async function onAnswer(ws, msg) {
    const { sala, jugador } = ws;

    if (!sala || !jugador) {
      return error(ws, "MUST_ROOM", "Has d'unir-te a una sala");
    }
    if (sala.estat !== "en curs" || sala.rondaTancada) {
      return error(ws, "ROUND_NOT_ACTIVE", "No hi ha cap ronda activa");
    }
    if (sala.respostes.has(jugador.id)) {
      return error(ws, "ALREADY_ANSWERED", "Ja s'ha respost la pregunta");
    }

    const p = sala.preguntes[sala.ronda];
    const valor_estimat = Math.round(Number(msg.valor_estimat));

    if (!Number.isFinite(valor_estimat)) {
      return error(ws, "TYPE_NUM", "Valor no numèric");
    }
    if (valor_estimat < p.minimo || valor_estimat > p.maximo) {
      return error(
        ws,
        "MIN_MAX",
        `Ha d'estar entre ${p.minimo} i ${p.maximo}`
      );
    }

    try {
      await respostaService.create({
        id_participant: jugador.id_participant,
        id_ronda: p.id_ronda,
        valor_estimat,
      });
    } catch (e) {
      return error(ws, "ANSWER_ERROR", e.message);
    }

    sala.respostes.set(jugador.id, { valor_estimat, at: Date.now() });
    jugador.resposta = valor_estimat;

    enviar(ws, {
      type: "ANSWER_RECEIVED",
      payload: { accepted: true },
    });

    avisar(sala, {
      type: "VOTE_PROGRESS",
      payload: { answered: sala.respostes.size, total: sala.jugadors.size },
    });
    // Tothom rep qui ha respost
    avisar(sala, estat(sala));

    if (sala.respostes.size === sala.jugadors.size) {
      await finalitzarRonda(sala);
    }
  }

  async function finalitzarRonda(sala) {
    if (sala.rondaTancada) return;
    sala.rondaTancada = true;

    clearTimeout(sala.timer);
    sala.timer = null;

    const p = sala.preguntes[sala.ronda];
    let respostes = [];

    try {
      // En tancar la ronda, RondaService recalcula posició i punts a RESPUESTA.
      await rondaService.actualitzarEstat(p.id_ronda, "tancada");
      respostes = await respostaRepository.findByRonda(p.id_ronda);
    } catch (e) {
      console.error("[DB] no s'ha pogut tancar la ronda:", e.message);
    }

    const perParticipant = new Map(
      respostes.map((r) => [r.id_participant, r])
    );

    const results = [...sala.jugadors.values()].map((j) => {
      const r = perParticipant.get(j.id_participant);
      const valor_estimat = r
        ? r.valor_estimat
        : sala.respostes.get(j.id)?.valor_estimat ?? null;
      const punts = r ? r.punts : 0;

      j.punts += punts;

      return {
        playerId: j.id,
        id_participant: j.id_participant,
        nom: j.nom,
        valor_estimat,
        punts,
        posicio: r ? r.posicio : null,
        total: j.punts,
      };
    });

    // Primer els qui han respost (per posició), després la resta.
    results.sort((a, b) => {
      if (a.posicio === null && b.posicio === null) return b.total - a.total;
      if (a.posicio === null) return 1;
      if (b.posicio === null) return -1;
      return a.posicio - b.posicio;
    });

    avisar(sala, {
      type: "ROUND_RESULTS",
      payload: {
        id_ronda: p.id_ronda,
        nombre_ronda: sala.ronda + 1,
        enunciat: p.enunciat,
        resposta_correcta: p.resposta_correcta,
        unitat: p.unitat,
        results,
        classificacio: classificacio(sala),
      },
    });

    sala.timer = setTimeout(() => {
      seguentRonda(sala).catch((e) =>
        console.error("[WS] error en la següent ronda:", e.message)
      );
    }, TEMPS_RESULTATS);
  }

  async function acabarPartida(sala) {
    sala.estat = "acabada";
    clearTimeout(sala.timer);
    sala.timer = null;

    try {
      await partidaService.actualitzarEstat(sala.id_partida, "acabada");
    } catch (e) {
      console.error("[DB] no s'ha pogut acabar la partida:", e.message);
    }

    avisar(sala, {
      type: "GAME_FINISH",
      payload: { classificacio: classificacio(sala) },
    });
  }

  const TEMPS_RESULTATS = 8_000; // 8 segons mostrant el resultat de la ronda

  async function onClose(ws) {
    const { sala, jugador } = ws;
    if (!sala || !jugador) return;

    // Verifiquem si el jugador a fet una reconnexió, si es així no fem res
    const actual = sala.jugadors.get(jugador.id)
    if (!actual || actual.ws !== ws) return

    sala.jugadors.delete(jugador.id);

    ws.sala = null;
    ws.jugador = null;

    console.log(
      `[${sala.codi_partida}] surt ${jugador.nom} (${jugador.id}) → queden ${sala.jugadors.size}`
    );

    if (sala.jugadors.size === 0) {
      rooms.delete(sala.codi_partida);

      if (sala.estat !== "acabada" && sala.id_partida) {
        try {
          await partidaService.actualitzarEstat(sala.id_partida, "acabada");
        } catch (e) {
          console.error("[DB] no s'ha pogut tancar la partida:", e.message);
        }
      }

      return console.log(`[${sala.codi_partida}] sala eliminada (buida)`);
    }

    if (sala.estat === "en curs" && !sala.rondaTancada) {
      avisar(sala, {
        type: "VOTE_PROGRESS",
        payload: {
          answered: sala.respostes.size,
          total: sala.jugadors.size,
        },
      });

      if (sala.respostes.size >= sala.jugadors.size) {
        await finalitzarRonda(sala);
      }
    }

    avisar(sala, estat(sala));
  }

  return wss;
}

module.exports = { connect };
