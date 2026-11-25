<script setup>
import { ref, computed } from 'vue'
import {
  createQuestion,
  updateQuestion,
  deleteQuestion,
  importQuestionsJson,
  downloadQuestionsCsv,
} from '../../services/adminApi'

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

const emit = defineEmits(['refresh', 'notify'])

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
  { title: 'Enunciado', key: 'enunciat', sortable: true },
  { title: 'Categoría', key: 'nom_categoria', sortable: true },
  { title: 'Rango', key: 'rango', align: 'center', sortable: false },
  { title: 'Respuesta correcta', key: 'resposta_correcta', sortable: false },
  { title: 'Acciones', key: 'actions', align: 'end', sortable: false },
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
  if (!s) return required ? 'Campo obligatorio' : true
  return /^-?\d+$/.test(s) || 'Debe ser un número entero válido'
}

const enunciatRules = [
  (v) => (v && v.trim().length > 0) || 'El enunciado es obligatorio',
  (v) => !v || v.trim().length <= 1000 || 'Máximo 1000 caracteres',
]

const categoryRules = [
  (v) => !!v || 'Debes seleccionar una categoría',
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
      formError.value = 'El valor mínimo no puede ser mayor que el máximo.'
      return
    }
    if (minBig !== null && respBig < minBig) {
      formError.value = 'La respuesta correcta debe ser mayor o igual que el mínimo.'
      return
    }
    if (maxBig !== null && respBig > maxBig) {
      formError.value = 'La respuesta correcta debe ser menor o igual que el máximo.'
      return
    }
  } catch {
    formError.value = 'Los campos numéricos deben ser enteros válidos.'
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
      emit('notify', { type: 'success', text: 'Pregunta actualizada correctamente.' })
    } else {
      await createQuestion(payload)
      emit('notify', { type: 'success', text: 'Pregunta creada correctamente.' })
    }

    formDialog.value = false
    emit('refresh')
  } catch (err) {
    formError.value = err.message || 'No se pudo guardar la pregunta.'
  } finally {
    saving.value = false
  }
}

// ---------- IMPORTACIÓN JSON ----------

const loadJsonExample = () => {
  const sampleCategory = categoryOptions.value[0]?.title || 'Ciència'
  const sample = [
    {
      categoria: sampleCategory,
      pregunta: '¿Cuántos planetas tiene el sistema solar?',
      respuesta_correcta: 8,
      minimo: 1,
      maximo: 20,
      unitat: 'planetas',
    },
  ]
  jsonText.value = JSON.stringify(sample, null, 2)
  jsonErrors.value = []
}

const handleImportJson = async () => {
  jsonErrors.value = []
  if (!jsonText.value || !jsonText.value.trim()) {
    jsonErrors.value = ['Pega un JSON válido antes de importar.']
    return
  }

  let parsed
  try {
    parsed = JSON.parse(jsonText.value)
  } catch (e) {
    jsonErrors.value = [`Formato JSON inválido: ${e.message}`]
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
        ? `Importadas ${informe.importades} pregunta(s) y descartadas ${descartades.length}.`
        : `Se ${informe.importades === 1 ? 'ha importado 1 pregunta' : `han importado ${informe.importades} preguntas`} correctamente.`

    emit('notify', { type: 'success', text: msg })
    formDialog.value = false
    jsonText.value = ''
    emit('refresh')
  } catch (err) {
    jsonErrors.value =
      Array.isArray(err.details) && err.details.length > 0
        ? err.details
        : [err.message || 'Error al importar el JSON.']
  } finally {
    importing.value = false
  }
}

const handleExportCsv = async () => {
  exportingCsv.value = true
  try {
    await downloadQuestionsCsv()
    emit('notify', { type: 'success', text: 'CSV exportado correctamente.' })
  } catch (err) {
    emit('notify', { type: 'error', text: err.message || 'No se pudo exportar el CSV.' })
  } finally {
    exportingCsv.value = false
  }
}

// ---------- ELIMINAR ----------

const openDeleteConfirm = (item) => {
  questionToDelete.value = item
  deleteDialog.value = true
}

const confirmDelete = async () => {
  if (!questionToDelete.value) return
  deleting.value = true
  try {
    await deleteQuestion(questionToDelete.value.id_pregunta)
    emit('notify', { type: 'success', text: 'Pregunta eliminada correctamente.' })
    deleteDialog.value = false
    questionToDelete.value = null
    emit('refresh')
  } catch (err) {
    emit('notify', { type: 'error', text: err.message || 'No se pudo eliminar la pregunta.' })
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
        label="Buscar pregunta"
        placeholder="Buscar por enunciado, respuesta o unidad..."
        density="compact"
        variant="outlined"
        hide-details
        clearable
        class="admin-section__search"
      />

      <v-select
        v-model="filterCategory"
        :items="filterCategoryOptions"
        label="Filtrar por categoría"
        density="compact"
        variant="outlined"
        hide-details
        clearable
        class="admin-section__filter"
      />

      <div class="d-flex ga-2 flex-wrap">
        <v-btn variant="flat" class="app-btn-primary" @click="openCreate('manual')">
          + Nueva pregunta
        </v-btn>
        <v-btn variant="outlined" class="app-btn-secondary" @click="openCreate('json')">
          Importar JSON
        </v-btn>
        <v-btn
          color="success"
          variant="tonal"
          class="font-weight-bold"
          :loading="exportingCsv"
          @click="handleExportCsv"
        >
          Exportar CSV
        </v-btn>
      </div>
    </div>

    <v-data-table
      :headers="headers"
      :items="filteredQuestions"
      :loading="loading"
      item-value="id_pregunta"
      density="comfortable"
      no-data-text="No hay preguntas que coincidan con el filtro."
      items-per-page-text="Filas por página"
      class="admin-table"
    >
      <template #item.enunciat="{ item }">
        <div class="py-1 font-weight-medium">{{ item.enunciat }}</div>
      </template>

      <template #item.nom_categoria="{ item }">
        <v-chip size="small" color="secondary" variant="tonal">
          {{ item.nom_categoria || `ID ${item.id_categoria}` }}
        </v-chip>
      </template>

      <template #item.rango="{ item }">
        <span class="text-caption text-medium-emphasis">
          {{ item.minimo ?? '—' }} a {{ item.maximo ?? '—' }}
        </span>
      </template>

      <template #item.resposta_correcta="{ item }">
        <span class="font-weight-medium text-success">
          {{ item.resposta_correcta }} {{ item.unitat || '' }}
        </span>
      </template>

      <template #item.actions="{ item }">
        <div class="d-flex justify-end ga-2">
          <v-btn size="small" variant="outlined" class="app-btn-secondary" @click="openEdit(item)">
            Editar
          </v-btn>
          <v-btn size="small" variant="tonal" color="error" class="app-btn-danger" @click="openDeleteConfirm(item)">
            Eliminar
          </v-btn>
        </div>
      </template>
    </v-data-table>

    <!-- Diálogo Crear / Editar / Importar JSON -->
    <v-dialog v-model="formDialog" max-width="700" scrollable transition="dialog-bottom-transition">
      <v-card class="app-dialog-card">
        <v-card-title class="app-dialog-header px-5 py-4">
          <h3 class="app-dialog-title">
            {{ editingId ? 'Editar pregunta' : 'Crear pregunta' }}
          </h3>
        </v-card-title>

        <v-tabs
          v-if="!editingId"
          v-model="createMode"
          color="secondary"
          bg-color="surface-variant"
          class="px-5 admin-tabs"
        >
          <v-tab value="manual">Creación manual</v-tab>
          <v-tab value="json">Creación mediante JSON</v-tab>
        </v-tabs>

        <v-divider />

        <v-card-text class="pt-5 px-5">
          <!-- MODO MANUAL -->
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
                label="Enunciado de la pregunta *"
                placeholder="Escribe el texto completo de la pregunta..."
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
                label="Categoría asociada *"
                variant="outlined"
                density="comfortable"
                :rules="categoryRules"
                class="mb-3"
              />

              <div class="grid-3 mb-3">
                <v-text-field
                  v-model="formData.resposta_correcta"
                  label="Respuesta correcta *"
                  placeholder="Ej: 1969"
                  variant="outlined"
                  density="comfortable"
                  :rules="[integerRule(true)]"
                />
                <v-text-field
                  v-model="formData.minimo"
                  label="Mínimo"
                  placeholder="Ej: 1900"
                  variant="outlined"
                  density="comfortable"
                  :rules="[integerRule(false)]"
                />
                <v-text-field
                  v-model="formData.maximo"
                  label="Máximo"
                  placeholder="Ej: 2025"
                  variant="outlined"
                  density="comfortable"
                  :rules="[integerRule(false)]"
                />
              </div>

              <div class="grid-2 mb-3">
                <v-text-field
                  v-model="formData.unitat"
                  label="Unidad (opcional)"
                  placeholder="Ej: km, años, litros..."
                  variant="outlined"
                  density="comfortable"
                />
                <v-text-field
                  v-model="formData.imagen_keyword"
                  label="Keyword imagen Unsplash (opcional)"
                  placeholder="Ej: mount everest himalaya"
                  variant="outlined"
                  density="comfortable"
                />
              </div>

              <div class="grid-2">
                <v-text-field
                  v-model="formData.imagen_url"
                  label="URL de imagen (opcional)"
                  placeholder="https://..."
                  variant="outlined"
                  density="comfortable"
                />
                <v-text-field
                  v-model="formData.imagen_alt"
                  label="Texto alternativo imagen (opcional)"
                  placeholder="Descripción de la imagen"
                  variant="outlined"
                  density="comfortable"
                />
              </div>
            </v-form>
          </div>

          <!-- MODO JSON -->
          <div v-else>
            <v-alert type="info" variant="tonal" density="compact" class="mb-3">
              Pega una pregunta individual (objeto JSON), un array de preguntas o
              <code>{ "categories": [...], "preguntes": [...] }</code>.
              Campos obligatorios: <code>categoria</code> (nombre o ID), <code>pregunta</code> (o <code>enunciat</code>) y <code>respuesta_correcta</code> (entero).
            </v-alert>

            <v-alert
              v-if="jsonErrors.length > 0"
              type="error"
              variant="tonal"
              density="compact"
              class="mb-3"
            >
              <div class="font-weight-bold mb-1">Errores en el JSON:</div>
              <ul class="pl-4 mb-0">
                <li v-for="(err, idx) in jsonErrors" :key="idx">{{ err }}</li>
              </ul>
            </v-alert>

            <div class="d-flex justify-end mb-2">
              <v-btn size="small" variant="text" color="primary" @click="loadJsonExample">
                Cargar JSON de ejemplo
              </v-btn>
            </div>

            <v-textarea
              v-model="jsonText"
              label="JSON de pregunta(s)"
              placeholder='{
  "categoria": "Ciència",
  "pregunta": "¿Cuántos planetas tiene el sistema solar?",
  "respuesta_correcta": 8,
  "minimo": 1,
  "maximo": 20,
  "unitat": "planetas"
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
            Cancelar
          </v-btn>

          <v-btn
            v-if="editingId || createMode === 'manual'"
            variant="flat"
            class="app-btn-primary"
            :loading="saving"
            @click="saveManual"
          >
            {{ editingId ? 'Guardar cambios' : 'Guardar pregunta' }}
          </v-btn>

          <v-btn
            v-else
            variant="flat"
            class="app-btn-primary"
            :loading="importing"
            @click="handleImportJson"
          >
            Importar JSON
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Diálogo Confirmar eliminación -->
    <v-dialog v-model="deleteDialog" max-width="480" transition="dialog-bottom-transition">
      <v-card class="app-dialog-card">
        <v-card-title class="app-dialog-header px-5 py-4">
          <h3 class="app-dialog-title">Confirmar eliminación</h3>
        </v-card-title>
        <v-card-text class="pt-5 px-5">
          <p class="mb-2">¿Estás seguro de que quieres eliminar esta pregunta?</p>
          <v-alert type="warning" variant="tonal" density="compact">
            {{ questionToDelete?.enunciat }}
          </v-alert>
        </v-card-text>
        <v-card-actions class="app-dialog-actions px-5 py-3 justify-end ga-2">
          <v-btn variant="outlined" class="app-btn-secondary" :disabled="deleting" @click="deleteDialog = false">
            Cancelar
          </v-btn>
          <v-btn color="error" variant="flat" class="app-btn-danger" :loading="deleting" @click="confirmDelete">
            Eliminar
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
