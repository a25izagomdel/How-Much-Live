<script setup>
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import Leaderboard from '../components/Leaderboard.vue'

const router = useRouter()
const game = useGameStore()

const tornarASala = () => router.push('/lobby')

const salir = () => {
  game.reset()
  router.push('/')
}

onMounted(() => {
  if (game.jugadores.length === 0) {
    game.partida.id = '1'
    game.partida.roomCode = '12345'
    game.jugadores = [
      { id: '1', name: 'Sancho', puntos: 20 },
      { id: '2', name: 'Panza', puntos: 18 },
    ]
  }
})
</script>

<template>
  <div class="pantalla">
    <div class="caixa-codi">
      {{ game.roomCode || 'XXXX-XXXX' }}
    </div>

    <h1>HOW MUCH LIVE</h1>

    <Leaderboard :jugadores="game.clasificacion" :mi-id="game.partida.id" />

    <div class="botones">
      <v-btn color="#2c3e50" @click="tornarASala">Tornar a sala</v-btn>
      <v-btn color="#2c3e50" @click="salir">Salir</v-btn>
    </div>
  </div>
</template>

<style scoped>
.pantalla {
  position: relative;
  background-color: #9e9e9e;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 24px;
  padding: 24px;
}
h1 { color: white; font-size: 48px; }
.codi-sala {
  position: absolute;
  top: 0;
  left: 0;  
  background: #d0d0d0;
  font-size: 12px;
  padding: 2px 10px;
}
.botones {
  display: flex;
  justify-content: space-between;
  width: 100%;
  max-width: 420px;
}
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
</style>