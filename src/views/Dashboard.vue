<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { Search, Server, CircleCheck, CircleX, ArrowDown, ArrowUp } from 'lucide-vue-next'
import { monitor } from '../composables/useMonitor.js'
import ServerCard from '../components/ServerCard.vue'
import { bytes } from '../utils/display.js'
import { useI18n } from '../utils/i18n.js'

const { config, servers, stats, sysConfig, loading } = monitor
const search = ref('')
const { t } = useI18n()
const filtered = computed(() => servers.value.filter(server => `${server.name || ''} ${server.region || ''} ${server.server_group || ''}`.toLowerCase().includes(search.value.toLowerCase())))
onMounted(() => monitor.openDashboard())
onUnmounted(() => monitor.closePage())
</script>
<template>
  <div class="page-heading"><div><div class="eyebrow">{{ t.serverMonitoring }}</div><h1>{{ t.serverOverview }}</h1></div></div>
  <div class="summary-grid">
    <div class="summary-card"><div class="summary-icon blue"><Server :size="20" /></div><div><span>{{ t.totalServers }}</span><strong>{{ stats?.total ?? '—' }}</strong></div></div>
    <div class="summary-card"><div class="summary-icon green"><CircleCheck :size="20" /></div><div><span>{{ t.online }}</span><strong>{{ stats?.online ?? '—' }}</strong></div></div>
    <div class="summary-card"><div class="summary-icon red"><CircleX :size="20" /></div><div><span>{{ t.offline }}</span><strong>{{ stats?.offline ?? '—' }}</strong></div></div>
    <div class="summary-card traffic-summary"><div><span>{{ t.realtimeSpeed }}</span><div class="traffic-values"><strong><ArrowDown :size="16" /> {{ bytes(stats?.globalSpeedIn, '/s') }}</strong><strong><ArrowUp :size="16" /> {{ bytes(stats?.globalSpeedOut, '/s') }}</strong></div></div></div>
  </div>
  <div class="section-heading"><div><h2>{{ t.servers }}</h2></div><label class="search"><Search :size="17" /><input v-model="search" :placeholder="t.searchServers" /></label></div>
  <div v-if="loading && !servers.length" class="empty-state">{{ t.loadingServers }}</div>
  <div v-else-if="!filtered.length" class="empty-state">{{ t.noMatches }}</div>
  <div v-else class="server-grid"><ServerCard v-for="server in filtered" :key="`${server.baseIndex}:${server.id}`" :server="server" :config="config || {}" :sys-config="sysConfig || {}" :translations="t" /></div>
</template>
