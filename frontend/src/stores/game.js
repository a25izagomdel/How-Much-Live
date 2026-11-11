import {ref, computed} from 'vue'
import {defineStore} from 'pinia'
  const estadoInicial = () => ({
    id: '',
    name: '',
    role: '',
    puntos: 0,
    listo: false,
    ronda: 0,
    roomCode: '',
    estat_connexio: false,
  })

export const useGameStore = defineStore('game', () => {
  
  let socket = null
  const error = ref(null)
  
  const partida = ref(estadoInicial())
  const jugadores = ref([])   // { id, name, puntos, avatar }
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
    [...jugadores.value].sort((a, b) => b.puntos - a.puntos)
  )
  const progresoRespuestas = ref({
    answered: 0,
    total: 0
  })

  const resultadosRonda = ref(null)

  const partidaFinalizada = ref(false)
  const clasificacionFinal = ref([])

  const reset = () => {
    socket?.close()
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

  const crearSala = async () =>{
    try{
      const response = await fetch('/api/rooms', { method: 'POST' })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || 'Error al crear la sala')
      }
      const data = await response.json()
      return data.roomCode
    }catch (err) {
      error.value = err.message
      throw err
    }

  }

  const carregarPreguntes = async () => {
    const response = await fetch('/api/preguntes')
    preguntas.value = await response.json()
  }

  const unirseSala = (roomCode, name) => new Promise((resolve, reject) => {
    socket = new WebSocket(`ws://${location.host}/ws`)
    socket.onopen = () => {
      partida.value.estat_connexio = true
      socket.send(JSON.stringify({ type: 'JOIN_ROOM', roomCode, name }))
    }
    socket.onmessage = (event) => {
      const msg = JSON.parse(event.data)
      if (msg.type === 'joined') {
        partida.value.id = msg.payload.playerId
        partida.value.name = name
        partida.value.roomCode = msg.payload.roomCode
        partida.value.role = msg.payload.role
        resolve()
      } else if (msg.type === 'ROOM_STATE') {
        console.log('Estado recibido:', msg.payload.jugadors);
        jugadores.value = msg.payload.jugadors
      } 
      else if (msg.type === 'ROUND_STARTED') {
        preguntaActual.value = msg.payload.question
        partida.value.ronda = msg.payload.roundNumber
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
      }
      else if (msg.type === 'ERROR') {
        error.value = msg.payload.message
        reject(new Error(msg.payload.message))
      }
    }
    socket.onerror = () => {partida.value.estat_connexio = false; socket = null }
    socket.onclose = () => reject(new Error('Error de connexió'))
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
const enviarRespuesta = (valor) => {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false

  socket.send(JSON.stringify({
    type: 'SUBMIT_ANSWER',
    value: Number(valor)
  }))
  return true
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
    reset
  }
})
