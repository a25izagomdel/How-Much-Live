<script setup>
import { ref, watch } from 'vue'
import AdminQuestionsCrud from './AdminQuestionsCrud.vue'
import AdminCategoriesCrud from './AdminCategoriesCrud.vue'
import {
  fetchCategories,
  fetchQuestionsAdmin,
  getAdminToken,
  setAdminToken,
} from '../../services/adminApi'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['update:modelValue', 'updated'])

const activeSection = ref('questions') // 'questions' | 'categories'
const categories = ref([])
const questions = ref([])
const loading = ref(false)
const loadError = ref('')
const needsToken = ref(false)
const tokenInput = ref(getAdminToken())

const snackbar = ref({
  show: false,
  text: '',
  color: 'success',
})

const showSnackbar = ({ type = 'success', text = '' }) => {
  snackbar.value = {
    show: true,
    text,
    color: type === 'error' ? 'error' : 'success',
  }
}

const loadAll = async () => {
  loading.value = true
  loadError.value = ''
  needsToken.value = false
  try {
    const [cats, quests] = await Promise.all([
      fetchCategories(),
      fetchQuestionsAdmin(),
    ])
    categories.value = cats
    questions.value = quests
  } catch (err) {
    if (err.status === 403) {
      needsToken.value = true
    }
    loadError.value =
      err.message || 'No se pudieron cargar los datos de administración.'
  } finally {
    loading.value = false
  }
}

const applyToken = () => {
  setAdminToken(tokenInput.value)
  loadAll()
}

const handleRefresh = async () => {
  await loadAll()
  emit('updated')
}

const closeDialog = () => {
  emit('update:modelValue', false)
}

watch(
  () => props.modelValue,
  (isOpen) => {
    if (isOpen) {
      tokenInput.value = getAdminToken()
      loadAll()
    }
  }
)
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    max-width="1100"
    scrollable
    @update:model-value="emit('update:modelValue', $event)"
  >
    <v-card class="admin-dialog-card">
      <v-card-title class="admin-dialog-header d-flex align-center justify-space-between px-5 py-4">
        <div>
          <h2 class="admin-dialog-title">Panel de administración</h2>
          <p class="admin-dialog-subtitle mb-0">
            Gestión de preguntas y categorías de HOW MUCH LIVE
          </p>
        </div>
        <v-btn variant="outlined" color="white" size="small" @click="closeDialog">
          Cerrar
        </v-btn>
      </v-card-title>

      <v-divider />

      <v-card-text class="pa-0 admin-dialog-body">
        <div class="admin-layout">
          <aside class="admin-menu">
            <v-list density="comfortable" nav class="bg-transparent pa-3">
              <v-list-item
                title="Gestionar preguntas"
                :subtitle="`${questions.length} registradas`"
                :active="activeSection === 'questions'"
                color="primary"
                rounded="lg"
                class="mb-2"
                @click="activeSection = 'questions'"
              />
              <v-list-item
                title="Gestionar categorías"
                :subtitle="`${categories.length} registradas`"
                :active="activeSection === 'categories'"
                color="primary"
                rounded="lg"
                @click="activeSection = 'categories'"
              />
            </v-list>
          </aside>

          <section class="admin-content pa-5">
            <v-alert v-if="loadError" type="error" variant="tonal" class="mb-4">
              <div class="d-flex flex-column ga-2">
                <div class="d-flex align-center justify-space-between flex-wrap ga-2">
                  <span>{{ loadError }}</span>
                  <v-btn size="small" variant="outlined" color="error" @click="loadAll">
                    Reintentar
                  </v-btn>
                </div>

                <div v-if="needsToken" class="d-flex align-center ga-2 mt-2 flex-wrap">
                  <v-text-field
                    v-model="tokenInput"
                    label="Token de administrador (x-admin-token)"
                    type="password"
                    density="compact"
                    variant="outlined"
                    hide-details
                    class="flex-grow-1"
                  />
                  <v-btn size="small" color="primary" variant="flat" @click="applyToken">
                    Aplicar token
                  </v-btn>
                </div>
              </div>
            </v-alert>

            <AdminQuestionsCrud
              v-if="activeSection === 'questions'"
              :questions="questions"
              :categories="categories"
              :loading="loading"
              @refresh="handleRefresh"
              @notify="showSnackbar"
            />

            <AdminCategoriesCrud
              v-else
              :categories="categories"
              :loading="loading"
              @refresh="handleRefresh"
              @notify="showSnackbar"
            />
          </section>
        </div>
      </v-card-text>

      <v-divider />

      <v-card-actions class="px-5 py-3 justify-end">
        <v-btn variant="tonal" color="primary" @click="closeDialog">
          Cerrar panel
        </v-btn>
      </v-card-actions>
    </v-card>

    <v-snackbar
      v-model="snackbar.show"
      :color="snackbar.color"
      timeout="4000"
      location="bottom right"
    >
      {{ snackbar.text }}
      <template #actions>
        <v-btn variant="text" color="white" size="small" @click="snackbar.show = false">
          OK
        </v-btn>
      </template>
    </v-snackbar>
  </v-dialog>
</template>

<style scoped>
.admin-dialog-card {
  background-color: #fdfbf7;
  color: #111e2b;
  border: 2px solid #c5a059;
  border-radius: 14px;
  overflow: hidden;
}

.admin-dialog-header {
  background-color: #111e2b;
  color: #f7f3eb;
}

.admin-dialog-title {
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 1.35rem;
  letter-spacing: 0.05em;
  color: #c5a059;
  margin: 0;
}

.admin-dialog-subtitle {
  font-size: 0.85rem;
  color: #c8c0b4;
}

.admin-dialog-body {
  min-height: 460px;
}

.admin-layout {
  display: grid;
  grid-template-columns: 240px 1fr;
  min-height: 460px;
}

.admin-menu {
  background-color: #f5f0e5;
  border-right: 1px solid rgba(142, 101, 60, 0.25);
}

.admin-content {
  min-width: 0;
  overflow-x: auto;
}

@media (max-width: 820px) {
  .admin-layout {
    grid-template-columns: 1fr;
  }

  .admin-menu {
    border-right: none;
    border-bottom: 1px solid rgba(142, 101, 60, 0.25);
  }
}
</style>
