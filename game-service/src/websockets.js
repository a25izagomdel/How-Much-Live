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
const RondaRepository = require("./repositories/ronda.repository.js");
const RespostaRepository = require("./repositories/resposta.repository.js");
const { UnsplashService } = require("./services/unsplash.service.js");
const { aBigInt } = require("./utils/bigint.js");
const { distanciaBigInt } = require("./utils/puntuacio.js");
const {
  ActualitzarRespostaDTO,
  valorEstimatPublic
} = require("./dtos/resposta.dto.js");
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
  // El rang és el mateix que per a tothom, però BIGINT s'ha de convertir
  // abans de viatjar al client (Vue/Unity) igual que a la pregunta real.
  minimo: valorEstimatPublic(preguntaReal?.minimo ?? 0),
  maximo: valorEstimatPublic(preguntaReal?.maximo ?? 100),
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

  // El mode contrarellotge té un termini propi més curt per pregunta. Igual que
  // VOTE_TIMEOUT_MS, es llegeix a l'arrencada i viu en memòria: no cal cap
  // columna nova ni cap missatge WS nou perquè el client ja rep `durada_vot_ms`.
  const tempsContrarellotge = Number(process.env.CONTRARELLOTGE_TIMEOUT_MS);
  const CONTRARELLOTGE_TIMEOUT_MS =
    Number.isFinite(tempsContrarellotge) && tempsContrarellotge > 0
      ? tempsContrarellotge
      : 8_000;
  const DURADA_VOT_PER_MODE = {
    [MODES.CLASIC]: VOTE_TIMEOUT_MS,
    [MODES.IMPOSTOR]: VOTE_TIMEOUT_MS,
    [MODES.CONTRARELLOTGE]: CONTRARELLOTGE_TIMEOUT_MS,
  };
  const duradaVotPerMode = (sala) =>
    sala?.tempsVotMs ?? DURADA_VOT_PER_MODE[modeDeLaSala(sala)] ?? VOTE_TIMEOUT_MS;

  const TEMPS_RESULTATS = 8_000; // 8 segons mostrant el resultat de la ronda
  const tempsResultatsPerSala = (sala) => sala?.tempsResultatsMs ?? TEMPS_RESULTATS;

  const partidaService = new PartidaService();
  const participantService = new ParticipantService();
  const rondaService = new RondaService();
  const respostaService = new RespostaService();
  const rondaRepository = new RondaRepository();
  const respostaRepository = new RespostaRepository();
  const unsplashService = new UnsplashService();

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
          // La distància de cada jugador també revelaria la resposta correcta.
          results: Array.isArray(payload.results)
            ? payload.results.map((r) => ({ ...r, distancia: null }))
            : payload.results,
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
    durada_vot_ms: sala.duradaVot ?? duradaVotPerMode(sala),
    ara_servidor_ms: Date.now(),
  });

  const dadesResultats = (sala) => ({
    deadline_resultats: sala.deadlineResultats ?? null,
    durada_resultats_ms: sala.duradaResultats ?? tempsResultatsPerSala(sala),
    ara_servidor_ms: Date.now(),
  });

  const dadesTemporitzadors = (sala) => ({
    ...dadesVot(sala),
    deadline_resultats: sala.deadlineResultats ?? null,
    durada_resultats_ms: sala.duradaResultats ?? tempsResultatsPerSala(sala),
  });

  // Estat de la sala que rep el frontend
  const estat = (sala) => ({
    type: "ROOM_STATE",
    payload: {
      codi_partida: sala.codi_partida,
      nom_partida: sala.nom_partida ?? "",
      id_categoria: sala.id_categoria ?? 8,
      num_rondas: sala.num_rondas ?? sala.preguntes.length,
      num_participants: sala.num_participants ?? 5,
      temps_vot_segons: sala.tempsVotMs ? Math.round(sala.tempsVotMs / 1000) : null,
      temps_resultats_segons: sala.tempsResultatsMs
        ? Math.round(sala.tempsResultatsMs / 1000)
        : null,
      count: sala.jugadors.size,
      answered: sala.respostes.size,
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

      // No imprimim el missatge sencer: les reconnexions inclouen el token
      // privat i no ha d'acabar als logs.
      console.log(`[WS] ${ws.jugador?.id ?? "?"} diu:`, {
        type: msg.type,
        codi_partida: msg.codi_partida,
        id_participant: msg.id_participant,
      });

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

    const nom = msg.nom ? String(msg.nom).trim() : "";
    const token = msg.token ? String(msg.token) : "";

    if (!nom && !msg.id_participant) {
      return error(ws, "NAME_REQUIRED", "Cal indicar un nom");
    }

    let participant;
    let esRejoin = false;

    try {
      if (msg.id_participant) {
        // Reconeixement: cal el id I el token privat del participant.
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

        if (!token) {
          return error(ws, "TOKEN_REQUIRED", "Cal el token de reconnexió");
        }

        if (
          !participant.rejoin_token ||
          participant.rejoin_token !== token
        ) {
          return error(
            ws,
            "INVALID_TOKEN",
            "Token de reconnexió incorrecte"
          );
        }

        esRejoin = true;
      } else {
        // Un nom nou només pot entrar mentre la partida no ha començat.
        if (sala.estat === "acabada") {
          return error(ws, "GAME_FINISHED", "La partida ja ha acabat");
        }

        if (sala.estat !== "esperant") {
          return error(ws, "GAME_STARTED", "La partida ja ha començat");
        }

        const existeix = await participantService.getByNom(
          sala.codi_partida,
          nom
        );

        if (existeix) {
          return error(
            ws,
            "NAME_IN_USE",
            "Aquest nom ja està en ús en aquesta sala; usa'n un altre"
          );
        }

        participant = await participantService.create({
          nom,
          codi_partida: sala.codi_partida,
        });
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

    // Algú ha tornat abans que expiri el període de gràcia de la sala.
    if (sala.timerBuidor) {
      clearTimeout(sala.timerBuidor);
      sala.timerBuidor = null;
    }

    let anterior = null;

    // Si el participant ja tenia una connexió oberta, la substituïm.
    for (const [id, j] of sala.jugadors) {
      if (j.id_participant === participant.id_participant) {
        anterior = j;
        sala.jugadors.delete(id);
        break;
      }
    }

    const role =
      participant.id_participant === sala.hostParticipantId ? "host" : "player";
    const rondaActual = sala.preguntes?.[sala.ronda] ?? null;

    // Punts consolidats: si el jugador encara és a memòria els conservem;
    // si ve d'una desconnexió, els reconstruïm de la BD.
    let punts = anterior?.punts ?? 0;
    let resposta = anterior?.resposta ?? null;
    let respostaActual = null;

    if (!anterior && esRejoin) {
      try {
        // Si la ronda actual encara és oberta, els seus punts es tornaran
        // a sumar en tancar-la: els exclouem per no comptar-los dos cops.
        const idRondaOberta =
          sala.estat === "en curs" && !sala.rondaTancada && rondaActual
            ? rondaActual.id_ronda
            : null;

        punts = await respostaRepository.sumPuntsByParticipant(
          participant.id_participant,
          idRondaOberta
        );

        if (sala.estat === "en curs" && rondaActual) {
          respostaActual = await respostaRepository.findByParticipantIRonda(
            participant.id_participant,
            rondaActual.id_ronda
          );
          if (respostaActual) {
            resposta = valorEstimatPublic(respostaActual.valor_estimat);
          }
        }
      } catch (e) {
        console.error(
          "[DB] no s'han pogut recuperar les dades del participant:",
          e.message
        );
      }
    }

    const jugador = {
      id: anterior?.id ?? `p${++contador}`,
      id_participant: participant.id_participant,
      nom: participant.nom,
      role,
      listo: anterior?.listo ?? false,
      punts,
      resposta,
      ws,
    };

    sala.jugadors.set(jugador.id, jugador);
    if (role === "host") {
      sala.hostId = jugador.id;
      // Si el host torna dins del període de gràcia, conserva el rol i
      // cancel·la la transferència que podia haver programat en tancar.
      clearTimeout(sala.timerHost);
      sala.timerHost = null;
    }

    // Si ja havia respost la ronda oberta, la recuperem a la memòria de la
    // sala perquè el comptador i el tancament automàtic siguin correctes.
    if (!anterior && respostaActual) {
      sala.respostes.set(jugador.id, {
        valor_estimat: valorEstimatPublic(respostaActual.valor_estimat),
        at: Date.now(),
      });
    }

    ws.jugador = jugador;
    ws.sala = sala;

    // Tanquem la connexió anterior i el canviem pel nou
    if (anterior?.ws && anterior.ws !== ws) {
      anterior.ws.jugador = null;
      anterior.ws.sala = null;

      try {
        anterior.ws.close();
      } catch {}
    }

    console.log(
      `[${sala.codi_partida}] ${esRejoin ? "reentra" : "entra"} ${jugador.nom} (${jugador.id}) → ${sala.jugadors.size} connectats`
    );

    // Snapshot perquè el frontend pugui reprendre la pantalla correcta
    // després d'un F5: pregunta oberta, resultats o classificació final.
    const rondaOberta = sala.estat === "en curs" && !sala.rondaTancada;
    const impostor = esImpostor(sala, jugador);
    const pregunta =
      rondaOberta && rondaActual
        ? impostor
          ? preguntaImpostor(rondaActual)
          : {
              id_pregunta: rondaActual.id_pregunta,
              enunciat: rondaActual.enunciat,
              // PREGUNTA.minimo/maximo són BIGINT: amb bigNumberStrings poden
              // arribar com a cadena i trencar l'aritmètica del client.
              minimo: valorEstimatPublic(rondaActual.minimo),
              maximo: valorEstimatPublic(rondaActual.maximo),
              unitat: rondaActual.unitat,
              imagen_url: rondaActual.imagen_url ?? null,
              imagen_alt: rondaActual.imagen_alt ?? null,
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
      const duradaRes = tempsResultatsPerSala(sala);
      sala.deadlineResultats = Date.now() + duradaRes;
      sala.duradaResultats = duradaRes;
      sala.timer = setTimeout(() => {
        seguentRonda(sala).catch((e) =>
          console.error("[WS] error en la següent ronda:", e.message)
        );
      }, duradaRes);
    }

    enviar(ws, {
      type: "joined",
      payload: {
        playerId: jugador.id,
        id_participant: jugador.id_participant,
        nom: jugador.nom,
        codi_partida: sala.codi_partida,
        nom_partida: sala.nom_partida ?? "",
        id_categoria: sala.id_categoria ?? 8,
        num_participants: sala.num_participants ?? 5,
        temps_vot_segons: sala.tempsVotMs ? Math.round(sala.tempsVotMs / 1000) : null,
        temps_resultats_segons: sala.tempsResultatsMs
          ? Math.round(sala.tempsResultatsMs / 1000)
          : null,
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
      // Només s'arriba aquí amb la sala esperant: no pot quedar cap termini
      // d'una ronda anterior que doni la durada vella a la partida nova.
      clearTimeout(sala.timerVot);
      sala.timerVot = null;
      sala.deadlineVot = null;
      sala.duradaVot = null;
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

    // Cada jugador rep el codi de la sala nova. L'id i el token del host
    // només s'envien al host: la resta no els necessita ni els ha de veure.
    for (const j of salaAnterior.jugadors.values()) {
      const esHost = j.role === "host";

      enviar(j.ws, {
        type: "NEW_GAME",
        payload: {
          codi_partida: nuevoCodigo,
          id_participant_host: esHost ? nuevaSala.hostParticipantId : null,
          token: esHost ? nuevaSala.hostToken : null,
          mode: modeDeLaSala(nuevaSala),
        },
      });
    }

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
    // La sala pot haver desaparegut mentre el timer de resultats esperava.
    if (sala.estat === "acabada" || !rooms.has(sala.codi_partida)) return;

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

    // La imatge és best-effort: un error d'Unsplash o de BD no pot deixar la
    // ronda sense timeout (seria el bloqueig que CORREGEIX aquesta branca).
    if (!p.imagen_url) {
      try {
        const imatge = await unsplashService.resoldreImatgePregunta(
          p,
          rondaRepository
        );
        p.imagen_url = imatge.imagen_url ?? null;
        p.imagen_alt = imatge.imagen_alt ?? null;
      } catch (e) {
        console.warn("[WS] imatge no resolta:", e.message);
        p.imagen_url = null;
        p.imagen_alt = null;
      }
    }

    // Durant l'await (fins a 4 s) la sala pot haver-se buidat o tancat.
    // No tornem a programar un timer sobre una sala que ja no existeix.
    if (
      sala.estat !== "en curs" ||
      !rooms.has(sala.codi_partida) ||
      sala.jugadors.size === 0
    ) return;

    // El deadline es fixa DESPRÉS de l'await i just abans d'avisar: així
    // `ROUND_STARTED` porta el termini complet i coincideix amb el timer.
    programarTancamentVot(sala, true);

    avisarRonda(sala, {
      type: "ROUND_STARTED",
      payload: {
        nombre_ronda: sala.ronda + 1,
        num_rondas: sala.preguntes.length,
        question: {
          id_pregunta: p.id_pregunta,
          enunciat: p.enunciat,
          // BIGINT → número quan és segur, cadena decimal només si el supera.
          minimo: valorEstimatPublic(p.minimo),
          maximo: valorEstimatPublic(p.maximo),
          unitat: p.unitat,
          imagen_url: p.imagen_url ?? null,
          imagen_alt: p.imagen_alt ?? null,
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

    // RESPUESTA.valor_estimat és BIGINT: s'accepta un enter segur o una cadena
    // decimal i es compara amb BigInt contra els límits de la pregunta.
    const validacio = ActualitzarRespostaDTO.safeParse({
      valor_estimat: msg.valor_estimat,
    });

    if (!validacio.success) {
      return error(ws, "TYPE_NUM", "Valor no numèric");
    }

    // L'impostor veu el mateix rang que tothom, així que la validació i la
    // puntuació són exactament les mateixes per a tots els jugadors.
    const valor_estimat = validacio.data.valor_estimat;
    const valorBig = aBigInt(valor_estimat);
    const minim = aBigInt(p.minimo);
    const maxim = aBigInt(p.maximo);

    if (valorBig === null) {
      return error(ws, "TYPE_NUM", "Valor no numèric");
    }
    if ((minim !== null && valorBig < minim) || (maxim !== null && valorBig > maxim)) {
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

    // El jugador pot haver-se desconnectat mentre es desava la resposta.
    // En aquest cas no la tornem a comptar a la sala: queda a la BD i es
    // recuperarà si es reconnecta.
    if (sala.jugadors.get(jugador.id) !== jugador) return;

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
      // Prioritzem el valor validat en memòria: mysql2 pot retornar BIGINT
      // grans com a Number i ja no podríem recuperar la precisió exacta.
      const valor_estimat = valorEstimatPublic(
        sala.respostes.get(j.id)?.valor_estimat ?? r?.valor_estimat ?? null
      );
      const punts = r ? r.punts : 0;
      const distanciaBig = distanciaBigInt(valor_estimat, p.resposta_correcta);
      const distancia = distanciaBig === null
        ? null
        : valorEstimatPublic(distanciaBig);

      j.punts += punts;

      return {
        playerId: j.id,
        id_participant: j.id_participant,
        nom: j.nom,
        valor_estimat,
        distancia,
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

    const duradaRes = tempsResultatsPerSala(sala);
    sala.deadlineResultats = Date.now() + duradaRes;
    sala.duradaResultats = duradaRes;

    // Estat fresc amb els punts acumulats ja actualitzats. Així el
    // classificador es posa al dia fins i tot si ROUND_RESULTS es perd.
    avisar(sala, estat(sala));

    const payloadResultats = {
      id_ronda: p.id_ronda,
      nombre_ronda: sala.ronda + 1,
      enunciat: p.enunciat,
      resposta_correcta: valorEstimatPublic(p.resposta_correcta),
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
    }, duradaRes);
  }

  async function acabarPartida(sala) {
    if (sala.estat === "acabada") return;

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

    // Es conserva per si algú recarrega la pàgina abans que la sala caduqui.
    sala.classificacioFinal = classificacio(sala);

    avisar(sala, {
      type: "GAME_FINISH",
      payload: { classificacio: sala.classificacioFinal },
    });
  }

  const TEMPS_GRACIA = 60_000; // 60 segons per reconnectar-se a una sala buida

  // Temps límit de votació (60 s per defecte, 8 s en contrarellotge). El
  // termini es desa a la sala: si la sala es buida, el comptador s'atura i en
  // reconnectar només es reprèn el temps restant (nouTermini = true obre un
  // termini nou i agafa la durada del mode vigent).
  function programarTancamentVot(sala, nouTermini = false) {
    clearTimeout(sala.timerVot);

    if (nouTermini || !sala.deadlineVot) {
      // La durada es congela en obrir la ronda: reanudacions i compensacions
      // no poden canviar el límit a mitja ronda.
      const durada = nouTermini
        ? duradaVotPerMode(sala)
        : (sala.duradaVot ?? duradaVotPerMode(sala));
      sala.duradaVot = durada;
      sala.deadlineVot = Date.now() + durada;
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

    // La resposta queda a la BD, però traiem l'entrada en memòria perquè
    // el comptador només reflecteixi jugadors connectats. Si torna, es
    // recupera de la BD a onJoin.
    sala.respostes.delete(jugador.id);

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

        console.log(`[${sala.codi_partida}] sala eliminada (buida)`);
      }, TEMPS_GRACIA);

      console.log(
        `[${sala.codi_partida}] sala buida; ${TEMPS_GRACIA / 1000}s per reconnectar-se`
      );
      return;
    }

    // El tancament també pot ser un F5: esperem el mateix marge que per a
    // una sala buida abans de donar el rol a un altre jugador. Si el host
    // original reentra, onJoin cancel·la aquest temporitzador.
    if (jugador.role === "host") {
      clearTimeout(sala.timerHost);
      sala.timerHost = setTimeout(() => {
        sala.timerHost = null;
        transferirHost(sala);
      }, TEMPS_GRACIA);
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
