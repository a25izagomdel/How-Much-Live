<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { useIdeaPartyStore } from '../stores/ideaParty'
import { API_BASE, IDEA_PARTY_API_BASE } from '../config'
import { useNotification } from '../composables/useNotification'
import { detectarJoc } from '../utils/detectarJoc'
import AdminDialog from '../components/admin/AdminDialog.vue'

const router = useRouter()
const game = useGameStore()
const ideaParty = useIdeaPartyStore()
const { notify } = useNotification()

const name = ref('')
const code = ref('')
const mostrarUnirse = ref(false)
const mostrarCrear = ref(false)
const mostrarAdmin = ref(false)
const sessions = ref([])
const creandoSala = ref(false)
const uniendoseSala = ref(false)
const reprendiendo = ref(false)

// IDEA PARTY té servei i rutes propis: no afegeix un quart `mode` a game-service.
const jocTriat = ref('classic')
const categoriesIdea = computed(() => ideaParty.categories.length
  ? ideaParty.categories
  : [{ id_categoria: 8, nom_categoria: 'General' }])
const idCategoriaIdea = ref(8)
const longitudIdea = ref(20)
const tornsIdea = ref(10)
const longitudsIdea = [20, 30, 50]
const opcionsTornsIdea = [5, 10, 20]

const categories = ref([])
const idCategoria = ref(8) // General
const numRondas = ref(5)
const modeCrear = ref('clasic')
const modes = [
  { value: 'clasic', label: 'Clàssic' },
  { value: 'impostor', label: 'Impostor' },
  { value: 'contrarellotge', label: 'Contrarellotge' }
]
const rondesDisponibles = [1, 3, 5, 10, 15, 20]

// Només s'ofereixen combinacions que la categoria pot cobrir sense repetir preguntes.
const numPreguntesCategoria = computed(() => {
  const categoria = categories.value.find(c => c.id_categoria === idCategoria.value)
  return categoria?.num_preguntas ?? null
})

const rondesOptions = computed(() => {
  const maxim = numPreguntesCategoria.value
  if (maxim === null || maxim <= 0) return rondesDisponibles

  const opcions = rondesDisponibles.filter(n => n <= maxim)
  // Si la categoria té un nombre de preguntes que no és a la llista,
  // s'afegeix com a opció màxima per aprofitar-les totes.
  if (maxim <= 20 && !opcions.includes(maxim)) opcions.push(maxim)
  return opcions
})

watch([idCategoria, rondesOptions], () => {
  if (!rondesOptions.value.includes(numRondas.value)) {
    numRondas.value = rondesOptions.value[rondesOptions.value.length - 1]
  }
})

const carregarCategories = async () => {
  try {
    const res = await fetch(`${API_BASE}/categoria`)
    if (res.ok) categories.value = await res.json()
  } catch (e) {
    console.error('No s\'han pogut carregar les categories', e)
  }

  // La categoria General sempre ha d'estar disponible.
  if (!categories.value.some(c => c.id_categoria === 8)) {
    categories.value.push({ id_categoria: 8, nom_categoria: 'General' })
  }
}

const carregarCategoriesIdea = async () => {
  try {
    await ideaParty.carregarCategories()
  } catch (e) {
    console.error('No s\'han pogut carregar les categories d\'IDEA PARTY', e)
  }
}

const actualitzarSessions = () => {
  sessions.value = [
    ...(game.hiHaSessio()
      ? [{ tipus: 'classic', etiqueta: 'HOW MUCH?! LIVE' }]
      : []),
    ...(ideaParty.hiHaSessio()
      ? [{ tipus: 'idea-party', etiqueta: 'IDEA PARTY' }]
      : [])
  ]
}

onMounted(async () => {
  // Si aquesta pestanya té alguna partida guardada, oferim tornar-hi.
  actualitzarSessions()
  await carregarCategories()
  await carregarCategoriesIdea()
})

const reprendre = async (tipus) => {
  if (reprendiendo.value) return
  reprendiendo.value = true
  try {
    if (tipus === 'idea-party') {
      const ok = await ideaParty.restaurarSession()
      if (ok) {
        notify.info('Partida IDEA PARTY recuperada.', {
          id: 'idea-party-resume-ok'
        })
        router.push(ideaParty.rutaActual)
      } else {
        notify.info('La partida anterior ja no està disponible.', {
          id: 'home-resume-expired'
        })
      }
    } else {
      const ok = await game.restaurarSession()
      if (ok) {
        router.push(game.rutaActual)
      } else {
        notify.info('La partida anterior ja no està disponible.', {
          id: 'home-resume-expired'
        })
      }
    }
    actualitzarSessions()
  } finally {
    reprendiendo.value = false
  }
}

const crear = async () => {
  if (creandoSala.value) return
  if (!name.value.trim()) {
    notify.warning("Escriu un nom d'usuari abans de crear la sala.", {
      id: 'home-name-required'
    })
    return
  }
  creandoSala.value = true
  try {
    if (jocTriat.value === 'idea-party') {
      const data = await ideaParty.crearSala({
        nom: name.value.trim(),
        id_categoria: idCategoriaIdea.value,
        longitud_taulell: longitudIdea.value,
        num_torns: tornsIdea.value
      })
      await ideaParty.unirseSala(
        data.codi_partida,
        name.value.trim(),
        data.id_participant,
        data.token
      )
      notify.success(`Sala ${data.codi_partida} creada correctament.`, {
        title: 'Partida creada',
        id: `idea-party-room-created:${data.codi_partida}`
      })
      router.push('/idea-party/lobby')
      return
    }

    const data = await game.crearSala({
      nom: name.value.trim(),
      id_categoria: idCategoria.value,
      num_rondas: numRondas.value,
      num_participants: 5,
      mode: modeCrear.value
    })
    await game.unirseSala(data.codi_partida, name.value.trim(), data.id_participant, data.token)
    notify.success(`Sala ${data.codi_partida} creada correctament.`, {
      title: 'Partida creada',
      id: `room-created:${data.codi_partida}`
    })
    router.push('/lobby')
  } catch (e) {
    if (!e?.notified) {
      notify.error(e.message, {
        title: "No s'ha pogut crear la sala",
        id: 'home-create-error'
      })
    }
  } finally {
    creandoSala.value = false
  }
}

const unirse = async () => {
  if (uniendoseSala.value) return
  if (!name.value.trim() || !code.value.trim()) {
    notify.warning("Omple el nom d'usuari i el codi de la sala.", {
      id: 'home-join-required'
    })
    return
  }
  uniendoseSala.value = true
  try {
    // En unir-se no es demana el joc: es detecta consultant les dues REST.
    const jocDetectat = await detectarJoc(code.value.trim(), {
      fetchFn: fetch,
      apiBase: API_BASE,
      ideaPartyApiBase: IDEA_PARTY_API_BASE
    })
    if (jocDetectat === 'idea-party') {
      const codi = code.value.trim().toUpperCase()
      await ideaParty.unirseSala(codi, name.value.trim())
      notify.success(`Has entrat a la sala ${codi} d'IDEA PARTY.`, {
        title: 'IDEA PARTY',
        id: `idea-party-room-joined:${codi}`
      })
      router.push('/idea-party/lobby')
      return
    }
    await game.unirseSala(code.value.trim(), name.value.trim())
    router.push('/lobby')
  } catch (e) {
    if (!e?.notified) {
      notify.error(e.message, {
        title: "No s'ha pogut entrar a la sala",
        id: 'home-join-error'
      })
    }
  } finally {
    uniendoseSala.value = false
  }
}
</script>

<template>
  <div class="pantalla-inici">
    <div class="app-bubble app-bubble--intro">
      <div class="bubble-content">
        <div class="bubble-header">
          <h1 class="titol">HOW MUCH LIVE</h1>
        </div>

        <div class="bubble-body">
          <div class="caixa-formulari card card--dark form home-card">
            <div class="form__field">
              <label class="etiqueta" for="nom-usuari">Nom d'usuari</label>
              <input
                id="nom-usuari"
                v-model="name"
                type="text"
                placeholder="Introdueix el teu nom d'usuari"
                class="camp-text"
              />
            </div>

            <!-- Partides en curs en aquesta pestanya -->
            <div v-if="sessions.length > 0 && !mostrarCrear && !mostrarUnirse" class="form__section">
              <p class="text-reprendre">Tens una partida en curs.</p>
              <v-btn
                v-for="sessio in sessions"
                :key="sessio.tipus"
                variant="flat"
                rounded="pill"
                block
                class="app-btn-primary"
                :loading="reprendiendo"
                :disabled="reprendiendo"
                @click="reprendre(sessio.tipus)"
              >
                Torna a {{ sessio.etiqueta }}
              </v-btn>
            </div>

            <Transition name="form-slide" mode="out-in">
              <!-- Botons d'Inici -->
              <div v-if="mostrarCrear" key="crear" class="form__section">
                <div class="form__field">
                  <label class="etiqueta" for="joc">Joc</label>
                  <select id="joc" v-model="jocTriat" class="camp-select">
                    <option value="classic">HOW MUCH?! LIVE</option>
                    <option value="idea-party">IDEA PARTY</option>
                  </select>
                </div>

                <template v-if="jocTriat === 'classic'">
                  <div class="form__field">
                    <label class="etiqueta" for="categoria-crear">Categoria</label>
                    <select id="categoria-crear" v-model.number="idCategoria" class="camp-select">
                      <option v-for="c in categories" :key="c.id_categoria" :value="c.id_categoria">{{ c.nom_categoria }}</option>
                    </select>
                  </div>

                  <div class="form__field">
                    <label class="etiqueta" for="mode-crear">Mode de joc</label>
                    <select id="mode-crear" v-model="modeCrear" class="camp-select">
                      <option v-for="mode in modes" :key="mode.value" :value="mode.value">
                        {{ mode.label }}
                      </option>
                    </select>
                  </div>

                  <div class="form__field">
                    <label class="etiqueta" for="rondes-crear">Nombre de rondes</label>
                    <select id="rondes-crear" v-model.number="numRondas" class="camp-select">
                      <option v-for="n in rondesOptions" :key="n" :value="n">{{ n }}</option>
                    </select>
                  </div>
                </template>

                <template v-else>
                  <div class="form__field">
                    <label class="etiqueta" for="categoria-idea">Categoria</label>
                    <select id="categoria-idea" v-model.number="idCategoriaIdea" class="camp-select">
                      <option v-for="c in categoriesIdea" :key="c.id_categoria" :value="c.id_categoria">
                        {{ c.nom_categoria }}
                      </option>
                    </select>
                  </div>

                  <div class="form__field">
                    <label class="etiqueta" for="longitud-idea">Caselles del taulell</label>
                    <select id="longitud-idea" v-model.number="longitudIdea" class="camp-select">
                      <option v-for="n in longitudsIdea" :key="n" :value="n">{{ n }}</option>
                    </select>
                  </div>

                  <div class="form__field">
                    <label class="etiqueta" for="torns-idea">Torns</label>
                    <select id="torns-idea" v-model.number="tornsIdea" class="camp-select">
                      <option v-for="n in opcionsTornsIdea" :key="n" :value="n">{{ n }}</option>
                    </select>
                  </div>
                </template>

                <div class="fila-botons">
                  <v-btn
                    variant="flat"
                    rounded="pill"
                    class="boto-fosc app-btn-primary"
                    :loading="creandoSala"
                    :disabled="creandoSala"
                    @click="crear"
                  >
                    Crea una sala
                  </v-btn>
                  <button class="boto-enrere" :disabled="creandoSala" @click="mostrarCrear = false">
                    Torna
                  </button>
                </div>
              </div>

              <!-- Formulari d'Unir-se amb codi -->
              <div v-else-if="mostrarUnirse" key="unirse" class="zona-codi form__section">
                <div class="form__field">
                  <label class="etiqueta" for="codi-sala">Codi de la sala</label>
                  <input
                    id="codi-sala"
                    v-model="code"
                    type="text"
                    placeholder="Ex.: 1234"
                    class="camp-text"
                    maxlength="5"
                  />
                </div>
                <div class="fila-botons">
                  <v-btn
                    variant="flat"
                    rounded="pill"
                    class="boto-fosc app-btn-primary"
                    :loading="uniendoseSala"
                    :disabled="uniendoseSala"
                    @click="unirse"
                  >
                    Entra
                  </v-btn>
                  <button class="boto-enrere" :disabled="uniendoseSala" @click="mostrarUnirse = false">
                    Torna
                  </button>
                </div>
              </div>

              <div v-else key="accions" class="fila-botons">
                <button class="boto-fosc" @click="mostrarCrear = true">
                  Crea una sala
                </button>
                <button class="boto-fosc" @click="mostrarUnirse = true">
                  Uneix-te a una sala
                </button>
              </div>
            </Transition>

            <div class="admin-trigger">
              <v-btn
                variant="outlined"
                color="primary"
                rounded="pill"
                block
                class="admin-trigger__btn boto-enrere"
                @click="mostrarAdmin = true"
              >
                Administració
              </v-btn>
            </div>
          </div>
        </div>
      </div>
    </div>

    <AdminDialog
      v-model="mostrarAdmin"
      @updated="carregarCategories"
    />
  </div>
</template>

<style scoped>
.home-card {
  padding: var(--space-5);
  gap: var(--space-4);
}

.form__section {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding-top: var(--space-2);
  border-top: 1px solid rgba(197, 160, 89, 0.22);
}

.text-reprendre {
  margin: 0;
  text-align: center;
  font-weight: 600;
  color: var(--color-text);
}

.admin-trigger {
  padding-top: var(--space-2);
  border-top: 1px solid rgba(197, 160, 89, 0.22);
}

.admin-trigger__btn {
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

@media (max-width: 480px) {
  .home-card {
    padding: var(--space-4);
  }
}
</style>

