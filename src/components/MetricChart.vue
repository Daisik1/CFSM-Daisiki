<template>
  <section class="metric-chart">
    <div class="metric-chart__header">
      <div>
        <h3>{{ title }}</h3>
        <div v-if="subtitle" class="metric-chart__subtitle">{{ subtitle }}</div>
      </div>
      <strong v-if="value" class="metric-chart__value">{{ value }}</strong>
    </div>
    <div class="metric-chart__canvas">
      <canvas ref="canvas" :aria-label="title" role="img"></canvas>
      <span v-if="!hasPoints" class="metric-chart__empty">{{ emptyLabel }}</span>
    </div>
    <div v-if="series.length > 1" class="metric-chart__legend">
      <span v-for="item in series" :key="item.label"><i :style="{ background: item.color }"></i>{{ item.label }}</span>
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Chart, LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Filler } from 'chart.js'

Chart.register(LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Filler)

const props = defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  value: { type: String, default: '' },
  rows: { type: Array, default: () => [] },
  series: { type: Array, required: true },
  unit: { type: String, default: '' },
  emptyLabel: { type: String, default: 'No data' },
})

const canvas = ref(null)
let chart
const hasPoints = computed(() => props.series.some(item => props.rows.some(row => {
  const value = item.get(row)
  return value !== null && value !== undefined && value !== false && value !== 'false' && value !== '' && Number.isFinite(Number(value))
})))

function update() {
  if (!chart) return
  chart.data.labels = props.rows.map(row => {
    const date = new Date(Number(row.timestamp))
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  })
  chart.data.datasets = props.series.map(item => ({
    label: item.label,
    data: props.rows.map(row => {
      const value = item.get(row)
      return value === null || value === undefined || value === false || value === 'false' || value === '' || !Number.isFinite(Number(value)) ? null : Number(value)
    }),
    borderColor: item.color,
    backgroundColor: item.color,
    borderWidth: 2,
    pointRadius: context => {
      const points = context.dataset.data
      const index = context.dataIndex
      return points[index] !== null && points[index - 1] == null && points[index + 1] == null ? 2 : 0
    },
    pointHitRadius: 8,
    tension: 0.25,
    spanGaps: false,
  }))
  chart.update('none')
}

onMounted(() => {
  chart = new Chart(canvas.value, {
    type: 'line',
    data: { labels: [], datasets: [] },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: context => `${context.dataset.label}: ${context.formattedValue}${props.unit}` } } },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: '#8996a7', maxTicksLimit: 4, maxRotation: 0 } },
        y: { beginAtZero: true, border: { display: false }, grid: { color: 'rgba(140, 155, 173, .15)' }, ticks: { color: '#8996a7', maxTicksLimit: 4 } },
      },
    },
  })
  update()
})

watch(() => [props.rows, props.series], update, { deep: true })
onBeforeUnmount(() => chart?.destroy())
</script>

<style scoped>
.metric-chart { min-width: 0; border: 1px solid var(--border, #e2e8f0); border-radius: 6px; background: var(--surface, #fff); padding: 20px; }
.metric-chart__header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; min-height: 44px; }
.metric-chart h3 { margin: 0; font-size: 15px; font-weight: 600; }
.metric-chart__subtitle { margin-top: 5px; color: var(--muted, #64748b); font-size: 12px; }
.metric-chart__value { white-space: nowrap; font-size: 17px; font-variant-numeric: tabular-nums; }
.metric-chart__canvas { position: relative; height: 170px; margin-top: 12px; }
.metric-chart__empty { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; color: var(--muted, #64748b); font-size: 13px; }
.metric-chart__legend { display: flex; flex-wrap: wrap; gap: 9px 16px; margin-top: 12px; color: var(--muted, #64748b); font-size: 12px; }
.metric-chart__legend span { display: inline-flex; align-items: center; gap: 6px; }
.metric-chart__legend i { width: 8px; height: 8px; border-radius: 50%; }
</style>
