<script setup>
import { onMounted, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import Leaderboard from '../components/Leaderboard.vue'

const router = useRouter()
const game = useGameStore()

const jugadoresClasificacion = computed(() => {
  const lista = game.resultadosRonda?.classificacio ?? game.clasificacion
  return lista.map(j => ({
    id: j.playerId ?? j.id,
    name: j.name,
    puntos: j.punts ?? j.puntos,
    avatar: j.avatar
  }))
})

const tornarASala = () => router.push('/lobby')

const salir = () => {
  game.reset()
  router.push('/')
}

onMounted(() => {
  if (!game.partida.estat_connexio) router.push('/')
})

watch(
  () => game.preguntaActual,
  (pregunta) => {
    if (pregunta) {
      router.push('/question')
    }
  }
)

</script>

<template>
  <div class="pantalla">
    <div class="caixa-codi">
      {{ game.partida.roomCode || 'XXXXX' }}
    </div>

    <h1>HOW MUCH LIVE</h1>

    <Leaderboard
      :jugadores="game.resultadosRonda?.classificacio || game.clasificacion"
      :mi-id="game.partida.id"
    />

    <div class="botones">
      <v-btn color="#2c3e50" @click="tornarASala" class="boto-enrere">Tornar a sala</v-btn>
      <v-btn color="#2c3e50" @click="salir" class="boto-enrere">Salir</v-btn>
    </div>
  </div>
</template>
