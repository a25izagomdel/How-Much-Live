<script setup>
import { ref, computed } from 'vue'
import {
  createCategory,
  updateCategory,
  deleteCategory,
} from '../../services/adminApi'

const props = defineProps({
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

const CATEGORIA_GENERAL_ID = 8

const search = ref('')
const formDialog = ref(false)
const deleteDialog = ref(false)
const saving = ref(false)
const deleting = ref(false)

const formRef = ref(null)
const formError = ref('')
const editingId = ref(null)
const formData = ref({
  nom_categoria: '',
})

const categoryToDelete = ref(null)

const headers = [
  { title: 'ID', key: 'id_categoria', width: 80, sortable: true },
  { title: 'Nombre', key: 'nom_categoria', sortable: true },
  { title: 'Preguntas asociadas', key: 'num_preguntas', align: 'center', sortable: true },
  { title: 'Acciones', key: 'actions', align: 'end', sortable: false },
]

const filteredCategories = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return props.categories
  return props.categories.filter((c) =>
    (c.nom_categoria || '').toLowerCase().includes(q)
  )
})

const nameRules = [
  (v) => (v && v.trim().length > 0) || 'El nombre de la categoría es obligatorio',
  (v) => !v || v.trim().length <= 100 || 'Máximo 100 caracteres',
  (v) => {
    if (!v) return true
    const normalized = v.trim().toLowerCase()
    const duplicate = props.categories.some(
      (c) =>
        c.nom_categoria.trim().toLowerCase() === normalized &&
        Number(c.id_categoria) !== Number(editingId.value)
    )
    return !duplicate || 'Ya existe una categoría con ese nombre'
  },
]

const isGeneralCategory = (cat) => Number(cat?.id_categoria) === CATEGORIA_GENERAL_ID
const associatedQuestionsCount = (cat) => Number(cat?.num_preguntas ?? 0)

const openCreate = () => {
  editingId.value = null
  formData.value = { nom_categoria: '' }
  formError.value = ''
  formDialog.value = true
}

const openEdit = (cat) => {
  editingId.value = cat.id_categoria
  formData.value = { nom_categoria: cat.nom_categoria || '' }
  formError.value = ''
  formDialog.value = true
}

const saveCategory = async () => {
  formError.value = ''
  const validation = await formRef.value?.validate()
  if (validation && !validation.valid) return

  saving.value = true
  try {
    const payload = { nom_categoria: formData.value.nom_categoria.trim() }

    if (editingId.value) {
      await updateCategory(editingId.value, payload)
      emit('notify', { type: 'success', text: 'Categoría actualizada correctamente.' })
    } else {
      await createCategory(payload)
      emit('notify', { type: 'success', text: 'Categoría creada correctamente.' })
    }

    formDialog.value = false
    emit('refresh')
  } catch (err) {
    formError.value = err.message || 'No se pudo guardar la categoría.'
  } finally {
    saving.value = false
  }
}

const openDeleteConfirm = (cat) => {
  categoryToDelete.value = cat
  deleteDialog.value = true
}

const confirmDelete = async () => {
  if (!categoryToDelete.value) return
  deleting.value = true
  try {
    await deleteCategory(categoryToDelete.value.id_categoria)
    emit('notify', { type: 'success', text: 'Categoría eliminada correctamente.' })
    deleteDialog.value = false
    categoryToDelete.value = null
    emit('refresh')
  } catch (err) {
    emit('notify', { type: 'error', text: err.message || 'No se pudo eliminar la categoría.' })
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
        label="Buscar categoría"
        placeholder="Filtrar por nombre..."
        density="compact"
        variant="outlined"
        hide-details
        clearable
        class="admin-section__search"
      />
      <v-btn variant="flat" class="app-btn-primary" @click="openCreate">
        + Nueva categoría
      </v-btn>
    </div>

    <v-data-table
      :headers="headers"
      :items="filteredCategories"
      :loading="loading"
      item-value="id_categoria"
      density="comfortable"
      no-data-text="No hay categorías registradas."
      items-per-page-text="Filas por página"
      class="admin-table"
    >
      <template #item.nom_categoria="{ item }">
        <div class="d-flex align-center ga-2">
          <span class="font-weight-medium">{{ item.nom_categoria }}</span>
          <v-chip
            v-if="isGeneralCategory(item)"
            size="x-small"
            color="warning"
            variant="tonal"
          >
            Sistema
          </v-chip>
        </div>
      </template>

      <template #item.num_preguntas="{ item }">
        <v-chip
          size="small"
          :color="associatedQuestionsCount(item) > 0 ? 'secondary' : 'default'"
          variant="tonal"
        >
          {{ isGeneralCategory(item) ? `${item.num_preguntas} (todas)` : associatedQuestionsCount(item) }}
        </v-chip>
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

    <!-- Diálogo Crear / Editar categoría -->
    <v-dialog v-model="formDialog" max-width="480" transition="dialog-bottom-transition">
      <v-card class="app-dialog-card">
        <v-card-title class="app-dialog-header px-5 py-4">
          <h3 class="app-dialog-title">
            {{ editingId ? 'Editar categoría' : 'Nueva categoría' }}
          </h3>
        </v-card-title>
        <v-card-text class="pt-5 px-5">
          <v-alert
            v-if="formError"
            type="error"
            variant="tonal"
            density="compact"
            class="mb-4"
          >
            {{ formError }}
          </v-alert>

          <v-form ref="formRef" @submit.prevent="saveCategory">
            <v-text-field
              v-model="formData.nom_categoria"
              label="Nombre de la categoría *"
              placeholder="Ej: Ciencia, Historia, Deportes..."
              variant="outlined"
              density="comfortable"
              :rules="nameRules"
              counter="100"
              autofocus
            />
          </v-form>
        </v-card-text>
        <v-card-actions class="app-dialog-actions px-5 py-3 justify-end ga-2">
          <v-btn variant="outlined" class="app-btn-secondary" :disabled="saving" @click="formDialog = false">
            Cancelar
          </v-btn>
          <v-btn variant="flat" class="app-btn-primary" :loading="saving" @click="saveCategory">
            {{ editingId ? 'Guardar cambios' : 'Crear categoría' }}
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
          <v-alert
            v-if="isGeneralCategory(categoryToDelete)"
            type="warning"
            variant="tonal"
            class="mb-3"
          >
            La categoría <strong>General</strong> es la categoría comodín del sistema y no puede eliminarse.
          </v-alert>

          <v-alert
            v-else-if="associatedQuestionsCount(categoryToDelete) > 0"
            type="warning"
            variant="tonal"
            class="mb-3"
          >
            La categoría <strong>{{ categoryToDelete?.nom_categoria }}</strong> tiene
            <strong>{{ associatedQuestionsCount(categoryToDelete) }}</strong>
            {{ associatedQuestionsCount(categoryToDelete) === 1 ? 'pregunta asociada' : 'preguntas asociadas' }}.
            Reasigna o elimina esas preguntas antes de borrarla.
          </v-alert>

          <p v-else class="mb-0">
            ¿Estás seguro de que quieres eliminar la categoría
            <strong>{{ categoryToDelete?.nom_categoria }}</strong>? Esta acción no se puede deshacer.
          </p>
        </v-card-text>
        <v-card-actions class="app-dialog-actions px-5 py-3 justify-end ga-2">
          <v-btn variant="outlined" class="app-btn-secondary" :disabled="deleting" @click="deleteDialog = false">
            Cancelar
          </v-btn>
          <v-btn
            v-if="!isGeneralCategory(categoryToDelete) && associatedQuestionsCount(categoryToDelete) === 0"
            color="error"
            variant="flat"
            class="app-btn-danger"
            :loading="deleting"
            @click="confirmDelete"
          >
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
  justify-content: space-between;
  gap: 12px;
}

.admin-section__search {
  min-width: 240px;
  flex: 1 1 260px;
}
</style>
