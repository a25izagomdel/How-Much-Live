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
    transition="dialog-bottom-transition"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <v-card class="app-dialog-card admin-dialog-card">
      <v-card-title class="app-dialog-header d-flex align-center justify-space-between px-5 py-4 ga-3">
        <div>
          <h2 class="app-dialog-title">Panel de administración</h2>
          <p class="app-dialog-subtitle mb-0">
            Gestión de preguntas y categorías de HOW MUCH LIVE
          </p>
        </div>
        <v-btn
          variant="outlined"
          size="small"
          class="app-dialog-close-btn"
          @click="closeDialog"
        >
          Cerrar
        </v-btn>
      </v-card-title>

      <v-card-text class="pa-0 admin-dialog-body">
        <div class="admin-layout">
          <aside class="admin-menu">
            <div class="admin-menu__label">Secciones</div>
            <v-list density="comfortable" nav class="bg-transparent pa-3 pt-1">
              <v-list-item
                title="Gestionar preguntas"
                :subtitle="`${questions.length} registradas`"
                :active="activeSection === 'questions'"
                rounded="lg"
                class="admin-menu__item mb-2"
                :class="{ 'admin-menu__item--active': activeSection === 'questions' }"
                @click="activeSection = 'questions'"
              />
              <v-list-item
                title="Gestionar categorías"
                :subtitle="`${categories.length} registradas`"
                :active="activeSection === 'categories'"
                rounded="lg"
                class="admin-menu__item"
                :class="{ 'admin-menu__item--active': activeSection === 'categories' }"
                @click="activeSection = 'categories'"
              />
            </v-list>
          </aside>

          <section class="admin-content pa-5">
            <v-alert v-if="loadError" type="error" variant="tonal" class="mb-4">
              <div class="d-flex flex-column ga-2">
                <div class="d-flex align-center justify-space-between flex-wrap ga-2">
                  <span>{{ loadError }}</span>
                  <v-btn
                    size="small"
                    variant="outlined"
                    color="error"
                    :loading="loading"
                    @click="loadAll"
                  >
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
                  <v-btn
                    size="small"
                    variant="flat"
                    class="app-btn-primary"
                    :loading="loading"
                    @click="applyToken"
                  >
                    Aplicar token
                  </v-btn>
                </div>
              </div>
            </v-alert>

            <Transition name="admin-section-fade" mode="out-in">
              <AdminQuestionsCrud
                v-if="activeSection === 'questions'"
                key="questions"
                :questions="questions"
                :categories="categories"
                :loading="loading"
                @refresh="handleRefresh"
                @notify="showSnackbar"
              />

              <AdminCategoriesCrud
                v-else
                key="categories"
                :categories="categories"
                :loading="loading"
                @refresh="handleRefresh"
                @notify="showSnackbar"
              />
            </Transition>
          </section>
        </div>
      </v-card-text>

      <v-card-actions class="app-dialog-actions px-5 py-3 justify-end">
        <v-btn variant="outlined" class="app-btn-secondary" @click="closeDialog">
          Cerrar panel
        </v-btn>
      </v-card-actions>
    </v-card>

    <v-snackbar
      v-model="snackbar.show"
      :color="snackbar.color"
      timeout="4000"
      location="bottom right"
      rounded="pill"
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
.admin-dialog-body {
  min-height: 460px;
  background-color: var(--color-surface);
}

.admin-layout {
  display: grid;
  grid-template-columns: 248px 1fr;
  min-height: 460px;
}

.admin-menu {
  background-color: var(--color-surface-soft);
  border-right: 1.5px solid rgba(142, 101, 60, 0.25);
  padding-top: var(--space-3);
}

.admin-menu__label {
  padding: 0 var(--space-4) var(--space-2);
  color: var(--color-secondary-dark);
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.admin-menu__item {
  border: 1.5px solid transparent;
  color: var(--color-text-dark);
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast),
    transform var(--transition-fast),
    box-shadow var(--transition-fast);
}

.admin-menu__item:hover {
  background-color: var(--color-surface-alt);
  border-color: rgba(197, 160, 89, 0.45);
  transform: translateX(2px);
}

.admin-menu__item--active {
  background: linear-gradient(135deg, var(--color-surface-dark) 0%, var(--color-bg-elevated) 100%) !important;
  color: var(--color-text) !important;
  border-color: var(--color-primary) !important;
  box-shadow: var(--shadow-sm);
}

.admin-menu__item--active :deep(.v-list-item-title) {
  color: var(--color-primary);
  font-weight: 700;
}

.admin-menu__item--active :deep(.v-list-item-subtitle) {
  color: var(--color-text-muted);
  opacity: 0.95;
}

.admin-content {
  min-width: 0;
  overflow-x: auto;
  background-color: var(--color-surface);
}

.admin-section-fade-enter-active,
.admin-section-fade-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.admin-section-fade-enter-from {
  opacity: 0;
  transform: translateY(6px);
}

.admin-section-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@media (max-width: 820px) {
  .admin-layout {
    grid-template-columns: 1fr;
  }

  .admin-menu {
    border-right: none;
    border-bottom: 1.5px solid rgba(142, 101, 60, 0.25);
  }
}
</style>
