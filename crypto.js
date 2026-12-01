// Each participant's device creates an ECDH P-256 key pair when they open their invite and
// keeps the private half in its own storage. The organizer only ever holds public keys, so
// a result encrypted for a participant can be read on that participant's device and nowhere
// else (ECIES: ephemeral ECDH + AES-GCM).

import { toB64Url, fromB64Url } from './codec.js'
import { PUB_RE } from './state.js'

const subtle = globalThis.crypto.subtle
const EC = { name: 'ECDH', namedCurve: 'P-256' }
const EPH = 65
const IV = 12

const importPub = pub => subtle.importKey('raw', fromB64Url(pub), EC, false, [])
const aesKey = (priv, pub) =>
  subtle.deriveKey({ name: 'ECDH', public: pub }, priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])

/** @returns {Promise<{privateJwk: JsonWebKey, pub: string}>} */
export async function createKeys() {
  const kp = await subtle.generateKey(EC, true, ['deriveKey'])
  return {
    privateJwk: await subtle.exportKey('jwk', kp.privateKey),
    pub: toB64Url(await subtle.exportKey('raw', kp.publicKey)),
  }
}

export async function isValidPub(pub) {
  if (typeof pub !== 'string' || !PUB_RE.test(pub)) return false
  try {
    await importPub(pub)
    return true
  } catch {
    return false
  }
}

const plainBytes = data => new TextEncoder().encode(JSON.stringify(data))

/**
 * Encrypts one result per giver, all padded to the same length. Ciphertext length would
 * otherwise reveal the receiver's name length to whoever holds the links (the organizer).
 * @param {Array<{pub: string, data: object}>} items
 * @returns {Promise<string[]>}
 */
export async function encryptAllPadded(items) {
  const size = Math.max(...items.map(i => plainBytes(i.data).length))
  return Promise.all(items.map(i => encryptFor(i.pub, i.data, size)))
}

export async function encryptFor(pub, data, padTo = 0) {
  const body = plainBytes(data)
  if (body.length > padTo && padTo) throw new RangeError('padTo is smaller than the data')
  // Trailing spaces are valid JSON whitespace, so decrypt needs no unpadding step.
  const plain = new Uint8Array(Math.max(body.length, padTo)).fill(0x20)
  plain.set(body)
  const eph = await subtle.generateKey(EC, true, ['deriveKey'])
  const key = await aesKey(eph.privateKey, await importPub(pub))
  const iv = crypto.getRandomValues(new Uint8Array(IV))
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, plain))
  const out = new Uint8Array(EPH + IV + ct.length)
  out.set(new Uint8Array(await subtle.exportKey('raw', eph.publicKey)))
  out.set(iv, EPH)
  out.set(ct, EPH + IV)
  return toB64Url(out)
}

/** @returns {Promise<object|null>} null when the key is wrong or the blob was tampered with */
export async function decryptWith(privateJwk, blob) {
  try {
    const bytes = fromB64Url(blob)
    if (bytes.length < EPH + IV + 16) return null
    const priv = await subtle.importKey('jwk', privateJwk, EC, false, ['deriveKey'])
    const key = await aesKey(priv, await subtle.importKey('raw', bytes.slice(0, EPH), EC, false, []))
    const pt = await subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(EPH, EPH + IV) }, key, bytes.slice(EPH + IV))
    const data = JSON.parse(new TextDecoder().decode(pt))
    return data && typeof data === 'object' ? data : null
  } catch {
    return null
  }
}
