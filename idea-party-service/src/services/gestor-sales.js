// Estat viu d'IDEA PARTY: Map de sales, sockets, timers de gràcia i traspàs
// d'host (D-11). Aquest Map és autoritatiu per al joc en curs; la BD conserva
// partida, jugadors, símbols, posicions i rol. No sobreviu a un reinici del
// procés: no es promet recuperació després d'un restart.
const { MAX_JUGADORS } = require("../utils/simbols.js");
const { MAX_TIRADES } = require("./moviment.service.js");
const TEMPS_GRACIA_MS = 60000;
const TEMPS_DAU_MS = 60000;
// D-16: pausa curta després de la fase de daus abans d'obrir la pregunta següent.
const TEMPS_PAUSA_MS = 5000;
const TRASPAS_CANCELAT = "TRASPAS_CANCELAT";

// Error intern de concurrència: mai arriba al client, només s'eloggeja el codi.
function errorTraspas(missatge) {
    const error = new Error(missatge);
    error.code = TRASPAS_CANCELAT;
    return error;
}

class GestorSales {
    constructor({
        servei,
        setTimeoutFn = (fn, ms) => setTimeout(fn, ms),
        clearTimeoutFn = (handle) => clearTimeout(handle),
        tempsGracia = TEMPS_GRACIA_MS,
        tempsDau = TEMPS_DAU_MS,
        tempsPausa = TEMPS_PAUSA_MS,
        enCanviHost = () => {},
        enTimeoutVot = () => {},
        enTimeoutDau = () => {},
        enTimeoutPausa = () => {},
        araMs = () => Date.now()
    } = {}) {
        this.servei = servei;
        this.setTimeoutFn = setTimeoutFn;
        this.clearTimeoutFn = clearTimeoutFn;
        this.tempsGracia = tempsGracia;
        this.tempsDau = Number.isInteger(tempsDau) && tempsDau > 0 ? tempsDau : TEMPS_DAU_MS;
        this.tempsPausa = Number.isInteger(tempsPausa) && tempsPausa > 0 ? tempsPausa : TEMPS_PAUSA_MS;
        this.enCanviHost = enCanviHost;
        // Cada torn té el seu propi temporitzador. La capa WS injecta la
        // funció que tanca la pregunta; el gestor només gestiona dates/resta.
        this.enTimeoutVot = enTimeoutVot;
        // Dau: timeout = renúncia (consumir tirades sense generar dau).
        this.enTimeoutDau = enTimeoutDau;
        // D-16: timeout de la pausa entre el dau i la pregunta següent.
        this.enTimeoutPausa = enTimeoutPausa;
        this.araMs = araMs;
        this.roomsMap = new Map();
    }

    get rooms() {
        return this.roomsMap;
    }

    get count() {
        return this.roomsMap.size;
    }

    afegirSala({ codi_partida, estat, configuracio, hostId }) {
        const sala = {
            codi_partida,
            estat,
            configuracio: { ...configuracio },
            mode: "idea-party",
            hostId,
            jugadors: new Map(),
            timers: { buida: null, host: null, vot: null, dau: null, pausa: null },
            // Estat de Fase 3. preguntaActual conté la solució de manera
            // interna: mai surt d'estatPublic() ni d'un esdeveniment obert.
            torn_actual: null,
            estat_torn: null,
            preguntaActual: null,
            preguntesPendents: [],
            answered: new Set(),
            respostes: new Map(),
            tirades: new Map(),
            ultims_resultats: null,
            deadline_vot: null,
            durada_vot_ms: null,
            deadlineMs: null,
            tempsRestantVotMs: null,
            tancantPregunta: false,
            // Estat de Fase 4: fase = esperant | pregunta | daus | final.
            // estat_torn es manté "obert"/"tancat" per compatibilitat; la fase
            // és l'autoritat per saber si toca respondre o tirar el dau.
            fase: estat === "esperant" ? "esperant" : (estat === "acabada" ? "final" : "pregunta"),
            tirant: null,
            tirats: new Map(),
            modalitat_pendent: null,
            guanyador: null,
            connectatsAlTancar: new Set(),
            ultimTorn: false,
            dauDeadlineMs: null,
            tempsRestantDauMs: null,
            // D-16: pausa entre la fase de daus i la pregunta següent. El flag
            // `pausaProxima` impedeix avançar dues vegades (dau + timeout).
            pausaDeadlineMs: null,
            tempsRestantPausaMs: this.tempsPausa,
            pausaProxima: false,
            pausaValidarHost: null,
            // Generació de la fase de daus: qualsevol canvi de fase (entrada,
            // renúncia, final o torn següent) invalida tirades en vol.
            generacioDau: 0,
            errorDaus: null
        };
        this.roomsMap.set(codi_partida, sala);
        return sala;
    }

    obtenir(codi_partida) {
        return this.roomsMap.get(codi_partida) || null;
    }

    // Retorna false si la sala ja té 8 participants.
    registrar(codi_partida, jugador, ws) {
        const sala = this.obtenir(codi_partida);
        if (!sala) return false;

        const existent = sala.jugadors.get(jugador.id_jugador);
        if (!existent && sala.jugadors.size >= MAX_JUGADORS) return false;

        sala.jugadors.set(jugador.id_jugador, {
            id_participant: jugador.id_jugador,
            nom: jugador.nom,
            role: jugador.role,
            simbol: jugador.simbol ?? null,
            posicio: jugador.posicio ?? 1,
            ready: existent ? existent.ready : false,
            ws
        });

        // Reconnectant: cancel·la la gràcia de sala buida i la de l'host.
        if (sala.timers.buida) {
            this.clearTimeoutFn(sala.timers.buida);
            sala.timers.buida = null;
        }
        if (jugador.id_jugador === sala.hostId && sala.timers.host) {
            this.clearTimeoutFn(sala.timers.host);
            sala.timers.host = null;
        }
        // Reconnectar amb una pregunta oberta reprèn el compte enrere restant.
        // En fase de daus es reprèn el temporitzador de renúncia i, si ja
        // s'han acabat les tirades, la pausa cap a la pregunta següent (D-16).
        this.reprendreVot(codi_partida);
        this.reprendreDau(codi_partida);
        this.reprendrePausa(codi_partida);
        return true;
    }

    marcarEstat(codi_partida, estat) {
        const sala = this.obtenir(codi_partida);
        if (sala) sala.estat = estat;
    }

    aplicarInici(codi_partida, resultat) {
        const sala = this.obtenir(codi_partida);
        if (!sala) return;
        sala.estat = resultat.estat;
        sala.taulell = resultat.taulell;
        for (const [id, jugador] of sala.jugadors) {
            jugador.simbol = resultat.simbols[id] ?? jugador.simbol;
            jugador.posicio = resultat.posicions[id] ?? jugador.posicio;
        }
        // Cua de preguntes internes (amb resposta_correcta): només es fa
        // servir per obrir torns, mai es difon directament.
        sala.preguntesPendents = Array.isArray(resultat.preguntes)
            ? resultat.preguntes.slice(1)
            : [];
        sala.ultims_resultats = null;
        sala.tirades = new Map();
        sala.tirats = new Map();
        sala.tirant = null;
        sala.modalitat_pendent = null;
        sala.guanyador = null;
        sala.fase = "pregunta";
        this.cancelarDau(sala);
    }

    // ---- Estat de torn (Fase 3) ------------------------------------------

    aplicarTorn(codi_partida, torn, preguntaInterna = null) {
        const sala = this.obtenir(codi_partida);
        if (!sala) return;
        sala.torn_actual = torn.numero;
        sala.estat_torn = "obert";
        sala.preguntaActual = preguntaInterna;
        sala.answered = new Set();
        sala.respostes = new Map();
        sala.ultims_resultats = null;
        sala.tancantPregunta = false;
        sala.fase = "pregunta";
        sala.tirant = null;
        sala.guanyador = null;
        // D-09: durada d'una pregunta, l'últim efecte preval i es consumeix
        // en obrir el torn següent (ja desat a IDEA_TURNO.modalitat).
        sala.modalitat_pendent = null;
        sala.generacioDau += 1;
        sala.errorDaus = null;
        this.cancelarDau(sala);
        sala.deadline_vot = torn.deadline_vot ?? null;
        sala.durada_vot_ms = torn.durada_vot_ms ?? null;
        sala.tempsRestantVotMs = torn.durada_vot_ms ?? null;
        this.programarVot(sala);
    }

    registrarResposta(codi_partida, id_participant, valor_estimat) {
        const sala = this.obtenir(codi_partida);
        if (!sala) return;
        sala.answered.add(id_participant);
        sala.respostes.set(id_participant, { valor_estimat: String(valor_estimat) });
    }

    aplicarResultats(codi_partida, resultats) {
        const sala = this.obtenir(codi_partida);
        if (!sala) return;
        sala.estat_torn = "tancat";
        sala.ultims_resultats = resultats;
        for (const tirada of resultats.tirades || []) {
            const actual = sala.tirades.get(tirada.id_participant) || 0;
            // D-12: carry-over amb tope de 3 tirades per jugador.
            sala.tirades.set(tirada.id_participant, Math.min(
                MAX_TIRADES,
                Math.max(0, actual + Number(tirada.quantitat))
            ));
        }
        this.cancelarVot(sala);
    }

    // ---- Fase de daus (Fase 4) -------------------------------------------

    entrarFaseDaus(codi_partida, { num_torn, ultim_torn = false } = {}) {
        const sala = this.obtenir(codi_partida);
        if (!sala) return;
        this.cancelarPausa(sala);
        sala.fase = "daus";
        sala.estat_torn = "tancat";
        sala.torn_actual = num_torn ?? sala.torn_actual;
        sala.tirant = null;
        sala.tirats = new Map();
        sala.ultimTorn = Boolean(ultim_torn);
        // Només qui estava connectat en tancar la pregunta té dret a tirar.
        sala.connectatsAlTancar = new Set(
            [...sala.jugadors.values()].filter((j) => j.ws).map((j) => j.id_participant)
        );
        // Un desconnectat no conserva el dret si no ha arribat a aquest punt.
        for (const id of [...sala.tirades.keys()]) {
            if (!sala.connectatsAlTancar.has(id)) sala.tirades.delete(id);
        }
        sala.tempsRestantDauMs = this.tempsDau;
        sala.tempsRestantPausaMs = this.tempsPausa;
        sala.generacioDau += 1;
        sala.errorDaus = null;
        this.programarDau(sala);
    }

    // Una tirada només és vigent si la fase de daus i la generació que la va
    // autoritzar continuen sent les mateixes. Detecta el timeout que venç
    // mentre la transacció de la tirada està en vol.
    tiradaVigent(codi_partida, id_jugador, generacio) {
        const sala = this.obtenir(codi_partida);
        return Boolean(
            sala &&
            sala.fase === "daus" &&
            sala.generacioDau === generacio &&
            sala.tirant === id_jugador
        );
    }

    // Mutació del Map després del commit de la tirada. El dret el descompta
    // aquí (l'únic lloc que coneix el guard `tirant`). Cap BIGINT passa per Number.
    // Si es passa `generacio` i ja no és vigent, no muta res i torna false.
    registrarTirada(codi_partida, id_jugador, {
        valor,
        moviments = [],
        deltaTirades = 0,
        modalitat = null,
        generacio = null
    } = {}) {
        const sala = this.obtenir(codi_partida);
        if (!sala) return false;
        if (generacio !== null && sala.generacioDau !== generacio) return false;
        sala.tirant = null;
        const actual = sala.tirades.get(id_jugador) || 0;
        sala.tirades.set(id_jugador, Math.min(MAX_TIRADES, Math.max(
            0,
            actual - 1 + Number(deltaTirades || 0)
        )));
        const valors = sala.tirats.get(id_jugador) || [];
        valors.push(Number(valor));
        sala.tirats.set(id_jugador, valors);
        for (const moviment of moviments) {
            const jugador = sala.jugadors.get(moviment.id_jugador);
            if (jugador) jugador.posicio = moviment.posicio_to;
        }
        // D-09: una sola pregunta, sense acumulació; l'últim efecte preval.
        if (modalitat) sala.modalitat_pendent = modalitat;
        return true;
    }

    // Renúncia per timeout: consumeix les tirades pendents sense generar dau.
    renunciarTirades(codi_partida) {
        const sala = this.obtenir(codi_partida);
        if (!sala) return [];
        sala.tirant = null;
        const rendits = [...sala.tirades.entries()]
            .filter(([id]) => sala.connectatsAlTancar.has(id))
            .map(([id, quantitat]) => ({ id_jugador: id, quantitat }));
        sala.tirades = new Map();
        sala.generacioDau += 1;
        this.cancelarDau(sala);
        return rendits;
    }

    // Estat terminal determinista si falla obrir el torn següent després dels
    // daus: cap bucle de rearmat del timeout i cap mutació parcial del Map.
    marcarErrorDaus(codi_partida, { code, message } = {}) {
        const sala = this.obtenir(codi_partida);
        if (!sala) return null;
        sala.errorDaus = {
            code: code || "SERVER_ERROR",
            message: message || "No s'ha pogut avançar la partida"
        };
        sala.tirant = null;
        this.cancelarDau(sala);
        this.cancelarPausa(sala);
        return { ...sala.errorDaus };
    }

    tiradesPendents(codi_partida) {
        const sala = this.obtenir(codi_partida);
        if (!sala || sala.fase !== "daus") return [];
        return [...sala.tirades.entries()]
            .filter(([id, quantitat]) => quantitat > 0 && sala.connectatsAlTancar.has(id))
            .map(([id]) => id)
            .sort((a, b) => a - b);
    }

    marcarFinal(codi_partida, guanyador) {
        const sala = this.obtenir(codi_partida);
        if (!sala) return;
        sala.fase = "final";
        sala.estat = "acabada";
        sala.estat_torn = "tancat";
        sala.guanyador = guanyador || null;
        sala.tirant = null;
        sala.generacioDau += 1;
        this.cancelarDau(sala);
        this.cancelarPausa(sala);
    }

    programarDau(sala, restantMs = null) {
        this.cancelarDau(sala);
        const durada = restantMs === null ? sala.tempsRestantDauMs : restantMs;
        if (sala.fase !== "daus" || !durada || durada <= 0) return;
        sala.dauDeadlineMs = this.araMs() + durada;
        sala.timers.dau = this.setTimeoutFn(() => {
            sala.timers.dau = null;
            this.enTimeoutDau(sala.codi_partida);
        }, durada);
    }

    pausarDau(codi_partida) {
        const sala = this.obtenir(codi_partida);
        if (!sala || !sala.timers.dau) return;
        sala.tempsRestantDauMs = Math.max(0, sala.dauDeadlineMs - this.araMs());
        this.clearTimeoutFn(sala.timers.dau);
        sala.timers.dau = null;
    }

    reprendreDau(codi_partida) {
        const sala = this.obtenir(codi_partida);
        if (!sala || sala.timers.dau || sala.fase !== "daus") return;
        // Frontera: si la sala es va buidar exactament en vèncer el termini,
        // no hi ha res a reprogramar (programarDau ignora 0): s'executa la
        // renúncia ara perquè la fase de daus no quedi sense sortida.
        if (sala.tempsRestantDauMs !== null && sala.tempsRestantDauMs <= 0) {
            this.enTimeoutDau(codi_partida);
            return;
        }
        this.programarDau(sala, sala.tempsRestantDauMs);
    }

    cancelarDau(sala) {
        if (sala.timers.dau) {
            this.clearTimeoutFn(sala.timers.dau);
            sala.timers.dau = null;
        }
        sala.dauDeadlineMs = null;
    }

    // ---- Pausa entre torns (D-16) ----------------------------------------

    // El gestor només compta el temps; la capa WS fa la transició a BD quan
    // vencia. `pausaProxima` es posa aquí perquè cap otra rutina (timeout de
    // dau, última tirada) pugui obrir el torn següent mentre es compta.
    programarPausa(sala, restantMs = null) {
        this.cancelarPausa(sala);
        const durada = restantMs === null ? sala.tempsRestantPausaMs : restantMs;
        if (sala.fase !== "daus" || !durada || durada <= 0) return;
        sala.pausaProxima = true;
        sala.tempsRestantPausaMs = durada;
        sala.pausaDeadlineMs = this.araMs() + durada;
        sala.timers.pausa = this.setTimeoutFn(() => {
            sala.timers.pausa = null;
            sala.pausaDeadlineMs = null;
            sala.tempsRestantPausaMs = null;
            // `pausaProxima` es baixa a la capa WS just abans de la transacció:
            // si es baixés aquí, una nova crida tornaria a programar la pausa.
            this.enTimeoutPausa(sala.codi_partida);
        }, durada);
    }

    pausarPausa(codi_partida) {
        const sala = this.obtenir(codi_partida);
        if (!sala || !sala.timers.pausa) return;
        sala.tempsRestantPausaMs = Math.max(0, sala.pausaDeadlineMs - this.araMs());
        this.clearTimeoutFn(sala.timers.pausa);
        sala.timers.pausa = null;
        sala.pausaDeadlineMs = null;
    }

    reprendrePausa(codi_partida) {
        const sala = this.obtenir(codi_partida);
        if (!sala || sala.timers.pausa || !sala.pausaProxima || sala.fase !== "daus") return;
        // Frontera: si la sala es va buidar exactament en vèncer la pausa, no
        // queda res a reprogramar; s'executa ara per no deixar la sala penjada.
        if (sala.tempsRestantPausaMs !== null && sala.tempsRestantPausaMs <= 0) {
            this.enTimeoutPausa(codi_partida);
            return;
        }
        this.programarPausa(sala, sala.tempsRestantPausaMs);
    }

    cancelarPausa(sala) {
        if (sala.timers.pausa) {
            this.clearTimeoutFn(sala.timers.pausa);
            sala.timers.pausa = null;
        }
        sala.pausaDeadlineMs = null;
        sala.tempsRestantPausaMs = this.tempsPausa;
        sala.pausaProxima = false;
        sala.pausaValidarHost = null;
    }

    // Només es llegeix: si l'obertura del torn següent falla a la BD, la
    // pregunta continua a la cua i es pot tornar a intentar.
    seguentPregunta(codi_partida) {
        const sala = this.obtenir(codi_partida);
        if (!sala || sala.preguntesPendents.length === 0) return null;
        return sala.preguntesPendents[0];
    }

    consumirSeguentPregunta(codi_partida) {
        const sala = this.obtenir(codi_partida);
        if (!sala || sala.preguntesPendents.length === 0) return null;
        return sala.preguntesPendents.shift();
    }

    // El temporitzador es pauseja quan la sala buida i es repren amb el
    // temps restant (no des de zero), igual que la gràcia de Fase 2.
    programarVot(sala, restantMs = null) {
        this.cancelarVot(sala);
        const durada = restantMs === null ? sala.tempsRestantVotMs : restantMs;
        if (sala.estat_torn !== "obert" || !durada || durada <= 0) return;
        sala.deadlineMs = this.araMs() + durada;
        sala.timers.vot = this.setTimeoutFn(() => {
            sala.timers.vot = null;
            this.enTimeoutVot(sala.codi_partida);
        }, durada);
    }

    pausarVot(codi_partida) {
        const sala = this.obtenir(codi_partida);
        if (!sala || !sala.timers.vot) return;
        sala.tempsRestantVotMs = Math.max(0, sala.deadlineMs - this.araMs());
        this.clearTimeoutFn(sala.timers.vot);
        sala.timers.vot = null;
    }

    reprendreVot(codi_partida) {
        const sala = this.obtenir(codi_partida);
        if (!sala || sala.timers.vot || sala.estat_torn !== "obert") return;
        // Si l'últim socket va marxar just en vèncer el termini, `pausarVot()`
        // va desar 0 ms i `programarVot()` no armaria res: es tanca aquí, igual
        // que ja es fa per al dau i per a la pausa (D-11).
        if (sala.tempsRestantVotMs !== null && sala.tempsRestantVotMs <= 0) {
            this.enTimeoutVot(codi_partida);
            return;
        }
        this.programarVot(sala, sala.tempsRestantVotMs);
    }

    cancelarVot(sala) {
        if (sala.timers.vot) {
            this.clearTimeoutFn(sala.timers.vot);
            sala.timers.vot = null;
        }
        sala.deadlineMs = null;
    }

    marcarReady(codi_partida, id_participant, ready) {
        const sala = this.obtenir(codi_partida);
        const jugador = sala?.jugadors.get(id_participant);
        if (jugador) jugador.ready = ready;
        return jugador || null;
    }

    participantsConnectats(codi_partida) {
        const sala = this.obtenir(codi_partida);
        if (!sala) return [];
        return [...sala.jugadors.values()].filter((jugador) => jugador.ws);
    }

    // El socket antic no pot esborrar la sessió nova: es compara la referència.
    desconnectar(codi_partida, id_participant, ws) {
        const sala = this.obtenir(codi_partida);
        if (!sala) return false;

        const jugador = sala.jugadors.get(id_participant);
        if (!jugador || jugador.ws !== ws) return false;

        jugador.ws = null;
        const someConnected = [...sala.jugadors.values()].some((j) => j.ws);

        if (!someConnected) {
            // Sala buida: es conserva el temps restant de la pregunta oberta,
            // del dau (renúncia) i de la pausa cap al següent torn (D-16),
            // igual que la gràcia de Fase 2.
            this.pausarVot(codi_partida);
            this.pausarDau(codi_partida);
            this.pausarPausa(codi_partida);
        }
        if (!someConnected && !sala.timers.buida) {
            sala.timers.buida = this.setTimeoutFn(() => {
                sala.timers.buida = null;
                this.cancelarTimersSala(sala);
                this.roomsMap.delete(codi_partida);
            }, this.tempsGracia);
        }

        if (id_participant === sala.hostId && !sala.timers.host) {
            this.programarTraspasHost(sala);
        }
        return true;
    }

    // Gràcia d'host (D-11). El handle es manté a sala.timers.host fins que el
    // traspàs s'ha validat i fet commit; així una reconnexió pot cancel·lar-lo.
    programarTraspasHost(sala) {
        sala.timers.host = this.setTimeoutFn(async () => {
            const handle = sala.timers.host;
            const seguent = [...sala.jugadors.values()].find((j) => j.ws);
            if (!seguent) {
                sala.timers.host = null;
                return;
            }

            const validar = () => {
                if (this.roomsMap.get(sala.codi_partida) !== sala) {
                    throw errorTraspas("La sala ja no existeix");
                }
                if (sala.timers.host !== handle) {
                    throw errorTraspas("La gràcia de l'host s'ha cancel·lat");
                }
                if (!sala.jugadors.get(seguent.id_participant)?.ws) {
                    throw errorTraspas("El successor s'ha desconnectat");
                }
            };

            try {
                validar();
                await this.servei.transferirHost(sala.codi_partida, seguent.id_participant, {
                    validarTraspas: validar
                });
                // Revalidació després del commit, abans de mutar el Map.
                validar();

                this.clearTimeoutFn(handle);
                sala.timers.host = null;
                sala.hostId = seguent.id_participant;
                for (const j of sala.jugadors.values()) {
                    j.role = j.id_participant === sala.hostId ? "host" : "jugador";
                }
                this.enCanviHost(sala.codi_partida, sala.hostId);
            } catch (error) {
                console.error(
                    "[IDEA PARTY] error en el traspàs d'host:",
                    error.code || error.name
                );
                // Només rearma si aquesta gràcia encara és la vigent i queda
                // algun jugador connectat. Si l'host original ha reconectat,
                // registrar() ja ha cancel·lat el handle i no cal fer res.
                if (this.roomsMap.get(sala.codi_partida) === sala &&
                    sala.timers.host === handle &&
                    [...sala.jugadors.values()].some((j) => j.ws)) {
                    sala.timers.host = null;
                    this.programarTraspasHost(sala);
                }
            }
        }, this.tempsGracia);
    }

    cancelarTimersSala(sala) {
        this.cancelarVot(sala);
        this.cancelarDau(sala);
        this.cancelarPausa(sala);
        for (const clau of ["buida", "host"]) {
            if (sala.timers[clau]) {
                this.clearTimeoutFn(sala.timers[clau]);
                sala.timers[clau] = null;
            }
        }
    }

    // En shutdown s'han de cancel·lar tots els timers pendents.
    cancelarTimers() {
        for (const sala of this.roomsMap.values()) {
            this.cancelarTimersSala(sala);
        }
    }

    aturar() {
        this.cancelarTimers();
    }

    // Estat públic: cap token, cap referència a socket.
    estatPublic(codi_partida) {
        const sala = this.obtenir(codi_partida);
        if (!sala) return null;
        return {
            codi_partida: sala.codi_partida,
            estat: sala.estat,
            mode: sala.mode,
            hostId: sala.hostId,
            count: sala.jugadors.size,
            configuracio: { ...sala.configuracio },
            torn_actual: sala.torn_actual,
            estat_torn: sala.estat_torn,
            fase: sala.fase,
            answered: [...sala.answered],
            tirades: Object.fromEntries(sala.tirades),
            tirades_pendents: Object.fromEntries(sala.tirades),
            tirats: Object.fromEntries([...sala.tirats].map(
                ([id, valors]) => [id, [...valors]]
            )),
            modalitat_pendent: sala.modalitat_pendent ?? null,
            guanyador: sala.guanyador ?? null,
            ultims_resultats: sala.ultims_resultats,
            deadline_vot: sala.deadline_vot ?? null,
            durada_vot_ms: sala.durada_vot_ms ?? null,
            deadline_dau_ms: sala.dauDeadlineMs ?? null,
            deadline_pausa_ms: sala.pausaDeadlineMs ?? null,
            pausa_proxima: sala.pausaProxima,
            error_daus: sala.errorDaus ? { ...sala.errorDaus } : null,
            jugadors: [...sala.jugadors.values()].map((jugador) => ({
                id_participant: jugador.id_participant,
                nom: jugador.nom,
                role: jugador.role,
                simbol: jugador.simbol,
                posicio: jugador.posicio,
                ready: jugador.ready,
                connectat: Boolean(jugador.ws)
            }))
        };
    }
}

module.exports = {
    GestorSales,
    MAX_JUGADORS,
    TEMPS_GRACIA_MS,
    TEMPS_DAU_MS,
    TEMPS_PAUSA_MS,
    TRASPAS_CANCELAT
};
