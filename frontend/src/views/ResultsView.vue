<script setup>
import { onMounted, computed, watch, ref } from 'vue'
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

const creandoNuevaPartida = ref(false)

const tornarASala = async () => {
  if (game.partida.role !== 'host' || creandoNuevaPartida.value) return

  try {
    creandoNuevaPartida.value = true

    const nuevaPartida = await game.crearSala({
      nom: game.partida.nom,
      id_categoria: game.configuracio.idCategoria ?? 8,
      num_rondas: game.configuracio.numQuestions,
      num_participants: 5
    })

    game.notificarNuevaPartida(nuevaPartida.codi_partida)

  } catch (err) {
    console.error('Error al crear la nueva partida:', err)
    game.error = err.message
    creandoNuevaPartida.value = false
  }
}

const salir = () => {
  // Al final de la partida no esborrem el participant: només netegem
  // l'estat local. Així evitem el 409 de la FK de RESPUESTA.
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

watch(
  () => game.partida.codi_partida,
  (nuevoCodigo, codigoAnterior) => {
    if (nuevoCodigo && codigoAnterior && nuevoCodigo !== codigoAnterior) {
      router.push('/lobby')
    }
  }
)

</script>

<template>
  <div class="pantalla">
    <div class="caixa-codi">
      {{ game.partida.codi_partida || 'XXXX' }}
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
      <v-btn color="#2c3e50" v-if="game.partida.role === 'host'" @click="tornarASala" :disabled="creandoNuevaPartida" class="boto-enrere">Tornar a sala</v-btn>
      <v-btn color="#2c3e50" @click="salir" class="boto-enrere">Salir</v-btn>
    </div>
  </div>
</template>
