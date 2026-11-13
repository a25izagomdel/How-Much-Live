import {ref, computed} from 'vue'
import {defineStore} from 'pinia'
import { API_BASE, WS_URL } from '../config'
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
    estat_connexio: false,
  })

export const useGameStore = defineStore('game', () => {
  
  let socket = null
  const error = ref(null)
  // S'incrementa amb cada ERROR perquè els watchers reaccionin encara
  // que el missatge sigui exactament el mateix que l'anterior.
  const errorSeq = ref(0)

  const SESSION_KEY = "howmuch:session"
  const TOKEN_KEY = "howmuch:token"

  const clauToken = (codi_partida, nom) =>
    `${TOKEN_KEY}:${String(codi_partida || '').toUpperCase()}:${nom || ''}`

  // Guardem el token al sessionStorage (per F5) i al localStorage
  // (per si es tanca la pestanya i es torna a entrar amb el mateix nom).
  const guardarSession = () =>{
    if(!partida.value.codi_partida || !partida.value.id_participant) return

    const session = {
      codi_partida: partida.value.codi_partida,
      nom: partida.value.nom,
      id_participant: partida.value.id_participant,
      rejoin_token: partida.value.rejoin_token
    }

    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
    localStorage.setItem(clauToken(session.codi_partida, session.nom), JSON.stringify(session))
  }

  const leerSession = () => {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_KEY) || null)
    } catch {
      return null
    }
  }

  const llegirSessionLocal = (codi_partida, nom) => {
    try {
      return JSON.parse(localStorage.getItem(clauToken(codi_partida, nom)) || null)
    } catch {
      return null
    }
  }

  const eliminarSessionLocal = (codi_partida, nom) => {
    if (!codi_partida || !nom) return
    localStorage.removeItem(clauToken(codi_partida, nom))
  }

  const eliminarSession = () => {
    sessionStorage.removeItem(SESSION_KEY)
    eliminarSessionLocal(partida.value.codi_partida, partida.value.nom)
  }
  
  const partida = ref(estadoInicial())
  const jugadores = ref([])   // { playerId, id_participant, nom, punts, role, listo }
  const preguntas = ref([])
  const preguntaActual = ref(null)
  const configuracio = ref({
    tema: 'Història',
    idCategoria: 8,
    numQuestions: 5
  })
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

  const resultadosRonda = ref(null)

  const partidaFinalizada = ref(false)
  const clasificacionFinal = ref([])

const salirSala = async () => {
  const idParticipant = partida.value.id_participant
  if (idParticipant) {
    try {
      const response = await fetch(`${API_BASE}/participants/${idParticipant}`, {
        method: 'DELETE'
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


  // Tanca el socket actual anul·lant abans tots els handlers.
  // Així un tancament manual no dispara onclose/onerror del socket vell.
  const tancarSocket = () => {
    if (!socket) return

    const socketAnterior = socket
    socket = null

    socketAnterior.onopen = null
    socketAnterior.onmessage = null
    socketAnterior.onerror = null
    socketAnterior.onclose = null

    try {
      socketAnterior.close()
    } catch {}
  }

  const reset = () => {
    tancarSocket()
    eliminarSession()
    partida.value = estadoInicial()
    jugadores.value = []
    preguntas.value = []
    preguntaActual.value = null
    respuestaJugador.value = null
    resultadosRonda.value = null
    progresoRespuestas.value = {
      answered: 0,
      total: 0
    }
    partidaFinalizada.value = false
    clasificacionFinal.value = []
  }

  const crearSala = async (options = {}) =>{
    try{
      const response = await fetch(`${API_BASE}/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options)
      })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || 'Error al crear la sala')
      }
      const data = await response.json()
      partida.value.id_participant = data.id_participant ?? null
      partida.value.rejoin_token = data.token ?? null
      return data
    }catch (err) {
      error.value = err.message
      throw err
    }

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
    const sessioLocal = llegirSessionLocal(codi, nom)

    // Si no ens passen id/token, recuperem la sessió que aquest navegador
    // hagués guardat per a aquesta sala i aquest nom.
    const idFinal = id_participant ?? sessioLocal?.id_participant ?? null
    const tokenFinal = rejoin_token ?? sessioLocal?.rejoin_token ?? null
    const teSessioLocal = !id_participant && Boolean(sessioLocal?.id_participant)

    tancarSocket()

    let resolt = false;
    let dinsSala = false;
    const resoldre = () => {if(!resolt) {resolt = true; resolve()}}
    const fallar = (misatge) => {if(!resolt) {resolt = true; reject(new Error(misatge))}}

    // Reinicia l'estat de la partida anterior (sense tancar el socket nou).
    partidaFinalizada.value = false
    clasificacionFinal.value = []
    resultadosRonda.value = null
    preguntaActual.value = null
    jugadores.value = []
    progresoRespuestas.value = { answered: 0, total: 0 }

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
        dinsSala = true
        partida.value.playerId = msg.payload.playerId
        partida.value.id_participant = msg.payload.id_participant ?? idFinal
        partida.value.rejoin_token = msg.payload.token ?? tokenFinal
        partida.value.punts = msg.payload.punts ?? 0
        // El servidor mana el nom real del participant (pot diferir del
        // que s'ha enviat si s'ha reconectat amb un token).
        partida.value.nom = msg.payload.nom ?? nom
        partida.value.codi_partida = msg.payload.codi_partida
        partida.value.role = msg.payload.role
        guardarSession()
        resoldre()
      } else if (msg.type === 'ROOM_STATE') {
        console.log('Estado recibido:', msg.payload.jugadors);
        jugadores.value = msg.payload.jugadors

        // El host pot canviar si l'amfitrió surt de la sala: reflectim
        // el rol i els punts que el servidor assigna al jugador local.
        const jo = jugadores.value.find(j => j.playerId === partida.value.playerId)
        if (jo) {
          partida.value.role = jo.role
          partida.value.punts = jo.punts ?? partida.value.punts
          partida.value.listo = jo.listo ?? partida.value.listo
        }
      } 
      else if (msg.type === 'ROUND_STARTED') {
        preguntaActual.value = msg.payload.question
        partida.value.ronda = msg.payload.nombre_ronda
        resultadosRonda.value = null
        progresoRespuestas.value = {
          answered: 0,
          total: 0
        }
      }else if (msg.type === 'ANSWER_RECEIVED') {
        console.log('Respuesta aceptada')
      }else if (msg.type === 'VOTE_PROGRESS') {
        progresoRespuestas.value = msg.payload
      }else if (msg.type === 'ROUND_RESULTS') {
        resultadosRonda.value = msg.payload
      }else if(msg.type === 'GAME_FINISH'){
        partidaFinalizada.value = true
        clasificacionFinal.value = msg.payload.classificacio
      }else if (msg.type === 'NEW_GAME') {
        const nuevoCodigo = msg.payload.codi_partida
        const nombreActual = partida.value.nom
        const nuevoIdParticipant = partida.value.role === 'host'
          ? msg.payload.id_participant_host
          : null
        // El host de la sala nova té un token nou, que arriba al payload.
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
        })
      }else if (msg.type === 'ERROR') {
        error.value = msg.payload.message
        errorSeq.value++

        // Només tanquem el socket si encara no hem entrat a la sala.
        // Un error de joc (MIN_MAX, ALREADY_ANSWERED, etc.) no ha
        // d'expulsar el jugador.
        if (!dinsSala) {
          const codiError = msg.payload.code

          // Si el token guardat al navegador ja no val (participant
          // esborrat o BD reiniciada), l'esborrem i reintentem entrar
          // com a participant nou.
          if (
            teSessioLocal &&
            (codiError === 'INVALID_TOKEN' || codiError === 'PARTICIPANT_NOT_FOUND')
          ) {
            eliminarSessionLocal(codi, nom)
            tancarSocket()
            unirseSala(codi, nom).then(resoldre).catch(fallar)
            return
          }

          fallar(msg.payload.message)
          tancarSocket()
        }
      }
    }
    socket.onerror = () => {partida.value.estat_connexio = false; fallar('No s\'ha pogut conectar al servidor') }
    socket.onclose = () => {partida.value.estat_connexio = false; fallar('Error de desconexió') }

  })

  const cambiarListo = (listo) => {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
        console.error('WebSocket no conectado')
        return
    }

    console.log('Enviando estado:', listo)

    socket.send(JSON.stringify({
        type: 'ready',
        ready: listo
    }))
}
const iniciarPartida = () => {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;

    socket.send(JSON.stringify({
        type: 'START_ROUND'
    }));
}
const notificarNuevaPartida = (codi_partida) => {
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    throw new Error('No hay conexión con el servidor')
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

const restaurarSession = async () => {
  const session = leerSession()
  if (!session?.codi_partida || !session?.id_participant) return false

  try {
    await unirseSala(
      session.codi_partida,
      session.nom,
      session.id_participant,
      session.rejoin_token
    )
    return true
  } catch (e) {
    // La sessió ja no és vàlida: netegem també el token del localStorage.
    eliminarSessionLocal(session.codi_partida, session.nom)
    eliminarSession()
    return false
  }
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
    respuestaJugador, 
    resultadosRonda,
    progresoRespuestas,
    partidaFinalizada,
    clasificacionFinal,
    crearSala, 
    carregarPreguntes, 
    unirseSala,
    cambiarListo, 
    iniciarPartida,
    guardarRespuesta,
    enviarRespuesta,
    notificarNuevaPartida,
    salirSala,
    restaurarSession,
    reset
  }
})
