<script setup>

import { ref } from 'vue'
import { useRouter } from 'vue-router' 
import { useGameStore } from '../stores/game'

const router = useRouter()
const game = useGameStore()

defineProps({
  jugadores: { type: Array, required: true },
  miId: { type: String, default: '' },
})

const ordinal = (n) => {
  const sufijos = { 1: 'r', 2: 'n', 3: 'r' }
  return `${n}${sufijos[n] ?? 'è'}`
}
</script>

<template>
  <div class="leaderboard">
    <div v-for="(j, i) in jugadores" :key="j.id" class="fila">
      <v-card
        class="tarjeta"
        :class="{ 'tarjeta--yo': j.id === miId }"
        variant="flat"
        rounded="lg"
      >
        <v-avatar size="32" color="grey-lighten-3" class="mr-3">
          <v-img v-if="j.avatar" :src="j.avatar" />
          <v-icon v-else icon="mdi-account" />
        </v-avatar>

        <div class="nombre">{{ j.name }}</div>
        <div class="puntos">{{ j.puntos }}p</div>
      </v-card>

      <span class="posicion">{{ ordinal(i + 1) }}</span>
    </div>

    <p v-if="!jugadores.length" class="vacio">Encara no hi ha puntuacions</p>
  </div>
</template>

<style scoped>
.leaderboard {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 100%;
  max-width: 420px;
}
.fila {
  display: flex;
  align-items: center;
  gap: 16px;
}
.tarjeta {
  flex: 1;
  display: flex;
  align-items: center;
  padding: 10px 14px;
  border: 2px solid #2c3e50;
  background: white;
}
.tarjeta--yo { background: #e8f0f7; }
.nombre {
  flex: 1;
  font-weight: 700;
  color: #2c3e50;
}
.puntos {
  font-size: 13px;
  font-weight: 600;
  margin-right: 12px;
}
.posicion {
  width: 28px;
  font-size: 13px;
  color: white;
}
.vacio { color: white; text-align: center; }
</style>