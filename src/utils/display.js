export function bytes(value, suffix = '') {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  let size = Math.abs(n)
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  let index = 0
  while (size >= 1024 && index < units.length - 1) { size /= 1024; index++ }
  return `${n < 0 ? '-' : ''}${size >= 100 || index === 0 ? size.toFixed(0) : size.toFixed(1)} ${units[index]}${suffix}`
}
export function percent(used, total) {
  return Number(total) > 0 ? Math.max(0, Math.min(100, Number(used || 0) / Number(total) * 100)) : 0
}
export function online(server) {
  let updated = Number(server.last_updated)
  if (updated > 0 && updated < 1e10) updated *= 1000
  return updated > 0 && Date.now() - updated < 300000
}
export function probe(value, unit) {
  if (value === false || value === undefined || value === 'false') return null
  if (value === null) return 'Timeout'
  const n = Number(value)
  return Number.isFinite(n) ? `${n}${unit}` : null
}
