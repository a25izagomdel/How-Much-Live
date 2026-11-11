// TODO: CREATE THE CONEXIONS FOR THE CLIENTS TO JOIN A ROOM, ...
// - Logica de la sala (DONE)
//  * Carregar las preguntas / respuestas
//  * Client entra / abandona
// !- Logica de la ronda (IN PROGRESS)
//  * Comneça la ronda (function onStart)
//  * Servidor manda les preguntes
//  * Els clients envien la resposta
// !- Logica de puntuació (IN PROGRESS)
//  * Es calcula les puntuacions
//  * Mostra els resultats
//  * Ranking final

const { WebSocketServer, WebSocket } = require("ws");

function connect(server, rooms) {
  const wss = new WebSocketServer({ server });

  let contador = 0;

  // Enviar missatge
  const enviar = (ws, payload) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
  };

  // Broadcast als jugadors
  const avisar = (sala, payload) => {
    for (const jugador of sala.jugadors.values()) enviar(jugador.ws, payload);
  };

  // DEBUG de l'esatat de la sala
  const estat = (sala) => ({
    type: "ROOM_STATE",
    payload: {
      roomCode: sala.id,
      count: sala.jugadors.size,
      jugadors: [...sala.jugadors.values()].map((j) => ({
        id: j.id,
        name: j.nom,
        role: j.role,
        puntos: 0,
      })),
    },
  });

  wss.on("connection", (ws) => {
    ws.jugador = null;
    ws.sala = null;

    ws.on("message", (raw) => {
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

      if (msg.type === "JOIN_ROOM") return onJoin(ws, msg);
      if (msg.type === "START_ROUND") return onStart(ws);
      if (msg.type === "SUBMIT_ANSWER") return onAnswer(ws, msg);

      enviar(ws, {
        type: "ERROR",
        payload: {
          code: "MESSAGE_TYPE_ERROR",
          message: `Tipues de missatge inavlid: ${msg.type}`,
        },
      });
    });

    ws.on("close", () => onClose(ws));
    ws.on("error", (err) => console.error("[WS] error:", err.message));
  });

  function onJoin(ws, msg) {
    if (ws.sala)
      return enviar(ws, {
        type: "ERROR",
        payload: { code: "ROOM_ALREADY_JOIN", message: "Ja ets dins una sala" },
      });

    const code = String(msg.roomCode || "").toUpperCase();
    const sala = rooms.get(code);

    if (!sala)
      return enviar(ws, {
        type: "ERROR",
        payload: {
          code: "ROOM_NOT_FOUND",
          message: `La sala ${code} no existeix`,
        },
      });
    const role = sala.jugadors.size === 0 ? "host" : "player";
    const jugador = {
      id: `p${++contador}`,
      nom: msg.name ? String(msg.name) : `Jugador ${contador}`,
      role,
      punts: 0,
      resposta: null,
      ws,
    };
    sala.jugadors.set(jugador.id, jugador);
    if (role === "host"){
      sala.hostId = jugador.id;
    }
    ws.jugador = jugador;
    ws.sala = sala;

    // Mostra quina sala s'ha conectat el jugador amb el tamany de la sala
    console.log(
      `[${sala.id}] entra ${jugador.nom} (${jugador.id}) → ${sala.jugadors.size} connectats`,
    );

    enviar(ws, {
      type: "joined",
      payload: { playerId: jugador.id, roomCode: sala.id, role: jugador.role, },
    });
    avisar(sala, estat(sala));
  }
  // const TEMPS_RESPOSTA = 30_000; MODE DE JOC OPCIONAL AMB TEMPS
  const TEMPS_RESULTATS = 8_000; // 8 segons on es motra el resultat de la partida

  function onStart(ws) {
    const { sala, jugador } = ws;
    if (!sala) return error(ws, "MUST_ROOM", "Has de unirte a una SALA");
    if (jugador.id !== sala.hostId)
      return error(ws, "NOT_HOST", "Només l'amfitrió pot iniciar la partida");
    if (sala.estat !== "esperant")
      return error(ws, "GAME_INIT", "La partida JA està COMENÇADA");

    try {
      // !sala.preguntes = await obtenirPreguntes(sala.config); HA DE HAVER UNA FUNCIÓ PER LA QUAL S'OBTINGUIN LES PREGUNTES DESDE LA BBDD.
    } catch (e) {
      console.error("[DB]", e.message);
      return error(ws, "DB_ERROR", "No s'ha pogut carregar les preguntes");
    }
    if (sala.preguntes.length === 0)
      return error(
        ws,
        "EMPTY_QUESTION",
        "No hi ha preguntes per aquesta categoria",
      );
    sala.ronda = -1;
    seguentRonda(sala);
  }

  function seguentRonda(sala) {
    sala.ronda++;

    if (sala.ronda >= sala.preguntes.length) return acabarPartida(sala);

    sala.estat = "en curs";
    sala.respostes = new Map();

    for (const j of sala.jugadors.values()) j.resposta = null;

    const p = sala.preguntes[sala.ronda];

    // Obtenim la informació de les preguntes amb el obtenirPreguntes 
    avisar(sala, {
      type: "ROUND_STARTED",
      payload: {
        roundNumber: sala.ronda + 1,
        question: {
          id: p.id,
          text: p.text,
          min: p.min,
          max: p.max,
          unit: p.unit,
        },
      },
    });
  }

  function onAnswer(ws, msg) {
    const { sala, jugador } = ws;

    if (!sala || !jugador)
      return error(ws, "MUST_ROOM", "Has d'unirte a una sala");
    if (!sala || sala.estat !== "en curs")
      return error(ws, "ROUND_NOT_ACTIVE", "No hi ha cap ronda ACTIVA");
    if (sala.respostes.has(jugador.id))
      return error(ws, "ALREADY_ANSWERED", "Ja s'ha respost la pregunta");

    const p = sala.preguntes[sala.ronda];
    const value = Number(msg.value);

    if (!Number.isFinite(value))
      return error(ws, "TYPE_NUM", "Valor no numéric");

    if (value < p.min || value > p.max)
      return error(ws, "MIN_MAX", `Ha d'estar entre ${p.min} i ${p.max}`);

    sala.respostes.set(jugador.id, { value, at: Date.now() });
    jugador.resposta = value;

    enviar(ws, {
      type: "ANSWER_RECEIVED",
      payload: { accepted: true },
    });

    avisar(sala, {
      type: "VOTE_PROGRESS",
      payload: { answered: sala.respostes.size, total: sala.jugadors.size },
    });

    if (sala.respostes.size === sala.jugadors.size) finalitzarRonda(sala);
  }

  function finalitzarRonda(sala) {
    // ESTAT ENCARA EN CURS
    clearTimeout(sala.timer);
    sala.timer = null;
    const p = sala.preguntes[sala.ronda];
    const rang = p.max - p.min;

    if (!Number.isFinite(rang) || rang <= 0) {
      return error(ws, "INVALID_QUESTION", "Rang de pregunta no vàlid");
    }

    const results = [...sala.jugadors.values()].map((j) => {
      const value = sala.respostes.get(j.id)?.value ?? null;
      const punts =
        value === null
          ? 0
          : Math.max(
              0,
              Math.round(1000 * (1 - Math.abs(value - p.resposta) / rang)),
            );
      j.punts += punts;
      return { playerId: j.id, name: j.nom, value, punts, total: j.punts };
    });

    results.sort((a, b) => b.punts - a.punts);

    results.forEach((r, i) => {
      r.posicio = i + 1;
    });

    avisar(sala, {
      type: "ROUND_RESULTS",
      payload: {
        id: sala.ronda,
        answer: p.resposta,
        unit: p.unit,
        results,
        classificacio: classificacio(sala),
      },
    });
    sala.timer = setTimeout(() => seguentRonda(sala), TEMPS_RESULTATS);
  }

  function acabarPartida(sala) {
    sala.estat = "acabada";
    clearTimeout(sala.timer);
    sala.timer = null;
    avisar(sala, {
      type: "GAME_FINISH",
      payload: { classificacio: classificacio(sala) },
    });
  }

  const classificacio = (sala) =>
    [...sala.jugadors.values()]
      .sort((a, b) => b.punts - a.punts) // CANVIEM LA POSICIÓ DELS JUGADORS DEPENEN DE LA SEVA PUNTUACIÓ (de mayor a menor)
      .map((j, i) => ({
        posicio: i + 1,
        playerId: j.id,
        name: j.nom,
        punts: j.punts,
      }));

  const error = (ws, code, message) => {
    enviar(ws, { type: "ERROR", payload: { code, message } });
  };

  function onClose(ws) {
    const { sala, jugador } = ws;
    if (!sala || !jugador) return;

    sala.jugadors.delete(jugador.id);

    if (sala.estat === "en curs") {
      avisar(sala, {
        type: "VOTE_PROGRESS",
        payload: {
          answered: sala.respostes.size,
          total: sala.jugadors.size,
        },
      });

      if (sala.jugadors.size > 0 && sala.respostes.size >= sala.jugadors.size) {
        finalitzarRonda(sala);
      }
    }
    ws.sala = null;
    ws.jugador = null;

    console.log(
      `[${sala.id}] surt ${jugador.nom} (${jugador.id}) → queden ${sala.jugadors.size}`,
    );

    if (sala.jugadors.size === 0) {
      rooms.delete(sala.id);
      return console.log(`[${sala.id}] sala eliminada (buida)`);
    }
    avisar(sala, estat(sala));
  }
  return wss;
}

module.exports = { connect };
