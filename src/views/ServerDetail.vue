<template>
  <div class="detail-page">
    <RouterLink class="back-link" to="/"><ArrowLeft :size="16" /> {{ t.back }}</RouterLink>
    <div v-if="loading && !detail" class="detail-loading">{{ t.loading }}</div>
    <template v-if="detail">
      <header class="detail-heading">
        <div>
          <div class="eyebrow">{{ t.serverDetails }}</div>
          <div class="title-line"><h1>{{ detail.name || detail.id }}</h1><span class="status" :class="{ online: isOnline }"><i></i>{{ isOnline ? t.online : t.offline }}</span></div>
          <p>{{ [detail.os, detail.arch, detail.region].filter(Boolean).join(' · ') || '—' }}</p>
        </div>
        <div class="range-control" role="group" :aria-label="t.timeRange">
          <button v-for="option in ranges" :key="option.value" type="button" :class="{ active: Number(hours) === option.value }" @click="monitor.changeHours(option.value)">{{ option.label }}</button>
        </div>
      </header>

      <section class="overview-grid" :aria-label="t.overview">
        <div class="overview-item"><span>{{ t.cpu }}</span><strong>{{ percentText(detail.cpu) }}</strong><small>{{ detail.cpu_cores || '—' }} {{ t.cores }}</small><div class="progress"><i :style="{ width: `${clamp(detail.cpu)}%`, background: '#206bc4' }"></i></div></div>
        <div class="overview-item"><span>{{ t.memory }}</span><strong>{{ percentText(ratio(detail.ram_used, detail.ram_total)) }}</strong><small>{{ mb(detail.ram_used) }} / {{ mb(detail.ram_total) }}</small><div class="progress"><i :style="{ width: `${ratio(detail.ram_used, detail.ram_total) || 0}%`, background: '#2fb344' }"></i></div></div>
        <div class="overview-item"><span>{{ t.disk }}</span><strong>{{ percentText(ratio(detail.disk_used, detail.disk_total)) }}</strong><small>{{ mb(detail.disk_used) }} / {{ mb(detail.disk_total) }}</small><div class="progress"><i :style="{ width: `${ratio(detail.disk_used, detail.disk_total) || 0}%`, background: '#f59f00' }"></i></div></div>
        <div class="overview-item"><span>{{ t.network }}</span><strong class="network-number">{{ traffic(detail.net_in_speed, '/s') }}</strong><small>↑ {{ traffic(detail.net_out_speed, '/s') }} · ↓ {{ traffic(detail.net_in_speed, '/s') }}</small><div class="progress"><i style="width: 100%; background: #dceaf8"></i></div></div>
      </section>

      <div class="section-heading"><div><h2>{{ t.performance }}</h2></div></div>
      <section class="chart-grid">
        <MetricChart :title="t.cpu" :value="percentText(detail.cpu)" :rows="history" :series="cpuSeries" unit="%" :empty-label="t.noData" />
        <MetricChart :title="t.memory" :value="percentText(ratio(detail.ram_used, detail.ram_total))" :subtitle="`${mb(detail.ram_used)} / ${mb(detail.ram_total)}`" :rows="history" :series="memorySeries" unit="%" :empty-label="t.noData" />
        <MetricChart :title="t.network" :subtitle="`${t.inbound} ${traffic(detail.net_in_speed, '/s')} · ${t.outbound} ${traffic(detail.net_out_speed, '/s')}`" :rows="history" :series="networkSeries" unit=" B/s" :empty-label="t.noData" />
        <MetricChart :title="t.disk" :value="percentText(ratio(detail.disk_used, detail.disk_total))" :rows="history" :series="diskSeries" unit="%" :empty-label="t.noData" />
        <MetricChart v-if="diskAvailable" :title="t.diskIo" :subtitle="`${t.read} ${traffic(detail.disk.read_bps, '/s')} · ${t.write} ${traffic(detail.disk.write_bps, '/s')}`" :rows="history" :series="diskIoSeries" unit=" B/s" :empty-label="t.noData" />
        <MetricChart v-if="gpuSeries.length" :title="t.gpu" :subtitle="gpuChartDevices.map(g => g.name || g.id).join(' · ')" :rows="history" :series="gpuSeries" unit="%" :empty-label="t.noData" />
      </section>

      <template v-if="probeSeries.length">
        <div class="section-heading"><div><h2>{{ t.connectivity }}</h2></div></div>
        <div class="probe-readings"><div v-for="item in probes" :key="item.key" class="probe-reading"><span>{{ item.label }}</span><strong>{{ item.ping }}</strong><small v-if="item.loss !== null">{{ t.loss }} {{ item.loss }}</small></div></div>
        <section class="chart-grid probe-charts">
          <MetricChart :title="t.latency" :rows="history" :series="probeSeries" unit=" ms" :empty-label="t.noData" />
          <MetricChart :title="t.packetLoss" :rows="history" :series="lossSeries" unit="%" :empty-label="t.noData" />
        </section>
      </template>

      <div class="section-heading"><div><h2>{{ t.system }}</h2></div></div>
      <section class="system-grid">
        <div><span>{{ t.processor }}</span><strong>{{ detail.cpu_info || '—' }}</strong></div>
        <div><span>{{ t.operatingSystem }}</span><strong>{{ detail.os || '—' }}</strong></div>
        <div><span>{{ t.kernel }}</span><strong>{{ detail.kernel_version || '—' }}</strong></div>
        <div><span>{{ t.load }}</span><strong>{{ detail.load_avg || '—' }}</strong></div>
        <div><span>{{ t.swap }}</span><strong>{{ mb(detail.swap_used) }} / {{ mb(detail.swap_total) }}</strong></div>
        <div><span>{{ t.traffic }}</span><strong>↓ {{ traffic(detail.net_rx) }} · ↑ {{ traffic(detail.net_tx) }}</strong></div>
        <div v-for="gpu in gpuList" :key="gpu.id"><span>{{ t.gpu }}</span><strong>{{ gpu.name || gpu.id }} · {{ percentText(gpu.info) }}</strong></div>
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { ArrowLeft } from 'lucide-vue-next'
import MetricChart from '../components/MetricChart.vue'
import { monitor } from '../composables/useMonitor.js'
import { bytes, online, percent, probe } from '../utils/display.js'
import { useI18n } from '../utils/i18n.js'

const route = useRoute()
const { detailConfig, sysConfig, detail, history, hours, loading } = monitor
const { t: translations } = useI18n()
const t = computed(() => ({
  ...translations.value,
  back: translations.value.backToDashboard,
  loading: translations.value.loadingServer,
  serverDetails: translations.value.detailTitle,
  cpu: translations.value.cpuUsage,
  memory: translations.value.ram,
  network: translations.value.networkTraffic,
  inbound: translations.value.trafficIn,
  outbound: translations.value.trafficOut,
  gpu: 'GPU',
  latency: translations.value.latencyMonitor,
  loss: translations.value.packetLoss,
  operatingSystem: translations.value.os,
  kernel: translations.value.kernelVersion,
  load: translations.value.loadAvg
}))
const ranges = computed(() => [
  { value: 0.167, label: `10 ${t.value.mins}` }, { value: 0.5, label: `30 ${t.value.mins}` },
  ...[1, 6, 12, 24, 48, 96, 168].map(value => ({ value, label: value < 24 ? `${value} ${t.value.hrs}` : `${value / 24} ${t.value.days}` })),
])
const isOnline = computed(() => {
  monitor.clock.value
  return detail.value ? online(detail.value) : false
})
const number = value => Number.isFinite(Number(value)) && value !== null && value !== undefined && value !== '' ? Number(value).toFixed(1) : '—'
const percentText = value => number(value) === '—' ? '—' : `${number(value)}%`
const ratio = (used, total) => used !== null && used !== undefined && used !== '' && Number(total) > 0 ? percent(used, total) : null
const clamp = value => Math.max(0, Math.min(100, Number(value) || 0))
const mb = value => value === null || value === undefined || value === '' ? '—' : bytes(Number(value) * 1024 * 1024)
const traffic = (value, suffix = '') => value === null || value === undefined || value === '' ? '—' : bytes(value, suffix)
const cpuSeries = computed(() => [{ label: 'CPU', color: '#206bc4', get: row => row.cpu }])
const memorySeries = computed(() => [{ label: t.value.ram, color: '#2fb344', get: row => row.ram_used != null && Number(row.ram_total) > 0 ? Number(row.ram_used) / Number(row.ram_total) * 100 : null }])
const diskSeries = computed(() => [{ label: t.value.disk, color: '#f59f00', get: row => row.disk_used != null && Number(row.disk_total) > 0 ? Number(row.disk_used) / Number(row.disk_total) * 100 : null }])
const networkSeries = computed(() => [{ label: t.value.inbound, color: '#206bc4', get: row => row.net_in_speed }, { label: t.value.outbound, color: '#2fb344', get: row => row.net_out_speed }])
const diskAvailable = computed(() => detail.value?.disk && typeof detail.value.disk === 'object' && !Array.isArray(detail.value.disk))
const diskIoSeries = computed(() => [{ label: t.value.read, color: '#206bc4', get: row => row.disk?.read_bps }, { label: t.value.write, color: '#f59f00', get: row => row.disk?.write_bps }])
function parseGpu(value) {
  if (typeof value === 'string') {
    try { value = JSON.parse(value) } catch { return [] }
  }
  return Array.isArray(value) ? value : []
}
const gpuList = computed(() => parseGpu(detail.value?.gpu_info))
const gpuChartDevices = computed(() => gpuList.value.length ? gpuList.value : [...history.value].reverse().map(row => parseGpu(row.gpu_info)).find(list => list.length) || [])
const gpuSeries = computed(() => gpuChartDevices.value.map((gpu, index) => ({ label: gpu.name || String(gpu.id), color: ['#ae3ec9', '#206bc4', '#2fb344', '#f59f00'][index % 4], get: row => parseGpu(row.gpu_info).find(item => String(item.id) === String(gpu.id))?.info })))
const probeDefinitions = computed(() => {
  const options = { ...sysConfig.value, ...detailConfig.value }
  return [
    ['ct', options.custom_ct_name || 'CT'], ['cu', options.custom_cu_name || 'CU'], ['cm', options.custom_cm_name || 'CM'], ['bd', options.custom_bd_name || 'BGP'],
    ...[1, 2, 3, 4].map(n => [`node_${n}`, options[`node_${n}_name`] || `Node ${n}`]),
  ].map(([key, label], index) => ({ key, label, color: ['#206bc4', '#2fb344', '#f59f00', '#d63939', '#ae3ec9', '#0ca678', '#e8590c', '#667382'][index] }))
})
const hasProbe = (row, key) => row && row[key] !== undefined && row[key] !== false && row[key] !== 'false'
const activeProbes = computed(() => probeDefinitions.value.filter(item => hasProbe(detail.value, `ping_${item.key}`) || hasProbe(detail.value, `loss_${item.key}`) || history.value.some(row => hasProbe(row, `ping_${item.key}`) || hasProbe(row, `loss_${item.key}`))))
const showProbe = (value, unit) => value === null ? t.value.timeout : probe(value, unit)
const probes = computed(() => activeProbes.value.map(item => ({ ...item, ping: showProbe(detail.value?.[`ping_${item.key}`], ' ms') ?? '—', loss: showProbe(detail.value?.[`loss_${item.key}`], '%') })))
const probeSeries = computed(() => activeProbes.value.map(item => ({ ...item, get: row => row[`ping_${item.key}`] })))
const lossSeries = computed(() => activeProbes.value.map(item => ({ ...item, get: row => row[`loss_${item.key}`] })))

function open() {
  const parsed = Number(route.query.base ?? 0)
  monitor.openDetail(String(route.params.id), Number.isInteger(parsed) && parsed >= 0 ? parsed : 0)
}
onMounted(open)
watch(() => [route.params.id, route.query.base], () => {
  if (!route.params.id) return
  monitor.closePage()
  open()
})
onUnmounted(() => monitor.closePage())
</script>

<style scoped>
.detail-page { min-width: 0; }
.back-link { display: inline-flex; align-items: center; gap: 7px; color: var(--muted, #64748b); font-size: 13px; text-decoration: none; margin-bottom: 24px; }
.back-link:hover { color: #206bc4; }
.detail-loading { color: var(--muted, #64748b); padding: 32px 0; }
.detail-heading { display: flex; justify-content: space-between; align-items: end; flex-wrap: wrap; gap: 22px; margin-bottom: 26px; }
.eyebrow { color: var(--muted, #64748b); text-transform: uppercase; font-size: 11px; font-weight: 700; margin-bottom: 7px; }
.title-line { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
h1 { font-size: 25px; line-height: 1.2; margin: 0; }
.detail-heading p, .section-heading p { color: var(--muted, #64748b); margin: 7px 0 0; font-size: 13px; }
.status { min-width: 72px; display: inline-flex; justify-content: center; align-items: center; gap: 6px; padding: 5px 8px; border-radius: 4px; color: #b42318; background: #fde8e7; font-size: 11px; font-weight: 600; }
.status.online { color: #178344; background: #dcf5e4; }
.status i { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.range-control { display: flex; flex-wrap: wrap; max-width: 100%; gap: 3px; padding: 4px; border: 1px solid var(--border, #e2e8f0); border-radius: 6px; background: var(--surface, #fff); }
.range-control button { border: 0; border-radius: 4px; padding: 7px 9px; color: var(--muted, #64748b); background: transparent; font: inherit; font-size: 12px; cursor: pointer; }
.range-control button.active { background: #206bc4; color: #fff; }
.overview-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border: 1px solid var(--border, #e2e8f0); border-radius: 6px; background: var(--surface, #fff); }
.overview-item { min-width: 0; padding: 20px; border-right: 1px solid var(--border, #e2e8f0); }
.overview-item:last-child { border-right: 0; }
.overview-item > span, .system-grid span { display: block; font-size: 12px; color: var(--muted, #64748b); }
.overview-item strong { display: block; margin-top: 10px; font-size: 23px; font-variant-numeric: tabular-nums; }
.overview-item small { display: block; color: var(--muted, #64748b); font-size: 12px; margin-top: 4px; min-height: 16px; font-variant-numeric: tabular-nums; }
.overview-item .network-number { font-size: 19px; }
.progress { height: 4px; margin-top: 16px; border-radius: 4px; background: #e8eef4; overflow: hidden; }
.progress i { display: block; height: 100%; border-radius: inherit; }
.section-heading { margin: 32px 0 16px; }
.section-heading h2 { font-size: 17px; margin: 0; }
.chart-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.probe-readings { display: flex; flex-wrap: wrap; gap: 0; border: 1px solid var(--border, #e2e8f0); border-radius: 6px; background: var(--surface, #fff); margin-bottom: 16px; }
.probe-reading { flex: 1 0 130px; padding: 16px 20px; }
.probe-reading span, .probe-reading small { display: block; font-size: 12px; color: var(--muted, #64748b); }
.probe-reading strong { display: block; margin: 6px 0 3px; font-size: 16px; font-variant-numeric: tabular-nums; }
.system-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0; border: 1px solid var(--border, #e2e8f0); border-radius: 6px; background: var(--surface, #fff); }
.system-grid > div { padding: 16px 20px; min-width: 0; }
.system-grid strong { display: block; margin-top: 6px; overflow-wrap: anywhere; font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums; }
@media (max-width: 800px) { .overview-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .overview-item:nth-child(2) { border-right: 0; } .overview-item:nth-child(-n+2) { border-bottom: 1px solid var(--border, #e2e8f0); } .system-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 600px) { .chart-grid { grid-template-columns: 1fr; } .range-control button { padding: 7px; } .overview-item { padding: 16px; } .overview-item strong { font-size: 20px; } .system-grid { grid-template-columns: 1fr; } }
</style>
