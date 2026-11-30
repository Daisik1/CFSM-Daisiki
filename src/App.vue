<script setup>
import { computed, ref, watch } from 'vue'
import { Activity, LayoutDashboard, Settings, Radio, X } from 'lucide-vue-next'
import { monitor } from './composables/useMonitor.js'
import { getApiBases } from './utils/config.js'
import { useI18n } from './utils/i18n.js'

const { config, connection, error, turnstileNeeded, turnstileSiteKey, timeoutPrompt } = monitor
const settingsOpen = ref(false)
const density = ref('comfortable')
const accent = ref('blue')
const saving = ref(false)
const turnstileElement = ref(null)
const adminUrl = `${new URL(getApiBases()[0]).origin}/admin#/admin`
const { language, t } = useI18n()
const title = computed(() => config.value?.site_title || document.title || 'Server Monitor')
const status = computed(() => ({ connected: t.value.realtime, connecting: t.value.connecting, paused: t.value.paused, timeout: t.value.paused, disconnected: t.value.disconnected }[connection.value] || ''))
watch(config, value => {
  if (!value) return
  document.title = value.site_title || document.title || 'Server Monitor'
  document.documentElement.lang = language.value
  const theme = value.preferred_theme || 'auto'
  document.documentElement.dataset.theme = theme === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme
  const options = value.theme_options && !Array.isArray(value.theme_options) ? value.theme_options : {}
  density.value = options.density === 'compact' ? 'compact' : 'comfortable'
  accent.value = ['blue', 'teal', 'indigo'].includes(options.accent) ? options.accent : 'blue'
  const background = value.background_image || document.querySelector('meta[name="backgroundImage"]')?.content
  if (background) document.body.style.backgroundImage = `url(${JSON.stringify(background)})`
}, { immediate: true })
watch([density, accent], () => {
  document.documentElement.dataset.density = density.value
  document.documentElement.dataset.accent = accent.value
}, { immediate: true })

let widget
let scriptPromise
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve()
  if (!scriptPromise) scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.onload = resolve
    script.onerror = () => reject(new Error('Turnstile failed to load'))
    document.head.appendChild(script)
  })
  return scriptPromise
}
watch(turnstileNeeded, async needed => {
  if (!needed) {
    if (widget !== undefined && window.turnstile) window.turnstile.remove(widget)
    widget = undefined
    return
  }
  try {
    await loadTurnstile()
    if (!turnstileNeeded.value || !turnstileElement.value) return
    widget = window.turnstile.render(turnstileElement.value, {
      sitekey: turnstileSiteKey.value,
      callback: token => monitor.verifyTurnstile(token),
      'error-callback': () => { error.value = 'Turnstile verification failed' }
    })
  } catch (e) { error.value = e.message }
}, { flush: 'post' })
async function save() {
  saving.value = true
  try {
    await monitor.saveOptions({ ...(config.value?.theme_options || {}), density: density.value, accent: accent.value })
    settingsOpen.value = false
  } catch { /* The monitor displays the request error. */ } finally { saving.value = false }
}
</script>

<template>
  <div class="app-shell">
    <header class="topbar">
      <div class="topbar-inner">
        <RouterLink to="/" class="brand"><span class="brand-mark"><Activity :size="20" /></span><span>{{ title }}</span></RouterLink>
        <div class="header-actions">
          <button v-if="connection === 'timeout' && !timeoutPrompt" class="button" @click="monitor.continueLive()">{{ t.resumeLive }}</button><span v-else class="live-indicator"><span class="status-dot" :class="connection === 'connected' ? 'online' : 'offline'"></span>{{ status }}</span>
          <button class="icon-button" :title="t.themeSettings" @click="settingsOpen = true"><Settings :size="19" /></button>
          <a class="admin-link" :href="adminUrl">{{ t.admin }}</a>
        </div>
      </div>
    </header>
    <div class="nav-bar"><div class="container nav-inner"><RouterLink to="/" class="nav-active"><LayoutDashboard :size="17" /> {{ t.overview }}</RouterLink></div></div>
    <main class="container main-content">
      <div v-if="error" class="notice error-notice" role="alert">{{ error }}</div>
      <div v-if="turnstileNeeded" class="verification"><h2>{{ t.securityVerification }}</h2><div ref="turnstileElement"></div></div>
      <RouterView v-else />
    </main>
    <footer class="footer"><div class="container footer-inner"><span>Powered by <a href="https://github.com/huilang-me/CF-Server-Monitor/" :title="config?.version || ''" target="_blank" rel="noopener noreferrer">CF Server Monitor</a></span><span><Radio :size="14" /> {{ status }}</span></div></footer>
    <div v-if="timeoutPrompt" class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true"><h2>{{ t.liveConnectionTimeoutTitle }}</h2><p>{{ t.liveConnectionTimeoutMessage }}</p><div class="modal-actions"><button class="button" @click="monitor.dismissTimeout()">{{ t.notNow }}</button><button class="button primary" @click="monitor.continueLive()">{{ t.continueConnection }}</button></div></div></div>
    <div v-if="settingsOpen" class="modal-backdrop" @click.self="settingsOpen = false"><div class="modal" role="dialog" aria-modal="true"><div class="modal-heading"><h2>{{ t.themeSettings }}</h2><button class="icon-button" :title="t.close" @click="settingsOpen = false"><X :size="19" /></button></div><label>{{ t.cardDensity }}<select v-model="density"><option value="comfortable">{{ t.comfortable }}</option><option value="compact">{{ t.compact }}</option></select></label><label>{{ t.accentColor }}<select v-model="accent"><option value="blue">{{ t.blue }}</option><option value="teal">{{ t.teal }}</option><option value="indigo">{{ t.indigo }}</option></select></label><div class="modal-actions"><button class="button" @click="settingsOpen = false">{{ t.cancel }}</button><button class="button primary" :disabled="saving" @click="save">{{ t.save }}</button></div></div></div>
  </div>
</template>
