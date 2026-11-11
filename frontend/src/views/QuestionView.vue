<script setup>
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'

const router = useRouter()
const game = useGameStore()

// Valor que escriu l'usuari
const resposta = ref(0)
const respuestaEnviada = ref(false)

watch(
  () => game.preguntaActual,
  (pregunta) => {
    if (pregunta) {
      respuesta.value = pregunta.min
      respuestaEnviada.value = false
    }
  },
  { immediate: true }
)

// Funció per respondre
const respondre = () => {
  if (respuestaEnviada.value) return

  if (respuesta.value === null || respuesta.value === '') {
    alert('Escriu una respuesta')
    return
  }

  const enviada = game.enviarRespuesta(respuesta.value)

  if (!enviada) {
    alert('No s"ha pogut enviar la respuesta')
    return
  }

  game.guardarRespuesta(respuesta.value)
  respuestaEnviada.value = true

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

      <button
        class="boto-respondre"
        :disabled="respuestaEnviada"
        @click="respondre"
      >
        {{ respuestaEnviada ? 'Respuesta enviada' : 'Respondre' }}
      </button>

      </div>

    </div>
  </div>
</template>

