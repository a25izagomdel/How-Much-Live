<script setup>
import { ref, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'

const router = useRouter()
const game = useGameStore()

// Configuració de la partida (Columna Esquerra)
// Llista de participants amb el seu estat "Listo" (Columna Dreta)
// Afegim l'usuari actual + jugadors simulats de prova com a la teva imatge:
// Canviar l'estat listo d'un jugador
const toggleReady = (player) => {
  game.cambiarListo(!player.listo)
}

// Botó Iniciar de baix a la dreta
const startGame = () => {
  if (game.partida.role !== 'host' || !todosListos.value) {
    return
  }
  game.iniciarPartida()
}
const todosListos = computed(() => {
  return game.jugadores.length > 0 &&
         game.jugadores.every(jugador => jugador.listo === true)
})
watch(
    () => game.preguntaActual,
    (pregunta) => {
        if (pregunta) {
            router.push('/question');
        }
    }
);

const modes = [
  { value: 'clasic', label: 'Clàssic' },
  { value: 'impostor', label: 'Impostor' },
  { value: 'contrarellotge', label: 'Contrarellotge' }
]

const esHost = computed(() => game.partida.role === 'host')
const modeSeleccionat = computed({
  get: () => game.mode,
  set: (valor) => game.canviarMode(valor)
})
const etiquetaMode = computed(() =>
  modes.find(m => m.value === game.mode)?.label ?? game.mode
)

// Mostra els errors del servidor (per exemple, NOT_HOST o MODE_LOCKED)
// sense alert() i sense deixar un missatge vell enganxat a la pantalla.
const errorModeVisible = ref(false)
watch(() => game.errorSeq, () => {
  errorModeVisible.value = Boolean(game.error)
})

const salir = async () => {
  await game.salirSala()
  router.push('/')
}

</script>

<template>
  <div class="pantalla-lobby">
    <!-- Codi de la sala a dalt a l'esquerra -->
    <div class="caixa-codi">
      {{ game.partida.codi_partida || 'XXXX' }}
    </div>

    <!-- Títol i contingut dins la bombolla -->
    <div class="app-bubble app-bubble--lobby">
      <div class="bubble-content">
        <div class="bubble-header">
          <h1 class="titol">HOW MUCH LIVE</h1>
        </div>

        <div class="bubble-body">
          <!-- Contenidor de 2 columnes -->
          <div class="contingut-lobby">
            <!-- COLUMNA ESQUERRA: Configuració del mode de joc -->
            <div class="columna-esquerra">
              <div class="form__field">
                <label class="etiqueta" for="mode-partida">Mode de joc</label>
                <select
                  id="mode-partida"
                  v-model="modeSeleccionat"
                  class="camp-select"
                  :disabled="!esHost"
                  :aria-readonly="!esHost"
                >
                  <option v-for="mode in modes" :key="mode.value" :value="mode.value">
                    {{ mode.label }}
                  </option>
                </select>
                <p class="mode-pista">
                  {{
                    esHost
                      ? 'Pots canviar-lo fins que comenci la partida.'
                      : `Mode triat per l'amfitrió: ${etiquetaMode}`
                  }}
                </p>
              </div>

              <v-alert
                v-if="errorModeVisible"
                type="error"
                variant="tonal"
                density="compact"
                role="alert"
                class="alerta-mode"
              >
                {{ game.error }}
              </v-alert>
            </div>

            <!-- COLUMNA DRETA: Llista de jugadors -->
            <div class="columna-dreta">
              <div
                v-for="p in game.jugadores"
                :key="p.playerId"
                class="targeta-jugador"
                :class="{ 'targeta-jugador--ready': p.listo }"
              >
                <!-- Avatar + Nom -->
                <div class="jugador-info">
                  <div class="avatar-cercle">
                    👤
                  </div>
                  <span class="jugador-nom">
                    {{ p.nom }}
                    <span v-if="p.role === 'host'" class="host-badge">👑 Host</span>
                  </span>
                </div>

                <!-- Checkbox "Listo" -->
                <div class="jugador-listo">
                  <input
                    type="checkbox"
                    :checked="p.listo"
                    :disabled="p.playerId !== game.partida.playerId"
                    @change="toggleReady(p)"
                    class="checkbox-listo"
                  />
                  <label>Listo</label>
                </div>
              </div>
            </div>
          </div>

          <!-- BOTÓ INICIAR A BAIX A LA DRETA -->
          <div class="zona-iniciar">
            <button v-if="game.partida.role === 'host'" class="boto-iniciar" :disabled="!todosListos" @click="startGame">
              Iniciar
            </button>
            <v-btn color="#2c3e50" @click="salir" class="boto-enrere">Salir</v-btn>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.contingut-lobby {
  max-width: 560px;
}

.columna-esquerra,
.columna-dreta {
  gap: var(--space-3);
}

.mode-pista {
  margin: var(--space-2) 0 0;
  font-size: var(--text-sm);
  color: var(--color-text-dark-muted);
}

.alerta-mode {
  margin-top: var(--space-3);
}

.targeta-jugador--ready {
  border-color: var(--color-success);
}

.jugador-nom {
  font-weight: 700;
  color: var(--color-text-dark);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.host-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 10px;
  border-radius: var(--radius-pill);
  background-color: var(--color-surface-alt);
  border: 1px solid var(--color-primary);
  color: var(--color-secondary-dark);
  font-size: var(--text-xs);
  font-weight: 700;
}

.jugador-listo label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-dark-muted);
}

.zona-iniciar {
  max-width: 560px;
  justify-content: space-between;
}

@media (max-width: 480px) {
  .targeta-jugador {
    flex-wrap: wrap;
  }

  .zona-iniciar {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
