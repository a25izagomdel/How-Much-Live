<script setup>
defineProps({
  jugadores: { type: Array, required: true },
  miId: { type: String, default: '' },
})

const ordinal = ['1r', '2n', '3r']
</script>

<template>
  <div class="leaderboard">
    <div
      v-for="(j, i) in jugadores"
      :key="j.playerId"
      class="fila"
      :style="{ animationDelay: `${Math.min(i, 8) * 45}ms` }"
    >
      <v-card
        class="tarjeta"
        :class="{ 'tarjeta--yo': j.playerId === miId }"
        variant="flat"
        rounded="lg"
      >
        <v-avatar size="32" color="grey-lighten-3" class="mr-3">
          <v-img v-if="j.avatar" :src="j.avatar" />
          <span v-else aria-hidden="true">👤</span>
        </v-avatar>

        <div class="nombre">
          {{ j.nom }}
          <span v-if="j.playerId === miId" class="yo">TU</span>
        </div>

        <div v-if="j.puntsRonda" class="punts-ronda">+{{ j.puntsRonda }}p</div>
        <div class="punts">{{ j.punts }}p</div>
      </v-card>

      <span class="posicion" :class="`posicion--${i+1}`">{{ ordinal[i] ?? i + 1}}</span>
    </div>

    <p v-if="!jugadores.length" class="vacio">Encara no hi ha puntuacions</p>
  </div>
</template>

<style scoped>
.leaderboard {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  width: 100%;
  max-width: 460px;
}

.fila {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  animation: leaderboardIn 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
}

@keyframes leaderboardIn {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .fila {
    animation: none;
  }
}

.tarjeta {
  flex: 1;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: 12px 16px;
  border: 2px solid var(--color-border);
  outline: 1px dashed rgba(197, 160, 89, 0.55);
  outline-offset: -5px;
  background-color: var(--color-surface);
  color: var(--color-text-dark);
  box-shadow: var(--shadow-sm);
  transition: transform var(--transition-base), box-shadow var(--transition-base), border-color var(--transition-base);
}

.tarjeta:hover {
  transform: translateY(-2px);
  border-color: var(--color-primary);
  box-shadow: var(--shadow-md);
}

.tarjeta--yo {
  background-color: var(--color-surface-alt);
  border-color: var(--color-primary);
}

.nombre {
  flex: 1;
  font-weight: 700;
  color: var(--color-text-dark);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.punts {
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--color-secondary-dark);
  margin-right: var(--space-1);
}

.posicion {
  width: 32px;
  text-align: center;
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--color-primary);
}

.vacio {
  color: var(--color-primary);
  font-weight: 600;
  text-align: center;
  padding: var(--space-3);
}

.yo{
  margin-left: var(--space-2);
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  background-color: var(--color-primary);
  color: var(--color-bg);
  font-size: var(--text-xs);
  font-weight: 700;
}

.punts-ronda {
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--color-success-border);
  white-space: nowrap;
}

.posicion--1 { color: #c5a059; }
.posicion--2 { color: #8d99ae; }
.posicion--3 { color: #b4763f; }
</style>