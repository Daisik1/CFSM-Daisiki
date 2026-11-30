export function getApiBases() {
  const value = document.querySelector('meta[name="apiBase"]')?.content || ''
  const bases = value.split(',').map(item => item.trim().replace(/\/+$/, '')).filter(Boolean)
  return bases.length ? [...new Set(bases)] : [window.location.origin]
}
