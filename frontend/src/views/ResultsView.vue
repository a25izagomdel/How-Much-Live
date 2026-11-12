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
    playerId: j.playerId,
    nom: j.nom,
    punts: j.punts,
    avatar: j.avatar
  }))
})

const clasificacionFinalLista = computed(() =>
  game.clasificacionFinal.map(j => ({
    playerId: j.playerId,
    nom: j.nom,
    punts: j.punts
  }))
)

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
      {{ game.partida.codi_partida || 'XXXXX' }}
    </div>

    <h1>HOW MUCH LIVE</h1>

    <div v-if="game.partidaFinalizada" class="resposta-correcta">
      <h2>Partida finalitzada</h2>
    </div>
    <div v-else-if="game.resultadosRonda" class="resposta-correcta">
      <h2>
        Resposta correcta: {{ game.resultadosRonda.resposta_correcta }}
        {{ game.resultadosRonda.unitat }}
      </h2>
      <ul>
        <li v-for="r in game.resultadosRonda.results" :key="r.playerId">
          {{ r.nom }}: {{ r.valor_estimat ?? '—' }} → {{ r.punts }} punts
          (total {{ r.total }})
        </li>
      </ul>
    </div>

    <Leaderboard
      :jugadores="game.partidaFinalizada ? clasificacionFinalLista : jugadoresClasificacion"
      :mi-id="game.partida.playerId"
    />

    <div class="botones">
      <v-btn color="#2c3e50" @click="tornarASala" class="boto-enrere">Tornar a sala</v-btn>
      <v-btn color="#2c3e50" @click="salir" class="boto-enrere">Salir</v-btn>
    </div>
  </div>
</template>
