const VERIFIED_KEY = 'turnstile_verified'

function verifiedKey(base, index) {
  return index === 0 ? VERIFIED_KEY : `${VERIFIED_KEY}:${base}`
}

export function getVerified(base, index) {
  return localStorage.getItem(verifiedKey(base, index)) || ''
}

export function clearVerified(base, index) {
  localStorage.removeItem(verifiedKey(base, index))
}

export async function request(base, index, path, options = {}) {
  const headers = {}
  const jwt = localStorage.getItem('jwt_token')
  if (jwt) headers.Authorization = `Bearer ${jwt}`
  if (options.turnstileEnabled) {
    const verified = getVerified(base, index)
    if (verified) headers['X-Turnstile-Verified'] = verified
    else if (options.turnstileToken) headers['X-Turnstile-Token'] = options.turnstileToken
  }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch(`${base}${path}`, {
    method: options.method || 'GET',
    headers,
    credentials: 'include',
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  })
  if (response.status === 401) {
    localStorage.removeItem('jwt_token')
    window.location.assign(`${new URL(base).origin}/admin#/admin`)
    throw new Error('Unauthorized')
  }
  if (response.status === 403) {
    clearVerified(base, index)
    const error = new Error('Turnstile verification required')
    error.status = 403
    error.baseIndex = index
    throw error
  }
  if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`)
  const data = await response.json()
  if (options.turnstileEnabled && data?.turnstile_verified) {
    localStorage.setItem(verifiedKey(base, index), data.turnstile_verified)
  }
  return data
}
