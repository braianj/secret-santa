import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sanitize } from '../state.js'

const good = () => ({
  activeId: 'g1',
  groups: [
    {
      id: 'g1',
      name: 'Familia',
      budget: '$20.000',
      date: '2026-12-24',
      participants: [
        { id: 'a1', name: 'Ana', phone: '+54 9 11 5555-0100' },
        { id: 'b2', name: 'Beto', phone: '' },
      ],
      exclusions: [['a1', 'b2']],
      result: { a1: 'b2', b2: 'a1' },
      links: { a1: 'abc_-1', b2: 'xyz' },
      sent: { a1: true },
    },
  ],
})

test('keeps a valid backup intact', () => {
  const s = sanitize(good())
  assert.equal(s.activeId, 'g1')
  assert.equal(s.groups[0].participants[0].phone, '5491155550100')
  assert.deepEqual(s.groups[0].result, { a1: 'b2', b2: 'a1' })
  assert.deepEqual(s.groups[0].sent, { a1: true })
})

test('rejects non-backups', () => {
  for (const bad of [null, 'x', [], {}, { groups: [] }, { groups: [{ id: '"><img>' }] }]) assert.equal(sanitize(bad), null)
})

test('drops ids that could break out of HTML attributes', () => {
  const d = good()
  d.groups[0].participants.push({ id: '" onmouseover="x', name: 'Mal' })
  d.groups.push({ id: 'x"><script>', name: 'G' })
  const s = sanitize(d)
  assert.equal(s.groups.length, 1)
  assert.deepEqual(s.groups[0].participants.map(p => p.id), ['a1', 'b2'])
})

test('drops exclusions and results pointing to unknown people', () => {
  const d = good()
  d.groups[0].exclusions.push(['a1', 'zz'], ['a1', 'a1'], 'junk')
  d.groups[0].result = { a1: 'zz', b2: 'a1' }
  const g = sanitize(d).groups[0]
  assert.deepEqual(g.exclusions, [['a1', 'b2']])
  assert.equal(g.result, null, 'incomplete draw is discarded')
  assert.deepEqual(g.links, {})
})

test('discards a draw whose links are malformed', () => {
  const d = good()
  d.groups[0].links.b2 = 'javascript:alert(1)'
  assert.equal(sanitize(d).groups[0].result, null)
})

test('falls back to the first group when activeId is unknown, and coerces bad fields', () => {
  const d = good()
  d.activeId = 'nope'
  d.groups[0].date = '24/12'
  d.groups[0].budget = 123
  const s = sanitize(d)
  assert.equal(s.activeId, 'g1')
  assert.equal(s.groups[0].date, '')
  assert.equal(s.groups[0].budget, '')
})
