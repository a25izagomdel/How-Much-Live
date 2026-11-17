import {ref, computed} from 'vue'
import {defineStore} from 'pinia'
import { API_BASE, WS_URL } from '../config'
  const estadoInicial = () => ({
    playerId: '',
    id_participant: null,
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

  const SESSION_KEY = "howmuch:session"

  const guardarSession = () =>{
    if(!partida.value.codi_partida || !partida.value.id_participant) return
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({
      codi_partida: partida.value.codi_partida,
      nom: partida.value.nom,
      id_participant: partida.value.id_participant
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
  
  const partida = ref(estadoInicial())
  const jugadores = ref([])   // { playerId, id_participant, nom, punts, role, listo }
  const preguntas = ref([])
  const preguntaActual = ref(null)
  const configuracio = ref({
    tema: 'Història',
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
      const response = await fetch(`/api/participants/${idParticipant}`, {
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


  const reset = () => {
    socket?.close()
    socket = null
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

  const unirseSala = (codi_partida, nom, id_participant = null) => new Promise((resolve, reject) => {
    if (socket && socket.readyState <= WebSocket.OPEN) {
      socket.onclose = null
      socket.close()
    }

    let resolt = false;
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
      socket.send(JSON.stringify({ type: 'JOIN_ROOM', codi_partida, nom, id_participant }))
    }
    socket.onmessage = (event) => {
      const msg = JSON.parse(event.data)
      if (msg.type === 'joined') {
        partida.value.playerId = msg.payload.playerId
        partida.value.id_participant = msg.payload.id_participant ?? id_participant
        partida.value.nom = nom
        partida.value.codi_partida = msg.payload.codi_partida
        partida.value.role = msg.payload.role
        guardarSession()
        resoldre()
      } else if (msg.type === 'ROOM_STATE') {
        console.log('Estado recibido:', msg.payload.jugadors);
        jugadores.value = msg.payload.jugadors
      } 
      else if (msg.type === 'ROUND_STARTED') {
        preguntaActual.value = msg.payload.question
        partida.value.ronda = msg.payload.nombre_ronda
        partida.value.num_rondas = msg.payload.num_rondas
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

        socket.close()

        unirseSala(
          nuevoCodigo,
          nombreActual,
          nuevoIdParticipant
        ).catch(err => {
          error.value = err.message
        })
      }else if (msg.type === 'ERROR') {
        error.value = msg.payload.message
        fallar(msg.payload.message)
        socket?.close()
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
    await unirseSala(session.codi_partida, session.nom, session.id_participant)
    return true
  } catch (e) {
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
