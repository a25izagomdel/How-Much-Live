<script setup>
import { ref, computed, watch } from 'vue'
import { useGameStore } from '../stores/game'
import { API_BASE } from '../config'
import { useNotification } from '../composables/useNotification'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  categories: {
    type: Array,
    default: () => [],
  },
})

const emit = defineEmits(['update:modelValue', 'updated'])

const game = useGameStore()
const { notify } = useNotification()

const CATEGORIA_GENERAL = 8
const rondesBase = [1, 3, 5, 10, 15, 20]

const modes = [
  { title: 'Clàssic (60 s per pregunta)', value: 'clasic' },
  { title: 'Impostor (un jugador no veu la pregunta)', value: 'impostor' },
  { title: 'Contrarellotge (8 s per pregunta)', value: 'contrarellotge' },
]

const formRef = ref(null)
const saving = ref(false)
const loadingData = ref(false)
const formError = ref('')

const localCategories = ref([])
const allQuestions = ref([])

const formData = ref({
  nom_partida: '',
  id_categoria: CATEGORIA_GENERAL,
  num_rondas: 5,
  mode: 'clasic',
  num_participants: 5,
  temps_vot_segons: '',
  temps_resultats_segons: '',
  preguntes_ids: [],
})

const categoriesList = computed(() =>
  localCategories.value.length > 0 ? localCategories.value : props.categories
)

const categoryOptions = computed(() =>
  categoriesList.value.map((c) => ({
    title:
      c.num_preguntas != null
        ? `${c.nom_categoria} (${c.num_preguntas} ${Number(c.num_preguntas) === 1 ? 'pregunta' : 'preguntes'})`
        : c.nom_categoria,
    value: Number(c.id_categoria),
  }))
)

const maxPreguntesCategoria = computed(() => {
  const cat = categoriesList.value.find(
    (c) => Number(c.id_categoria) === Number(formData.value.id_categoria)
  )
  return cat?.num_preguntas ?? null
})

const rondesOptions = computed(() => {
  const maxim = maxPreguntesCategoria.value
  if (maxim === null || maxim <= 0) return rondesBase

  const opcions = rondesBase.filter((n) => n <= maxim)
  if (maxim <= 50 && !opcions.includes(maxim)) {
    opcions.push(maxim)
  }
  return opcions.length > 0 ? opcions : [1]
})

const availableQuestions = computed(() => {
  const catId = Number(formData.value.id_categoria)
  const list =
    catId === CATEGORIA_GENERAL
      ? allQuestions.value
      : allQuestions.value.filter((q) => Number(q.id_categoria) === catId)

  return list.map((q) => ({
    title: q.enunciat,
    value: Number(q.id_pregunta),
  }))
})

const defaultVoteSeconds = computed(() =>
  formData.value.mode === 'contrarellotge' ? 8 : 60
)

const minParticipants = computed(() => Math.max(1, game.jugadores.length || 1))

const nameRules = [
  (v) => !v || String(v).trim().length <= 60 || 'Màxim 60 caràcters',
]

const participantsRules = [
  (v) => {
    const n = Number(v)
    if (!Number.isInteger(n)) return 'Ha de ser un número enter'
    if (n < minParticipants.value) {
      return `Mínim ${minParticipants.value} (jugadors actuals a la sala)`
    }
    if (n > 50) return 'Màxim 50 participants'
    return true
  },
]

const voteTimeRules = [
  (v) => {
    const s = v === null || v === undefined ? '' : String(v).trim()
    if (!s) return true
    const n = Number(s)
    if (!Number.isInteger(n) || n < 5 || n > 300) {
      return 'Entre 5 i 300 segons (o buit per fer servir el valor per defecte)'
    }
    return true
  },
]

const resultsTimeRules = [
  (v) => {
    const s = v === null || v === undefined ? '' : String(v).trim()
    if (!s) return true
    const n = Number(s)
    if (!Number.isInteger(n) || n < 3 || n > 60) {
      return 'Entre 3 i 60 segons (o buit per fer servir 8 s)'
    }
    return true
  },
]

const questionsSelectionRules = [
  (v) => {
    if (!Array.isArray(v) || v.length === 0) return true
    if (v.length > Number(formData.value.num_rondas)) {
      return `Pots seleccionar com a màxim ${formData.value.num_rondas} preguntes`
    }
    return true
  },
]

const syncFromStore = () => {
  formError.value = ''
  formData.value = {
    nom_partida: game.configuracio.nomPartida || '',
    id_categoria: Number(game.configuracio.idCategoria || CATEGORIA_GENERAL),
    num_rondas: Number(game.configuracio.numQuestions || game.partida.num_rondas || 5),
    mode: game.mode || 'clasic',
    num_participants: Number(game.configuracio.numParticipants || 5),
    temps_vot_segons:
      game.configuracio.tempsVotSegons != null
        ? String(game.configuracio.tempsVotSegons)
        : '',
    temps_resultats_segons:
      game.configuracio.tempsResultatsSegons != null
        ? String(game.configuracio.tempsResultatsSegons)
        : '',
    preguntes_ids: [],
  }
}

const loadOptions = async () => {
  loadingData.value = true
  try {
    const [catRes, qRes] = await Promise.all([
      fetch(`${API_BASE}/categoria`),
      fetch(`${API_BASE}/preguntas`),
    ])

    if (catRes.ok) {
      const cats = await catRes.json()
      localCategories.value = Array.isArray(cats) ? cats : []
    }
    if (qRes.ok) {
      const quests = await qRes.json()
      allQuestions.value = Array.isArray(quests) ? quests : []
    }
  } catch (err) {
    console.error('No se pudieron cargar las opciones de la partida:', err)
  } finally {
    loadingData.value = false
  }
}

watch(
  () => props.modelValue,
  async (isOpen) => {
    if (isOpen) {
      syncFromStore()
      await loadOptions()
    }
  }
)

// Si cambia la categoría, ajustamos rondas y limpiamos preguntas no compatibles.
watch(
  () => formData.value.id_categoria,
  () => {
    if (!rondesOptions.value.includes(Number(formData.value.num_rondas))) {
      formData.value.num_rondas = rondesOptions.value[rondesOptions.value.length - 1]
    }
    const validIds = new Set(availableQuestions.value.map((q) => q.value))
    formData.value.preguntes_ids = formData.value.preguntes_ids.filter((id) =>
      validIds.has(Number(id))
    )
  }
)

watch(
  () => formData.value.num_rondas,
  (newMax) => {
    if (formData.value.preguntes_ids.length > Number(newMax)) {
      formData.value.preguntes_ids = formData.value.preguntes_ids.slice(0, Number(newMax))
    }
  }
)

const closeDialog = () => {
  if (saving.value) return
  emit('update:modelValue', false)
}

const submitChanges = async () => {
  formError.value = ''
  const validation = await formRef.value?.validate()
  if (validation && !validation.valid) return

  saving.value = true
  try {
    const tempsVot = String(formData.value.temps_vot_segons ?? '').trim()
    const tempsRes = String(formData.value.temps_resultats_segons ?? '').trim()

    const payload = {
      nom_partida: String(formData.value.nom_partida ?? '').trim(),
      id_categoria: Number(formData.value.id_categoria),
      num_rondas: Number(formData.value.num_rondas),
      mode: formData.value.mode,
      num_participants: Number(formData.value.num_participants),
      temps_vot_segons: tempsVot ? Number(tempsVot) : null,
      temps_resultats_segons: tempsRes ? Number(tempsRes) : null,
      ...(formData.value.preguntes_ids.length > 0
        ? { preguntes_ids: formData.value.preguntes_ids.map(Number) }
        : {}),
    }

    await game.actualizarPartida(payload)

    notify.success('Partida actualitzada correctament.', {
      title: 'Partida actualitzada',
      id: `partida-actualitzada:${game.partida.codi_partida}`,
    })
    emit('updated')
    emit('update:modelValue', false)
  } catch (err) {
    const message = err.message || "No s'ha pogut actualitzar la partida."
    formError.value = message
    if (!err?.notified) {
      notify.error(message, {
        title: 'Error en actualitzar la partida',
        id: 'edit-game-error',
      })
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    max-width="760"
    scrollable
    transition="dialog-bottom-transition"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <v-card class="app-dialog-card">
      <v-card-title class="app-dialog-header px-5 py-4">
        <h2 class="app-dialog-title">Edita la partida</h2>
        <p class="app-dialog-subtitle mb-0">
          Sala {{ game.partida.codi_partida || 'XXXX' }} · Ajusta tots els paràmetres abans de començar
        </p>
      </v-card-title>

      <v-card-text class="edit-dialog-body pa-5">
        <v-progress-linear
          v-if="loadingData"
          indeterminate
          color="primary"
          rounded
          class="mb-4"
        />

        <v-alert
          v-if="formError"
          type="error"
          variant="tonal"
          density="compact"
          role="alert"
          class="mb-4"
        >
          {{ formError }}
        </v-alert>

        <v-form ref="formRef" class="edit-form" @submit.prevent="submitChanges">
          <!-- Secció 1: Identitat i mode -->
          <div class="edit-section">
            <h3 class="edit-section__title">Configuració general</h3>
            <div class="edit-grid-2">
              <v-text-field
                v-model="formData.nom_partida"
                label="Nom de la partida (opcional)"
                placeholder="Ex.: Nit de trivial"
                variant="outlined"
                density="comfortable"
                :rules="nameRules"
                counter="60"
                clearable
              />

              <v-select
                v-model="formData.mode"
                :items="modes"
                label="Mode de joc *"
                variant="outlined"
                density="comfortable"
              />
            </div>
          </div>

          <!-- Secció 2: Categoria i preguntes -->
          <div class="edit-section">
            <h3 class="edit-section__title">Categoria i preguntes</h3>
            <div class="edit-grid-2">
              <v-select
                v-model="formData.id_categoria"
                :items="categoryOptions"
                label="Categoria *"
                variant="outlined"
                density="comfortable"
                :loading="loadingData"
              />

              <v-select
                v-model="formData.num_rondas"
                :items="rondesOptions"
                label="Nombre de preguntes / rondes *"
                variant="outlined"
                density="comfortable"
                :hint="
                  maxPreguntesCategoria != null
                    ? `Disponibles en aquesta categoria: ${maxPreguntesCategoria}`
                    : ''
                "
                persistent-hint
              />
            </div>

            <v-autocomplete
              v-model="formData.preguntes_ids"
              :items="availableQuestions"
              label="Preguntes específiques (opcional)"
              placeholder="Deixa-ho buit per a una selecció aleatòria automàtica"
              variant="outlined"
              density="comfortable"
              multiple
              chips
              closable-chips
              clearable
              :rules="questionsSelectionRules"
              :hint="`Seleccionades: ${formData.preguntes_ids.length} / ${formData.num_rondas}. Si en tries menys, la resta es completa a l'atzar.`"
              persistent-hint
              class="mt-3"
            />
          </div>

          <!-- Secció 3: Participants i temps -->
          <div class="edit-section">
            <h3 class="edit-section__title">Participants i temps</h3>
            <div class="edit-grid-3">
              <v-text-field
                v-model.number="formData.num_participants"
                label="Màx. participants *"
                type="number"
                :min="minParticipants"
                max="50"
                variant="outlined"
                density="comfortable"
                :rules="participantsRules"
                :hint="`Connectats ara: ${game.jugadores.length}`"
                persistent-hint
              />

              <v-text-field
                v-model="formData.temps_vot_segons"
                label="Temps per pregunta (s)"
                :placeholder="`Per defecte: ${defaultVoteSeconds} s`"
                type="number"
                min="5"
                max="300"
                variant="outlined"
                density="comfortable"
                clearable
                :rules="voteTimeRules"
                hint="De 5 a 300 s"
                persistent-hint
              />

              <v-text-field
                v-model="formData.temps_resultats_segons"
                label="Temps de resultats (s)"
                placeholder="Per defecte: 8 s"
                type="number"
                min="3"
                max="60"
                variant="outlined"
                density="comfortable"
                clearable
                :rules="resultsTimeRules"
                hint="De 3 a 60 s"
                persistent-hint
              />
            </div>
          </div>
        </v-form>
      </v-card-text>

      <v-card-actions class="app-dialog-actions px-5 py-3 justify-end ga-2">
        <v-btn
          variant="outlined"
          class="app-btn-secondary"
          :disabled="saving"
          @click="closeDialog"
        >
          Cancel·la
        </v-btn>
        <v-btn
          variant="flat"
          class="app-btn-primary"
          :loading="saving"
          :disabled="loadingData"
          @click="submitChanges"
        >
          Desa
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.edit-dialog-body {
  background-color: transparent;
}

.edit-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.edit-section {
  background-color: rgba(17, 30, 43, 0.72);
  border: 1px solid rgba(197, 160, 89, 0.28);
  border-radius: var(--radius-md);
  padding: var(--space-4);
  animation: formSectionIn 0.25s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.edit-section__title {
  font-family: var(--font-serif);
  font-size: var(--text-base);
  font-weight: 700;
  color: var(--color-primary);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  margin-bottom: var(--space-3);
  padding-bottom: var(--space-2);
  border-bottom: 1px solid rgba(197, 160, 89, 0.22);
}

.edit-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: var(--space-3);
}

.edit-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--space-3);
}

@keyframes formSectionIn {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 640px) {
  .edit-grid-2,
  .edit-grid-3 {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  .edit-section {
    animation: none;
  }
}
</style>
