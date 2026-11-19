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
      id_categoria: 8,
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
    <!-- Confeti abundante disparado desde los lanzadores al ganar la ronda (posición 1) -->
    <div
      v-if="!game.partidaFinalizada && game.resultadosRonda?.results?.some(r => r.posicio === 1 && ((r.id_participant != null && r.id_participant === game.partida.id_participant) || (r.playerId && r.playerId === game.partida.playerId)))"
      :key="game.resultadosRonda.id_ronda"
      class="confetti"
      aria-hidden="true"
    >
      <div class="confetti-burst confetti-burst--left">
        <div v-for="n in 24" :key="'left-' + n" class="confetti__piece"></div>
        <div class="cannon-flash"></div>
      </div>

      <div class="confetti-burst confetti-burst--right">
        <div v-for="n in 24" :key="'right-' + n" class="confetti__piece"></div>
        <div class="cannon-flash"></div>
      </div>

      <div class="confetti-burst confetti-burst--top">
        <div v-for="n in 16" :key="'top-' + n" class="confetti__piece"></div>
        <div class="cannon-flash"></div>
      </div>
    </div>

    <div class="caixa-codi">
      {{ game.partida.codi_partida || 'XXXXX' }}
    </div>

    <div class="app-bubble app-bubble--results">
      <div class="bubble-content">
        <div class="bubble-header">
          <h1>HOW MUCH LIVE</h1>
        </div>

        <div class="bubble-body">
          <div v-if="game.partidaFinalizada" class="resposta-correcta card">
            <h2>Partida finalitzada</h2>
          </div>
          <div v-else-if="game.resultadosRonda" class="resposta-correcta card">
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
      </div>
    </div>
  </div>
</template>

<style scoped>
.resposta-correcta {
  width: 100%;
  max-width: 520px;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  text-align: center;
}

.resposta-correcta h2 {
  font-family: var(--font-serif);
  font-size: var(--text-xl);
  font-weight: 700;
  color: var(--color-text-dark);
  padding-bottom: var(--space-2);
  border-bottom: 1.5px solid rgba(142, 101, 60, 0.28);
}

.resposta-correcta ul {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  text-align: left;
  overflow-x: auto;
}

.resposta-correcta li {
  padding: 9px 14px;
  border-radius: var(--radius-sm);
  background-color: var(--color-surface-soft);
  border: 1px solid rgba(142, 101, 60, 0.2);
  color: var(--color-text-dark);
  font-size: var(--text-sm);
  font-weight: 600;
}

.resposta-correcta li:nth-child(even) {
  background-color: var(--color-surface-alt);
}

.botones {
  max-width: 460px;
  margin-top: var(--space-2);
}
</style>
