export const digits = s => String(s ?? '').replace(/\D/g, '')

export const ID_RE = /^[a-z0-9]{1,16}$/
// Raw uncompressed P-256 public key: 65 bytes -> 87 base64url chars.
export const PUB_RE = /^[A-Za-z0-9_-]{87}$/
export const BLOB_RE = /^[A-Za-z0-9_-]{120,4000}$/

const str = v => (typeof v === 'string' ? v.slice(0, 200) : '')
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v)

/** Code a participant sends back to the organizer: SS1.<groupId>.<participantId>.<publicKey> */
export const codeFor = (gid, pid, pub) => `SS1.${gid}.${pid}.${pub}`

/** Finds every participant code inside free text (pasted WhatsApp messages). */
export function parseCodes(text) {
  const re = /SS1\.([a-z0-9]{1,16})\.([a-z0-9]{1,16})\.([A-Za-z0-9_-]{87})(?![A-Za-z0-9_-])/g
  return [...String(text ?? '').matchAll(re)].map(([, gid, pid, pub]) => ({ gid, pid, pub }))
}

/** Rebuilds state from untrusted JSON (backup file or storage), keeping only well-formed fields. */
export function sanitize(data) {
  if (!isObj(data) || !Array.isArray(data.groups)) return null
  const groups = data.groups.filter(g => isObj(g) && ID_RE.test(g.id)).map(g => {
    const participants = (Array.isArray(g.participants) ? g.participants : [])
      .filter(p => isObj(p) && ID_RE.test(p.id) && str(p.name).trim())
      .map(p => ({
        id: p.id,
        name: str(p.name).trim(),
        phone: digits(str(p.phone)),
        pub: typeof p.pub === 'string' && PUB_RE.test(p.pub) ? p.pub : '',
      }))
    const known = new Set(participants.map(p => p.id))
    const exclusions = (Array.isArray(g.exclusions) ? g.exclusions : []).filter(
      e => Array.isArray(e) && e.length === 2 && known.has(e[0]) && known.has(e[1]) && e[0] !== e[1],
    )
    const pick = (obj, ok) =>
      Object.fromEntries(Object.entries(isObj(obj) ? obj : {}).filter(([k, v]) => known.has(k) && ok(v)))
    let links = pick(g.links, v => typeof v === 'string' && BLOB_RE.test(v))
    const drawn =
      g.drawn === true && participants.length >= 2 && participants.every(p => p.pub && links[p.id])
    if (!drawn) links = {}
    return {
      id: g.id,
      name: str(g.name),
      budget: str(g.budget),
      date: /^\d{4}-\d{2}-\d{2}$/.test(g.date) ? g.date : '',
      participants,
      exclusions,
      drawn,
      links,
      sent: drawn ? pick(g.sent, v => v === true) : {},
    }
  })
  if (!groups.length) return null
  return {
    orgPhone: digits(str(data.orgPhone)),
    groups,
    activeId: groups.some(g => g.id === data.activeId) ? data.activeId : groups[0].id,
  }
}
