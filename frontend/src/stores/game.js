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
  const partida = ref(estadoInicial())
  const jugadores = ref([])   // { id, name, puntos, avatar }
  const preguntas = ref([])

  const persones = computed(() => jugadores.value.length)

  const clasificacion = computed(() =>
    [...jugadores.value].sort((a, b) => b.puntos - a.puntos)
  )

  const reset = () => {
    partida.value = estadoInicial()
    jugadores.value = []
    preguntas.value = []
  }

  return { partida, jugadores, preguntas, persones, clasificacion, reset }
})
