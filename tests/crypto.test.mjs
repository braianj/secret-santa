import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createKeys, encryptFor, encryptAllPadded, decryptWith, isValidPub } from '../crypto.js'
import { parseCodes, codeFor, PUB_RE, BLOB_RE } from '../state.js'

const data = { g: 'Begoña', r: 'José 🎄', n: 'Familia', b: '$20.000', d: '2026-12-24' }

test('only the owner key opens a result', async () => {
  const ana = await createKeys()
  const beto = await createKeys()
  assert.match(ana.pub, PUB_RE)
  const blob = await encryptFor(ana.pub, data)
  assert.match(blob, BLOB_RE)
  assert.ok(!blob.includes('Jos'))
  assert.deepEqual(await decryptWith(ana.privateJwk, blob), data)
  assert.equal(await decryptWith(beto.privateJwk, blob), null)
})

test('padded results all have the same length and still decrypt', async () => {
  const keys = await Promise.all([1, 2, 3].map(() => createKeys()))
  const names = ['Al', 'Maximiliano Fernández', 'Bea 🎄']
  const blobs = await encryptAllPadded(keys.map((k, i) => ({ pub: k.pub, data: { ...data, r: names[i] } })))
  assert.equal(new Set(blobs.map(b => b.length)).size, 1)
  for (const [i, k] of keys.entries()) assert.equal((await decryptWith(k.privateJwk, blobs[i])).r, names[i])
})

test('refuses a pad size smaller than the data', async () => {
  const k = await createKeys()
  await assert.rejects(encryptFor(k.pub, data, 10), RangeError)
})

test('the same data encrypts differently each time', async () => {
  const k = await createKeys()
  assert.notEqual(await encryptFor(k.pub, data), await encryptFor(k.pub, data))
})

test('tampered, truncated or garbage blobs return null', async () => {
  const k = await createKeys()
  const blob = await encryptFor(k.pub, data)
  const flipped = blob.slice(0, -5) + (blob.at(-5) === 'A' ? 'B' : 'A') + blob.slice(-4)
  for (const bad of [flipped, blob.slice(0, 100), '', 'abc', '!!!']) assert.equal(await decryptWith(k.privateJwk, bad), null)
  assert.equal(await decryptWith({ kty: 'EC' }, blob), null)
})

test('validates public keys', async () => {
  const k = await createKeys()
  assert.equal(await isValidPub(k.pub), true)
  for (const bad of [undefined, '', 'x'.repeat(87), k.pub.slice(1), k.pub + 'A']) assert.equal(await isValidPub(bad), false)
  await assert.rejects(encryptFor('A'.repeat(87), data))
})

test('extracts codes from pasted WhatsApp messages', async () => {
  const a = await createKeys()
  const b = await createKeys()
  const text = `[1/12 10:02] Ana: 🔑 Mi código para el Amigo Invisible "Familia" (Ana):\n${codeFor('g1', 'p1', a.pub)}\n[1/12 10:05] Beto: 🔑 ...:\n${codeFor('g2', 'p9', b.pub)}`
  assert.deepEqual(parseCodes(text), [
    { gid: 'g1', pid: 'p1', pub: a.pub },
    { gid: 'g2', pid: 'p9', pub: b.pub },
  ])
})

test('ignores truncated, oversized or malformed codes', async () => {
  const { pub } = await createKeys()
  assert.deepEqual(parseCodes(''), [])
  assert.deepEqual(parseCodes(null), [])
  assert.deepEqual(parseCodes(codeFor('g1', 'p1', pub.slice(0, 80))), [])
  assert.deepEqual(parseCodes(codeFor('g1', 'p1', pub) + 'XYZ'), [])
  assert.deepEqual(parseCodes(codeFor('G1"', 'p1', pub)), [])
})
