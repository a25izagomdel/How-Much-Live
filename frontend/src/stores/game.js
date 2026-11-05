import {ref, computed} from 'vue'
import {defineStore} from 'pinia'
export const useGameStore = defineStore('game', () => {

    const partida = ref({
        name: '',
        puntos: 0,
        role: '',
        listo: false,
        ronda: 0,
        roomCode: ''
    })

    const preguntas = ref([])

    return {
        partida,
        preguntas,
    }
})