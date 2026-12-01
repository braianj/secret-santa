// Invite links carry their own (non-secret) data, so no server is needed. The bytes are
// masked with a random salt only so they are not readable at a glance in a chat preview;
// this is not encryption. Results use crypto.js instead.

export const toB64Url = bytes =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export const fromB64Url = s => {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0))
}

export function encode(data, salt = crypto.getRandomValues(new Uint8Array(4))) {
  const body = new TextEncoder().encode(JSON.stringify(data))
  const out = new Uint8Array(salt.length + body.length)
  out.set(salt)
  body.forEach((b, i) => (out[salt.length + i] = b ^ salt[i % salt.length]))
  return toB64Url(out)
}

/** @returns {object|null} null when the payload is missing, corrupted or not an object */
export function decode(payload) {
  try {
    const bytes = fromB64Url(payload)
    if (bytes.length < 5) return null
    const salt = bytes.slice(0, 4)
    const body = bytes.slice(4).map((b, i) => b ^ salt[i % 4])
    const data = JSON.parse(new TextDecoder().decode(body))
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null
  } catch {
    return null
  }
}
