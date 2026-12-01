import { test } from 'node:test'
import assert from 'node:assert/strict'
import { draw, DrawError } from '../draw.js'
import { encode, decode } from '../codec.js'

const seeded = seed => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

test('everyone gives once, receives once, never to themselves', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f']
  for (let s = 1; s < 50; s++) {
    const res = draw(ids, [], seeded(s))
    assert.deepEqual(Object.keys(res).sort(), ids)
    assert.deepEqual(Object.values(res).sort(), ids)
    for (const g of ids) assert.notEqual(res[g], g)
  }
})

test('respects exclusions', () => {
  const ids = ['a', 'b', 'c', 'd']
  const ex = [['a', 'b'], ['b', 'a'], ['c', 'd'], ['d', 'c']]
  for (let s = 1; s < 50; s++) {
    const res = draw(ids, ex, seeded(s))
    for (const [g, r] of ex) assert.notEqual(res[g], r)
  }
})

test('two people draw each other', () => {
  assert.deepEqual(draw(['a', 'b']), { a: 'b', b: 'a' })
})

test('fails with fewer than 2 participants', () => {
  assert.throws(() => draw([]), DrawError)
  assert.throws(() => draw(['a']), DrawError)
})

test('fails on duplicate ids', () => {
  assert.throws(() => draw(['a', 'a', 'b']), DrawError)
})

test('fails when exclusions make it impossible', () => {
  assert.throws(() => draw(['a', 'b'], [['a', 'b']]), DrawError)
  // c is excluded from giving to anyone
  assert.throws(() => draw(['a', 'b', 'c'], [['c', 'a'], ['c', 'b']]), DrawError)
})

test('codec round-trips unicode and hides the plain text', () => {
  const data = { g: 'Begoña', r: 'José 🎄', n: 'Familia', b: '$20.000', d: '2026-12-24' }
  const p = encode(data)
  assert.deepEqual(decode(p), data)
  assert.ok(!p.includes('Jos'))
  assert.notEqual(encode(data), encode(data), 'random salt')
})

test('codec rejects garbage and non-objects', () => {
  for (const bad of ['', 'abc', '!!!', encode('str'), encode([1, 2]), encode(null)]) assert.equal(decode(bad), null)
})
