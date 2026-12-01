export const digits = s => String(s ?? '').replace(/\D/g, '')

const ID = /^[a-z0-9]{1,16}$/
const str = v => (typeof v === 'string' ? v.slice(0, 200) : '')
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v)

/** Rebuilds state from untrusted JSON (backup file or storage), keeping only well-formed fields. */
export function sanitize(data) {
  if (!isObj(data) || !Array.isArray(data.groups)) return null
  const groups = data.groups.filter(g => isObj(g) && ID.test(g.id)).map(g => {
    const participants = (Array.isArray(g.participants) ? g.participants : [])
      .filter(p => isObj(p) && ID.test(p.id) && str(p.name).trim())
      .map(p => ({ id: p.id, name: str(p.name).trim(), phone: digits(str(p.phone)) }))
    const known = new Set(participants.map(p => p.id))
    const exclusions = (Array.isArray(g.exclusions) ? g.exclusions : []).filter(
      e => Array.isArray(e) && e.length === 2 && known.has(e[0]) && known.has(e[1]) && e[0] !== e[1],
    )
    const pick = (obj, ok) => Object.fromEntries(Object.entries(isObj(obj) ? obj : {}).filter(([k, v]) => known.has(k) && ok(v)))
    let result = isObj(g.result) ? pick(g.result, v => known.has(v)) : null
    let links = pick(g.links, v => typeof v === 'string' && /^[A-Za-z0-9_-]+$/.test(v))
    if (result && (Object.keys(result).length !== known.size || Object.keys(links).length !== known.size)) {
      result = null
      links = {}
    }
    return {
      id: g.id,
      name: str(g.name),
      budget: str(g.budget),
      date: /^\d{4}-\d{2}-\d{2}$/.test(g.date) ? g.date : '',
      participants,
      exclusions,
      result,
      links,
      sent: pick(g.sent, v => v === true),
    }
  })
  if (!groups.length) return null
  return { groups, activeId: groups.some(g => g.id === data.activeId) ? data.activeId : groups[0].id }
}
