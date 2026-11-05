<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router' 
import { useGameStore } from '../stores/game'

const router = useRouter()
const game = useGameStore()

const name = ref('')
const code = ref('')
const role = ref('')
const mostrarCodi = ref(false) 
const createRoom = () => {
  if (!name.value.trim()) return
  game.player.name = name.value 
  game.player.role = 'host'
  game.roomCode = String(Math.floor(Math.random() * 100000)).padStart(5, '0') 
  game.setPhase('LOBBY')

  router.push('/lobby')
}

const joinRoom = () => {
  if (!name.value.trim() || !code.value.trim()) return
  game.player.name = name.value
  game.player.role = 'player'
  game.roomCode = code.value.toUpperCase()
  game.setPhase('LOBBY')

  router.push('/lobby') 
}
</script>

<template>
  <div class="pantalla">
    <h1>HOW MUCH LIVE</h1>

    <v-text-field
      v-model="name"
      label="Username"
      placeholder="Introdueix el teu nom"
      bg-color="white"
      class="caixa-text"
    />

    <div v-if="!mostrarCodi" class="fila-botons">
      <v-btn color="#2c3e50" @click="createRoom">
        Crear Sala
      </v-btn>
      <v-btn color="#2c3e50" @click="mostrarCodi = true">
        Unir-se a sala
      </v-btn>
    </div>

    <div v-else class="fila-codi">
      <v-text-field
        v-model="code"
        label="Codi de la sala"
        placeholder="Ex: 12345"
        bg-color="white"
        class="caixa-text"
      />
      <div class="fila-botons">
        <v-btn color="#2c3e50" @click="joinRoom">
          Entrar
        </v-btn>
        <v-btn color="grey-darken-3" @click="mostrarCodi = false">
          Enrere
        </v-btn>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pantalla {
  background-color: #9e9e9e;
  height: 100vh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 15px;
}

h1 {
  color: white;
  font-size: 3rem;
  margin-bottom: 10px;
}

.caixa-text {
  width: 320px;
}

.fila-botons {
  display: flex;
  gap: 10px;
}

.fila-codi {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
</style>