<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { API_BASE } from '../config'

const router = useRouter()
const game = useGameStore()

const name = ref('')
const code = ref('')
const mostrarUnirse = ref(false)
const mostrarCrear = ref(false)

const categories = ref([])
const idCategoria = ref(8) // General
const numRondas = ref(5)
const rondesOptions = [5, 10, 15, 20]

onMounted(async () => {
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
})

const crear = async () => {
  if (!name.value.trim()) return alert('Escriu un nom!')
  try {
    const data = await game.crearSala({
      nom: name.value.trim(),
      id_categoria: idCategoria.value,
      num_rondas: numRondas.value,
      num_participants: 5
    })
    await game.unirseSala(data.codi_partida, name.value.trim(), data.id_participant)
    router.push('/lobby')
  } catch (e) { alert(e.message) }
}

const unirse = async () => {
  if (!name.value.trim() || !code.value.trim()) return alert('Omple el nom i el codi!')
  try {
    await game.unirseSala(code.value.trim(), name.value.trim())
    router.push('/lobby')
  } catch (e) { alert(e.message) }
}
</script>

<template>
  <div class="pantalla-inici">
    <h1 class="titol">HOW MUCH LIVE</h1>

    <div class="caixa-formulari card card--dark form home-card">
      <div class="form__field">
        <label class="etiqueta">Username</label>
        <input
          v-model="name"
          type="text"
          placeholder="Introdueix el teu username"
          class="camp-text"
        />
      </div>

      <!-- Botons d'Inici -->
      <div v-if="mostrarCrear" class="form__section">
        <div class="form__field">
          <label class="etiqueta">Categoria</label>
          <select v-model.number="idCategoria" class="camp-select">
            <option v-for="c in categories" :key="c.id_categoria" :value="c.id_categoria">{{ c.nom_categoria }}</option>
          </select>
        </div>

        <div class="form__field">
          <label class="etiqueta">Nombre de rondes</label>
          <select v-model.number="numRondas" class="camp-select">
            <option v-for="n in rondesOptions" :key="n" :value="n">{{ n }}</option>
          </select>
        </div>

        <div class="fila-botons">
          <button class="boto-fosc" @click="crear">
            Crear Sala
          </button>
          <button class="boto-enrere" @click="mostrarCrear = false">
            Enrere
          </button>
        </div>
      </div>

      <!-- Formulari d'Unir-se amb codi -->
      <div v-if="mostrarUnirse" class="zona-codi form__section">
        <div class="form__field">
          <label class="etiqueta">Codi de la Sala</label>
          <input
            v-model="code"
            type="text"
            placeholder="Ex: 12345"
            class="camp-text"
            maxlength="5"
          />
        </div>
        <div class="fila-botons">
          <button class="boto-fosc" @click="unirse">
            Entrar
          </button>
          <button class="boto-enrere" @click="mostrarUnirse = false">
            Enrere
          </button>
        </div>
      </div>

      <div v-if="!mostrarCrear && !mostrarUnirse" class="fila-botons">
        <button class="boto-fosc" @click="mostrarCrear = true">
          Crear Sala
        </button>
        <button class="boto-fosc" @click="mostrarUnirse = true">
          Unir-se a Sala
        </button>
      </div>
    </div>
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

@media (max-width: 480px) {
  .home-card {
    padding: var(--space-4);
  }
}
</style>

