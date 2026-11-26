<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useIdeaPartyStore } from '../../stores/ideaParty'
import { formatNumeroCa } from '../../utils/format'

const router = useRouter()
const ideaParty = useIdeaPartyStore()
const sortint = ref(false)

const classificacio = computed(() => {
  if (!ideaParty.finalitzat) return []
  const base = ideaParty.classificacioFinal.length > 0
    ? ideaParty.classificacioFinal
    : ideaParty.jugadors.map(j => ({
        id_jugador: j.id_participant,
        nom: j.nom,
        simbol: j.simbol,
        posicio: j.posicio
      }))
  // La classificació d'IDEA PARTY és de taulell: guanya la casella més alta.
  return [...base].sort((a, b) => (b.posicio ?? 0) - (a.posicio ?? 0))
})

const podi = computed(() => classificacio.value.slice(0, 3))
const guanyador = computed(() =>
  ideaParty.sala.guanyador?.nom ? ideaParty.sala.guanyador : (classificacio.value[0] ?? null)
)

watch(() => ideaParty.finalitzat, (final) => {
  if (!final && !ideaParty.resultatsTorn) router.push('/idea-party/lobby')
}, { immediate: true })

const sortir = async () => {
  if (sortint.value) return
  sortint.value = true
  try {
    await ideaParty.sortirSala()
    router.push('/')
  } finally {
    sortint.value = false
  }
}
</script>

<template>
  <div class="pantalla-idea">
    <div class="caixa-codi">{{ ideaParty.sala.codi_partida || 'XXXX' }}</div>

    <div class="app-bubble app-bubble--results">
      <div class="bubble-content">
        <div class="bubble-header">
          <h1 class="titol">
            {{ ideaParty.finalitzat ? 'PARTIDA ACABADA' : 'RESULTATS DEL TORN' }}
          </h1>
          <p v-if="ideaParty.finalitzat && guanyador" class="nom-partida-badge">
            Guanya {{ guanyador.nom }}
          </p>
        </div>

        <div class="bubble-body">
          <div v-if="ideaParty.finalitzat" class="card card--dark bloc bloc--final">
            <div class="final-corona">🏆</div>
            <h2 class="titol-final">Partida finalitzada</h2>
            <p v-if="guanyador" class="nom-guanyador">
              Guanya {{ guanyador.nom }} · casella {{ formatNumeroCa(guanyador.posicio ?? 0) }}
            </p>
            <div v-if="podi.length" class="podi">
              <div
                v-for="(jugador, i) in podi"
                :key="jugador.id_jugador"
                class="podi__lloc"
                :class="`podi__lloc--${i + 1}`"
                :style="{ animationDelay: `${[1, 0, 2][i] * 110}ms` }"
              >
                <span class="podi__medalla">{{ ['🥇', '🥈', '🥉'][i] }}</span>
                <span class="podi__posicio">{{ ['1r', '2n', '3r'][i] }}</span>
                <strong class="podi__nom" :title="jugador.nom">{{ jugador.nom }}</strong>
                <span class="podi__casella">Casella {{ formatNumeroCa(jugador.posicio ?? 0) }}</span>
              </div>
            </div>
            <span class="etiqueta">Classificació final</span>
            <ol class="llista">
              <li v-for="(jugador, index) in classificacio" :key="jugador.id_jugador">
                <span>{{ index + 1 }}. {{ jugador.simbol || '★' }} {{ jugador.nom }}</span>
                <strong>Casella {{ formatNumeroCa(jugador.posicio ?? 0) }}</strong>
              </li>
            </ol>
          </div>

          <template v-else-if="ideaParty.resultatsTorn">
            <div class="card card--dark bloc">
              <span class="etiqueta">Torn {{ formatNumeroCa(ideaParty.resultatsTorn.num_torn) }}</span>
              <p class="enunciat">{{ ideaParty.resultatsTorn.enunciat }}</p>
              <p class="resposta-correcta">
                Resposta: {{ formatNumeroCa(ideaParty.resultatsTorn.resposta_correcta) }}
                {{ ideaParty.resultatsTorn.unitat || '' }}
              </p>
            </div>

            <div class="card card--dark bloc">
              <span class="etiqueta">Distàncies</span>
              <ul class="llista">
                <li v-for="jugador in ideaParty.resultatsTorn.distancies" :key="jugador.id_participant">
                  <span>
                    {{ jugador.simbol || '·' }} {{ jugador.nom }}
                    <small>{{ formatNumeroCa(jugador.valor_estimat) }}</small>
                  </span>
                  <strong>{{ formatNumeroCa(jugador.distancia) }}</strong>
                </li>
              </ul>
            </div>

            <div class="card card--dark bloc">
              <span class="etiqueta">Tirades</span>
              <p>
                {{
                  (ideaParty.resultatsTorn.tirades || [])
                    .map(t => `${t.id_participant}: ${t.quantitat}`)
                    .join(' · ') || 'Cap tirada addicional'
                }}
              </p>
            </div>
          </template>

          <div class="accions">
            <v-btn rounded="pill" class="boto-enrere" :disabled="sortint" @click="sortir">
              Surt
            </v-btn>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pantalla-idea { position: relative; min-height: 100vh; padding: 1rem; }
.caixa-codi {
  position: absolute; top: 1rem; left: 1rem; z-index: 2;
  font-weight: 700; letter-spacing: .14em; color: var(--color-text);
}
.bubble-content { max-width: 720px; margin: 0 auto; }
.bloc { padding: 1rem; margin-bottom: .75rem; }
.enunciat { font-weight: 600; margin: .6rem 0 .25rem; }
.resposta-correcta { margin: 0; }
.llista { list-style: none; margin: .6rem 0 0; padding: 0; display: grid; gap: .4rem; }
.llista li { display: flex; justify-content: space-between; gap: 1rem; }
.llista small { opacity: .7; }
.accions { display: flex; justify-content: flex-end; }

/* Podi final adaptat del mode clàssic: aquí la puntuació és la casella
   assolida al taulell, no els punts de les preguntes. */
.bloc--final { text-align: center; }
.final-corona { font-size: 2rem; animation: blurIn .6s ease both; }
.titol-final { margin: .4rem 0; animation: blurIn .6s ease both; }
@keyframes blurIn {
  from { opacity: 0; filter: blur(8px); letter-spacing: .3em; }
  to { opacity: 1; filter: blur(0); letter-spacing: .14em; }
}
.nom-guanyador { margin: 0 0 .6rem; color: var(--color-primary); font-weight: 700; }
.podi { display: flex; align-items: flex-end; gap: var(--space-2); width: 100%; margin: .6rem 0 1rem; }
.podi__lloc {
  position: relative; isolation: isolate; flex: 1; min-width: 0;
  display: flex; flex-direction: column; align-items: center; gap: 2px;
  padding: var(--space-2) var(--space-1);
  border-radius: var(--radius-sm);
  background: rgba(197, 160, 89, 0.06);
  border: 1.5px solid rgba(197, 160, 89, 0.25);
  animation: fadeUp .45s ease both;
}
.podi__lloc--1 { order: 2; flex: 1.3; margin-bottom: 12px; border-color: #b8860b; background: rgba(197, 160, 89, 0.16); }
.podi__lloc--2 { order: 1; flex: 1.05; border-color: #7d8794; }
.podi__lloc--3 { order: 3; flex: 1.05; border-color: #a4652f; }
.podi__lloc--1 .podi__medalla { font-size: 28px; }
.podi__lloc--2 .podi__medalla { font-size: 22px; }
.podi__lloc--3 .podi__medalla { font-size: 18px; }
.podi__medalla { line-height: 1; }
.podi__posicio {
  font-size: var(--text-xs); font-weight: 700; letter-spacing: .08em;
  text-transform: uppercase; color: var(--color-text-muted);
}
.podi__nom { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.podi__casella { font-size: var(--text-xs); font-weight: 700; color: var(--color-primary); }
.podi__lloc--1::before {
  content: ''; position: absolute; inset: -30%; z-index: -1;
  background: radial-gradient(circle, rgba(197, 160, 89, 0.35), transparent 65%);
  animation: focus 2.2s ease-in-out infinite alternate; pointer-events: none;
}
@keyframes focus { from { opacity: .45; } to { opacity: .9; } }
@keyframes fadeUp { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) {
  .final-corona, .titol-final, .podi__lloc, .podi__lloc--1::before { animation: none; }
}
</style>
