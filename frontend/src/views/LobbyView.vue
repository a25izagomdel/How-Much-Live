<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { API_BASE } from '../config'
import EditGameDialog from '../components/EditGameDialog.vue'

const router = useRouter()
const game = useGameStore()

const categories = ref([])
const mostrarEditarPartida = ref(false)
const saliendo = ref(false)

const snackbar = ref({
  show: false,
  text: '',
  color: 'success',
})

const showSnackbar = ({ type = 'success', text = '' }) => {
  snackbar.value = {
    show: true,
    text,
    color: type === 'error' ? 'error' : 'success',
  }
}

const carregarCategories = async () => {
  try {
    const res = await fetch(`${API_BASE}/categoria`)
    if (res.ok) categories.value = await res.json()
  } catch (e) {
    console.error('No se pudieron cargar las categorías:', e)
  }
}

onMounted(async () => {
  await carregarCategories()
})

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
      router.push('/question')
    }
  }
)

const modesMap = {
  clasic: 'Clàssic',
  impostor: 'Impostor',
  contrarellotge: 'Contrarellotge',
}

const esHost = computed(() => game.partida.role === 'host')

const etiquetaMode = computed(() =>
  modesMap[game.mode] ?? game.mode
)

const nomCategoriaActual = computed(() => {
  const id = Number(game.configuracio.idCategoria || 8)
  const cat = categories.value.find(c => Number(c.id_categoria) === id)
  return cat?.nom_categoria ?? (id === 8 ? 'General' : `Categoria #${id}`)
})

const tempsPreguntaVisible = computed(() => {
  if (game.configuracio.tempsVotSegons != null) {
    return `${game.configuracio.tempsVotSegons} s`
  }
  return game.mode === 'contrarellotge' ? '8 s' : '60 s'
})

const tempsResultatsVisible = computed(() => {
  if (game.configuracio.tempsResultatsSegons != null) {
    return `${game.configuracio.tempsResultatsSegons} s`
  }
  return '8 s'
})

// Mostra els errors del servidor sense alert()
const errorLobbyVisible = ref(false)
watch(() => game.errorSeq, () => {
  errorLobbyVisible.value = Boolean(game.error)
})

const salir = async () => {
  if (saliendo.value) return
  saliendo.value = true
  try {
    await game.salirSala()
    router.push('/')
  } finally {
    saliendo.value = false
  }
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
          <p v-if="game.configuracio.nomPartida" class="nom-partida-badge">
            {{ game.configuracio.nomPartida }}
          </p>
        </div>

        <div class="bubble-body">
          <!-- Contenidor de 2 columnes -->
          <div class="contingut-lobby">
            <!-- COLUMNA ESQUERRA: Resum de la partida + Botó Edita la partida -->
            <div class="columna-esquerra">
              <div class="partida-resum card card--dark">
                <span class="etiqueta">Configuració de la partida</span>

                <ul class="partida-resum__llista">
                  <li>
                    <span class="partida-resum__clau">Categoria</span>
                    <strong class="partida-resum__valor">{{ nomCategoriaActual }}</strong>
                  </li>
                  <li>
                    <span class="partida-resum__clau">Preguntes</span>
                    <strong class="partida-resum__valor">{{ game.configuracio.numQuestions }}</strong>
                  </li>
                  <li>
                    <span class="partida-resum__clau">Mode</span>
                    <strong class="partida-resum__valor">{{ etiquetaMode }}</strong>
                  </li>
                  <li>
                    <span class="partida-resum__clau">Jugadors</span>
                    <strong class="partida-resum__valor">
                      {{ game.jugadores.length }} / {{ game.configuracio.numParticipants }}
                    </strong>
                  </li>
                  <li>
                    <span class="partida-resum__clau">Temps</span>
                    <strong class="partida-resum__valor">
                      {{ tempsPreguntaVisible }} · {{ tempsResultatsVisible }}
                    </strong>
                  </li>
                </ul>

                <v-btn
                  variant="flat"
                  rounded="pill"
                  block
                  class="app-btn-primary mt-1"
                  :disabled="!esHost"
                  @click="mostrarEditarPartida = true"
                >
                  Edita la partida
                </v-btn>

                <p class="mode-pista">
                  {{
                    esHost
                      ? 'Pots editar les opcions abans d\'iniciar la partida.'
                      : 'Només l\'amfitrió pot editar la partida.'
                  }}
                </p>
              </div>

              <v-alert
                v-if="errorLobbyVisible"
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
              <TransitionGroup name="player-list" tag="div" class="llista-jugadors">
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
                      <span v-if="p.role === 'host'" class="host-badge">👑 Amfitrió</span>
                    </span>
                  </div>

                  <!-- Checkbox "Llest" -->
                  <div class="jugador-listo">
                    <input
                      :id="`llest-${p.playerId}`"
                      type="checkbox"
                      :checked="p.listo"
                      :disabled="p.playerId !== game.partida.playerId"
                      :aria-label="`Marca ${p.nom} com a llest`"
                      @change="toggleReady(p)"
                      class="checkbox-listo"
                    />
                    <label :for="`llest-${p.playerId}`">Llest</label>
                  </div>
                </div>
              </TransitionGroup>
            </div>
          </div>

          <!-- BOTÓ INICIAR A BAIX A LA DRETA -->
          <div class="zona-iniciar">
            <button v-if="game.partida.role === 'host'" class="boto-iniciar" :disabled="!todosListos" @click="startGame">
              Inicia
            </button>
            <v-btn
              color="#2c3e50"
              :loading="saliendo"
              :disabled="saliendo"
              class="boto-enrere"
              @click="salir"
            >
              Surt
            </v-btn>
          </div>
        </div>
      </div>
    </div>

    <EditGameDialog
      v-model="mostrarEditarPartida"
      :categories="categories"
      @notify="showSnackbar"
      @updated="carregarCategories"
    />

    <v-snackbar
      v-model="snackbar.show"
      :color="snackbar.color"
      timeout="4000"
      location="bottom right"
      rounded="pill"
    >
      {{ snackbar.text }}
      <template #actions>
        <v-btn variant="text" color="white" size="small" @click="snackbar.show = false">
          D'acord
        </v-btn>
      </template>
    </v-snackbar>
  </div>
</template>

<style scoped>
.contingut-lobby {
  max-width: 640px;
}

.nom-partida-badge {
  color: var(--color-primary);
  font-family: var(--font-serif);
  font-size: var(--text-base);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-align: center;
}

.columna-esquerra,
.columna-dreta {
  gap: var(--space-3);
}

.partida-resum {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
}

.partida-resum__llista {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.partida-resum__llista li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-sm);
  padding-bottom: 6px;
  border-bottom: 1px solid rgba(197, 160, 89, 0.16);
}

.partida-resum__llista li:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.partida-resum__clau {
  color: var(--color-text-muted);
}

.partida-resum__valor {
  color: var(--color-text);
  font-weight: 700;
  text-align: right;
}

.mode-pista {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  text-align: center;
}

.alerta-mode {
  margin-top: var(--space-2);
}

.llista-jugadors {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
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
  max-width: 640px;
  justify-content: space-between;
}

.player-list-enter-active,
.player-list-leave-active {
  transition: opacity 0.26s ease, transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);
}

.player-list-enter-from {
  opacity: 0;
  transform: translateY(10px) scale(0.98);
}

.player-list-leave-to {
  opacity: 0;
  transform: translateX(12px);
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

@media (prefers-reduced-motion: reduce) {
  .player-list-enter-active,
  .player-list-leave-active {
    transition: none;
  }
}
</style>
