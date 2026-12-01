export class DrawError extends Error {}

const MAX_STEPS = 500000

function shuffle(list, rng) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * Assigns every participant a different receiver.
 * @param {string[]} ids participant ids
 * @param {Array<[string, string]>} exclusions directional pairs [giver, receiver] that must not happen
 * @param {() => number} rng
 * @returns {Record<string, string>} giver id -> receiver id
 */
export function draw(ids, exclusions = [], rng = Math.random) {
  if (new Set(ids).size !== ids.length) throw new DrawError('Hay participantes repetidos.')
  if (ids.length < 2) throw new DrawError('Hacen falta al menos 2 participantes.')

  const banned = new Set(exclusions.map(([g, r]) => `${g}>${r}`))
  // Most constrained givers first keeps the backtracking short.
  const givers = shuffle(ids, rng)
    .map(g => ({ g, options: shuffle(ids.filter(r => r !== g && !banned.has(`${g}>${r}`)), rng) }))
    .sort((a, b) => a.options.length - b.options.length)

  const taken = new Set()
  const result = {}
  let steps = 0

  const assign = i => {
    if (i === givers.length) return true
    if (++steps > MAX_STEPS) throw new DrawError('Demasiadas exclusiones: no se encontró un sorteo posible.')
    const { g, options } = givers[i]
    for (const r of options) {
      if (taken.has(r)) continue
      taken.add(r)
      result[g] = r
      if (assign(i + 1)) return true
      taken.delete(r)
      delete result[g]
    }
    return false
  }

  if (!assign(0)) throw new DrawError('Con esas exclusiones no hay forma de sortear. Sacá alguna.')
  return result
}
