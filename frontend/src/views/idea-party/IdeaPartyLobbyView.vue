<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useIdeaPartyStore } from '../../stores/ideaParty'
import { formatNumeroCa } from '../../utils/format'

const router = useRouter()
const ideaParty = useIdeaPartyStore()
const sortint = ref(false)
const errorVisible = ref(false)

const nomCategoria = computed(() => {
  const id = ideaParty.sala.configuracio?.id_categoria
  const categoria = ideaParty.categories.find(c => c.id_categoria === id)
  return categoria?.nom_categoria ?? (id == null ? 'General' : `Categoria #${id}`)
})

const totsLlestos = computed(() =>
  ideaParty.jugadors.length > 0 && ideaParty.jugadors.every(j => j.ready === true)
)

const jugadorsOrdenats = computed(() =>
  [...ideaParty.jugadors].sort((a, b) => (a.posicio ?? 0) - (b.posicio ?? 0))
)

watch(() => ideaParty.errorSeq, () => {
  errorVisible.value = Boolean(ideaParty.error)
})

watch(() => ideaParty.pregunta, (pregunta) => {
  if (pregunta) router.push('/idea-party/board')
})

watch(() => ideaParty.sala.fase, (fase) => {
  if (fase === 'daus') router.push('/idea-party/board')
})

watch(() => ideaParty.finalitzat, (final) => {
  if (final) router.push('/idea-party/results')
})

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

    <div class="app-bubble app-bubble--lobby">
      <div class="bubble-content">
        <div class="bubble-header">
          <h1 class="titol">IDEA PARTY</h1>
          <p class="nom-partida-badge">Sala {{ ideaParty.sala.codi_partida }}</p>
        </div>

        <div class="bubble-body">
          <div class="contingut-lobby">
            <div class="card card--dark resum">
              <span class="etiqueta">Configuració</span>
              <ul class="resum__llista">
                <li>
                  <span>Categoria</span>
                  <strong>{{ nomCategoria }}</strong>
                </li>
                <li>
                  <span>Taulell</span>
                  <strong>{{ ideaParty.sala.configuracio?.longitud_taulell ?? '—' }} caselles</strong>
                </li>
                <li>
                  <span>Torns</span>
                  <strong>{{ ideaParty.sala.configuracio?.num_torns ?? '—' }}</strong>
                </li>
                <li>
                  <span>Jugadors</span>
                  <strong>{{ ideaParty.jugadors.length }} / 8</strong>
                </li>
              </ul>
            </div>

            <div class="card card--dark llista">
              <span class="etiqueta">Jugadors</span>
              <div
                v-for="jugador in jugadorsOrdenats"
                :key="jugador.id_participant"
                class="jugador"
                :class="{ 'jugador--host': jugador.role === 'host' }"
              >
                <span class="simbol">{{ jugador.simbol || '·' }}</span>
                <span class="jugador__nom">
                  {{ jugador.nom }}
                  <small v-if="jugador.role === 'host'">Amfitrió</small>
                  <small v-if="!jugador.connectat">desconnectat</small>
                </span>
                <span class="posicio">{{ formatNumeroCa(jugador.posicio ?? 0) }}</span>
                <input
                  v-if="jugador.id_participant === ideaParty.idPropi"
                  type="checkbox"
                  :checked="jugador.ready === true"
                  aria-label="Marca'm com a llest"
                  @change="ideaParty.marcarLlest($event.target.checked)"
                />
                <span v-else class="estat-llest">{{ jugador.ready ? 'Llest' : '' }}</span>
              </div>
            </div>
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

          <div class="accions">
            <v-btn
              v-if="ideaParty.esHost"
              rounded="pill"
              class="app-btn-primary"
              :disabled="!totsLlestos"
              @click="ideaParty.iniciarPartida()"
            >
              Inicia
            </v-btn>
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
.bubble-content { max-width: 760px; margin: 0 auto; }
.contingut-lobby { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
.resum, .llista { padding: 1rem; }
.resum__llista { list-style: none; margin: .75rem 0 0; padding: 0; display: grid; gap: .5rem; }
.resum__llista li { display: flex; justify-content: space-between; gap: 1rem; }
.jugador {
  display: grid; grid-template-columns: 1.8rem 1fr auto auto; align-items: center;
  gap: .5rem; padding: .5rem 0; border-bottom: 1px solid rgba(197, 160, 89, .16);
}
.jugador__nom small { display: block; opacity: .7; font-size: .72rem; }
.simbol { font-size: 1.2rem; }
.posicio { min-width: 2rem; text-align: right; }
.estat-llest { min-width: 3.5rem; text-align: right; font-size: .8rem; opacity: .8; }
.accions { display: flex; justify-content: flex-end; gap: .75rem; margin-top: 1rem; }
.alerta { margin-top: 1rem; }
@media (max-width: 640px) { .contingut-lobby { grid-template-columns: 1fr; } }
</style>
