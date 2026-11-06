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
    router.push('/results')
    return
  }

  // Guardem la resposta
  if (game.submitAnswer) {
    game.submitAnswer(resposta.value)
  }

  // Més endavant, quan tinguis la pantalla de resultats, faràs:
  // router.push('/results')
  alert(`Resposta enviada: ${resposta.value} ${pregunta.value.unitat}`)
}
</script>

<template>
  <div class="pantalla-question">
    <!-- Codi de sala a dalt a l'esquerra -->
    <div class="caixa-codi">
      {{ game.roomCode || 'XXXX-XXXX' }}
    </div>

    <!-- Títol principal -->
    <h1 class="titol">HOW MUCH LIVE</h1>

    <!-- Targeta central de la pregunta -->
    <div class="targeta-pregunta">
      
      <!-- 1. A DALT: El text de la pregunta -->
      <h2 class="text-pregunta">
        {{ pregunta.text }}
      </h2>

      <!-- 2. AL MIG: Imatge relacionada -->
      <div class="contenidor-imatge">
        <img 
          :src="pregunta.imatge" 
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

<style scoped>
.pantalla-question {
  background-color: #9ea4a8;
  height: 100vh;
  width: 100vw;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  position: relative;
  box-sizing: border-box;
}

/* Codi a dalt a l'esquerra */
.caixa-codi {
  position: absolute;
  top: 20px;
  left: 20px;
  background-color: #bdc3c7;
  color: #2c3e50;
  padding: 6px 14px;
  font-weight: bold;
  border-radius: 4px;
}

.titol {
  color: white;
  font-size: 2.8rem;
  font-weight: 800;
  margin-bottom: 20px;
}

/* Targeta blanca central */
.targeta-pregunta {
  background-color: white;
  border: 3px solid #2c3e50;
  border-radius: 16px;
  width: 100%;
  max-width: 580px;
  padding: 24px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 18px;
  box-sizing: border-box;
}

/* 1. Text de la pregunta a dalt */
.text-pregunta {
  font-size: 1.35rem;
  font-weight: bold;
  color: #2c3e50;
  text-align: center;
  margin: 0;
}

/* 2. Imatge al mig */
.contenidor-imatge {
  width: 100%;
  height: 230px;
  overflow: hidden;
  border-radius: 10px;
  border: 2px solid #2c3e50;
}

.imatge-pregunta {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* 3. Zona per respondre a baix */
.zona-resposta {
  display: flex;
  gap: 12px;
  width: 100%;
}

.camp-resposta {
  flex: 1;
  padding: 12px;
  border-radius: 8px;
  border: 2px solid #2c3e50;
  font-size: 1.1rem;
  outline: none;
  box-sizing: border-box;
}

.boto-respondre {
  background-color: #31424d;
  color: white;
  border: none;
  padding: 12px 28px;
  font-size: 1.05rem;
  font-weight: bold;
  border-radius: 8px;
  cursor: pointer;
  transition: 0.2s;
}

.boto-respondre:hover {
  background-color: #222d34;
}
</style>