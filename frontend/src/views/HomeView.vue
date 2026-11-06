<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'

const router = useRouter()
const game = useGameStore()

const name = ref('')
const code = ref('')
const mostrarCrear = ref(false)
const mostrarUnirse = ref(false)

// Botó Crear Sala -> Ens porta directament al Lobby
const confirmarCrear = () => {
  if (!name.value.trim()) {
    alert('Escriu un nom!')
    return
  }
  
  // Guardem a l'store de manera segura (sense que pugui petar)
  if (!game.player) game.player = {}
  game.player.name = name.value
  game.player.role = 'host'
  game.roomCode = String(Math.floor(Math.random() * 90000) + 10000) // Codi de 5 xifres

  // Saltem al Lobby
  router.push('/lobby')
}

// Botó Unir-se -> Ens porta al Lobby com a Player
const confirmarUnirse = () => {
  if (!name.value.trim() || !code.value.trim()) {
    alert('Omple el nom i el codi!')
    return
  }

  if (!game.player) game.player = {}
  game.player.name = name.value
  game.player.role = 'player'
  game.roomCode = code.value.toUpperCase()

  router.push('/lobby')
}
</script>

<template>
  <div class="pantalla-inici">
    <h1 class="titol">HOW MUCH LIVE</h1>

    <div class="caixa-formulari">
      <label class="etiqueta">Username</label>
      <input
        v-model="name"
        type="text"
        placeholder="Introdueix el teu username"
        class="camp-text"
      />

      <!-- Botons d'Inici -->
      <div v-if="!mostrarUnirse" class="fila-botons">
        <button class="boto-fosc" @click="confirmarCrear">
          Crear Sala
        </button>
        <button class="boto-fosc" @click="mostrarUnirse = true">
          Unir-se a sala
        </button>
      </div>

      <!-- Formulari d'Unir-se amb codi -->
      <div v-else class="zona-codi">
        <label class="etiqueta">Codi de la Sala</label>
        <input
          v-model="code"
          type="text"
          placeholder="Ex: 12345"
          class="camp-text"
          maxlength="5"
        />
        <div class="fila-botons mt-2">
          <button class="boto-fosc" @click="confirmarUnirse">
            Entrar
          </button>
          <button class="boto-enrere" @click="mostrarUnirse = false">
            Enrere
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pantalla-inici {
  background-color: #9ea4a8;
  height: 100vh;
  width: 100vw;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
}

.titol {
  color: white;
  font-size: 3rem;
  font-weight: 800;
  margin-bottom: 25px;
}

.caixa-formulari {
  width: 100%;
  max-width: 420px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.etiqueta {
  color: white;
  font-weight: bold;
}

.camp-text {
  width: 100%;
  padding: 12px;
  border-radius: 8px;
  border: 2px solid #2c3e50;
  background-color: white;
  font-size: 1rem;
  box-sizing: border-box;
}

.fila-botons {
  display: flex;
  gap: 12px;
  width: 100%;
}

.mt-2 {
  margin-top: 10px;
}

.boto-fosc {
  flex: 1;
  background-color: #31424d;
  color: white;
  border: none;
  padding: 13px;
  font-size: 1rem;
  font-weight: bold;
  border-radius: 8px;
  cursor: pointer;
}

.boto-fosc:hover {
  background-color: #222d34;
}

.boto-enrere {
  background: transparent;
  color: white;
  border: 1px solid white;
  padding: 13px;
  border-radius: 8px;
  cursor: pointer;
}

.zona-codi {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
</style>