<script setup>
import { onMounted, computed, watch, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import Leaderboard from '../components/Leaderboard.vue'

const router = useRouter()
const game = useGameStore()

const puntosRonda = computed(() => new Map(
  (game.resultadosRonda?.results ?? []).map(r => [r.playerId, r.punts])
))

const jugadoresClasificacion = computed(() => {
  const lista = game.resultadosRonda?.classificacio ?? game.clasificacion
  return lista.map(j => ({
    playerId: j.playerId,
    nom: j.nom,
    punts: j.punts,
    puntsRonda: puntosRonda.value.get(j.playerId) ?? 0,
    avatar: j.avatar
  }))
})

const clasificacionFinalLista = computed(() =>
  game.clasificacionFinal.map(j => ({
    playerId: j.playerId,
    nom: j.nom,
    punts: j.punts,
    puntsRonda: 0
  }))
)

const maxDistancia = computed(() => 
  Math.max(1, ...(game.resultadosRonda?.results ?? []).map(r => r.distancia ?? 0))
)

const ampladaBarra = (r) => 
  `${Math.max(6, 100 - ((r.distancia ?? 0) / maxDistancia.value) * 100)}%`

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

watch(
  () => game.resultadosRonda,
  (resultats) => {
    if (resultats && router.currentRoute.value.name !== 'results') {
      router.push('/results')
    }
  },
  { immediate: true }
)

</script>

<template>
  <div class="pantalla">
    <!-- Confeti cuando el jugador gana la ronda (posición 1) -->
    <div
      v-if="!game.partidaFinalizada && game.resultadosRonda?.results?.some(r => r.posicio === 1 && ((r.id_participant != null && r.id_participant === game.partida.id_participant) || (r.playerId && r.playerId === game.partida.playerId)))"
      :key="game.resultadosRonda.id_ronda"
      class="confetti"
      aria-hidden="true"
    >
      <div class="confetti__piece"></div>
      <div class="confetti__piece"></div>
      <div class="confetti__piece"></div>
      <div class="confetti__piece"></div>
      <div class="confetti__piece"></div>
      <div class="confetti__piece"></div>
      <div class="confetti__piece"></div>
      <div class="confetti__piece"></div>
      <div class="confetti__piece"></div>
      <div class="confetti__piece"></div>
      <div class="confetti__piece"></div>
      <div class="confetti__piece"></div>
    </div>

    <div class="caixa-codi">
      {{ game.partida.codi_partida || 'XXXX' }}
    </div>

    <h1>HOW MUCH LIVE</h1>

    <div v-if="game.partidaFinalizada" class="resposta-correcta card">
      <h2>Partida finalitzada</h2>
    </div>
    <div v-else-if="game.resultadosRonda" class="resposta-correcta card">
      <h2>
        Resposta correcta: {{ game.resultadosRonda.resposta_correcta }}
        {{ game.resultadosRonda.unitat }}
      </h2>
      <div class="resultats-grafic">
        <div
          v-for="r in game.resultadosRonda.results"
          :key="r.playerId"
          class="resultat-fila"
          :class="{'resultat-fila--yo' : r.playerId === game.partida.playerId}"
        >
          <div class="resultat-cap">
            <strong>
              {{ r.nom }}
              <span v-if="r.playerId === game.partida.playerId" class="resultat-yo">TÚ</span>
            </strong>
            <span class="resultat-punts">+{{ r.punts }}p · {{ r.total }}p total</span>
          </div>
          <div class="resultat-barra">
            <div 
              class="resultat-barra__fill"
              :class="{'resultat-barra__fill--exacte' : r.distancia === 0}"
              :style="{width: ampladaBarra(r)}"
            >
            </div>
          </div>
          <div class="resultat-dades">
            <span>{{ r.valor_estimat ?? '-' }} {{ game.resultadosRonda.unitat }}</span>
            <span v-if="r.distancia != null">a {{ r.distancia }} {{ game.resultadosRonda.unitat }} de la resposta</span>
            <span v-else>Sense resposta</span>
          </div>
        </div>
      </div>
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

.resultats-grafic {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  width: 100%;
}

.resultat-fila {
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background-color: var(--color-surface-soft);
  border: 1px solid rgba(142, 101, 60, 0.2);
  color: var(--color-text-dark);
  text-align: left;
}

.resultat-fila--yo {
  border-color: var(--color-primary);
  background-color: var(--color-surface-alt);
}

.resultat-cap {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  font-size: var(--text-sm);
}

.resultat-yo {
  margin-left: var(--space-2);
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  background-color: var(--color-primary);
  color: var(--color-bg);
  font-size: var(--text-xs);
  font-weight: 700;
}

.resultat-punts {
  color: var(--color-success-border);
  font-weight: 700;
  white-space: nowrap;
}

.resultat-barra {
  height: 8px;
  margin: 8px 0 6px;
  border-radius: var(--radius-pill);
  background-color: var(--color-pending);
  overflow: hidden;
}

.resultat-barra__fill {
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--color-success-border), var(--color-success));
  transition: width 0.5s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.resultat-barra__fill--exacte {
  background: linear-gradient(90deg, var(--color-primary), var(--color-primary-hover));
}

.resultat-dades {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  font-size: var(--text-xs);
  color: var(--color-text-dark-muted);
}

/* .resposta-correcta ul {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  text-align: left;
  overflow-x: auto;
} */

/* .resposta-correcta li {
  padding: 9px 14px;
  border-radius: var(--radius-sm);
  background-color: var(--color-surface-soft);
  border: 1px solid rgba(142, 101, 60, 0.2);
  color: var(--color-text-dark);
  font-size: var(--text-sm);
  font-weight: 600;
} */

/* .resposta-correcta li:nth-child(even) {
  background-color: var(--color-surface-alt);
} */

.botones {
  max-width: 460px;
  margin-top: var(--space-2);
}
</style>
