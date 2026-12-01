import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sanitize } from '../state.js'

const PUB_A = 'B' + 'a'.repeat(86)
const PUB_B = 'B' + 'b'.repeat(86)
const BLOB = 'x'.repeat(150)

const good = () => ({
  orgPhone: '+54 9 11 5555-0100',
  activeId: 'g1',
  groups: [
    {
      id: 'g1',
      name: 'Familia',
      budget: '$20.000',
      date: '2026-12-24',
      participants: [
        { id: 'a1', name: 'Ana', phone: '+54 9 11 5555-0101', pub: PUB_A },
        { id: 'b2', name: 'Beto', phone: '', pub: PUB_B },
      ],
      exclusions: [['a1', 'b2']],
      drawn: true,
      links: { a1: BLOB, b2: BLOB },
      sent: { a1: true },
    },
  ],
})

test('keeps a valid backup intact', () => {
  const s = sanitize(good())
  const g = s.groups[0]
  assert.equal(s.orgPhone, '5491155550100')
  assert.equal(g.participants[0].phone, '5491155550101')
  assert.equal(g.drawn, true)
  assert.deepEqual(g.links, { a1: BLOB, b2: BLOB })
  assert.deepEqual(g.sent, { a1: true })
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

test('drops malformed public keys and exclusions to unknown people', () => {
  const d = good()
  d.groups[0].participants[1].pub = 'not-a-key'
  d.groups[0].exclusions.push(['a1', 'zz'], ['a1', 'a1'], 'junk')
  const g = sanitize(d).groups[0]
  assert.equal(g.participants[1].pub, '')
  assert.deepEqual(g.exclusions, [['a1', 'b2']])
})

test('discards a draw that is incomplete, has bad links or lacks keys', () => {
  const variants = [
    d => delete d.groups[0].links.b2,
    d => (d.groups[0].links.b2 = 'javascript:alert(1)'),
    d => (d.groups[0].participants[0].pub = ''),
    d => (d.groups[0].drawn = 'yes'),
  ]
  for (const mutate of variants) {
    const d = good()
    mutate(d)
    const g = sanitize(d).groups[0]
    assert.equal(g.drawn, false)
    assert.deepEqual(g.links, {})
    assert.deepEqual(g.sent, {})
  }
})

test('v1 backups keep participants but lose the plain-text draw', () => {
  const v1 = {
    activeId: 'g1',
    groups: [
      {
        id: 'g1',
        name: 'Familia',
        participants: [{ id: 'a1', name: 'Ana' }, { id: 'b2', name: 'Beto' }],
        exclusions: [],
        result: { a1: 'b2', b2: 'a1' },
        links: { a1: 'short', b2: 'short' },
      },
    ],
  }
  const g = sanitize(v1).groups[0]
  assert.equal(g.participants.length, 2)
  assert.equal(g.drawn, false)
  assert.equal('result' in g, false)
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
