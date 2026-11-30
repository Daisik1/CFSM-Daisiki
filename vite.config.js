import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const escapeHtml = value => String(value || '').replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

export default defineConfig({
  base: './',
  plugins: [vue(), {
    name: 'runtime-meta',
    transformIndexHtml(html) {
      for (const name of ['API_BASE', 'TITLE', 'BACKGROUND_IMAGE']) {
        html = html.replaceAll(`%${name}%`, escapeHtml(process.env[name]))
      }
      const api = process.env.CSP_API || ''
      const staticSources = process.env.CSP_STATIC || ''
      if (api || staticSources) {
        const policy = `default-src 'self'; connect-src 'self' https://challenges.cloudflare.com ${api}; img-src 'self' data: ${staticSources}; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com`
        html = html.replace('</head>', `<meta http-equiv="Content-Security-Policy" content="${escapeHtml(policy)}">\n  </head>`)
      }
      return html
    }
  }]
})
