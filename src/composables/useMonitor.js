import { ref } from 'vue'
import { getApiBases } from '../utils/config'
import { getVerified, clearVerified } from '../utils/http'
import { fetchConfig, fetchServers, fetchServer, fetchHistory, saveThemeOptions } from '../utils/api'

const allowedHours = [0.167, 0.5, 1, 6, 12, 24, 48, 96, 168]
const metricFields = new Set([
  'cpu', 'ram_total', 'ram_used', 'swap_total', 'swap_used', 'disk_total', 'disk_used', 'disk',
  'load_avg', 'boot_time', 'net_rx', 'net_tx', 'net_rx_monthly', 'net_tx_monthly',
  'net_in_speed', 'net_out_speed', 'os', 'arch', 'kernel_version', 'cpu_info', 'cpu_cores',
  'gpu_info', 'processes', 'tcp_conn', 'udp_conn', 'ip_v4', 'ip_v6', 'last_updated', 'agent_version',
  ...['ct', 'cu', 'cm', 'bd', 'node_1', 'node_2', 'node_3', 'node_4'].flatMap(name => [`ping_${name}`, `loss_${name}`])
])
const bases = getApiBases()
const config = ref({})
const detailConfig = ref({})
const clock = ref(Date.now())
const servers = ref([])
const stats = ref({ total: 0, online: 0, offline: 0 })
const sysConfig = ref({})
const loading = ref(false)
const error = ref('')
const connection = ref('disconnected')
const turnstileNeeded = ref(false)
const turnstileSiteKey = ref('')
const detail = ref(null)
const history = ref([])
const hours = ref(0.167)
const timeoutPrompt = ref(false)

let configs = []
let initPromise
let dashboardPromise
let dashboardResults
let currentPage = null
let pageVersion = 0
let sockets = []
let flushTimer = null
let pendingUpdates = new Map()
let timedOut = false
let verifyIndex = 0
let visibilityVersion = 0
let historyVersion = 0
let historyLoading = false
let visibilityNeedsRefresh = document.hidden
let clockTimer

function scheduleOnlineClock(updateClock = false) {
  clearTimeout(clockTimer)
  if (document.hidden || !currentPage) return
  const now = Date.now()
  if (updateClock) clock.value = now
  const visibleServers = currentPage.type === 'dashboard' ? servers.value : [detail.value]
  const deadlines = visibleServers.map(server => {
    let updated = Number(server?.last_updated)
    if (updated > 0 && updated < 1e10) updated *= 1000
    return updated + 300000
  }).filter(deadline => deadline > now)
  if (deadlines.length) {
    const delay = Math.min(Math.min(...deadlines) - now + 1, 2147483647)
    clockTimer = setTimeout(() => scheduleOnlineClock(true), delay)
  }
}

function handleError(cause) {
  if (cause?.status === 403 && configs[cause.baseIndex]?.turnstile_enabled === true) {
    verifyIndex = cause.baseIndex
    turnstileSiteKey.value = configs[verifyIndex]?.turnstile_site_key || ''
    turnstileNeeded.value = true
    stopSockets()
  }
  error.value = cause?.message || String(cause)
}

function applyDashboard(results) {
  dashboardResults = results
  servers.value = results.flatMap((result, baseIndex) => (result.servers || []).map(server => ({
    ...server, baseIndex, sourceConfig: configs[baseIndex], showThreeNetDetails: result.sysConfig?.show_three_net_details === true
  })))
  stats.value = results.reduce((total, result) => {
    for (const key of ['total', 'online', 'offline', 'globalSpeedIn', 'globalSpeedOut', 'globalNetTx', 'globalNetRx']) {
      total[key] = (total[key] || 0) + (Number(result.stats?.[key]) || 0)
    }
    return total
  }, {})
  sysConfig.value = results[0]?.sysConfig || {}
  scheduleOnlineClock()
}

async function init() {
  if (!initPromise) {
    document.addEventListener('visibilitychange', onVisibility)
    initPromise = Promise.all(bases.map((base, index) => fetchConfig(base, index))).then(results => {
      configs = results
      config.value = results[0] || {}
      const index = results.findIndex((result, i) => result.turnstile_enabled === true && !getVerified(bases[i], i))
      if (index >= 0) {
        verifyIndex = index
        turnstileSiteKey.value = results[index].turnstile_site_key || ''
        turnstileNeeded.value = true
      }
    }).catch(cause => {
      handleError(cause)
      throw cause
    })
  }
  return initPromise
}

function stopSockets() {
  for (const socket of sockets) socket.stop()
  sockets = []
  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = null
  pendingUpdates.clear()
}

function flushUpdates() {
  flushTimer = null
  const pending = pendingUpdates
  pendingUpdates = new Map()
  if (currentPage?.type === 'dashboard') {
    servers.value = servers.value.map(server => {
      const update = pending.get(`${server.baseIndex}:${server.id}`)
      return update ? mergeMetrics(server, update.data) : server
    })
  } else if (currentPage?.type === 'detail' && detail.value) {
    const update = pending.get(`${currentPage.baseIndex}:${currentPage.id}`)
    if (update) {
      detail.value = mergeMetrics(detail.value, update.data)
      if (!historyLoading) appendHistory(detail.value)
    }
  }
  scheduleOnlineClock()
}

function appendHistory(metrics) {
  const timestamp = Number(metrics.last_updated) || Date.now()
  const duration = hours.value * 3600000
  const bucket = Math.floor(timestamp / Math.max(1000, duration / 500))
  const rows = history.value.filter(row => Number(row.timestamp) >= timestamp - duration)
  const last = rows[rows.length - 1]
  const row = { ...metrics, timestamp, _liveBucket: bucket }
  if (last?._liveBucket === bucket) rows[rows.length - 1] = row
  else if (!last || timestamp > Number(last.timestamp)) rows.push(row)
  history.value = rows.slice(-700)
}

function mergeMetrics(previous, update) {
  const result = { ...previous, ...update }
  if (previous.disk && update.disk && typeof update.disk === 'object') {
    result.disk = { ...previous.disk, ...update.disk }
  }
  return result
}

function queueMessage(message, baseIndex) {
  if (message?.type !== 'batchUpdate' || !Array.isArray(message.updates)) return
  for (const update of message.updates) {
    if (!update?.serverId || !Array.isArray(update.samples)) continue
    const key = `${baseIndex}:${update.serverId}`
    const entry = pendingUpdates.get(key) || { data: {}, timestamps: {} }
    for (const sample of update.samples) {
      const data = sample?.data || sample?.payload || sample?.metrics
      if (!data || typeof data !== 'object' || Array.isArray(data)) continue
      const time = Number(sample.ts || sample.timestamp || message.ts) || Date.now()
      for (const [field, value] of Object.entries(data)) {
        if (metricFields.has(field) && value !== undefined && (entry.timestamps[field] ?? -Infinity) <= time) {
          entry.data[field] = field === 'disk' && value && typeof value === 'object' && !Array.isArray(value)
            ? { ...entry.data.disk, ...value }
            : value
          entry.timestamps[field] = time
        }
      }
      if (!Object.hasOwn(data, 'last_updated') && (entry.timestamps.last_updated ?? -Infinity) <= time) {
        entry.data.last_updated = time
        entry.timestamps.last_updated = time
      }
    }
    if (update.reportTs != null) entry.data.last_updated = update.reportTs
    pendingUpdates.set(key, entry)
  }
  if (pendingUpdates.size && !flushTimer) flushTimer = setTimeout(flushUpdates, 1000)
}

function makeSocket(baseIndex, scope, ids) {
  let socket
  let retryTimer
  let lifetimeTimer
  let stopped = false
  let attempts = 0
  const timeoutMinutes = Number(configs[baseIndex]?.frontend_ws_timeout_minutes) || 0

  function connect() {
    if (stopped || document.hidden || timedOut) return
    connection.value = 'connecting'
    const url = new URL('/api/ws', bases[baseIndex])
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set('subscribe', scope)
    const token = localStorage.getItem('jwt_token')
    if (token && new URL(bases[baseIndex]).origin !== window.location.origin) url.searchParams.set('token', token)
    try {
      socket = new WebSocket(url)
    } catch (cause) {
      handleError(cause)
      connection.value = 'disconnected'
      return
    }
    socket.onopen = () => {
      if (stopped) return
      connection.value = 'connected'
      socket.send(JSON.stringify({ type: 'subscribe', scope, ids }))
      if (timeoutMinutes > 0) {
        lifetimeTimer = setTimeout(() => {
          timedOut = true
          stopSockets()
          connection.value = 'timeout'
          timeoutPrompt.value = true
        }, timeoutMinutes * 60000)
      }
    }
    socket.onmessage = event => {
      try { queueMessage(JSON.parse(event.data), baseIndex) } catch { /* Ignore malformed socket messages. */ }
    }
    socket.onerror = () => socket.close()
    socket.onclose = () => {
      clearTimeout(lifetimeTimer)
      if (stopped || document.hidden || timedOut) return
      connection.value = 'disconnected'
      if (attempts >= 6) return
      const delay = Math.min(1000 * (2 ** attempts), 30000)
      attempts += 1
      retryTimer = setTimeout(connect, delay)
    }
  }
  connect()
  return { stop() { stopped = true; clearTimeout(retryTimer); clearTimeout(lifetimeTimer); socket?.close() } }
}

function connectPage() {
  if (!currentPage || document.hidden || timedOut || turnstileNeeded.value) return
  stopSockets()
  if (currentPage.type === 'dashboard') {
    sockets = bases.map((base, index) => makeSocket(index, 'all', servers.value.filter(server => server.baseIndex === index).map(server => server.id)))
  } else {
    sockets = [makeSocket(currentPage.baseIndex, currentPage.id, [currentPage.id])]
  }
}

async function openDashboard() {
  const version = ++pageVersion
  stopSockets()
  currentPage = { type: 'dashboard', ready: false }
  visibilityNeedsRefresh = document.hidden
  error.value = ''
  loading.value = true
  try {
    await init()
    if (turnstileNeeded.value || version !== pageVersion) return
    if (!dashboardPromise) {
      dashboardPromise = Promise.all(bases.map((base, index) => fetchServers(base, index, configs[index]?.turnstile_enabled === true)))
    }
    const results = await dashboardPromise
    if (version !== pageVersion) return
    if (!dashboardResults) applyDashboard(results)
    scheduleOnlineClock(true)
    currentPage.ready = true
    if (!visibilityNeedsRefresh) connectPage()
  } catch (cause) { handleError(cause) } finally {
    if (version === pageVersion) {
      loading.value = false
      if (currentPage?.ready && visibilityNeedsRefresh && !document.hidden) refreshVisiblePage()
    }
  }
}

async function openDetail(id, baseIndex = 0) {
  const version = ++pageVersion
  const requestVersion = ++historyVersion
  stopSockets()
  currentPage = { type: 'detail', id, baseIndex, ready: false }
  visibilityNeedsRefresh = document.hidden
  detailConfig.value = {}
  detail.value = null
  history.value = []
  hours.value = 0.167
  error.value = ''
  loading.value = true
  historyLoading = true
  try {
    await init()
    if (turnstileNeeded.value || version !== pageVersion) return
    if (!bases[baseIndex]) throw new Error('Unknown server source')
    detailConfig.value = configs[baseIndex] || {}
    const enabled = configs[baseIndex]?.turnstile_enabled === true
    const [server, rows] = await Promise.all([
      fetchServer(bases[baseIndex], baseIndex, id, enabled),
      fetchHistory(bases[baseIndex], baseIndex, id, hours.value, enabled)
    ])
    if (version !== pageVersion) return
    detail.value = server
    scheduleOnlineClock(true)
    if (requestVersion === historyVersion) history.value = Array.isArray(rows) ? rows : []
    currentPage.ready = true
    if (!visibilityNeedsRefresh) connectPage()
  } catch (cause) { handleError(cause) } finally {
    if (requestVersion === historyVersion) historyLoading = false
    if (version === pageVersion) {
      loading.value = false
      if (currentPage?.ready && visibilityNeedsRefresh && !document.hidden) refreshVisiblePage()
    }
  }
}

async function changeHours(value) {
  const next = Number(value)
  if (!allowedHours.includes(next) || next === hours.value || currentPage?.type !== 'detail') return
  hours.value = next
  const page = currentPage
  const requestVersion = ++historyVersion
  historyLoading = true
  try {
    const rows = await fetchHistory(bases[page.baseIndex], page.baseIndex, page.id, next, configs[page.baseIndex]?.turnstile_enabled === true)
    if (currentPage === page && requestVersion === historyVersion) history.value = Array.isArray(rows) ? rows : []
  } catch (cause) { if (currentPage === page && requestVersion === historyVersion) handleError(cause) }
  finally { if (requestVersion === historyVersion) historyLoading = false }
}

function onVisibility() {
  ++visibilityVersion
  if (document.hidden) {
    visibilityNeedsRefresh = true
    clearTimeout(clockTimer)
    stopSockets()
    connection.value = 'paused'
    return
  }
  scheduleOnlineClock(true)
  if (!currentPage?.ready || turnstileNeeded.value || loading.value) return
  refreshVisiblePage()
}

async function refreshVisiblePage() {
  const visibility = visibilityVersion
  const page = currentPage
  visibilityNeedsRefresh = false
  try {
    if (page.type === 'dashboard') {
      const results = await Promise.all(bases.map((base, index) => fetchServers(base, index, configs[index]?.turnstile_enabled === true)))
      if (currentPage !== page || document.hidden || visibility !== visibilityVersion) return
      applyDashboard(results)
    } else {
      const server = await fetchServer(bases[page.baseIndex], page.baseIndex, page.id, configs[page.baseIndex]?.turnstile_enabled === true)
      if (currentPage !== page || document.hidden || visibility !== visibilityVersion) return
      detail.value = server
      scheduleOnlineClock(true)
    }
    connectPage()
  } catch (cause) { handleError(cause) }
}

function closePage() {
  pageVersion += 1
  historyVersion += 1
  historyLoading = false
  currentPage = null
  clearTimeout(clockTimer)
  stopSockets()
}

function verifyTurnstile() {
  clearVerified(bases[verifyIndex], verifyIndex)
  error.value = 'Turnstile verification requires a reusable credential from the server. This backend issues it only through an additional /api/config request, which this theme is configured not to make.'
}

function continueLive() {
  timedOut = false
  timeoutPrompt.value = false
  connectPage()
}

function dismissTimeout() {
  timeoutPrompt.value = false
}

async function saveOptions(options) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new Error('Invalid theme options')
  try {
    const result = await saveThemeOptions(bases[0], 0, options, configs[0]?.turnstile_enabled === true)
    config.value = { ...config.value, theme_options: result.theme_options || options }
    return result
  } catch (cause) { handleError(cause); throw cause }
}

export const monitor = { config, detailConfig, clock, servers, stats, sysConfig, loading, error, connection, turnstileNeeded, turnstileSiteKey, detail, history, hours, timeoutPrompt, init, openDashboard, openDetail, changeHours, closePage, verifyTurnstile, continueLive, dismissTimeout, saveOptions }
