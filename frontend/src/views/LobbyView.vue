<script setup>
import { ref, computed, watch, onMounted } from 'vue'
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

const categories = ref([])
const idCategoria = ref(8) // General
const numRondas = ref(5)
const rondesOptions = [5, 10, 15, 20]

onMounted(async () => {
  try {
    const res = await fetch('/api/categoria')
    if (res.ok) categories.value = await res.json()
  } catch (e) {
    console.error('No s\'han pogut carregar les categories', e)
  }

  // La categoria General sempre ha d'estar disponible.
  if (!categories.value.some(c => c.id_categoria === 8)) {
    categories.value.push({ id_categoria: 8, nom_categoria: 'General' })
  }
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
      {{ game.partida.codi_partida || 'XXXXX' }}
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

.columna-dreta {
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
