<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'

const router = useRouter()
const game = useGameStore()

const name = ref('')
const code = ref('')
const mostrarUnirse = ref(false)

const crear = async () => {
  if (!name.value.trim()) return alert('Escriu un nom!')
  try {
    const roomCode = await game.crearSala()
    await game.unirseSala(roomCode, name.value)
    router.push('/lobby')
  } catch (e) { alert(e.message) }
}

const unirse = async () => {
  if (!name.value.trim() || !code.value.trim()) return alert('Omple el nom i el codi!')
  try {
    await game.unirseSala(code.value, name.value)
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
      <div v-if="!mostrarUnirse" class="fila-botons">
        <button class="boto-fosc" @click="crear">
          Crear Sala
        </button>
        <button class="boto-fosc" @click="mostrarUnirse = true">
          Unir-se a sala
        </button>
      </div>

      <!-- Formulari d'Unir-se amb codi -->
      <div v-else class="zona-codi">
        <label class="etiqueta">Codi de la Sala</label>
        <input
          v-model="code"
          type="text"
          placeholder="Ex: 12345"
          class="camp-text"
          maxlength="5"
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
    </div>
  </div>
</template>

