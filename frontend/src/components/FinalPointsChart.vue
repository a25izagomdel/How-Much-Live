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
  const colors = ['#f1af0e', '#7d8794', '#a4652f']
  const colorsHover = ['#f5c756', '#aeb8c4', '#cf8f56']
  return {
    labels: lista.map(j =>
      j.playerId === game.partida.playerId ? `${j.nom} (TU)` : j.nom
    ),
    datasets: [{
      label: 'Punts',
      data: lista.map(j => j.punts),
      backgroundColor: lista.map((j, i) => colors[i] ?? '#8e653c'),
      hoverBackgroundColor: lista.map((j, i) => colorsHover[i] ?? '#b98a5f'),
      borderColor: lista.map(j =>
        j.playerId === game.partida.playerId ? '#111e2b' : 'transparent'
      ),
      hoverBorderColor: '#111e2b',
      borderWidth: 2,
      hoverBorderWidth: 3,
      maxBarThickness: 22,
      borderRadius: 6,
      borderSkipped: false
    }]
  }
})

// Els valors es dibuixen al final de cada barra perquè es llegeixin sense
// haver de passar el ratolí. Evita afegir chartjs-plugin-datalabels.
const valorsFinals = {
  id: 'valorsFinals',
  afterDatasetsDraw(chart) {
    const { ctx } = chart
    ctx.save()
    ctx.font = "700 12px 'Segoe UI', system-ui, sans-serif"
    ctx.fillStyle = '#111e2b'
    ctx.textBaseline = 'middle'
    chart.getDatasetMeta(0).data.forEach((bar, i) => {
      ctx.fillText(`${chart.data.datasets[0].data[i]} p`, bar.x + 8, bar.y)
    })
    ctx.restore()
  }
}

const alcadaCanvas = computed(() =>
  `${Math.max(220, game.clasificacionFinal.length * 44)}px`
)

const options = computed(() => ({
  indexAxis: 'y',
  responsive: true,
  maintainAspectRatio: false,
  animation: { duration: 700 },
  interaction: { mode: 'nearest', intersect: false },
  animations: { active: { duration: 150 } },
  onHover: (event, elements) => {
    const canvas = event?.native?.target
    if (canvas?.style) canvas.style.cursor = elements.length ? 'pointer' : 'default'
  },
  layout: { padding: { right: 38, top: 4, bottom: 4 } },
  plugins: {
    legend: { display: false },
    tooltip: {
      backgroundColor: '#111e2b',
      titleColor: '#f7f3eb',
      bodyColor: '#f7f3eb',
      borderColor: 'rgba(197,160,89,.5)',
      borderWidth: 1,
      padding: 10,
      displayColors: false,
      callbacks: {
        title: (items) => {
          const medallas = ['🥇', '🥈', '🥉']
          return `${medallas[items[0].dataIndex] ?? ''} ${items[0].label}`.trim()
        },
        label: (ctx) => ` ${ctx.parsed.x} punts · posició ${ctx.dataIndex + 1}`
      }
    }
  },
  scales: {
    x: {
      beginAtZero: true,
      grid: { color: 'rgba(17,30,43,.08)', drawTicks: false },
      border: { display: false },
      ticks: {
        color: '#5c4b3b',
        font: { family: "'Segoe UI', system-ui, sans-serif", size: 11 },
        precision: 0,
        padding: 6
      }
    },
    y: {
      grid: { display: false },
      border: { display: false },
      ticks: {
        color: '#5b4636',
        font: { family: "'Segoe UI', system-ui, sans-serif", size: 13, weight: '600' },
        padding: 10,
        autoSkip: false,
        callback: (value, i) => {
          const nom = data.value.labels[i] ?? ''
          return nom.length > 16 ? `${nom.slice(0, 15)}…` : nom
        }
      }
    }
  }
}))
</script>

<template>
  <div class="chart-card">
    <div class="chart-card__cap">
      <span class="chart-card__title">Punts acumulats</span>
      <span class="chart-card__sub">Final de la partida</span>
    </div>
    <div class="chart-card__canvas" :style="{ height: alcadaCanvas }">
      <Bar :data="data" :options="options" :plugins="[valorsFinals]" />
    </div>
    <p v-if="!game.clasificacionFinal.length" class="vacio">Encara no hi ha puntuacions</p>
  </div>
</template>

<style scoped>
.chart-card {
  width: 100%;
  max-width: 520px;
  border-radius: var(--radius-md);
  border: 2px solid var(--color-border);
  outline: 1px dashed rgba(197, 160, 89, 0.55);
  outline-offset: -5px;
  background-color: #ffffff;
  padding: var(--space-4);
  box-shadow: 0 0 24px rgba(197, 160, 89, 0.18), var(--shadow-md);
}

.chart-card__cap {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}

.chart-card__title {
  font-family: var(--font-serif);
  font-size: var(--text-lg);
  font-weight: 700;
  color: var(--color-text-dark);
}

.chart-card__sub {
  font-size: var(--text-xs);
  color: #6b7280;
  letter-spacing: .08em;
  text-transform: uppercase;
}

.chart-card__canvas {
  position: relative;
  width: 100%;
}

.vacio {
  color: var(--color-secondary-dark);
  font-weight: 600;
  text-align: center;
  padding: var(--space-3);
}
</style>
