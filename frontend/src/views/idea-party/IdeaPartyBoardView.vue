<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useIdeaPartyStore } from '../../stores/ideaParty'
import { formatNumeroCa } from '../../utils/format'

const router = useRouter()
const ideaParty = useIdeaPartyStore()
const resposta = ref('')
const errorVisible = ref(false)

const longitud = computed(() => {
  const valor = Number(ideaParty.sala.configuracio?.longitud_taulell ?? 20)
  return Number.isInteger(valor) && valor >= 2 && valor <= 100 ? valor : 20
})
const caselles = computed(() => Array.from({ length: longitud.value }, (_, i) => i + 1))
const jugadorsPerCasella = (numero) => ideaParty.jugadors.filter(
  jugador => (jugador.posicio ?? 0) === numero
)

watch(() => ideaParty.pregunta, (pregunta) => {
  if (!pregunta) return
  resposta.value = String(ideaParty.valorPropi ?? pregunta.minimo ?? '')
  errorVisible.value = false
}, { immediate: true })

watch(() => ideaParty.valorPropi, (valor) => {
  if (valor != null) resposta.value = String(valor)
})

watch(() => ideaParty.errorSeq, () => {
  errorVisible.value = Boolean(ideaParty.error)
})

watch(() => ideaParty.resultatsTorn, (resultats) => {
  if (resultats) router.push('/idea-party/results')
})

watch(() => ideaParty.finalitzat, (final) => {
  if (final) router.push('/idea-party/results')
})

const respondre = () => ideaParty.enviarResposta(resposta.value)
</script>

<template>
  <div class="pantalla-idea">
    <div class="caixa-codi">{{ ideaParty.sala.codi_partida || 'XXXX' }}</div>

    <div class="app-bubble app-bubble--question">
      <div class="bubble-content">
        <div class="bubble-header">
          <h1 class="titol">IDEA PARTY</h1>
          <p class="nom-partida-badge">
            Torn {{ formatNumeroCa(ideaParty.sala.torn_actual) }} /
            {{ formatNumeroCa(ideaParty.pregunta?.num_torns ?? ideaParty.sala.configuracio?.num_torns) }}
          </p>
        </div>

        <div class="bubble-body">
          <div v-if="ideaParty.pregunta" class="card card--dark pregunta">
            <span class="etiqueta">Pregunta</span>
            <p class="enunciat">{{ ideaParty.pregunta.enunciat }}</p>
            <p v-if="ideaParty.pregunta.modalitat || ideaParty.sala.modalitat_pendent" class="modalitat">
              Modalitat: {{ ideaParty.pregunta.modalitat || ideaParty.sala.modalitat_pendent }}
            </p>
            <p class="rang">
              {{ formatNumeroCa(ideaParty.pregunta.minimo) }}
              {{ ideaParty.pregunta.unitat || '' }}
              —
              {{ formatNumeroCa(ideaParty.pregunta.maximo) }}
              {{ ideaParty.pregunta.unitat || '' }}
            </p>

            <div class="resposta">
              <label for="resposta-idea">La teva resposta</label>
              <input
                id="resposta-idea"
                v-model="resposta"
                type="text"
                inputmode="numeric"
                class="camp-text"
                :disabled="ideaParty.jaHaRespost"
                placeholder="Nombre enter"
              />
              <v-btn
                rounded="pill"
                class="app-btn-primary"
                :disabled="!ideaParty.connectat || ideaParty.jaHaRespost"
                @click="respondre"
              >
                {{ ideaParty.jaHaRespost ? 'Resposta enviada' : 'Envia' }}
              </v-btn>
              <v-btn
                v-if="ideaParty.potTancarPregunta"
                rounded="pill"
                class="boto-enrere"
                @click="ideaParty.tancarPregunta()"
              >
                Tanca la pregunta
              </v-btn>
            </div>
          </div>

          <div class="card card--dark taulell">
            <div class="taulell__capcalera">
              <span class="etiqueta">Taulell</span>
              <span v-if="ideaParty.darrerDau" class="dau">
                Dau: {{ ideaParty.darrerDau.valor }}
              </span>
            </div>
            <div class="caselles">
              <div v-for="numero in caselles" :key="numero" class="casella">
                <small>{{ numero }}</small>
                <span v-for="jugador in jugadorsPerCasella(numero)" :key="jugador.id_participant">
                  {{ jugador.simbol || '·' }}
                </span>
              </div>
            </div>
            <v-btn
              v-if="ideaParty.potTirar"
              rounded="pill"
              class="app-btn-primary tirar"
              :disabled="!ideaParty.connectat"
              @click="ideaParty.tirarDau()"
            >
              Tirar el dau
            </v-btn>
            <p v-else-if="ideaParty.sala.fase === 'daus'" class="pista">
              Esperant les tirades pendents…
            </p>
          </div>

          <div class="card card--dark registre">
            <span class="etiqueta">Registre</span>
            <ul>
              <li v-for="(esdeveniment, index) in ideaParty.esdeveniments" :key="index">
                {{ esdeveniment.text }}
              </li>
            </ul>
          </div>

          <v-alert
            v-if="errorVisible"
            type="error"
            variant="tonal"
            density="compact"
            role="alert"
            class="alerta"
          >
            {{ ideaParty.error }}
          </v-alert>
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
.bubble-content { max-width: 820px; margin: 0 auto; }
.pregunta, .taulell, .registre { padding: 1rem; margin-bottom: .75rem; }
.enunciat { font-size: 1.1rem; font-weight: 600; margin: .6rem 0; }
.modalitat { margin: .25rem 0; color: var(--color-secondary, #d8b774); }
.rang { margin: .25rem 0 .75rem; }
.resposta { display: flex; flex-wrap: wrap; gap: .6rem; align-items: center; }
.resposta label { width: 100%; font-weight: 600; }
.resposta input { flex: 1 1 12rem; }
.taulell__capcalera { display: flex; justify-content: space-between; align-items: center; }
.dau { font-weight: 700; }
.caselles {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(3.2rem, 1fr));
  gap: .25rem; margin: .75rem 0;
}
.casella {
  min-height: 2.6rem; padding: .25rem; border: 1px solid rgba(197, 160, 89, .25);
  border-radius: .35rem; text-align: center;
}
.casella small { display: block; opacity: .6; font-size: .65rem; }
.tirar { margin-top: .25rem; }
.pista, .registre li { opacity: .85; }
.registre ul { margin: .5rem 0 0; padding-left: 1.1rem; }
.alerta { margin-top: .75rem; }
</style>
