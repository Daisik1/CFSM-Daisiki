import { request } from './http'

export const fetchConfig = (base, index) => request(base, index, '/api/config')
export const fetchServers = (base, index, enabled) => request(base, index, '/api/servers', { turnstileEnabled: enabled })
export const fetchServer = (base, index, id, enabled) => request(base, index, `/api/server?id=${encodeURIComponent(id)}`, { turnstileEnabled: enabled })
export const fetchHistory = (base, index, id, hours, enabled) => request(base, index, `/api/history/all?id=${encodeURIComponent(id)}&hours=${hours}`, { turnstileEnabled: enabled })
export const saveThemeOptions = (base, index, options, enabled) => request(base, index, '/api/theme_options', {
  method: 'POST', body: { theme_options: options }, turnstileEnabled: enabled
})
