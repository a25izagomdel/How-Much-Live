<script setup>
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'

const router = useRouter()
const game = useGameStore()

// Dades de la pregunta de prova (text, imatge i unitat)
const pregunta = ref({
  text: 'Quants metres d’alçada té la Torre Eiffel?',
  imatge: 'https://images.unsplash.com/photo-1511739001486-6bfe10ce785f?w=600&auto=format&fit=crop&q=80',
  unitat: 'metres'
})

// Valor que escriu l'usuari
const resposta = ref(0)

watch(
  () => game.preguntaActual,
  (pregunta) => {
    if (pregunta) {
      respuesta.value = pregunta.min
    }
  },
  { immediate: true }
)

// Funció per respondre
const respondre = () => {
  if (respuesta.value === null || respuesta.value === '') {
    alert('Selecciona una respuesta')
    return
  }

  game.guardarRespuesta(respuesta.value)
  
  const enviada = game.enviarRespuesta(respuesta.value)

  if (!enviada) {
    alert('No se ha podido enviar la respuesta')
    return
  }
  console.log('Respuesta enviada:', game.respuestaJugador)
}
</script>

<template>
  <div class="pantalla-question">
    <!-- Codi de sala a dalt a l'esquerra -->
    <div class="caixa-codi">
      {{ game.partida.roomCode || 'XXXXX' }}
    </div>

    <!-- Títol principal -->
    <h1 class="titol">HOW MUCH LIVE</h1>

    <!-- Targeta central de la pregunta -->
    <div class="targeta-pregunta">
      
      <!-- 1. A DALT: El text de la pregunta -->
      <h2 class="text-pregunta">
        {{ game.preguntaActual?.text }}
      </h2>

      <!-- 2. AL MIG: Imatge relacionada -->
      <div class="contenidor-imatge">
        <img 
          v-if="game.preguntaActual?.imatge"
          :src="game.preguntaActual.imatge" 
          alt="Imatge de la pregunta" 
          class="imatge-pregunta"
        />
      </div>

      <!-- 3. Slider de resposta-->
      <div class="zona-resposta">

      <div class="valors-slider">
        <span>{{ game.preguntaActual?.min }}</span>

        <strong>{{ respuesta }}{{ game.preguntaActual?.unit }}</strong>

        <span>{{ game.preguntaActual?.max }}</span>
      </div>

      <input
        v-model.number="respuesta"
        type="range"
        :min="game.preguntaActual?.min ?? 0"
        :max="game.preguntaActual?.max ?? 100"
        step="1"
        class="slider-resposta"
      />

      <button class="boto-respondre" @click="respondre">
        Respondre
      </button>

      </div>

    </div>
  </div>
</template>

