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
      err.message || "No s'han pogut carregar les dades d'administració."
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
          <h2 class="app-dialog-title">Panell d'administració</h2>
          <p class="app-dialog-subtitle mb-0">
            Gestió de preguntes i categories de HOW MUCH LIVE
          </p>
        </div>
        <v-btn
          variant="outlined"
          size="small"
          class="app-dialog-close-btn"
          @click="closeDialog"
        >
          Tanca
        </v-btn>
      </v-card-title>

      <v-card-text class="pa-0 admin-dialog-body">
        <div class="admin-layout">
          <aside class="admin-menu">
            <div class="admin-menu__label">Seccions</div>
            <v-list density="comfortable" nav class="bg-transparent pa-3 pt-1">
              <v-list-item
                title="Preguntes"
                :subtitle="`${questions.length} ${questions.length === 1 ? 'registrada' : 'registrades'}`"
                :active="activeSection === 'questions'"
                rounded="lg"
                class="admin-menu__item mb-2"
                :class="{ 'admin-menu__item--active': activeSection === 'questions' }"
                @click="activeSection = 'questions'"
              />
              <v-list-item
                title="Categories"
                :subtitle="`${categories.length} ${categories.length === 1 ? 'registrada' : 'registrades'}`"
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
                    Torna-ho a provar
                  </v-btn>
                </div>

                <div v-if="needsToken" class="d-flex align-center ga-2 mt-2 flex-wrap">
                  <v-text-field
                    v-model="tokenInput"
                    label="Token d'administrador (x-admin-token)"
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
                    Aplica el token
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
          D'acord
        </v-btn>
      </template>
    </v-snackbar>
  </v-dialog>
</template>

<style scoped>
.admin-dialog-body {
  min-height: 460px;
  background-color: transparent;
}

.admin-layout {
  display: grid;
  grid-template-columns: 248px 1fr;
  min-height: 460px;
}

.admin-menu {
  background-color: rgba(9, 14, 26, 0.65);
  border-right: 1px solid rgba(197, 160, 89, 0.24);
  padding-top: var(--space-3);
}

.admin-menu__label {
  padding: 0 var(--space-4) var(--space-2);
  color: var(--color-primary);
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.admin-menu__item {
  border: 1.5px solid transparent;
  color: var(--color-text);
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast),
    transform var(--transition-fast),
    box-shadow var(--transition-fast);
}

.admin-menu__item:hover {
  background-color: rgba(197, 160, 89, 0.12);
  border-color: rgba(197, 160, 89, 0.4);
  transform: translateX(2px);
}

.admin-menu__item--active {
  background: linear-gradient(135deg, rgba(36, 56, 44, 0.9) 0%, rgba(24, 40, 58, 0.95) 100%) !important;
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
  background-color: transparent;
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
    border-bottom: 1px solid rgba(197, 160, 89, 0.24);
  }
}
</style>
