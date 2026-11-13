<script setup>
import { ref, computed, watch, onMounted } from 'vue'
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

// Les preguntes d'una partida no es repeteixen, així que no oferim més
// rondes de les que té la categoria seleccionada.
const rondesBase = [1, 2, 3, 5, 10, 15, 20]

const maxPreguntes = computed(() => {
  const categoria = categories.value.find(c => c.id_categoria === idCategoria.value)
  return categoria?.num_preguntes ?? 15
})

const rondesOptions = computed(() =>
  rondesBase.filter(n => n <= maxPreguntes.value)
)

watch([idCategoria, maxPreguntes], () => {
  if (!rondesOptions.value.includes(numRondas.value)) {
    numRondas.value = rondesOptions.value.at(-1) ?? 1
  }
})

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

    // Guardem la configuració per poder repetir la partida des de Results.
    game.configuracio.idCategoria = idCategoria.value
    game.configuracio.numQuestions = numRondas.value

    await game.unirseSala(
      data.codi_partida,
      name.value.trim(),
      data.id_participant,
      data.token
    )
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

    <div class="caixa-formulari">
      <label class="etiqueta">Username</label>
      <input
        v-model="name"
        type="text"
        placeholder="Introdueix el teu username"
        class="camp-text"
      />


      <!-- Botons d'Inici -->
      <div v-if="mostrarCrear">
        <label class="etiqueta">Categoria</label>
        <select v-model.number="idCategoria" class="camp-select">
          <option v-for="c in categories" :key="c.id_categoria" :value="c.id_categoria">{{ c.nom_categoria }}</option>
        </select>

        <label class="etiqueta">Nombre de rondes</label>
        <select v-model.number="numRondas" class="camp-select">
          <option v-for="n in rondesOptions" :key="n" :value="n">{{ n }}</option>
        </select>
          <button class="boto-fosc" @click="crear">
            Crear Sala
          </button>
          <button class="boto-enrere" @click="mostrarCrear = false">
            Enrere
          </button>
      </div>

      <!-- Formulari d'Unir-se amb codi -->
      <div v-if="mostrarUnirse" class="zona-codi">
        <label class="etiqueta">Codi de la Sala</label>
        <input
          v-model="code"
          type="text"
          placeholder="Ex: 1234"
          class="camp-text"
          maxlength="4"
        />
        <div class="fila-botons mt-2">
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

