<script setup>
import { ref, computed } from 'vue'
import {
  createQuestion,
  updateQuestion,
  deleteQuestion,
  importQuestionsJson,
  downloadQuestionsCsv,
} from '../../services/adminApi'
import { formatNumeroCa } from '../../utils/format'
import { useNotification } from '../../composables/useNotification'

const props = defineProps({
  questions: {
    type: Array,
    default: () => [],
  },
  categories: {
    type: Array,
    default: () => [],
  },
  loading: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['refresh'])
const { notify } = useNotification()

const search = ref('')
const filterCategory = ref(null)

const formDialog = ref(false)
const deleteDialog = ref(false)
const saving = ref(false)
const importing = ref(false)
const exportingCsv = ref(false)
const deleting = ref(false)

const createMode = ref('manual') // 'manual' | 'json'
const editingId = ref(null)
const formRef = ref(null)
const formError = ref('')

const formData = ref({
  enunciat: '',
  id_categoria: null,
  resposta_correcta: '',
  minimo: '',
  maximo: '',
  unitat: '',
  imagen_keyword: '',
  imagen_alt: '',
  imagen_url: '',
})

const jsonText = ref('')
const jsonErrors = ref([])
const questionToDelete = ref(null)

const headers = [
  { title: 'Enunciat', key: 'enunciat', sortable: true },
  { title: 'Categoria', key: 'nom_categoria', sortable: true },
  { title: 'Rang', key: 'rango', align: 'center', sortable: false },
  { title: 'Resposta correcta', key: 'resposta_correcta', sortable: false },
  { title: 'Accions', key: 'actions', align: 'end', sortable: false },
]

const categoryOptions = computed(() =>
  props.categories
    .filter((c) => Number(c.id_categoria) !== 8)
    .map((c) => ({
      title: c.nom_categoria,
      value: Number(c.id_categoria),
    }))
)

const filterCategoryOptions = computed(() =>
  props.categories.map((c) => ({
    title: c.nom_categoria,
    value: Number(c.id_categoria),
  }))
)

const filteredQuestions = computed(() => {
  const q = search.value.trim().toLowerCase()
  return props.questions.filter((item) => {
    const matchesCat =
      !filterCategory.value ||
      Number(filterCategory.value) === 8 ||
      Number(item.id_categoria) === Number(filterCategory.value)
    if (!matchesCat) return false
    if (!q) return true
    return (
      (item.enunciat || '').toLowerCase().includes(q) ||
      (item.nom_categoria || '').toLowerCase().includes(q) ||
      String(item.resposta_correcta ?? '').toLowerCase().includes(q) ||
      (item.unitat || '').toLowerCase().includes(q)
    )
  })
})

const integerRule = (required = false) => (v) => {
  const s = v === null || v === undefined ? '' : String(v).trim()
  if (!s) return required ? 'Camp obligatori' : true
  return /^-?\d+$/.test(s) || 'Ha de ser un número enter vàlid'
}

const enunciatRules = [
  (v) => (v && v.trim().length > 0) || "L'enunciat és obligatori",
  (v) => !v || v.trim().length <= 1000 || 'Màxim 1000 caràcters',
]

const categoryRules = [
  (v) => !!v || 'Has de seleccionar una categoria',
]

const openCreate = (mode = 'manual') => {
  editingId.value = null
  createMode.value = mode
  formError.value = ''
  jsonErrors.value = []
  jsonText.value = ''
  formData.value = {
    enunciat: '',
    id_categoria: categoryOptions.value[0]?.value ?? null,
    resposta_correcta: '',
    minimo: '',
    maximo: '',
    unitat: '',
    imagen_keyword: '',
    imagen_alt: '',
    imagen_url: '',
  }
  formDialog.value = true
}

const openEdit = (item) => {
  editingId.value = item.id_pregunta
  createMode.value = 'manual'
  formError.value = ''
  formData.value = {
    enunciat: item.enunciat || '',
    id_categoria: Number(item.id_categoria),
    resposta_correcta: item.resposta_correcta != null ? String(item.resposta_correcta) : '',
    minimo: item.minimo != null ? String(item.minimo) : '',
    maximo: item.maximo != null ? String(item.maximo) : '',
    unitat: item.unitat || '',
    imagen_keyword: item.imagen_keyword || '',
    imagen_alt: item.imagen_alt || '',
    imagen_url: item.imagen_url || '',
  }
  formDialog.value = true
}

const saveManual = async () => {
  formError.value = ''
  const validation = await formRef.value?.validate()
  if (validation && !validation.valid) return

  const respStr = String(formData.value.resposta_correcta).trim()
  const minStr = String(formData.value.minimo ?? '').trim()
  const maxStr = String(formData.value.maximo ?? '').trim()

  try {
    const respBig = BigInt(respStr)
    const minBig = minStr ? BigInt(minStr) : null
    const maxBig = maxStr ? BigInt(maxStr) : null

    if (minBig !== null && maxBig !== null && minBig > maxBig) {
      formError.value = 'El valor mínim no pot ser més gran que el màxim.'
      return
    }
    if (minBig !== null && respBig < minBig) {
      formError.value = 'La resposta correcta ha de ser més gran o igual que el mínim.'
      return
    }
    if (maxBig !== null && respBig > maxBig) {
      formError.value = 'La resposta correcta ha de ser més petita o igual que el màxim.'
      return
    }
  } catch {
    formError.value = 'Els camps numèrics han de ser enters vàlids.'
    return
  }

  saving.value = true
  try {
    const payload = {
      enunciat: formData.value.enunciat.trim(),
      id_categoria: Number(formData.value.id_categoria),
      resposta_correcta: respStr,
      minimo: minStr || null,
      maximo: maxStr || null,
      unitat: formData.value.unitat?.trim() || null,
      imagen_keyword: formData.value.imagen_keyword?.trim() || null,
      imagen_alt: formData.value.imagen_alt?.trim() || null,
      imagen_url: formData.value.imagen_url?.trim() || null,
    }

    if (editingId.value) {
      await updateQuestion(editingId.value, payload)
      notify.success('Pregunta actualitzada correctament.', {
        title: 'Preguntes',
        id: `question-updated:${editingId.value}`,
      })
    } else {
      await createQuestion(payload)
      notify.success('Pregunta creada correctament.', {
        title: 'Preguntes',
        id: 'question-created',
      })
    }

    formDialog.value = false
    emit('refresh')
  } catch (err) {
    formError.value = err.message || "No s'ha pogut desar la pregunta."
  } finally {
    saving.value = false
  }
}

// ---------- IMPORTACIÓ JSON ----------

const loadJsonExample = () => {
  const sampleCategory = categoryOptions.value[0]?.title || 'Ciència'
  const sample = [
    {
      categoria: sampleCategory,
      pregunta: 'Quants planetes té el sistema solar?',
      respuesta_correcta: 8,
      minimo: 1,
      maximo: 20,
      unitat: 'planetes',
    },
  ]
  jsonText.value = JSON.stringify(sample, null, 2)
  jsonErrors.value = []
}

const handleImportJson = async () => {
  jsonErrors.value = []
  if (!jsonText.value || !jsonText.value.trim()) {
    jsonErrors.value = ["Enganxa un JSON vàlid abans d'importar."]
    return
  }

  let parsed
  try {
    parsed = JSON.parse(jsonText.value)
  } catch (e) {
    jsonErrors.value = [`Format JSON no vàlid: ${e.message}`]
    return
  }

  importing.value = true
  try {
    const informe = await importQuestionsJson(parsed)
    const descartades = Array.isArray(informe?.descartades) ? informe.descartades : []

    if (descartades.length > 0 && (informe?.importades ?? 0) === 0) {
      jsonErrors.value = descartades.flatMap((d) =>
        (d.errors || []).map((msg) => `Pregunta #${d.index + 1}: ${msg}`)
      )
      return
    }

    const msg =
      descartades.length > 0
        ? `Importades ${informe.importades} ${informe.importades === 1 ? 'pregunta' : 'preguntes'} i descartades ${descartades.length}.`
        : informe.importades === 1
          ? "S'ha importat 1 pregunta correctament."
          : `S'han importat ${informe.importades} preguntes correctament.`

    notify.success(msg, {
      title: 'Importació JSON',
      id: 'questions-imported',
    })
    formDialog.value = false
    jsonText.value = ''
    emit('refresh')
  } catch (err) {
    jsonErrors.value =
      Array.isArray(err.details) && err.details.length > 0
        ? err.details
        : [err.message || 'Error en importar el JSON.']
  } finally {
    importing.value = false
  }
}

const handleExportCsv = async () => {
  exportingCsv.value = true
  try {
    await downloadQuestionsCsv()
    notify.success('CSV exportat correctament.', {
      title: 'Exportació CSV',
      id: 'questions-exported-csv',
    })
  } catch (err) {
    if (!err?.notified) {
      notify.error(err.message || "No s'ha pogut exportar el CSV.", {
        title: 'Exportació CSV',
        id: 'questions-export-error',
      })
    }
  } finally {
    exportingCsv.value = false
  }
}

// ---------- SUPRIMIR ----------

const openDeleteConfirm = (item) => {
  questionToDelete.value = item
  deleteDialog.value = true
}

const confirmDelete = async () => {
  if (!questionToDelete.value) return
  deleting.value = true
  try {
    await deleteQuestion(questionToDelete.value.id_pregunta)
    notify.success('Pregunta suprimida correctament.', {
      title: 'Preguntes',
      id: `question-deleted:${questionToDelete.value.id_pregunta}`,
    })
    deleteDialog.value = false
    questionToDelete.value = null
    emit('refresh')
  } catch (err) {
    if (!err?.notified) {
      notify.error(err.message || "No s'ha pogut suprimir la pregunta.", {
        title: 'Preguntes',
        id: 'question-delete-error',
      })
    }
    deleteDialog.value = false
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div class="admin-section">
    <div class="admin-section__toolbar">
      <v-text-field
        v-model="search"
        label="Cerca una pregunta"
        placeholder="Cerca per enunciat, resposta o unitat..."
        density="compact"
        variant="outlined"
        hide-details
        clearable
        class="admin-section__search"
      />

      <v-select
        v-model="filterCategory"
        :items="filterCategoryOptions"
        label="Filtra per categoria"
        density="compact"
        variant="outlined"
        hide-details
        clearable
        class="admin-section__filter"
      />

      <div class="d-flex ga-2 flex-wrap">
        <v-btn variant="flat" class="app-btn-primary" @click="openCreate('manual')">
          + Nova pregunta
        </v-btn>
        <v-btn variant="outlined" class="app-btn-secondary" @click="openCreate('json')">
          Importa JSON
        </v-btn>
        <v-btn
          color="success"
          variant="tonal"
          class="font-weight-bold"
          :loading="exportingCsv"
          @click="handleExportCsv"
        >
          Exporta CSV
        </v-btn>
      </div>
    </div>

    <v-data-table
      :headers="headers"
      :items="filteredQuestions"
      :loading="loading"
      item-value="id_pregunta"
      density="comfortable"
      no-data-text="No hi ha preguntes que coincideixin amb el filtre."
      items-per-page-text="Files per pàgina"
      class="admin-table"
    >
      <template #item.enunciat="{ item }">
        <div class="py-1 font-weight-medium">{{ item.enunciat }}</div>
      </template>

      <template #item.nom_categoria="{ item }">
        <v-chip size="small" color="primary" variant="tonal">
          {{ item.nom_categoria || `ID ${item.id_categoria}` }}
        </v-chip>
      </template>

      <template #item.rango="{ item }">
        <span class="text-caption text-medium-emphasis">
          {{ formatNumeroCa(item.minimo) }} a {{ formatNumeroCa(item.maximo) }}
        </span>
      </template>

      <template #item.resposta_correcta="{ item }">
        <span class="font-weight-medium text-success">
          {{ formatNumeroCa(item.resposta_correcta) }} {{ item.unitat || '' }}
        </span>
      </template>

      <template #item.actions="{ item }">
        <div class="d-flex justify-end ga-2">
          <v-btn size="small" variant="outlined" class="app-btn-secondary" @click="openEdit(item)">
            Edita
          </v-btn>
          <v-btn size="small" variant="tonal" color="error" class="app-btn-danger" @click="openDeleteConfirm(item)">
            Suprimeix
          </v-btn>
        </div>
      </template>
    </v-data-table>

    <!-- Diàleg Crea / Edita / Importa JSON -->
    <v-dialog v-model="formDialog" max-width="700" scrollable transition="dialog-bottom-transition">
      <v-card class="app-dialog-card">
        <v-card-title class="app-dialog-header px-5 py-4">
          <h3 class="app-dialog-title">
            {{ editingId ? 'Edita la pregunta' : 'Crea una pregunta' }}
          </h3>
        </v-card-title>

        <v-tabs
          v-if="!editingId"
          v-model="createMode"
          color="primary"
          bg-color="#0d1622"
          class="px-5 admin-tabs"
        >
          <v-tab value="manual">Creació manual</v-tab>
          <v-tab value="json">Creació mitjançant JSON</v-tab>
        </v-tabs>

        <v-divider />

        <v-card-text class="pt-5 px-5">
          <!-- MODE MANUAL -->
          <div v-if="editingId || createMode === 'manual'">
            <v-alert
              v-if="formError"
              type="error"
              variant="tonal"
              density="compact"
              class="mb-4"
            >
              {{ formError }}
            </v-alert>

            <v-form ref="formRef" @submit.prevent="saveManual">
              <v-textarea
                v-model="formData.enunciat"
                label="Enunciat de la pregunta *"
                placeholder="Escriu el text complet de la pregunta..."
                variant="outlined"
                density="comfortable"
                rows="2"
                :rules="enunciatRules"
                counter="1000"
                class="mb-3"
              />

              <v-select
                v-model="formData.id_categoria"
                :items="categoryOptions"
                label="Categoria associada *"
                variant="outlined"
                density="comfortable"
                :rules="categoryRules"
                class="mb-3"
              />

              <div class="grid-3 mb-3">
                <v-text-field
                  v-model="formData.resposta_correcta"
                  label="Resposta correcta *"
                  placeholder="Ex.: 1969"
                  variant="outlined"
                  density="comfortable"
                  :rules="[integerRule(true)]"
                />
                <v-text-field
                  v-model="formData.minimo"
                  label="Mínim"
                  placeholder="Ex.: 1900"
                  variant="outlined"
                  density="comfortable"
                  :rules="[integerRule(false)]"
                />
                <v-text-field
                  v-model="formData.maximo"
                  label="Màxim"
                  placeholder="Ex.: 2025"
                  variant="outlined"
                  density="comfortable"
                  :rules="[integerRule(false)]"
                />
              </div>

              <div class="grid-2 mb-3">
                <v-text-field
                  v-model="formData.unitat"
                  label="Unitat (opcional)"
                  placeholder="Ex.: km, anys, litres..."
                  variant="outlined"
                  density="comfortable"
                />
                <v-text-field
                  v-model="formData.imagen_keyword"
                  label="Paraula clau d'imatge Unsplash (opcional)"
                  placeholder="Ex.: mount everest himalaya"
                  variant="outlined"
                  density="comfortable"
                />
              </div>

              <div class="grid-2">
                <v-text-field
                  v-model="formData.imagen_url"
                  label="URL de la imatge (opcional)"
                  placeholder="https://..."
                  variant="outlined"
                  density="comfortable"
                />
                <v-text-field
                  v-model="formData.imagen_alt"
                  label="Text alternatiu de la imatge (opcional)"
                  placeholder="Descripció de la imatge"
                  variant="outlined"
                  density="comfortable"
                />
              </div>
            </v-form>
          </div>

          <!-- MODE JSON -->
          <div v-else>
            <v-alert type="info" variant="tonal" density="compact" class="mb-3">
              Enganxa una pregunta individual (objecte JSON), una matriu de preguntes o
              <code>{ "categories": [...], "preguntes": [...] }</code>.
              Camps obligatoris: <code>categoria</code> (nom o ID), <code>pregunta</code> (o <code>enunciat</code>) i <code>respuesta_correcta</code> (enter).
            </v-alert>

            <v-alert
              v-if="jsonErrors.length > 0"
              type="error"
              variant="tonal"
              density="compact"
              class="mb-3"
            >
              <div class="font-weight-bold mb-1">Errors en el JSON:</div>
              <ul class="pl-4 mb-0">
                <li v-for="(err, idx) in jsonErrors" :key="idx">{{ err }}</li>
              </ul>
            </v-alert>

            <div class="d-flex justify-end mb-2">
              <v-btn size="small" variant="text" color="primary" @click="loadJsonExample">
                Carrega un JSON d'exemple
              </v-btn>
            </div>

            <v-textarea
              v-model="jsonText"
              label="JSON de preguntes"
              placeholder='{
  "categoria": "Ciència",
  "pregunta": "Quants planetes té el sistema solar?",
  "respuesta_correcta": 8,
  "minimo": 1,
  "maximo": 20,
  "unitat": "planetes"
}'
              variant="outlined"
              rows="11"
              class="json-textarea"
            />
          </div>
        </v-card-text>

        <v-card-actions class="app-dialog-actions px-5 py-3 justify-end ga-2">
          <v-btn
            variant="outlined"
            class="app-btn-secondary"
            :disabled="saving || importing"
            @click="formDialog = false"
          >
            Cancel·la
          </v-btn>

          <v-btn
            v-if="editingId || createMode === 'manual'"
            variant="flat"
            class="app-btn-primary"
            :loading="saving"
            @click="saveManual"
          >
            {{ editingId ? 'Desa els canvis' : 'Desa' }}
          </v-btn>

          <v-btn
            v-else
            variant="flat"
            class="app-btn-primary"
            :loading="importing"
            @click="handleImportJson"
          >
            Importa JSON
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Diàleg Confirma supressió -->
    <v-dialog v-model="deleteDialog" max-width="480" transition="dialog-bottom-transition">
      <v-card class="app-dialog-card">
        <v-card-title class="app-dialog-header px-5 py-4">
          <h3 class="app-dialog-title">Confirma la supressió</h3>
        </v-card-title>
        <v-card-text class="pt-5 px-5">
          <p class="mb-2">Segur que vols suprimir aquesta pregunta?</p>
          <v-alert type="warning" variant="tonal" density="compact">
            {{ questionToDelete?.enunciat }}
          </v-alert>
        </v-card-text>
        <v-card-actions class="app-dialog-actions px-5 py-3 justify-end ga-2">
          <v-btn variant="outlined" class="app-btn-secondary" :disabled="deleting" @click="deleteDialog = false">
            Cancel·la
          </v-btn>
          <v-btn color="error" variant="flat" class="app-btn-danger" :loading="deleting" @click="confirmDelete">
            Suprimeix
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.admin-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.admin-section__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.admin-section__search {
  min-width: 220px;
  flex: 1 1 240px;
}

.admin-section__filter {
  min-width: 190px;
  flex: 0 1 220px;
}

.admin-tabs {
  border-bottom: 1px solid rgba(142, 101, 60, 0.22);
}

.grid-3 {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}

.grid-2 {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
}

.json-textarea :deep(textarea) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.875rem;
}

@media (max-width: 600px) {
  .grid-3,
  .grid-2 {
    grid-template-columns: 1fr;
  }
}
</style>
