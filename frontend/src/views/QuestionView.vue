<script setup>
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'

const router = useRouter()
const game = useGameStore()

// Valor que escriu l'usuari
const respuesta = ref(0)
const respuestaEnviada = ref(false)

watch(
  () => game.preguntaActual,
  (pregunta) => {
    if (pregunta) {
      respuesta.value = pregunta.minimo
      respuestaEnviada.value = false
    }
  },
  { immediate: true }
)

// Quan arriben els resultats de la ronda, passa a la pantalla de resultats.
watch(
  () => game.resultadosRonda,
  (resultat) => {
    if (resultat) router.push('/results')
  }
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
      {{ game.partida.codi_partida || 'XXXXX' }}
    </div>

    <!-- Título y contador de rondas -->
    <div class="contenidor-titol">

      <h1 class="titol">HOW MUCH LIVE</h1>

      <div v-if="game.partida.ronda > 0" class="contador-ronda">
        RONDA {{ game.partida.ronda }} / {{ game.configuracio.numQuestions }}
      </div>

    </div>

    <!-- Targeta central de la pregunta -->
    <div class="targeta-pregunta">
      
      <!-- 1. A DALT: El text de la pregunta -->
      <h2 class="text-pregunta">
        {{ game.preguntaActual?.enunciat }}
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
      <!-- 3. Slider de respuesta -->
      <div class="zona-resposta">

        <!-- Respuesta actual arriba -->
        <strong class="valor-respuesta">
          {{ respuesta }}  {{ game.preguntaActual?.unitat }}
        </strong>

        <!-- Mínimo, barra y máximo -->
        <div class="contenidor-slider">

          <span class="valor-minim">
            {{ game.preguntaActual?.minimo }} {{ game.preguntaActual?.unitat }}
          </span>

          <input
            v-model.number="respuesta"
            type="range"
            :min="game.preguntaActual?.minimo ?? 0"
            :max="game.preguntaActual?.maximo ?? 100"
            step="1"
            class="slider-resposta"
            :disabled="respuestaEnviada"
          />

          <span class="valor-maxim">
            {{ game.preguntaActual?.maximo }} {{ game.preguntaActual?.unitat }}
          </span>

        </div>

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

