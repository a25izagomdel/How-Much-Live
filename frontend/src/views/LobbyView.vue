<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'

const router = useRouter()
const game = useGameStore()

// Configuració de la partida (Columna Esquerra)
const selectedTheme = ref('Història')
const themes = ['Història', 'Ciència', 'Cultura General', 'Geografia']

const numQuestions = ref(5)
const questionOptions = [5, 10, 15, 20]

// Llista de participants amb el seu estat "Listo" (Columna Dreta)
// Afegim l'usuari actual + jugadors simulats de prova com a la teva imatge:
const players = ref([
  { id: 1, name: game.player?.name || 'Tu', isMe: true, ready: false },
  { id: 2, name: 'Bearaldine', isMe: false, ready: true },
  { id: 3, name: 'Chaplin', isMe: false, ready: false }
])

// Canviar l'estat listo d'un jugador
const toggleReady = (player) => {
  player.ready = !player.ready
}

// Botó Iniciar de baix a la dreta
const startGame = () => {
  router.push('/question')
}
</script>

<template>
  <div class="pantalla-lobby">
    <!-- Codi de la sala a dalt a l'esquerra -->
    <div class="caixa-codi">
      {{ game.roomCode || 'XXXX-XXXX' }}
    </div>

    <!-- Títol principal -->
    <h1 class="titol">HOW MUCH LIVE</h1>

    <!-- Contenidor de 2 columnes -->
    <div class="contingut-lobby">
      
      <!-- COLUMNA ESQUERRA: Opcions de configuració -->
      <div class="columna-esquerra">
        <label class="etiqueta">Tema</label>
        <select v-model="selectedTheme" class="camp-select">
          <option v-for="t in themes" :key="t" :value="t">{{ t }}</option>
        </select>

        <label class="etiqueta">Numero Preguntas</label>
        <select v-model="numQuestions" class="camp-select">
          <option v-for="n in questionOptions" :key="n" :value="n">{{ n }}</option>
        </select>
      </div>

      <!-- COLUMNA DRETA: Llista de jugadors -->
      <div class="columna-dreta">
        <div 
          v-for="p in players" 
          :key="p.id" 
          class="targeta-jugador"
          @click="toggleReady(p)"
        >
          <!-- Avatar + Nom -->
          <div class="jugador-info">
            <div class="avatar-cercle">
              👤
            </div>
            <span class="jugador-nom">{{ p.name }}</span>
          </div>

          <!-- Checkbox "Listo" -->
          <div class="jugador-listo">
            <input 
              type="checkbox" 
              :checked="p.ready" 
              class="checkbox-listo"
            />
            <label>Listo</label>
          </div>
        </div>
      </div>

    </div>

    <!-- BOTÓ INICIAR A BAIX A LA DRETA -->
    <div class="zona-iniciar">
      <button class="boto-iniciar" @click="startGame">
        Iniciar
      </button>
    </div>
  </div>
</template>

<style scoped>
.pantalla-lobby {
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

/* Codi a dalt a l'esquerra com la captura */
.caixa-codi {
  position: absolute;
  top: 20px;
  left: 20px;
  background-color: #bdc3c7;
  color: #2c3e50;
  padding: 6px 14px;
  font-weight: bold;
  border-radius: 4px;
  letter-spacing: 1px;
}

.titol {
  color: white;
  font-size: 3rem;
  font-weight: 800;
  margin-bottom: 30px;
}

/* Grid de 2 columnes */
.contingut-lobby {
  display: flex;
  gap: 35px;
  width: 100%;
  max-width: 750px;
}

.columna-esquerra, .columna-dreta {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.etiqueta {
  color: white;
  font-weight: bold;
  font-size: 0.95rem;
}

/* Desplegables de l'esquerra */
.camp-select {
  width: 100%;
  padding: 12px;
  border-radius: 10px;
  border: 2px solid #2c3e50;
  background-color: white;
  font-size: 1.05rem;
  font-weight: bold;
  color: #2c3e50;
  outline: none;
}

/* Targetes blanques dels jugadors */
.targeta-jugador {
  background-color: white;
  border: 2.5px solid #2c3e50;
  border-radius: 12px;
  padding: 10px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: pointer;
  user-select: none;
}

.jugador-info {
  display: flex;
  align-items: center;
  gap: 12px;
}

.avatar-cercle {
  background-color: #2c3e50;
  color: white;
  border-radius: 50%;
  width: 38px;
  height: 38px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.2rem;
}

.jugador-nom {
  font-weight: bold;
  font-size: 1.1rem;
  color: #2c3e50;
}

/* Secció "Listo" amb checkbox */
.jugador-listo {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: bold;
  color: #2c3e50;
}

.checkbox-listo {
  width: 18px;
  height: 18px;
  cursor: pointer;
}

/* Botó Iniciar a baix a la dreta */
.zona-iniciar {
  width: 100%;
  max-width: 750px;
  display: flex;
  justify-content: flex-end;
  margin-top: 35px;
}

.boto-iniciar {
  background-color: #31424d;
  color: white;
  border: none;
  padding: 12px 40px;
  font-size: 1.1rem;
  font-weight: bold;
  border-radius: 8px;
  cursor: pointer;
  transition: 0.2s;
}

.boto-iniciar:hover {
  background-color: #1f2b32;
}
</style>