<script setup>
import { computed } from 'vue'
import { ArrowDown, ArrowUp, ChevronRight, Cpu, HardDrive, MemoryStick } from 'lucide-vue-next'
import { bytes, online, percent, probe } from '../utils/display.js'
import { getApiBases } from '../utils/config.js'
import { monitor } from '../composables/useMonitor.js'

const props = defineProps({ server: Object, config: Object, sysConfig: Object, translations: Object })
const s = computed(() => props.server)
const isOnline = computed(() => {
  monitor.clock.value
  return online(s.value)
})
const hasNumber = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
const mb = value => hasNumber(value) ? bytes(Number(value) * 1048576) : '—'
const speed = value => hasNumber(value) ? bytes(value, '/s') : '—'
const usage = (used, total) => hasNumber(used) && hasNumber(total) && Number(total) > 0 ? percent(used, total) : null
const resources = computed(() => [
  { label: 'CPU', value: hasNumber(s.value.cpu) ? Math.max(0, Math.min(100, Number(s.value.cpu))) : null, detail: `${s.value.cpu_cores || '—'} ${props.translations.cores}`, icon: Cpu },
  { label: props.translations.ram, value: usage(s.value.ram_used, s.value.ram_total), detail: `${mb(s.value.ram_used)} / ${mb(s.value.ram_total)}`, icon: MemoryStick },
  { label: props.translations.disk, value: usage(s.value.disk_used, s.value.disk_total), detail: `${mb(s.value.disk_used)} / ${mb(s.value.disk_total)}`, icon: HardDrive }
])
const displayProbe = (value, unit) => value === null ? props.translations.timeout : probe(value, unit)
const nodes = computed(() => {
  const config = s.value.sourceConfig || props.config
  return [
    ['ct', config.custom_ct_name || 'CT'], ['cu', config.custom_cu_name || 'CU'], ['cm', config.custom_cm_name || 'CM'], ['bd', config.custom_bd_name || 'BGP'],
    ...[1, 2, 3, 4].map(n => [`node_${n}`, config[`node_${n}_name`] || `Node ${n}`])
  ].filter(([key]) => probe(s.value[`ping_${key}`], ' ms') !== null || probe(s.value[`loss_${key}`], '%') !== null ||
    [...(s.value.ping || []), ...(s.value.loss || [])].some(point => point[key] !== undefined && point[key] !== false && point[key] !== 'false'))
})
function lines(points, key) {
  const values = points.map(p => p[key]).filter(v => v !== false && v !== null && v !== undefined && Number.isFinite(Number(v))).map(Number)
  if (!values.length) return []
  const max = Math.max(...values, 1)
  const segments = [[]]
  points.forEach((p, i) => {
    const v = p[key]
    if (v === false || v === null || v === undefined || !Number.isFinite(Number(v))) {
      if (segments.at(-1).length) segments.push([])
      return
    }
    segments.at(-1).push(`${points.length === 1 ? 50 : i / (points.length - 1) * 100},${20 - Number(v) / max * 18}`)
  })
  return segments.filter(segment => segment.length).map(segment => segment.join(' '))
}
</script>
<template>
  <RouterLink class="server-card" :to="{ path: `/server/${encodeURIComponent(s.id)}`, query: s.baseIndex ? { base: s.baseIndex } : {} }">
    <div class="card-top"><div class="server-identity"><div class="server-icon"><img v-if="s.region && /^[a-z]{2}$/i.test(s.region)" :src="`${getApiBases()[s.baseIndex]}/flags/${s.region.toLowerCase()}.svg`" :alt="s.region" /><span v-else>{{ (s.name || 'S').slice(0, 1).toUpperCase() }}</span></div><div class="server-name"><strong>{{ s.name || s.id }}</strong><span>{{ s.server_group || s.region || translations.server }}</span></div></div><span class="status-badge" :class="isOnline ? 'is-online' : 'is-offline'"><span class="status-dot" :class="isOnline ? 'online' : 'offline'"></span>{{ isOnline ? translations.online : translations.offline }}</span></div>
    <div class="resource-list"><div v-for="item in resources" :key="item.label" class="resource-row"><div class="resource-label"><span><component :is="item.icon" :size="15" /> {{ item.label }}</span><strong>{{ item.value === null ? '—' : `${item.value.toFixed(1)}%` }}</strong></div><div class="progress"><span :style="{ width: `${item.value ?? 0}%` }"></span></div><div class="resource-detail">{{ item.detail }}</div></div></div>
    <div class="card-network"><div><span><ArrowDown :size="15" /> {{ translations.trafficIn }}</span><strong>{{ speed(s.net_in_speed) }}</strong></div><div><span><ArrowUp :size="15" /> {{ translations.trafficOut }}</span><strong>{{ speed(s.net_out_speed) }}</strong></div></div>
    <div v-if="s.showThreeNetDetails === true && (s.ping?.length || s.loss?.length) && nodes.length" class="latency-list"><div v-for="[key, label] in nodes" :key="key" class="latency-row"><span>{{ label }}</span><svg viewBox="0 0 100 22" preserveAspectRatio="none" aria-hidden="true"><template v-for="(segment, i) in lines(s.ping || [], key)" :key="`p${i}`"><polyline v-if="segment.includes(' ')" :points="segment" /><circle v-else :cx="segment.split(',')[0]" :cy="segment.split(',')[1]" r="2" fill="var(--accent)" /></template><template v-for="(segment, i) in lines(s.loss || [], key)" :key="`l${i}`"><polyline v-if="segment.includes(' ')" :points="segment" style="stroke:#d63939;stroke-dasharray:3 2" /><circle v-else :cx="segment.split(',')[0]" :cy="segment.split(',')[1]" r="2" fill="#d63939" /></template></svg><strong>{{ displayProbe(s[`ping_${key}`], ' ms') ?? '—' }}<small v-if="displayProbe(s[`loss_${key}`], '%') !== null"> / {{ displayProbe(s[`loss_${key}`], '%') }}</small></strong></div></div>
    <div class="card-footer"><span>{{ s.os || s.arch || translations.detailTitle }}</span><ChevronRight :size="17" /></div>
  </RouterLink>
</template>
