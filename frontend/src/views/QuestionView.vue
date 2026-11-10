<script setup>
import { ref } from 'vue'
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
const resposta = ref('')

// Funció per respondre
const respondre = () => {
  if (!resposta.value) {
    alert('Escriu una estimació abans de respondre!')
    return
  }

  // Guardem la resposta
  if (game.submitAnswer) {
    game.submitAnswer(resposta.value)
  }

  // Més endavant, quan tinguis la pantalla de resultats, faràs:
  router.push('/results')
  alert(`Resposta enviada: ${resposta.value} ${pregunta.value.unitat}`)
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
        {{ game.preguntaActual?.question }}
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

      <!-- 3. A BAIX: Camp per respondre i botó -->
      <div class="zona-resposta">
        <input
          v-model.number="resposta"
          type="number"
          placeholder="La teva estimació..."
          class="camp-resposta"
        />
        
        <button class="boto-respondre" @click="respondre">
          Respondre
        </button>
      </div>

    </div>
  </div>
</template>

