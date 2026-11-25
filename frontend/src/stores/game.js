import {ref, computed} from 'vue'
import {defineStore} from 'pinia'
import { API_BASE, WS_URL } from '../config'
import { apiFetch } from '../services/httpClient'
import { notify } from '../composables/useNotification'

const estadoInicial = () => ({
  playerId: '',
  id_participant: null,
  rejoin_token: null,
  nom: '',
  role: '',
  punts: 0,
  listo: false,
  ronda: 0,
  codi_partida: '',
  estat: '',
  estat_connexio: false,
  jaHaRespost: false,
})

export const useGameStore = defineStore('game', () => {

  let socket = null
  let restaurarEnCurs = null
  const error = ref(null)
  // S'incrementa amb cada ERROR perquè les vistes reaccionin encara que
  // el missatge sigui exactament el mateix que l'anterior.
  const errorSeq = ref(0)

  const SESSION_KEY = "howmuch:session"

  const partida = ref(estadoInicial())
  const jugadores = ref([])   // { playerId, id_participant, nom, punts, role, listo }
  const preguntas = ref([])
  const preguntaActual = ref(null)
  const configuracioInicial = () => ({
    nomPartida: '',
    tema: 'General',
    idCategoria: 8,
    numQuestions: 5,
    numParticipants: 5,
    tempsVotSegons: null,
    tempsResultatsSegons: null
  })

  const configuracio = ref(configuracioInicial())
  // Mode de joc triat pel host a la sala. `esImpostor` només és cert al
  // jugador que el servidor ha triat per a la ronda actual.
  const mode = ref('clasic')
  const esImpostor = ref(false)
  const respuestaJugador = ref(null)
  const guardarRespuesta = (valor) => {
    respuestaJugador.value = Number(valor)
  }

  const persones = computed(() => jugadores.value.length)

  const clasificacion = computed(() =>
    [...jugadores.value].sort((a, b) => b.punts - a.punts)
  )
  const progresoRespuestas = ref({
    answered: 0,
    total: 0
  })

  // Counters del servidor: deadline absolut + hora del servidor al moment
  // d'emitir-lo. `rebutLocal` fa servir un rellotge monòton per mesurar el
  // temps transcorregut sense dependre del rellotge del navegador.
  const temporitzadorVot = ref(null)
  const temporitzadorResultats = ref(null)

  const aplicarTemporitzador = (desti, payload, clauDeadline, clauDurada) => {
    const deadline = payload?.[clauDeadline]
    const durada = payload?.[clauDurada]
    const araServidor = payload?.ara_servidor_ms

    if (
      !Number.isFinite(deadline) || deadline <= 0 ||
      !Number.isFinite(durada) || durada <= 0 ||
      !Number.isFinite(araServidor)
    ) {
      desti.value = null
      return
    }

    desti.value = {
      deadline,
      durada,
      araServidor,
      rebutLocal: performance.now()
    }
  }

  const resultadosRonda = ref(null)

  const partidaFinalizada = ref(false)
  const clasificacionFinal = ref([])

  // Pantalla que correspon a l'estat actual. El router la fa servir per
  // tornar a la partida després d'un F5 o d'una navegació manual.
  const rutaActual = computed(() => {
    if (partidaFinalizada.value || resultadosRonda.value) return '/results'
    if (preguntaActual.value) return '/question'
    if (partida.value.codi_partida) return '/lobby'
    return '/'
  })

  const guardarSession = () => {
    if (!partida.value.codi_partida || !partida.value.id_participant) return

    sessionStorage.setItem(SESSION_KEY, JSON.stringify({
      codi_partida: partida.value.codi_partida,
      nom: partida.value.nom,
      id_participant: partida.value.id_participant,
      rejoin_token: partida.value.rejoin_token
    }))
  }

  const leerSession = () => {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_KEY) || null)
    } catch {
      return null
    }
  }

  const eliminarSession = () => {
    sessionStorage.removeItem(SESSION_KEY)
  }

  const hiHaSessio = () => Boolean(leerSession()?.codi_partida)

  // Tanca el socket actual anul·lant abans tots els handlers. Així un
  // tancament manual no dispara onclose/onerror del socket vell.
  const tancarSocket = () => {
    if (!socket) return

    const socketAnterior = socket
    socket = null
    partida.value.estat_connexio = false

    socketAnterior.onopen = null
    socketAnterior.onmessage = null
    socketAnterior.onerror = null
    socketAnterior.onclose = null

    try {
      socketAnterior.close()
    } catch {}
  }

const salirSala = async () => {
  const idParticipant = partida.value.id_participant
  const token = partida.value.rejoin_token
  // DELETE exigeix el token privat de la sessió. Si no el tenim, una petició
  // sense la capçalera només donaria un error; netegem l'estat igualment.
  if (idParticipant && token) {
    try {
      const response = await fetch(`${API_BASE}/participants/${idParticipant}`, {
        method: 'DELETE',
        headers: { 'x-rejoin-token': token }
      })
      if (!response.ok) {
        console.error('Error HTTP al eliminar participant:', response.status)
      }
    } catch (error) {
      console.error('Error al salir de la sala:', error)
    }
  }
  reset()
}


  const reset = () => {
    tancarSocket()
    eliminarSession()
    notify.clear()
    notify.resetProcessedEvents()
    partida.value = estadoInicial()
    configuracio.value = configuracioInicial()
    jugadores.value = []
    preguntas.value = []
    preguntaActual.value = null
    respuestaJugador.value = null
    mode.value = 'clasic'
    esImpostor.value = false
    resultadosRonda.value = null
    progresoRespuestas.value = {
      answered: 0,
      total: 0
    }
    temporitzadorVot.value = null
    temporitzadorResultats.value = null
    partidaFinalizada.value = false
    clasificacionFinal.value = []
  }

  const crearSala = async (options = {}) =>{
    try{
      const data = await apiFetch(`${API_BASE}/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options),
        notifyError: false
      })
      partida.value.id_participant = data.id_participant ?? null
      partida.value.rejoin_token = data.token ?? null
      configuracio.value.nomPartida = data.nom_partida ?? options.nom_partida ?? ''
      configuracio.value.numQuestions = data.partida?.num_rondas ?? configuracio.value.numQuestions
      configuracio.value.idCategoria = data.partida?.id_categoria ?? options.id_categoria ?? configuracio.value.idCategoria
      configuracio.value.numParticipants = data.partida?.num_participants ?? options.num_participants ?? configuracio.value.numParticipants
      configuracio.value.tempsVotSegons = data.temps_vot_segons ?? null
      configuracio.value.tempsResultatsSegons = data.temps_resultats_segons ?? null
      mode.value = data.mode ?? options.mode ?? mode.value
      esImpostor.value = false
      return data
    }catch (err) {
      error.value = err.message
      throw err
    }

  }

  const actualizarPartida = async (options = {}) => {
    const codi = partida.value.codi_partida
    if (!codi) {
      throw new Error('No hi ha cap partida activa per editar.')
    }

    const data = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(codi)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(partida.value.rejoin_token
          ? { 'x-rejoin-token': partida.value.rejoin_token }
          : {})
      },
      body: JSON.stringify(options),
      notifyError: false
    }).catch((err) => {
      error.value = err.message
      errorSeq.value++
      throw err
    })

    configuracio.value.nomPartida = data.nom_partida ?? ''
    configuracio.value.idCategoria = data.id_categoria ?? configuracio.value.idCategoria
    configuracio.value.numQuestions = data.num_rondas ?? configuracio.value.numQuestions
    configuracio.value.numParticipants = data.num_participants ?? configuracio.value.numParticipants
    configuracio.value.tempsVotSegons = data.temps_vot_segons ?? null
    configuracio.value.tempsResultatsSegons = data.temps_resultats_segons ?? null
    partida.value.num_rondas = data.num_rondas ?? partida.value.num_rondas
    mode.value = data.mode ?? mode.value

    return data
  }

  const carregarPreguntes = async () => {
    const response = await fetch(`${API_BASE}/preguntes`)
    preguntas.value = await response.json()
  }

  const unirseSala = (
    codi_partida,
    nom,
    id_participant = null,
    rejoin_token = null
  ) => new Promise((resolve, reject) => {
    const codi = String(codi_partida || '').toUpperCase()

    // Si no ens passen id/token, mirem si aquesta pestanya ja té la sessió
    // d'aquesta mateixa sala i nom (per exemple, en tornar des d'inici).
    const session = leerSession()
    const mateixaSessio =
      session &&
      session.codi_partida?.toUpperCase() === codi &&
      session.nom === nom
    const idFinal =
      id_participant ?? (mateixaSessio ? session.id_participant : null)
    const tokenFinal =
      rejoin_token ?? (mateixaSessio ? session.rejoin_token : null)

    tancarSocket()

    let resolt = false
    let dinsSala = false
    const resoldre = () => {if(!resolt) {resolt = true; resolve()}}
    const fallar = (misatge) => {if(!resolt) {resolt = true; reject(new Error(misatge))}}

    // Reinicia l'estat de la partida anterior (sense tancar el socket nou).
    partidaFinalizada.value = false
    clasificacionFinal.value = []
    resultadosRonda.value = null
    preguntaActual.value = null
    jugadores.value = []
    esImpostor.value = false
    progresoRespuestas.value = { answered: 0, total: 0 }
    temporitzadorVot.value = null
    temporitzadorResultats.value = null

    socket = new WebSocket(WS_URL)
    socket.onopen = () => {
      partida.value.estat_connexio = true
      socket.send(JSON.stringify({
        type: 'JOIN_ROOM',
        codi_partida: codi,
        nom,
        id_participant: idFinal,
        token: tokenFinal
      }))
    }
    socket.onmessage = (event) => {
      const msg = JSON.parse(event.data)
      if (msg.type === 'joined') {
        const payload = msg.payload
        dinsSala = true

        partida.value.playerId = payload.playerId
        partida.value.id_participant = payload.id_participant ?? idFinal
        partida.value.rejoin_token = payload.token ?? tokenFinal
        partida.value.nom = payload.nom ?? nom
        partida.value.codi_partida = payload.codi_partida
        partida.value.role = payload.role
        partida.value.punts = payload.punts ?? 0
        partida.value.listo = payload.listo ?? false
        partida.value.estat = payload.estat ?? ''
        partida.value.ronda = payload.ronda ?? 0
        partida.value.jaHaRespost = Boolean(payload.jaHaRespost)

        partida.value.num_rondas = payload.num_rondas ?? partida.value.num_rondas
        configuracio.value.nomPartida = payload.nom_partida ?? configuracio.value.nomPartida
        configuracio.value.idCategoria = payload.id_categoria ?? configuracio.value.idCategoria
        configuracio.value.numQuestions = payload.num_rondas ?? configuracio.value.numQuestions
        configuracio.value.numParticipants = payload.num_participants ?? configuracio.value.numParticipants
        if (payload.temps_vot_segons !== undefined) {
          configuracio.value.tempsVotSegons = payload.temps_vot_segons
        }
        if (payload.temps_resultats_segons !== undefined) {
          configuracio.value.tempsResultatsSegons = payload.temps_resultats_segons
        }
        mode.value = payload.mode ?? mode.value
        esImpostor.value = Boolean(payload.es_impostor)

        // Snapshot per reprendre la pantalla correcta després d'un F5.
        preguntaActual.value = payload.pregunta ?? null
        resultadosRonda.value = payload.resultats ?? null
        aplicarTemporitzador(temporitzadorVot, payload, 'deadline_vot', 'durada_vot_ms')
        aplicarTemporitzador(
          temporitzadorResultats,
          payload,
          'deadline_resultats',
          'durada_resultats_ms'
        )

        const final = Array.isArray(payload.classificacioFinal)
          ? payload.classificacioFinal
          : null
        partidaFinalizada.value = Boolean(final)
        clasificacionFinal.value = final ?? []

        guardarSession()
        resoldre()
      } else if (msg.type === 'ROOM_STATE') {
        jugadores.value = msg.payload.jugadors
        mode.value = msg.payload.mode ?? mode.value
        if (msg.payload.nom_partida !== undefined) {
          configuracio.value.nomPartida = msg.payload.nom_partida
        }
        if (msg.payload.id_categoria != null) {
          configuracio.value.idCategoria = msg.payload.id_categoria
        }
        if (msg.payload.num_rondas != null) {
          configuracio.value.numQuestions = msg.payload.num_rondas
          partida.value.num_rondas = msg.payload.num_rondas
        }
        if (msg.payload.num_participants != null) {
          configuracio.value.numParticipants = msg.payload.num_participants
        }
        if (msg.payload.temps_vot_segons !== undefined) {
          configuracio.value.tempsVotSegons = msg.payload.temps_vot_segons
        }
        if (msg.payload.temps_resultats_segons !== undefined) {
          configuracio.value.tempsResultatsSegons = msg.payload.temps_resultats_segons
        }

        progresoRespuestas.value = {
          answered: msg.payload.answered ?? progresoRespuestas.value.answered,
          total: msg.payload.count ?? jugadores.value.length
        }

        // El rol i els punts poden canviar si l'amfitrió marxa.
        const rolAnterior = partida.value.role
        const jo = jugadores.value.find(j => j.playerId === partida.value.playerId)
        if (jo) {
          partida.value.role = jo.role
          partida.value.punts = jo.punts ?? partida.value.punts
          partida.value.listo = jo.listo ?? partida.value.listo
          // Manté coherent el bloqueig de resposta després d'un F5 o d'una
          // reconnexió: el servidor ja envia aquest estat a `ROOM_STATE`.
          partida.value.jaHaRespost = jo.haRespost ?? partida.value.jaHaRespost
          if (rolAnterior && rolAnterior !== 'host' && jo.role === 'host') {
            notify.info("Ara ets l'amfitrió de la sala.", {
              title: "Canvi d'amfitrió",
              id: `ws-host-transfer:${partida.value.codi_partida}`
            })
          }
        }
      } 
      else if (msg.type === 'ROUND_STARTED') {
        preguntaActual.value = msg.payload.question
        partida.value.ronda = msg.payload.nombre_ronda
        // QuestionView llegeix partida.num_rondas; ResultsView encara fa
        // servir configuracio.numQuestions en demanar la nova partida.
        partida.value.num_rondas = msg.payload.num_rondas
        configuracio.value.numQuestions = msg.payload.num_rondas ?? configuracio.value.numQuestions
        partida.value.estat = 'en curs'
        partida.value.jaHaRespost = false
        esImpostor.value = Boolean(msg.payload.es_impostor)
        resultadosRonda.value = null
        partidaFinalizada.value = false
        progresoRespuestas.value = {
          answered: 0,
          total: 0
        }
        aplicarTemporitzador(
          temporitzadorVot,
          msg.payload,
          'deadline_vot',
          'durada_vot_ms'
        )
        temporitzadorResultats.value = null
      }else if (msg.type === 'ANSWER_RECEIVED') {
        partida.value.jaHaRespost = true
      }else if (msg.type === 'VOTE_PROGRESS') {
        progresoRespuestas.value = msg.payload
        aplicarTemporitzador(
          temporitzadorVot,
          msg.payload,
          'deadline_vot',
          'durada_vot_ms'
        )
      }else if (msg.type === 'ROUND_RESULTS') {
        resultadosRonda.value = msg.payload
        partida.value.jaHaRespost = false
        temporitzadorVot.value = null
        aplicarTemporitzador(
          temporitzadorResultats,
          msg.payload,
          'deadline_resultats',
          'durada_resultats_ms'
        )
      }else if(msg.type === 'GAME_FINISH'){
        partida.value.estat = 'acabada'
        // Ja no cal la pregunta ni el resultat de l'última ronda: la pantalla
        // final mostra el gràfic de punts acumulats.
        preguntaActual.value = null
        resultadosRonda.value = null
        partidaFinalizada.value = true
        esImpostor.value = false
        clasificacionFinal.value = msg.payload.classificacio
        temporitzadorVot.value = null
        temporitzadorResultats.value = null
      }else if (msg.type === 'NEW_GAME') {
        const nuevoCodigo = msg.payload.codi_partida
        mode.value = msg.payload.mode ?? mode.value
        esImpostor.value = false
        notify.info("S'ha creat una nova partida. Entrant a la sala...", {
          title: 'Nova partida',
          id: `ws-new-game:${nuevoCodigo}`,
          eventId: `NEW_GAME:${nuevoCodigo}`
        })
        const nombreActual = partida.value.nom
        const nuevoIdParticipant = partida.value.role === 'host'
          ? msg.payload.id_participant_host
          : null
        const nuevoToken = partida.value.role === 'host'
          ? msg.payload.token
          : null

        unirseSala(
          nuevoCodigo,
          nombreActual,
          nuevoIdParticipant,
          nuevoToken
        ).catch(err => {
          error.value = err.message
          notify.error(err.message, { id: `ws-new-game-err:${nuevoCodigo}` })
        })
      }else if (msg.type === 'ERROR') {
        error.value = msg.payload.message
        errorSeq.value++

        // Un error de joc (MIN_MAX, ALREADY_ANSWERED, etc.) no ha
        // d'expulsar el jugador.
        if (!dinsSala) {
          const codiError = msg.payload.code

          if (
            codiError === 'INVALID_TOKEN' ||
            codiError === 'TOKEN_REQUIRED' ||
            codiError === 'PARTICIPANT_NOT_FOUND' ||
            codiError === 'ROOM_NOT_FOUND'
          ) {
            eliminarSession()
          }

          fallar(msg.payload.message)
          tancarSocket()
        } else {
          notify.error(msg.payload.message, {
            id: `ws-error:${msg.payload.code || 'generic'}`
          })
        }
      }
    }
    socket.onerror = () => {partida.value.estat_connexio = false; fallar('No s\'ha pogut connectar al servidor') }
    socket.onclose = () => {partida.value.estat_connexio = false; fallar('Error de desconnexió') }

  })

  const cambiarListo = (listo) => {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
        console.error('WebSocket no conectado')
        return
    }

    socket.send(JSON.stringify({
        type: 'ready',
        ready: listo
    }))
}

// Només el host pot canviar el mode, i només a la sala. El servidor torna a
// difondre'n el valor a tothom mitjançant ROOM_STATE.
const canviarMode = (nouMode) => {
  if (!['clasic', 'impostor', 'contrarellotge'].includes(nouMode)) return
  if (!socket || socket.readyState !== WebSocket.OPEN) return

  mode.value = nouMode
  socket.send(JSON.stringify({
    type: 'SET_MODE',
    mode: nouMode
  }))
}

const iniciarPartida = () => {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;

    socket.send(JSON.stringify({
        type: 'START_ROUND'
    }));
}
// Tanca la ronda oberta sense esperar que tothom hagi respost. Només
// l'amfitrió pot fer-ho; el servidor respon NOT_HOST si no ho és.
const cerrarRonda = () => {
  if (!socket || socket.readyState !== WebSocket.OPEN) return

  socket.send(JSON.stringify({
    type: 'CLOSE_ROUND'
  }))
}
const notificarNuevaPartida = (codi_partida) => {
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    throw new Error('No hi ha connexió amb el servidor')
  }

  socket.send(JSON.stringify({
    type: 'NEW_GAME',
    codi_partida
  }))
}
const enviarRespuesta = (valor) => {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false

  socket.send(JSON.stringify({
    type: 'SUBMIT_ANSWER',
    valor_estimat: Number(valor)
  }))
  return true
}

// Recupera la sessió guardada al navegador. Comparteix la promesa perquè
// el router no obri diverses connexions si es crida més d'un cop.
const restaurarSession = async () => {
  if (partida.value.estat_connexio && partida.value.codi_partida) return true
  if (restaurarEnCurs) return restaurarEnCurs

  const session = leerSession()
  if (!session?.codi_partida || !session?.id_participant || !session?.rejoin_token) {
    eliminarSession()
    return false
  }

  restaurarEnCurs = (async () => {
    try {
      await unirseSala(
        session.codi_partida,
        session.nom,
        session.id_participant,
        session.rejoin_token
      )
      return true
    } catch (e) {
      eliminarSession()
      return false
    } finally {
      restaurarEnCurs = null
    }
  })()

  return restaurarEnCurs
}

  return { 
    partida, 
    jugadores, 
    preguntas, 
    persones, 
    clasificacion, 
    error,
    errorSeq,
    preguntaActual,
    configuracio,
    mode,
    esImpostor,
    respuestaJugador, 
    resultadosRonda,
    progresoRespuestas,
    temporitzadorVot,
    temporitzadorResultats,
    partidaFinalizada,
    clasificacionFinal,
    rutaActual,
    crearSala, 
    actualizarPartida,
    carregarPreguntes, 
    unirseSala,
    cambiarListo,
    canviarMode,
    iniciarPartida,
    cerrarRonda,
    guardarRespuesta,
    enviarRespuesta,
    notificarNuevaPartida,
    salirSala,
    restaurarSession,
    hiHaSessio,
    reset
  }
})
