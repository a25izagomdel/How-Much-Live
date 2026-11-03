import {ref, computed} from 'vue'
import {defineStore} from 'pinia'
export const useGameStore = defineStore('game', () => {

    const name = ref('')
    const puntos = ref(0)
    const role = ref('')
    const Preguntas = ref([])
    const listo = ref(false)
    const ronda = ref(0)
    const roomCode = ref('')

    return {
        name,
        puntos,
        role,
        Preguntas,
        listo,
        ronda,
        roomCode
    }
})