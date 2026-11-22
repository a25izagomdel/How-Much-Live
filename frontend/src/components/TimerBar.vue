<script setup>
import { computed, onUnmounted, ref, watch } from 'vue'

// Barra informativa del temps que queda. El deadline, la durada i l'hora
// d'emissió venen del servidor; el client només mesura el temps transcorregut
// amb un rellotge monòton i no prenc cap decisió de joc.
const props = defineProps({
  temporitzador: { type: Object, default: null },
  etiqueta: { type: String, required: true }
})

const araLocal = ref(0)
let interval = null

const comencar = () => {
  araLocal.value = performance.now()
  if (interval) return
  interval = setInterval(() => {
    araLocal.value = performance.now()
  }, 250)
}

const aturar = () => {
  if (interval) clearInterval(interval)
  interval = null
}

watch(
  () => props.temporitzador,
  (temporitzador) => {
    if (temporitzador) comencar()
    else aturar()
  },
  { immediate: true }
)

onUnmounted(aturar)

const restant = computed(() => {
  const t = props.temporitzador
  if (!t || !araLocal.value) return 0

  const transcorregut = Math.max(0, araLocal.value - t.rebutLocal)
  const ms = (t.deadline - t.araServidor) - transcorregut
  return Math.min(t.durada, Math.max(0, ms))
})

const percentatge = computed(() => {
  const t = props.temporitzador
  if (!t || t.durada <= 0) return 0
  return Math.round((1 - restant.value / t.durada) * 100)
})

const segons = computed(() => Math.ceil(restant.value / 1000))

const estat = computed(() => {
  if (restant.value <= 5000) return 'perill'
  if (restant.value <= 10000) return 'avís'
  return 'normal'
})
</script>

<template>
  <div
    v-if="temporitzador"
    class="temporitzador"
    :class="`temporitzador--${estat}`"
  >
    <div class="temporitzador__cap">
      <span class="temporitzador__etiqueta">{{ etiqueta }}</span>
      <span class="temporitzador__segments" aria-hidden="true">{{ segons }} s</span>
    </div>
    <div
      class="temporitzador__via"
      role="progressbar"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="percentatge"
      :aria-valuetext="`${segons} segons restants`"
      :aria-label="etiqueta"
    >
      <div
        class="temporitzador__farciment"
        :style="{ width: `${percentatge}%` }"
      ></div>
    </div>
  </div>
</template>

<style scoped>
.temporitzador {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.temporitzador__cap {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  color: var(--color-secondary-dark);
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: 0.8px;
  text-transform: uppercase;
}

.temporitzador__segments {
  font-variant-numeric: tabular-nums;
}

.temporitzador__via {
  width: 100%;
  height: 6px;
  overflow: hidden;
  border: 1px solid rgba(142, 101, 60, 0.28);
  border-radius: var(--radius-pill);
  background-color: var(--color-surface-soft);
}

.temporitzador__farciment {
  height: 100%;
  border-radius: inherit;
  background-color: var(--color-primary);
  transition: width 0.25s linear, background-color var(--transition-fast);
}

.temporitzador--avís .temporitzador__farciment {
  background-color: var(--color-warning);
}

.temporitzador--perill .temporitzador__farciment {
  background-color: var(--color-error);
}

@media (prefers-reduced-motion: reduce) {
  .temporitzador__farciment {
    transition: none;
  }
}
</style>
