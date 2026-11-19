<script setup>
import { computed } from 'vue'
import { Bar } from 'vue-chartjs'
import {
  Chart as ChartJS, CategoryScale, LinearScale,
  BarElement, Tooltip, Legend
} from 'chart.js'
import { useGameStore } from '../stores/game'

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend)

const game = useGameStore()

const data = computed(() => {
  const lista = game.clasificacionFinal
  const colors = ['#c5a059', '#8d99ae', '#b4763f']
  return {
    labels: lista.map(j =>
      j.playerId === game.partida.playerId ? `${j.nom} (TÚ)` : j.nom
    ),
    datasets: [{
      label: 'Punts',
      data: lista.map(j => j.punts),
      backgroundColor: lista.map((j, i) => colors[i] ?? '#8e653c'),
      borderRadius: 8,
      borderSkipped: false
    }]
  }
})

const options = computed(() => ({
  indexAxis: 'y',
  responsive: true,
  maintainAspectRatio: false,
  animation: { duration: 700 },
  plugins: {
    legend: { display: false },
    tooltip: { callbacks: { label: (ctx) => ` ${ctx.parsed.x} punts` } }
  },
  scales: {
    x: {
      beginAtZero: true,
      grid: { color: 'rgba(142,101,60,.15)' },
      ticks: { color: '#5b4636' }
    },
    y: {
      grid: { display: false },
      ticks: { color: '#5b4636', font: { weight: 'bold' } }
    }
  }
}))
</script>

<template>
  <div class="chart-final">
    <Bar :data="data" :options="options" />
    <p v-if="!game.clasificacionFinal.length" class="vacio">Encara no hi ha puntuacions</p>
  </div>
</template>

<style scoped>
.chart-final {
  height: 260px;
  width: 100%;
  max-width: 520px;
}

.vacio {
  color: var(--color-primary);
  font-weight: 600;
  text-align: center;
  padding: var(--space-3);
}
</style>
