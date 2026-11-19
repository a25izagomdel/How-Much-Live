<script setup>
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'

const router = useRouter()
const game = useGameStore()

// Valor que escriu l'usuari
const respuesta = ref(0)
const respuestaEnviada = ref(false)

watch(
  () => game.preguntaActual,
  (pregunta) => {
    if (pregunta) {
      respuesta.value = pregunta.minimo
      // Si ja havia respost abans de recarregar, el botó queda desactivat.
      respuestaEnviada.value = Boolean(game.partida.jaHaRespost)
    }
  },
  { immediate: true }
)

// Si el servidor rebutja la resposta (fora de rang, etc.), permet reintentar.
watch(
  () => game.errorSeq,
  () => {
    respuestaEnviada.value = false
  }
)

// Quan arriben els resultats de la ronda, passa a la pantalla de resultats.
watch(
  () => game.resultadosRonda,
  (resultat) => {
    if (resultat) router.push('/results')
  },
  { immediate: true }
)

// Funció per respondre
const respondre = () => {
  if (respuestaEnviada.value) return

  if (respuesta.value === null || respuesta.value === '') {
    alert('Escriu una respuesta')
    return
  }

  const enviada = game.enviarRespuesta(respuesta.value)

  if (!enviada) {
    alert('No s"ha pogut enviar la respuesta')
    return
  }

  game.guardarRespuesta(respuesta.value)
  respuestaEnviada.value = true

  console.log('Respuesta enviada:', game.respuestaJugador)
}
</script>

<template>
  <div class="pantalla-question">
    <!-- Codi de sala a dalt a l'esquerra -->
    <div class="caixa-codi">
      {{ game.partida.codi_partida || 'XXXX' }}
    </div>

    <div class="app-bubble app-bubble--question">
      <div class="bubble-content">
        <!-- Título y contador de rondas -->
        <div class="bubble-header">
          <div class="contenidor-titol">

            <h1 class="titol">HOW MUCH LIVE</h1>

            <div v-if="game.partida.ronda > 0" class="contador-ronda">
              RONDA {{ game.partida.ronda }} / {{ game.partida.num_rondas }}
            </div>

          </div>
        </div>

        <div class="bubble-body">
          <!-- Contenedor principal: panel de participantes a la izquierda + pregunta centrada -->
          <div class="question-layout">
            <!-- Panel lateral izquierdo de participantes -->
            <aside class="participants-panel">
              <h2 class="participants-panel__title">Participantes</h2>

              <div v-if="game.jugadores.length" class="participants-table">
                <div
                  v-for="p in game.jugadores"
                  :key="p.playerId"
                  class="participants-table__row"
                  :class="{ 'participants-table__row--answered': p.haRespost }"
                >
                  <span class="participants-table__name">{{ p.nom }}</span>
                  <span
                    class="response-indicator"
                    :class="p.haRespost ? 'response-indicator--answered' : 'response-indicator--pending'"
                  ></span>
                </div>
              </div>

              <p v-else class="participants-panel__empty">
                No hi ha participants
              </p>
            </aside>

            <!-- Targeta central de la pregunta -->
            <div
              :key="game.partida.ronda"
              class="targeta-pregunta question-card question-card--enter"
            >
              <div class="question-content">
                <!-- 1. A DALT: El text de la pregunta -->
                <h2 class="text-pregunta question-card__text">
                  {{ game.preguntaActual?.enunciat }}
                </h2>

                <!-- 2. AL MIG: Imatge relacionada (s'oculta si no hi ha fotografia) -->
                <div
                  v-if="game.preguntaActual?.imagen_url || game.preguntaActual?.imatge"
                  class="contenidor-imatge question-image question-card__image"
                >
                  <img
                    :src="game.preguntaActual.imagen_url || game.preguntaActual.imatge"
                    :alt="game.preguntaActual.imagen_alt || game.preguntaActual.enunciat || 'Imatge de la pregunta'"
                    class="imatge-pregunta question-image__img"
                    @error="(e) => { if (e.target.parentElement) e.target.parentElement.style.display = 'none' }"
                  />
                </div>
              </div>

              <!-- 3. Slider de respuesta -->
              <div class="zona-resposta">
                <!-- Respuesta actual arriba -->
                <strong class="valor-respuesta">
                  {{ respuesta }} {{ game.preguntaActual?.unitat }}
                </strong>

                <!-- Mínimo, barra y máximo -->
                <div class="contenidor-slider">
                  <span class="valor-minim">
                    {{ game.preguntaActual?.minimo }} {{ game.preguntaActual?.unitat }}
                  </span>

                  <input
                    v-model.number="respuesta"
                    type="range"
                    :min="game.preguntaActual?.minimo ?? 0"
                    :max="game.preguntaActual?.maximo ?? 100"
                    step="1"
                    class="slider-resposta"
                    :disabled="respuestaEnviada"
                  />

                  <span class="valor-maxim">
                    {{ game.preguntaActual?.maximo }} {{ game.preguntaActual?.unitat }}
                  </span>
                </div>

                <button
                  class="boto-respondre"
                  :class="{ 'boto-respondre--sent': respuestaEnviada }"
                  :disabled="respuestaEnviada"
                  @click="respondre"
                >
                  {{ respuestaEnviada ? 'Respuesta enviada' : 'Respondre' }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Distribución general: panel de participantes + tarjeta principal */
.question-layout {
  width: 100%;
  max-width: 760px;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: var(--space-4);
}

/* Panel lateral izquierdo */
.participants-panel {
  width: 215px;
  flex-shrink: 0;
  background-color: var(--color-surface);
  color: var(--color-text-dark);
  border: 1.5px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: var(--space-3);
  box-shadow: var(--shadow-md);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.participants-panel__title {
  font-family: var(--font-serif);
  font-size: var(--text-lg);
  font-weight: 700;
  color: var(--color-text-dark);
  text-align: center;
  padding-bottom: var(--space-2);
  border-bottom: 1.5px solid rgba(142, 101, 60, 0.3);
}

/* Lista / tabla de participantes con scroll vertical cuando hay muchos */
.participants-table {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-height: 360px;
  overflow-y: auto;
  padding-right: 4px;
  scrollbar-width: thin;
  scrollbar-color: var(--color-border) transparent;
}

.participants-table__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: 9px 12px;
  border-radius: var(--radius-sm);
  background-color: var(--color-surface-soft);
  border: 1px solid rgba(142, 101, 60, 0.22);
  opacity: 0.55;
  transition: opacity 0.25s ease, background-color 0.25s ease,
    border-color 0.25s ease, box-shadow 0.25s ease;
}

.participants-table__row:nth-child(even) {
  background-color: var(--color-surface-alt);
}

.participants-table__row--answered,
.participants-table__row:nth-child(even).participants-table__row--answered {
  opacity: 1;
  background-color: var(--color-surface);
  border-color: var(--color-success-border);
  box-shadow: 0 0 0 1px var(--color-success-soft), 0 6px 14px rgba(46, 158, 91, 0.18);
}

.participants-table__name {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-dark);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.participants-panel__empty {
  text-align: center;
  font-size: var(--text-sm);
  color: var(--color-text-dark-muted);
  padding: var(--space-3) 0;
}

/* Indicador visual de respuesta */
.response-indicator {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  border-radius: 4px;
  border: 1.5px solid var(--color-pending-border);
  background-color: var(--color-pending);
  transition:
    background-color 0.28s ease,
    border-color 0.28s ease,
    box-shadow 0.28s ease;
}

.response-indicator--pending {
  background-color: var(--color-pending);
  border-color: var(--color-pending-border);
  box-shadow: none;
}

.response-indicator--answered {
  background-color: var(--color-success);
  border-color: var(--color-success-border);
  box-shadow: 0 0 0 3px var(--color-success-soft), 0 0 8px rgba(46, 158, 91, 0.45);
}

/* Confirmación visual cuando el jugador ya ha enviado su respuesta */
.boto-respondre--sent:disabled {
  background-color: var(--color-success);
  border-color: var(--color-success-border);
  color: var(--color-surface);
  opacity: 0.9;
}

/* Adaptación en pantallas medianas y pequeñas */
@media (max-width: 860px) {
  .question-layout {
    flex-direction: column;
    align-items: center;
  }

  .participants-panel {
    order: 2;
    width: 100%;
    max-width: 580px;
  }

  .participants-table {
    max-height: 220px;
  }
}
</style>

