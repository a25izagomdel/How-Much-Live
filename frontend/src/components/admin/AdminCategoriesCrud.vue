<script setup>
import { ref, computed } from 'vue'
import {
  createCategory,
  updateCategory,
  deleteCategory,
} from '../../services/adminApi'
import { useNotification } from '../../composables/useNotification'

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

const emit = defineEmits(['refresh'])
const { notify } = useNotification()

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
  { title: 'Nom', key: 'nom_categoria', sortable: true },
  { title: 'Preguntes associades', key: 'num_preguntas', align: 'center', sortable: true },
  { title: 'Accions', key: 'actions', align: 'end', sortable: false },
]

const filteredCategories = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return props.categories
  return props.categories.filter((c) =>
    (c.nom_categoria || '').toLowerCase().includes(q)
  )
})

const nameRules = [
  (v) => (v && v.trim().length > 0) || 'El nom de la categoria és obligatori',
  (v) => !v || v.trim().length <= 100 || 'Màxim 100 caràcters',
  (v) => {
    if (!v) return true
    const normalized = v.trim().toLowerCase()
    const duplicate = props.categories.some(
      (c) =>
        c.nom_categoria.trim().toLowerCase() === normalized &&
        Number(c.id_categoria) !== Number(editingId.value)
    )
    return !duplicate || 'Ja existeix una categoria amb aquest nom'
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
      notify.success('Categoria actualitzada correctament.', {
        title: 'Categories',
        id: `category-updated:${editingId.value}`,
      })
    } else {
      await createCategory(payload)
      notify.success('Categoria creada correctament.', {
        title: 'Categories',
        id: 'category-created',
      })
    }

    formDialog.value = false
    emit('refresh')
  } catch (err) {
    formError.value = err.message || "No s'ha pogut desar la categoria."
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
    notify.success('Categoria suprimida correctament.', {
      title: 'Categories',
      id: `category-deleted:${categoryToDelete.value.id_categoria}`,
    })
    deleteDialog.value = false
    categoryToDelete.value = null
    emit('refresh')
  } catch (err) {
    if (!err?.notified) {
      notify.error(err.message || "No s'ha pogut suprimir la categoria.", {
        title: 'Categories',
        id: 'category-delete-error',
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
        label="Cerca una categoria"
        placeholder="Filtra per nom..."
        density="compact"
        variant="outlined"
        hide-details
        clearable
        class="admin-section__search"
      />
      <v-btn variant="flat" class="app-btn-primary" @click="openCreate">
        + Nova categoria
      </v-btn>
    </div>

    <v-data-table
      :headers="headers"
      :items="filteredCategories"
      :loading="loading"
      item-value="id_categoria"
      density="comfortable"
      no-data-text="No hi ha categories registrades."
      items-per-page-text="Files per pàgina"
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
          :color="associatedQuestionsCount(item) > 0 ? 'primary' : 'default'"
          variant="tonal"
        >
          {{ isGeneralCategory(item) ? `${item.num_preguntas} (totes)` : associatedQuestionsCount(item) }}
        </v-chip>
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

    <!-- Diàleg Crea / Edita categoria -->
    <v-dialog v-model="formDialog" max-width="480" transition="dialog-bottom-transition">
      <v-card class="app-dialog-card">
        <v-card-title class="app-dialog-header px-5 py-4">
          <h3 class="app-dialog-title">
            {{ editingId ? 'Edita la categoria' : 'Nova categoria' }}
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
              label="Nom de la categoria *"
              placeholder="Ex.: Ciència, Història, Esports..."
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
            Cancel·la
          </v-btn>
          <v-btn variant="flat" class="app-btn-primary" :loading="saving" @click="saveCategory">
            {{ editingId ? 'Desa els canvis' : 'Desa' }}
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
          <v-alert
            v-if="isGeneralCategory(categoryToDelete)"
            type="warning"
            variant="tonal"
            class="mb-3"
          >
            La categoria <strong>General</strong> és la categoria comodí del sistema i no es pot suprimir.
          </v-alert>

          <v-alert
            v-else-if="associatedQuestionsCount(categoryToDelete) > 0"
            type="warning"
            variant="tonal"
            class="mb-3"
          >
            La categoria <strong>{{ categoryToDelete?.nom_categoria }}</strong> té
            <strong>{{ associatedQuestionsCount(categoryToDelete) }}</strong>
            {{ associatedQuestionsCount(categoryToDelete) === 1 ? 'pregunta associada' : 'preguntes associades' }}.
            Reassigna o suprimeix aquestes preguntes abans d'esborrar-la.
          </v-alert>

          <p v-else class="mb-0">
            Segur que vols suprimir la categoria
            <strong>{{ categoryToDelete?.nom_categoria }}</strong>? Aquesta acció no es pot desfer.
          </p>
        </v-card-text>
        <v-card-actions class="app-dialog-actions px-5 py-3 justify-end ga-2">
          <v-btn variant="outlined" class="app-btn-secondary" :disabled="deleting" @click="deleteDialog = false">
            Cancel·la
          </v-btn>
          <v-btn
            v-if="!isGeneralCategory(categoryToDelete) && associatedQuestionsCount(categoryToDelete) === 0"
            color="error"
            variant="flat"
            class="app-btn-danger"
            :loading="deleting"
            @click="confirmDelete"
          >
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
  justify-content: space-between;
  gap: 12px;
}

.admin-section__search {
  min-width: 240px;
  flex: 1 1 260px;
}
</style>
