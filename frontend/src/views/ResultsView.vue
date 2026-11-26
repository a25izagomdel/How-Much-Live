<script setup>
import { onMounted, onBeforeUnmount, computed, watch, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import Leaderboard from '../components/Leaderboard.vue'
import TimerBar from '../components/TimerBar.vue'
import FinalPointsChart from '../components/FinalPointsChart.vue'
import { formatNumeroCa } from '../utils/format'
import { useNotification } from '../composables/useNotification'

const router = useRouter()
const game = useGameStore()
const { notify } = useNotification()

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

const puntosAnimados = ref([])
let contadorFrame = null

const animarPunts = () => {
  if (contadorFrame != null) cancelAnimationFrame(contadorFrame)

  const lista = clasificacionFinalLista.value
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    puntosAnimados.value = lista.map(j => j.punts)
    return
  }

  puntosAnimados.value = lista.map(() => 0)
  const inicio = performance.now()

  const paso = (ahora) => {
    const t = Math.min(1, (ahora - inicio) / 600)
    const ease = 1 - Math.pow(1 - t, 3)
    puntosAnimados.value = lista.map(j => Math.round(j.punts * ease))
    if (t < 1) {
      contadorFrame = requestAnimationFrame(paso)
    } else {
      contadorFrame = null
    }
  }
  contadorFrame = requestAnimationFrame(paso)
}

watch(() => game.partidaFinalizada, (fin) => {
  if (fin) animarPunts()
}, { immediate: true })

onBeforeUnmount(() => {
  if (contadorFrame != null) cancelAnimationFrame(contadorFrame)
})

const creandoNuevaPartida = ref(false)
const errorNovaPartida = ref('')

const tornarASala = async () => {
  if (game.partida.role !== 'host' || creandoNuevaPartida.value) return

  try {
    creandoNuevaPartida.value = true
    errorNovaPartida.value = ''

    const nuevaPartida = await game.crearSala({
      nom: game.partida.nom,
      id_categoria: 8,
      num_rondas: game.configuracio.numQuestions,
      num_participants: 5,
      mode: game.mode
    })

    game.notificarNuevaPartida(nuevaPartida.codi_partida)

  } catch (err) {
    console.error('Error al crear la nueva partida:', err)
    game.error = err.message
    errorNovaPartida.value = err.message
    if (!err?.notified) {
      notify.error(err.message, {
        title: "No s'ha pogut crear la nova partida",
        id: 'results-new-game-error'
      })
    }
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
      {{ game.partida.codi_partida || 'XXXX' }}
    </div>

    <div class="app-bubble app-bubble--results">
      <div class="bubble-content">
        <div class="bubble-header">
          <h1>HOW MUCH LIVE</h1>
        </div>

        <div class="bubble-body">
          <div v-if="game.partidaFinalizada" class="resposta-correcta card">
            <div class="final-corona">🏆</div>
            <h2 class="titol-final">Partida finalitzada</h2>
            <div v-if="clasificacionFinalLista.length" class="podi">
              <div
                v-for="(j, i) in clasificacionFinalLista.slice(0, 3)"
                :key="j.playerId"
                class="podi__lloc"
                :class="`podi__lloc--${i + 1}`"
                :style="{ animationDelay: `${[1, 0, 2][i] * 110}ms` }"
              >
                <span class="podi__medalla">{{ ['🥇', '🥈', '🥉'][i] }}</span>
                <span class="podi__posicio">{{ ['1r', '2n', '3r'][i] }}</span>
                <strong class="podi__nom" :title="j.nom">{{ j.nom }}</strong>
                <span class="podi__punts">{{ puntosAnimados[i] ?? j.punts }} punts</span>
              </div>
            </div>
          </div>
          <div v-else-if="game.resultadosRonda" class="resposta-correcta card">
            <h2 v-if="game.esImpostor">Ronda acabada</h2>
            <h2 v-else>
              Resposta correcta: {{ formatNumeroCa(game.resultadosRonda.resposta_correcta) }}
              {{ game.resultadosRonda.unitat }}
            </h2>
            <TimerBar
              class="temporitzador-resultats"
              etiqueta="Propera pregunta"
              :temporitzador="game.partida.estat_connexio ? game.temporitzadorResultats : null"
            />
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
                    <span v-if="r.playerId === game.partida.playerId" class="resultat-yo">TU</span>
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
                  <span>{{ r.valor_estimat != null ? formatNumeroCa(r.valor_estimat) : '-' }} {{ game.resultadosRonda.unitat }}</span>
                  <span v-if="r.distancia != null">a {{ formatNumeroCa(r.distancia) }} {{ game.resultadosRonda.unitat }} de la resposta</span>
                  <span v-else-if="r.valor_estimat == null">Sense resposta</span>
                </div>
              </div>
            </div>
          </div>

          <FinalPointsChart v-if="game.partidaFinalizada" />
          <!-- El gràfic i la taula final conviuen: la taula conserva els punts
               de la ronda anterior per a cada jugador. -->
          <Leaderboard
            v-if="game.partidaFinalizada"
            :jugadores="clasificacionFinalLista"
            :mi-id="game.partida.playerId"
          />
          <Leaderboard
            v-else
            :jugadores="jugadoresClasificacion"
            :mi-id="game.partida.playerId"
          />

          <v-alert
            v-if="errorNovaPartida"
            type="error"
            variant="tonal"
            density="compact"
            role="alert"
            class="alerta-resultats"
          >
            {{ errorNovaPartida }}
          </v-alert>

          <div class="botones">
            <v-btn
              v-if="game.partida.role === 'host'"
              color="#2c3e50"
              :loading="creandoNuevaPartida"
              :disabled="creandoNuevaPartida"
              class="boto-enrere"
              @click="tornarASala"
            >
              Torna a la sala
            </v-btn>
            <v-btn color="#2c3e50" @click="salir" class="boto-enrere">Surt</v-btn>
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

/* Comptador per a la següent pregunta */
.temporitzador-resultats {
  max-width: 420px;
  align-self: center;
}

.final-corona {
  font-size: 40px;
  line-height: 1;
}

.titol-final {
  animation: blurIn .6s ease both;
}

@keyframes blurIn {
  from { opacity: 0; filter: blur(8px); letter-spacing: .3em; }
  to { opacity: 1; filter: blur(0); letter-spacing: .14em; }
}

.podi {
  display: flex;
  align-items: flex-end;
  gap: var(--space-2);
  width: 100%;
  margin-top: var(--space-2);
}

.podi__lloc {
  position: relative;
  isolation: isolate;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: var(--space-2) var(--space-1);
  border-radius: var(--radius-sm);
  background-color: var(--color-surface-soft);
  border: 1.5px solid var(--color-border);
  animation: fadeUp .45s ease both;
}

.podi__lloc--1 {
  order: 2;
  flex: 1.3;
  margin-bottom: 12px;
  padding: var(--space-3) var(--space-2);
  border-color: #b8860b;
  background-color: #fbf3df;
}
.podi__lloc--2 {
  order: 1;
  flex: 1.05;
  border-color: #7d8794;
  background-color: #f1f3f5;
}
.podi__lloc--3 {
  order: 3;
  flex: 1.05;
  padding: var(--space-1) var(--space-1);
  border-color: #a4652f;
  background-color: #f7eee5;
}

.podi__lloc--1 .podi__medalla { font-size: 28px; }
.podi__lloc--2 .podi__medalla { font-size: 22px; }
.podi__lloc--3 .podi__medalla { font-size: 18px; }

.podi__lloc--1 .podi__nom { font-size: var(--text-base); }
.podi__lloc--3 .podi__nom { font-size: var(--text-xs); }

.podi__lloc--1 .podi__punts { font-size: var(--text-sm); }
.podi__lloc--3 .podi__punts { font-size: var(--text-xs); }

.podi__lloc--1::before {
  content: '';
  position: absolute;
  inset: -30%;
  z-index: -1;
  background: radial-gradient(circle, rgba(197, 160, 89, .45), transparent 65%);
  animation: focus 2.2s ease-in-out infinite alternate;
  pointer-events: none;
}

@keyframes focus {
  from { opacity: .45; }
  to { opacity: .9; }
}

@keyframes fadeUp {
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: translateY(0); }
}

.podi__medalla { font-size: 22px; line-height: 1; }

.podi__posicio {
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: .08em;
  text-transform: uppercase;
  color: var(--color-text-dark-muted);
}

.podi__nom {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-text-dark);
  font-size: var(--text-sm);
}

.podi__punts {
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--color-secondary-dark);
}

@media (prefers-reduced-motion: reduce) {
  .titol-final,
  .podi__lloc,
  .podi__lloc--1::before { animation: none; }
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
  transition: transform var(--transition-fast), box-shadow var(--transition-fast), border-color var(--transition-fast);
}

.resultat-fila:hover {
  transform: translateY(-2px);
  border-color: var(--color-primary);
  box-shadow: var(--shadow-sm);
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

.alerta-resultats {
  width: 100%;
  max-width: 460px;
}

.botones {
  max-width: 460px;
  margin-top: var(--space-2);
}
</style>
