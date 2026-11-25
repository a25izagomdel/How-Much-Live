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
  if (ideaParty.classificacioFinal.length > 0) return ideaParty.classificacioFinal
  return ideaParty.jugadors.map(j => ({
    id_jugador: j.id_participant,
    nom: j.nom,
    simbol: j.simbol,
    posicio: j.posicio
  }))
})

watch(() => ideaParty.finalitzat, (final) => {
  if (!final && !ideaParty.resultatsTorn) router.push('/idea-party/lobby')
}, { immediate: true })

const sortir = () => {
  if (sortint.value) return
  sortint.value = true
  try {
    ideaParty.reset()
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
          <p v-if="ideaParty.finalitzat && ideaParty.sala.guanyador" class="nom-partida-badge">
            Guanya {{ ideaParty.sala.guanyador.nom }}
          </p>
        </div>

        <div class="bubble-body">
          <div v-if="ideaParty.finalitzat" class="card card--dark bloc">
            <span class="etiqueta">Classificació final</span>
            <ol class="llista">
              <li v-for="(jugador, index) in classificacio" :key="jugador.id_jugador">
                <span>{{ index + 1 }}. {{ jugador.nom }}</span>
                <strong>{{ formatNumeroCa(jugador.posicio ?? 0) }}</strong>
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
</style>
