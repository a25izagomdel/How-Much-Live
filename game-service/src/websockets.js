// Lògica de la sala i de la partida per WebSocket.
// La sala viu en memòria, però cada pas important es persisteix a la BD:
//   - POST /api/rooms crea PARTIDA + RONDA + participant del host
//   - JOIN_ROOM crea la resta de PARTICIPANTS
//   - START_ROUND / ready obre la RONDA a BD
//   - SUBMIT_ANSWER crea RESPUESTA i calcula punts
//   - en tancar la RONDA es llegeixen posicions i punts de RESPUESTA

const { randomInt } = require("crypto");
const { WebSocketServer, WebSocket } = require("ws");
const PartidaService = require("./services/partida.service.js");
const ParticipantService = require("./services/participant.service.js");
const RondaService = require("./services/ronda.service.js");
const RespostaService = require("./services/resposta.service.js");
const RespostaRepository = require("./repositories/resposta.repository.js");
const { MODES, MODE_PER_DEFECTE, esModeValid } = require("./utils/modes.js");

const MISSATGE_ERROR_GENERIC = "Error intern del servidor";

// L'impostor rep el mateix rang (minimo/maximo) que la resta de jugadors,
// però sense enunciat, unitats ni identificador de la pregunta. El rang el
// omple cada ronda des de la pregunta real.
const PREGUNTA_IMPOSTOR_BASE = Object.freeze({
  id_pregunta: null,
  enunciat: null,
  unitat: null,
});

const preguntaImpostor = (preguntaReal) => ({
  ...PREGUNTA_IMPOSTOR_BASE,
  minimo: preguntaReal?.minimo ?? 0,
  maximo: preguntaReal?.maximo ?? 100,
});

const modeDeLaSala = (sala) => sala?.mode ?? MODE_PER_DEFECTE;

// L'impostor s'identifica per id_participant (estable), no per l'id de
// connexió (`p1`, `p2`), que canvia en reconectar i faria perdre el paper.
const esImpostor = (sala, jugador) =>
  modeDeLaSala(sala) === MODES.IMPOSTOR &&
  Boolean(jugador) &&
  sala.impostorId === jugador.id_participant;

// Tria un impostor entre els jugadors connectats (pot repetir en rondes
// consecutives). El servidor és l'única autoritat i no ho difon a tothom.
function triarImpostor(sala) {
  sala.impostorId = null;

  if (modeDeLaSala(sala) !== MODES.IMPOSTOR) return;

  const connectats = [...sala.jugadors.values()];
  if (connectats.length === 0) return;

  sala.impostorId = connectats[randomInt(connectats.length)].id_participant;
}

const dadesImpostor = (sala, jugador) =>
  esImpostor(sala, jugador) ? { es_impostor: true } : {};

// Només els errors de domini (AppError amb estat < 500) tenen un missatge
// públic; la resta pot contenir SQL o detalls interns i no s'ha de filtrar.
function missatgePublic(error) {
  return error && Number.isInteger(error.status) && error.status < 500
    ? error.message
    : MISSATGE_ERROR_GENERIC;
}

function hostnameDeCapcalera(header) {
  const valor = String(header || "").trim().toLowerCase();
  if (valor === "::1") return valor;
  if (valor.startsWith("[")) {
    const fi = valor.indexOf("]");
    return fi > -1 ? valor.slice(1, fi) : "";
  }
  return valor.split(":")[0];
}

// Verificació d'origen del handshake: acceptem clients natius i tests sense
// Origin, el mateix hostname de la petició i els orígens extra de
// WS_ALLOWED_ORIGINS (separats per comes). En desenvolupament també s'accepten
// orígens loopback; en producció es rebutgen llevat que siguin el mateix host
// o estiguin explícitament a WS_ALLOWED_ORIGINS. La resta rep 403.
function verificarOrigen(info, callback) {
  const origin = info.origin || info.req?.headers?.origin;
  if (!origin) return callback(true);

  const permesos = String(process.env.WS_ALLOWED_ORIGINS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  if (permesos.includes(origin)) return callback(true);

  try {
    const url = new URL(origin);
    const host = hostnameDeCapcalera(info.req.headers.host);
    const origenHost = hostnameDeCapcalera(url.hostname);

    if (origenHost && origenHost === host) return callback(true);

    const esProduccio = String(process.env.NODE_ENV || "").toLowerCase() === "production";
    if (!esProduccio && ["localhost", "127.0.0.1", "::1"].includes(origenHost)) {
      return callback(true);
    }
  } catch {
    return callback(false, 403, "Forbidden");
  }

  return callback(false, 403, "Forbidden");
}

function connect(server, rooms) {
  const wss = new WebSocketServer({
    server,
    path: "/ws",
    verifyClient: verificarOrigen
  });

  const tempsVot = Number(process.env.VOTE_TIMEOUT_MS);
  const VOTE_TIMEOUT_MS = Number.isFinite(tempsVot) && tempsVot > 0
    ? tempsVot
    : 60_000;
  const TEMPS_RESULTATS = 8_000; // 8 segons mostrant el resultat de la ronda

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

  // El resultat és col·lectiu, però l'impostor no ha de veure l'enunciat ni
  // les unitats (ni tan sols en un snapshot després d'una recàrrega).
  const resultatsPer = (payload, impostor) =>
    payload && impostor
      ? {
          ...payload,
          enunciat: null,
          unitat: null,
          resposta_correcta: null,
          es_impostor: true,
        }
      : payload;

  // Cada jugador rep el seu propi payload: només l'impostor veu la versió
  // censurada i el senyal `es_impostor`; la resta no sap qui ho és.
  const avisarRonda = (sala, base) => {
    for (const jugador of sala.jugadors.values()) {
      const impostor = esImpostor(sala, jugador);

      enviar(jugador.ws, {
        ...base,
        payload: {
          ...base.payload,
          question: impostor
            ? preguntaImpostor(base.payload.question)
            : base.payload.question,
          ...dadesImpostor(sala, jugador),
        },
      });
    }
  };

  const avisarResultats = (sala, payload) => {
    for (const jugador of sala.jugadors.values()) {
      enviar(jugador.ws, {
        type: "ROUND_RESULTS",
        payload: resultatsPer(payload, esImpostor(sala, jugador)),
      });
    }
  };

  function error(ws, code, message) {
    enviar(ws, { type: "ERROR", payload: { code, message } });
  }

  // Dades dels comptadors que reben els clients. El deadline és absolut
  // (epoch ms) i `ara_servidor_ms` permet corregir el desfasament del rellotge
  // del client; la durada evita suposar 60 s en desplegaments configurats.
  // El servidor continua sent l'única autoritat: això és només informació.
  const dadesVot = (sala) => ({
    deadline_vot: sala.deadlineVot ?? null,
    durada_vot_ms: sala.duradaVot ?? VOTE_TIMEOUT_MS,
    ara_servidor_ms: Date.now(),
  });

  const dadesResultats = (sala) => ({
    deadline_resultats: sala.deadlineResultats ?? null,
    durada_resultats_ms: sala.duradaResultats ?? TEMPS_RESULTATS,
    ara_servidor_ms: Date.now(),
  });

  const dadesTemporitzadors = (sala) => ({
    ...dadesVot(sala),
    deadline_resultats: sala.deadlineResultats ?? null,
    durada_resultats_ms: sala.duradaResultats ?? TEMPS_RESULTATS,
  });

  // Estat de la sala que rep el frontend
  const estat = (sala) => ({
    type: "ROOM_STATE",
    payload: {
      codi_partida: sala.codi_partida,
      count: sala.jugadors.size,
      mode: modeDeLaSala(sala),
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

      // MAI loguejar el missatge sencer: JOIN_ROOM porta el token privat.
      console.log(
        `[WS] ${ws.jugador?.id ?? "?"} diu: ${msg?.type ?? "?"} ` +
          `${msg?.codi_partida ?? ""} ${msg?.id_participant ?? ""}`
      );

      try {
        if (msg.type === "JOIN_ROOM") return await onJoin(ws, msg);
        if (msg.type === "ready" || msg.type === "READY")
          return await onReady(ws, msg);
        if (msg.type === "SET_MODE") return onSetMode(ws, msg);
        if (msg.type === "START_ROUND") return await onStart(ws);
        if (msg.type === "SUBMIT_ANSWER") return await onAnswer(ws, msg);
        if (msg.type === "CLOSE_ROUND") return await onCloseRound(ws);
        if (msg.type === "NEW_GAME") return onNewGame(ws, msg);

        error(ws, "MESSAGE_TYPE_ERROR", `Tipus de missatge invàlid: ${msg.type}`);
      } catch (e) {
        console.error("[WS] error:", e.message);
        error(ws, "SERVER_ERROR", MISSATGE_ERROR_GENERIC);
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
      // El participant pot haver estat esborrat (o el token és d'una BD antiga).
      if (e.status === 404) {
        return error(
          ws,
          "PARTICIPANT_NOT_FOUND",
          "El participant ja no existeix; torna a entrar amb un nom"
        );
      }

      return error(ws, "JOIN_ERROR", missatgePublic(e));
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

    // Snapshot perquè el frontend pugui reprendre la pantalla correcta
    // després d'un F5: pregunta oberta, resultats o classificació final.
    const rondaOberta = sala.estat === "en curs" && !sala.rondaTancada;
    const rondaActual =
      sala.estat === "en curs" ? sala.preguntes[sala.ronda] : null;
    const impostor = esImpostor(sala, jugador);
    const pregunta =
      rondaOberta && rondaActual
        ? impostor
          ? preguntaImpostor(rondaActual)
          : {
              id_pregunta: rondaActual.id_pregunta,
              enunciat: rondaActual.enunciat,
              minimo: rondaActual.minimo,
              maximo: rondaActual.maximo,
              unitat: rondaActual.unitat,
            }
        : null;

    const resultats =
      sala.estat === "en curs" && sala.rondaTancada
        ? resultatsPer(sala.ultimsResultats, impostor)
        : null;

    const classificacioFinal =
      sala.estat === "acabada" ? sala.classificacioFinal : null;

    // Reprenem els comptadors abans d'enviar el snapshot perquè el `joined`
    // porti deadlines vàlids encara que la sala hagués quedat buida.
    if (esRejoin && rondaOberta && !sala.timerVot) {
      programarTancamentVot(sala);
    }

    if (
      esRejoin &&
      sala.estat === "en curs" &&
      sala.rondaTancada &&
      sala.ultimsResultats &&
      !sala.timer
    ) {
      sala.deadlineResultats = Date.now() + TEMPS_RESULTATS;
      sala.duradaResultats = TEMPS_RESULTATS;
      sala.timer = setTimeout(() => {
        seguentRonda(sala).catch((e) =>
          console.error("[WS] error en la següent ronda:", e.message)
        );
      }, TEMPS_RESULTATS);
    }

    enviar(ws, {
      type: "joined",
      payload: {
        playerId: jugador.id,
        id_participant: jugador.id_participant,
        codi_partida: sala.codi_partida,
        role: jugador.role,
        punts: jugador.punts,
        listo: jugador.listo,
        // El token només s'envia al propi participant.
        token: participant.rejoin_token,
        estat: sala.estat,
        ronda: sala.estat === "en curs" ? sala.ronda + 1 : 0,
        num_rondas: sala.preguntes.length,
        mode: modeDeLaSala(sala),
        ...dadesImpostor(sala, jugador),
        pregunta,
        jaHaRespost: sala.respostes.has(jugador.id),
        resultats,
        classificacioFinal,
        ...dadesTemporitzadors(sala),
      },
    });
    avisar(sala, estat(sala));

    // Si el host havia marxat sent l'únic jugador, la sala pot tornar a
    // tenir gent dins del període de gràcia sense cap host connectat.
    if (
      !sala.timerHost &&
      ![...sala.jugadors.values()].some((j) => j.role === "host")
    ) {
      sala.timerHost = setTimeout(() => {
        sala.timerHost = null;
        transferirHost(sala);
      }, TEMPS_GRACIA);
    }

    // Si la reconnexió completa la ronda, la tanquem.
    if (
      sala.estat === "en curs" &&
      !sala.rondaTancada &&
      sala.jugadors.size > 0 &&
      sala.respostes.size === sala.jugadors.size
    ) {
      await finalitzarRonda(sala);
    }
  }

  // Configuració de la partida: només l'amfitrió, només a la sala d'espera.
  function onSetMode(ws, msg) {
    const { sala, jugador } = ws;

    if (!sala || !jugador) {
      return error(ws, "MUST_ROOM", "Has d'unir-te a una sala");
    }
    if (jugador.role !== "host") {
      return error(ws, "NOT_HOST", "Només l'amfitrió pot canviar el mode");
    }
    if (sala.estat !== "esperant") {
      return error(ws, "MODE_LOCKED", "El mode només es pot canviar a la sala");
    }

    const mode = msg.mode ?? msg.payload?.mode;

    if (!esModeValid(mode)) {
      return error(ws, "MODE_INVALID", "Mode de joc no vàlid");
    }

    if (modeDeLaSala(sala) !== mode) {
      sala.mode = mode;
      sala.impostorId = null;
      avisar(sala, estat(sala));
    }
  }

  // Tancament manual de la ronda per part de l'amfitrió. No rep cap payload.
  async function onCloseRound(ws) {
    const { sala, jugador } = ws;

    if (!sala || !jugador) {
      return error(ws, "MUST_ROOM", "Has d'unir-te a una sala");
    }
    if (jugador.role !== "host") {
      return error(ws, "NOT_HOST", "Només l'amfitrió pot tancar la ronda");
    }
    if (sala.estat !== "en curs" || sala.rondaTancada || sala.tancantRonda) {
      return error(ws, "ROUND_NOT_ACTIVE", "No hi ha cap ronda activa");
    }

    await finalitzarRonda(sala);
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
      id_participant_host: nuevaSala.hostParticipantId,
      mode: modeDeLaSala(nuevaSala)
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
    sala.ultimsResultats = null;
    sala.deadlineResultats = null;
    sala.duradaResultats = null;

    if (sala.ronda >= sala.preguntes.length) {
      return acabarPartida(sala);
    }

    sala.respostes = new Map();
    sala.rondaTancada = false;
    sala.tancantRonda = false;

    clearTimeout(sala.timerVot);
    sala.timerVot = null;

    for (const j of sala.jugadors.values()) j.resposta = null;

    // Cada ronda es tria un impostor nou entre els connectats. En mode
    // clàssic no n'hi ha cap i el protocol no porta cap camp especial.
    triarImpostor(sala);

    // Avisem al front que tornem a estar en "pendents" abans de la nova pregunta
    avisar(sala, estat(sala));

    const p = sala.preguntes[sala.ronda];

    try {
      await rondaService.actualitzarEstat(p.id_ronda, "oberta");
    } catch (e) {
      console.error("[DB] no s'ha pogut obrir la ronda:", e.message);
    }

    // El deadline s'ha de fixar abans d'avisar: així `ROUND_STARTED` ja
    // porta el termini que després farà servir el timer del servidor.
    programarTancamentVot(sala, true);

    avisarRonda(sala, {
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
        ...dadesVot(sala),
      },
    });
  }

  async function onAnswer(ws, msg) {
    const { sala, jugador } = ws;

    if (!sala || !jugador) {
      return error(ws, "MUST_ROOM", "Has d'unir-te a una sala");
    }
    if (sala.estat !== "en curs" || sala.rondaTancada || sala.tancantRonda) {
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
    // L'impostor veu el mateix rang que tothom, així que la validació i la
    // puntuació són exactament les mateixes per a tots els jugadors.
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
      return error(ws, "ANSWER_ERROR", missatgePublic(e));
    }

    sala.respostes.set(jugador.id, { valor_estimat, at: Date.now() });
    jugador.resposta = valor_estimat;

    enviar(ws, {
      type: "ANSWER_RECEIVED",
      payload: { accepted: true },
    });

    avisar(sala, {
      type: "VOTE_PROGRESS",
      payload: {
        answered: sala.respostes.size,
        total: sala.jugadors.size,
        ...dadesVot(sala),
      },
    });
    // Tothom rep qui ha respost
    avisar(sala, estat(sala));

    if (sala.respostes.size === sala.jugadors.size) {
      await finalitzarRonda(sala);
    }
  }

  async function finalitzarRonda(sala) {
    // Guarda local: el timeout, l'última resposta i CLOSE_ROUND poden coincidir.
    if (sala.rondaTancada || sala.tancantRonda) return;
    sala.tancantRonda = true;

    const p = sala.preguntes[sala.ronda];
    let respostes;

    try {
      // RondaService.tancar bloqueja RONDA → PARTIDA → RESPUESTA, valida la
      // transició i retorna les respostes amb posició i punts recalculats.
      respostes = await rondaService.tancar(p.id_ronda);
    } catch (e) {
      // Compensació: si la BD falla, la ronda segueix oberta localment i
      // tornem a programar el tancament perquè no quedi penjada.
      console.error("[DB] no s'ha pogut tancar la ronda:", e.message);
      sala.tancantRonda = false;
      sala.rondaTancada = false;

      if (sala.estat === "en curs" && sala.jugadors.size > 0) {
        programarTancamentVot(sala, true);
        // El terme nou s'ha de notificar: si no, els clients veurien la
        // barra a zero mentre la ronda encara continua oberta.
        avisar(sala, {
          type: "VOTE_PROGRESS",
          payload: {
            answered: sala.respostes.size,
            total: sala.jugadors.size,
            ...dadesVot(sala),
          },
        });
      }

      avisar(sala, {
        type: "ERROR",
        payload: { code: "SERVER_ERROR", message: MISSATGE_ERROR_GENERIC }
      });
      return;
    }

    clearTimeout(sala.timerVot);
    sala.timerVot = null;
    sala.deadlineVot = null;
    // L'estat local només es marca com a tancat després de l'èxit a la BD.
    sala.tancantRonda = false;
    sala.rondaTancada = true;

    clearTimeout(sala.timer);
    sala.timer = null;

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

    sala.deadlineResultats = Date.now() + TEMPS_RESULTATS;
    sala.duradaResultats = TEMPS_RESULTATS;

    const payloadResultats = {
      id_ronda: p.id_ronda,
      nombre_ronda: sala.ronda + 1,
      enunciat: p.enunciat,
      resposta_correcta: p.resposta_correcta,
      unitat: p.unitat,
      results,
      classificacio: classificacio(sala),
      ...dadesResultats(sala),
    };

    // El guardem per poder-lo reenviar si algú recarrega la pàgina
    // durant els segons que els resultats són a la pantalla.
    sala.ultimsResultats = payloadResultats;

    avisarResultats(sala, payloadResultats);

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
    clearTimeout(sala.timerVot);
    sala.timerVot = null;
    sala.deadlineVot = null;
    sala.deadlineResultats = null;
    sala.duradaResultats = null;
    sala.ultimsResultats = null;
    sala.impostorId = null;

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

  const TEMPS_GRACIA = 60_000; // 60 segons per reconnectar-se a una sala buida

  // Temps límit de votació (VOTE_TIMEOUT_MS, 60 s per defecte). El termini es
  // desa a la sala: si la sala es buida, el comptador s'atura i en reconnectar
  // només es reprèn el temps restant (nouTermini = true obre un termini nou).
  function programarTancamentVot(sala, nouTermini = false) {
    clearTimeout(sala.timerVot);

    if (nouTermini || !sala.deadlineVot) {
      sala.deadlineVot = Date.now() + VOTE_TIMEOUT_MS;
      sala.duradaVot = VOTE_TIMEOUT_MS;
    }
    const restant = Math.max(0, sala.deadlineVot - Date.now());

    sala.timerVot = setTimeout(() => {
      sala.timerVot = null;

      if (
        sala.estat !== "en curs" ||
        sala.rondaTancada ||
        sala.tancantRonda ||
        sala.jugadors.size === 0
      ) return;

      sala.deadlineVot = null;
      finalitzarRonda(sala).catch((e) =>
        console.error("[WS] error en tancar la ronda per timeout:", e.message)
      );
    }, restant);
  }

  // Si el host no torna dins del període de gràcia, el rol passa al primer
  // jugador connectat perquè la sala no quedi bloquejada (ningú podria
  // iniciar la partida ni crear-ne una de nova).
  function transferirHost(sala) {
    const [nouHost] = sala.jugadors.values();
    if (!nouHost) return;

    sala.hostParticipantId = nouHost.id_participant;
    sala.hostId = nouHost.id;
    nouHost.role = "host";

    console.log(
      `[${sala.codi_partida}] host transferit a ${nouHost.nom} (${nouHost.id})`
    );
    avisar(sala, estat(sala));
  }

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
      // No eliminem la sala de seguida: un F5 tanca el socket vell i obre
      // el nou uns mil·lisegons després. Donem marge per reconnectar-se.
      clearTimeout(sala.timerHost);
      sala.timerHost = null;

      clearTimeout(sala.timer);
      sala.timer = null;
      // El termini de vot és absolut i es reprèn en reconnectar; el de
      // resultats s'atura i arrenca de nou amb 8 s complets en tornar.
      sala.deadlineResultats = null;
      sala.duradaResultats = null;
      clearTimeout(sala.timerVot);
      sala.timerVot = null;

      clearTimeout(sala.timerBuidor);
      sala.timerBuidor = setTimeout(async () => {
        if (sala.jugadors.size > 0) return;

        const jaAcabada = sala.estat === "acabada";
        sala.estat = "acabada";

        clearTimeout(sala.timer);
        sala.timer = null;
        clearTimeout(sala.timerVot);
        sala.timerVot = null;
        sala.deadlineVot = null;
        sala.deadlineResultats = null;
        rooms.delete(sala.codi_partida);

        if (!jaAcabada && sala.id_partida) {
          try {
            await partidaService.actualitzarEstat(sala.id_partida, "acabada");
          } catch (e) {
            console.error("[DB] no s'ha pogut tancar la partida:", e.message);
          }
        }

        return console.log(`[${sala.codi_partida}] sala eliminada (buida)`);
      });
    }
    
    if (sala.estat === "en curs" && !sala.rondaTancada) {
      avisar(sala, {
        type: "VOTE_PROGRESS",
        payload: {
          answered: sala.respostes.size,
          total: sala.jugadors.size,
          ...dadesVot(sala),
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

module.exports = { connect, verificarOrigen };
