import { draw, DrawError } from './draw.js'
import { encode, decode } from './codec.js'
import { createKeys, encryptAllPadded, decryptWith, isValidPub } from './crypto.js'
import { sanitize, digits, parseCodes, codeFor, ID_RE } from './state.js'

const STATE_KEY = 'secret-santa:v2'
const LEGACY_STATE_KEY = 'secret-santa:v1'
const KEYS_KEY = 'secret-santa:keys'
const app = document.getElementById('app')

const esc = s =>
  String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const uid = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')
const base = () => `${location.origin}${location.pathname}`
const wa = (phone, text) => `https://wa.me/${digits(phone)}?text=${encodeURIComponent(text)}`

function readJson(key) {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

// ---------- organizer state ----------

const newGroup = name => ({ id: uid(), name, budget: '', date: '', participants: [], exclusions: [], drawn: false, links: {}, sent: {} })

function load() {
  // v1 had plain-text results: participants and exclusions survive, the draw does not.
  const s = sanitize(readJson(STATE_KEY)) ?? sanitize(readJson(LEGACY_STATE_KEY))
  if (s) return s
  const groups = [newGroup('Familia'), newGroup('Amigos')]
  return { orgPhone: '', groups, activeId: groups[0].id }
}

let state = load()
let error = ''
let notice = ''

function save() {
  if (!writeJson(STATE_KEY, state)) error = 'No se pudo guardar en este navegador. Exportá un backup para no perder los datos.'
}

const active = () => state.groups.find(g => g.id === state.activeId) ?? state.groups[0]
const byId = (g, id) => g.participants.find(p => p.id === id)
const nameOf = (g, id) => byId(g, id)?.name ?? '?'

const inviteUrl = (g, p) => `${base()}#i=${encode({ g: g.id, p: p.id, n: g.name, u: p.name, o: state.orgPhone })}`
const resultUrl = (g, p) => `${base()}#r=${g.id}.${p.id}.${g.links[p.id]}`

const inviteMessage = (g, p) =>
  [
    `¡Hola ${p.name}! 🎅 Te sumo al Amigo Invisible "${g.name}".`,
    `Abrí este link y mandame el código que te aparece:`,
    inviteUrl(g, p),
    ``,
    `Ojo: el resultado lo vas a poder abrir solo en este mismo celular.`,
  ].join('\n')

const resultMessage = (g, p) =>
  [
    `¡${p.name}, ya salió el sorteo del Amigo Invisible "${g.name}"! 🎁`,
    `Abrilo en el mismo celular donde abriste la invitación (nadie más puede verlo, ni yo):`,
    resultUrl(g, p),
  ].join('\n')

// ---------- admin view ----------

function renderAdmin() {
  const g = active()
  const locked = g.drawn
  const ps = g.participants
  const missing = ps.filter(p => !p.pub)
  const options = ps.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')

  app.innerHTML = `
    <header class="top"><h1>🎅 Amigo Invisible</h1></header>

    <nav class="tabs">
      ${state.groups
        .map(x => `<button class="tab ${x.id === g.id ? 'on' : ''}" data-action="tab" data-id="${esc(x.id)}">${esc(x.name || 'Sin nombre')}</button>`)
        .join('')}
      <button class="tab add" data-action="add-group">+ Grupo</button>
    </nav>

    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
    ${notice ? `<p class="notice" role="status">${esc(notice)}</p>` : ''}

    <section class="card">
      <h2>Grupo</h2>
      <div class="grid3">
        <label>Nombre<input data-field="name" value="${esc(g.name)}" ${locked ? 'disabled' : ''}></label>
        <label>Presupuesto<input data-field="budget" value="${esc(g.budget)}" placeholder="ej. $20.000" ${locked ? 'disabled' : ''}></label>
        <label>Fecha del intercambio<input type="date" data-field="date" value="${esc(g.date)}" ${locked ? 'disabled' : ''}></label>
      </div>
      <label class="mt">Tu WhatsApp (ahí te llegan los códigos)
        <input data-global="orgPhone" inputmode="tel" value="${esc(state.orgPhone)}" placeholder="con código de país: 54 9 11 5555 0100">
      </label>
      ${state.groups.length > 1 ? `<button class="link danger" data-action="del-group">Eliminar grupo</button>` : ''}
    </section>

    <section class="card">
      <h2>Participantes <span class="muted">(${ps.length})</span></h2>
      ${
        locked
          ? ''
          : `<ol class="steps muted">
              <li>Agregá a cada uno y mandale la invitación.</li>
              <li>Cada uno abre su link y te devuelve un mensaje con su código.</li>
              <li>Pegá esos mensajes en "Códigos recibidos", abajo.</li>
              <li>Cuando todos tengan 🔑, sorteá.</li>
            </ol>`
      }
      <ul class="list">
        ${ps
          .map(
            p => `<li>
              <span>${p.pub ? '🔑' : '⏳'} <strong>${esc(p.name)}</strong> <span class="muted">${p.phone ? '+' + esc(p.phone) : 'sin teléfono'}</span></span>
              ${
                locked
                  ? ''
                  : `<span class="actions">
                      <a class="btn wa small" href="${esc(wa(p.phone, inviteMessage(g, p)))}" target="_blank" rel="noopener">Invitar</a>
                      <button class="btn ghost small" data-action="copy-invite" data-id="${esc(p.id)}">Copiar</button>
                      <button class="icon" title="Quitar" data-action="del-person" data-id="${esc(p.id)}">✕</button>
                    </span>`
              }
            </li>`,
          )
          .join('')}
      </ul>
      ${
        locked
          ? ''
          : `<form class="row" data-form="person">
              <input name="name" placeholder="Nombre" required>
              <input name="phone" inputmode="tel" placeholder="WhatsApp con código de país: 54 9 11 5555 0100">
              <button>Agregar</button>
            </form>
            ${
              missing.length
                ? `<form class="codes" data-form="codes">
                    <h3>Códigos recibidos</h3>
                    <p class="muted small">Cuando alguien abre su invitación, te llega por WhatsApp un mensaje así:</p>
                    <p class="example">🔑 Mi código para el Amigo Invisible "${esc(g.name)}" (${esc(missing[0].name)}):<br>SS1.${esc(g.id)}.${esc(missing[0].id)}.BKDaWE89…</p>
                    <p class="muted small">Copiá ese mensaje entero y pegalo acá. Podés pegar varios juntos. Cuando se carga, al lado del nombre aparece 🔑.</p>
                    <textarea name="codes" rows="3" placeholder="Pegá acá el mensaje"></textarea>
                    <button>Cargar códigos</button>
                  </form>`
                : ''
            }`
      }
    </section>

    <section class="card">
      <h2>Exclusiones</h2>
      <p class="muted">Quién no puede regalarle a quién (parejas, hermanos…).</p>
      <ul class="list">
        ${g.exclusions
          .map(
            ([a, b], i) => `<li>
              <span>${esc(nameOf(g, a))} <span class="muted">no le regala a</span> ${esc(nameOf(g, b))}</span>
              ${locked ? '' : `<button class="icon" title="Quitar" data-action="del-excl" data-i="${i}">✕</button>`}
            </li>`,
          )
          .join('')}
      </ul>
      ${
        locked || ps.length < 2
          ? ''
          : `<form class="row" data-form="excl">
              <select name="a">${options}</select>
              <span class="muted">no le regala a</span>
              <select name="b">${options}</select>
              <label class="check"><input type="checkbox" name="both" checked> y viceversa</label>
              <button>Agregar</button>
            </form>`
      }
    </section>

    <section class="card">
      <h2>Sorteo</h2>
      ${
        locked
          ? `<p class="muted">Cada resultado está cifrado para el celular de su dueño: nadie más puede abrirlo, ni vos.</p>
             <ul class="list">
               ${ps
                 .map(
                   p => `<li>
                     <span>${g.sent[p.id] ? '✅' : '⬜'} <strong>${esc(p.name)}</strong></span>
                     <span class="actions">
                       <a class="btn wa small" href="${esc(wa(p.phone, resultMessage(g, p)))}" target="_blank" rel="noopener" data-action="sent" data-id="${esc(p.id)}">Enviar resultado</a>
                       <button class="btn ghost small" data-action="copy-result" data-id="${esc(p.id)}">Copiar</button>
                     </span>
                   </li>`,
                 )
                 .join('')}
             </ul>
             <button class="link danger" data-action="reset">Borrar sorteo y editar</button>`
          : `${missing.length && ps.length ? `<p class="muted">Faltan códigos de: ${esc(missing.map(p => p.name).join(', '))}.</p>` : ''}
             <button class="btn big" data-action="draw" ${ps.length < 2 || missing.length ? 'disabled' : ''}>🎲 Sortear</button>`
      }
    </section>

    <footer class="foot">
      <p class="muted">Los datos se guardan solo en este navegador. Hacé un backup si vas a cambiar de dispositivo.</p>
      <button class="btn ghost" data-action="export">Exportar backup</button>
      <label class="btn ghost">Importar backup<input type="file" accept="application/json" data-action="import" hidden></label>
    </footer>
  `
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
    notice = 'Copiado.'
    return true
  } catch {
    prompt('Copiá esto:', text)
    return false
  }
}

const actions = {
  tab: el => {
    state.activeId = el.dataset.id
  },
  'add-group': () => {
    const name = prompt('Nombre del grupo')?.trim()
    if (!name) return false
    const g = newGroup(name)
    state.groups.push(g)
    state.activeId = g.id
  },
  'del-group': () => {
    const g = active()
    if (!confirm(`¿Eliminar el grupo "${g.name}" con todos sus datos?`)) return false
    state.groups = state.groups.filter(x => x.id !== g.id)
    state.activeId = state.groups[0].id
  },
  'del-person': el => {
    const g = active()
    g.participants = g.participants.filter(p => p.id !== el.dataset.id)
    g.exclusions = g.exclusions.filter(([a, b]) => a !== el.dataset.id && b !== el.dataset.id)
  },
  'del-excl': el => {
    active().exclusions.splice(Number(el.dataset.i), 1)
  },
  'copy-invite': async el => {
    const g = active()
    const p = byId(g, el.dataset.id)
    if (p) await copy(inviteMessage(g, p))
  },
  draw: async () => {
    const g = active()
    if (g.participants.some(p => !p.pub)) {
      error = 'Faltan códigos: todos tienen que abrir su invitación antes de sortear.'
      return
    }
    let result
    try {
      result = draw(g.participants.map(p => p.id), g.exclusions)
    } catch (e) {
      if (!(e instanceof DrawError)) throw e
      error = e.message
      return
    }
    // The plain result only lives in this function; only the encrypted links are stored.
    const pairs = Object.entries(result)
    const blobs = await encryptAllPadded(
      pairs.map(([giver, receiver]) => {
        const p = byId(g, giver)
        return { pub: p.pub, data: { g: p.name, r: nameOf(g, receiver), n: g.name, b: g.budget, d: g.date } }
      }),
    )
    g.links = Object.fromEntries(pairs.map(([giver], i) => [giver, blobs[i]]))
    g.drawn = true
    g.sent = {}
  },
  reset: () => {
    const g = active()
    const sentAny = Object.values(g.sent).some(Boolean)
    const msg = sentAny
      ? 'Ya mandaste resultados. Esos links siguen mostrando el sorteo viejo, así que tendrías que avisarle a todos que los ignoren. ¿Borrar igual?'
      : '¿Borrar el sorteo para editar el grupo?'
    if (!confirm(msg)) return false
    g.drawn = false
    g.links = {}
    g.sent = {}
  },
  sent: el => {
    active().sent[el.dataset.id] = true
  },
  'copy-result': async el => {
    const g = active()
    const p = byId(g, el.dataset.id)
    if (p && (await copy(resultMessage(g, p)))) g.sent[p.id] = true
  },
  export: () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(blob),
      download: `amigo-invisible-${new Date().toISOString().slice(0, 10)}.json`,
    })
    a.click()
    URL.revokeObjectURL(a.href)
    return false
  },
}

async function run(name, el) {
  error = ''
  notice = ''
  let changed
  try {
    changed = await actions[name](el)
  } catch (e) {
    console.error(e)
    error = 'Algo falló. Probá de nuevo o recargá la página.'
  }
  if (changed === false && !error) return
  save()
  renderAdmin()
}

async function loadCodes(text) {
  const found = parseCodes(text)
  if (!found.length) {
    error = 'No encontré ningún código. Tienen que empezar con "SS1."'
    return
  }
  const problems = []
  const replaced = []
  let loaded = 0
  for (const c of found) {
    const g = state.groups.find(x => x.id === c.gid)
    const p = g && byId(g, c.pid)
    if (!p) problems.push('un código no corresponde a nadie de tus grupos (¿lo borraste y lo volviste a agregar?)')
    else if (g.drawn) problems.push(`${p.name}: el grupo "${g.name}" ya está sorteado`)
    else if (!(await isValidPub(c.pub))) problems.push(`${p.name}: el código está incompleto`)
    else if (p.pub !== c.pub) {
      if (p.pub) replaced.push(`${p.name} (${g.name})`)
      p.pub = c.pub
      loaded++
    }
  }
  if (loaded) notice = `Se ${loaded === 1 ? 'cargó 1 código' : `cargaron ${loaded} códigos`}.`
  if (replaced.length)
    notice += ` Ojo: se reemplazó el código anterior de ${[...new Set(replaced)].join(', ')}. Si esa persona no abrió una invitación nueva, revisá quién te lo mandó.`
  if (!loaded && !problems.length) notice = 'Esos códigos ya estaban cargados.'
  if (problems.length) error = `No se cargaron: ${[...new Set(problems)].join('; ')}.`
}

function bindAdmin() {
  app.addEventListener('click', e => {
    const el = e.target.closest('[data-action]')
    if (!el || el.dataset.action === 'import' || !actions[el.dataset.action]) return
    if (el.tagName === 'BUTTON') e.preventDefault()
    run(el.dataset.action, el)
  })

  app.addEventListener('change', async e => {
    const el = e.target
    if (el.dataset.field) {
      active()[el.dataset.field] = el.value.trim()
    } else if (el.dataset.global === 'orgPhone') {
      state.orgPhone = digits(el.value)
    } else if (el.dataset.action === 'import' && el.files?.[0]) {
      try {
        const data = sanitize(JSON.parse(await el.files[0].text()))
        if (!data) throw new Error()
        if (!confirm('Esto reemplaza todos los datos actuales. ¿Seguir?')) return
        state = data
        error = ''
      } catch {
        error = 'Ese archivo no es un backup válido.'
      }
    } else return
    save()
    renderAdmin()
  })

  app.addEventListener('submit', async e => {
    e.preventDefault()
    const form = e.target.dataset.form
    const f = new FormData(e.target)
    const g = active()
    error = ''
    notice = ''
    if (form === 'person') {
      const name = String(f.get('name')).trim()
      if (!name) return
      if (g.participants.some(p => p.name.toLowerCase() === name.toLowerCase())) {
        error = `Ya hay alguien llamado ${name}. Agregale el apellido o un apodo.`
      } else {
        g.participants.push({ id: uid(), name, phone: digits(f.get('phone')), pub: '' })
      }
    } else if (form === 'excl') {
      const a = String(f.get('a'))
      const b = String(f.get('b'))
      if (a === b) {
        error = 'Elegí dos personas distintas.'
      } else {
        const pairs = f.get('both') ? [[a, b], [b, a]] : [[a, b]]
        for (const [x, y] of pairs) if (!g.exclusions.some(([p, q]) => p === x && q === y)) g.exclusions.push([x, y])
      }
    } else if (form === 'codes') {
      await loadCodes(f.get('codes'))
    }
    save()
    renderAdmin()
    if (form !== 'codes') app.querySelector(`[data-form="${form}"] input, [data-form="${form}"] select`)?.focus()
  })
}

// ---------- participant views ----------

function card(inner) {
  app.innerHTML = `<main class="reveal"><div class="card center">${inner}</div></main>`
}

const invalidLink = () => card('<h1>🤔</h1><p>Este link no es válido. Pedile a quien organiza que te lo mande de nuevo.</p>')

function readKeys() {
  const k = readJson(KEYS_KEY)
  return k && typeof k === 'object' && !Array.isArray(k) ? k : {}
}

async function renderInvite(payload) {
  const d = decode(payload)
  if (!d || !ID_RE.test(d.g) || !ID_RE.test(d.p) || typeof d.n !== 'string' || typeof d.u !== 'string') return invalidLink()

  const id = `${d.g}.${d.p}`
  const keys = readKeys()
  if (!(await isValidPub(keys[id]?.pub)) || !keys[id]?.privateJwk) {
    keys[id] = await createKeys()
    if (!writeJson(KEYS_KEY, keys) || readKeys()[id]?.pub !== keys[id].pub) {
      return card(
        '<h1>😕</h1><p>Este navegador no deja guardar datos (¿modo incógnito?). Abrí el link en el navegador normal del celular.</p>',
      )
    }
  }
  navigator.storage?.persist?.().catch(() => {})

  const code = codeFor(d.g, d.p, keys[id].pub)
  const message = `🔑 Mi código para el Amigo Invisible "${d.n}" (${d.u}):\n${code}`
  card(`
    <p class="muted">Amigo Invisible · ${esc(d.n)}</p>
    <h1>¡Hola ${esc(d.u)}! 🎅</h1>
    <p>Para entrar al sorteo, mandale este código a quien organiza:</p>
    <a class="btn big wa" href="${esc(wa(d.o, message))}" target="_blank" rel="noopener">Enviar código por WhatsApp</a>
    <p><button class="link" id="copy">Copiar código</button></p>
    <p class="muted small">Cuando te llegue el resultado, abrilo en <strong>este mismo celular y navegador</strong>: solo acá se puede ver.</p>
  `)
  document.getElementById('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(message)
      document.getElementById('copy').textContent = '¡Copiado!'
    } catch {
      prompt('Copiá esto:', message)
    }
  })
}

function formatDate(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d ?? '')) return ''
  return new Date(`${d}T12:00:00`).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
}

async function renderReveal(raw) {
  const m = raw.match(/^([a-z0-9]{1,16})\.([a-z0-9]{1,16})\.([A-Za-z0-9_-]+)$/)
  if (!m) return invalidLink()
  card('<p class="muted">Abriendo…</p>')
  const key = readKeys()[`${m[1]}.${m[2]}`]
  const data = key?.privateJwk ? await decryptWith(key.privateJwk, m[3]) : null
  if (!data || typeof data.g !== 'string' || typeof data.r !== 'string') {
    return card(`
      <h1>🔒</h1>
      <p>Este resultado solo se puede abrir en el celular y navegador donde se abrió la invitación de esa persona.</p>
      <p class="muted small">Si es tu resultado y lo estás abriendo ahí, pedile a quien organiza que te invite de nuevo.</p>
    `)
  }
  const date = formatDate(data.d)
  card(`
    <p class="muted">Amigo Invisible · ${esc(data.n)}</p>
    <h1>¡Hola ${esc(data.g)}! 🎅</h1>
    <div id="secret"><button class="btn big" id="show">Ver a quién le regalo</button></div>
    ${data.b ? `<p>💰 Presupuesto: <strong>${esc(data.b)}</strong></p>` : ''}
    ${date ? `<p>📅 Intercambio: <strong>${esc(date)}</strong></p>` : ''}
    <p class="muted small">Es secreto: no se lo cuentes a nadie 🤫</p>
  `)
  document.getElementById('show').addEventListener('click', () => {
    document.getElementById('secret').innerHTML = `<p class="muted">Le regalás a</p><p class="receiver">🎁 ${esc(data.r)}</p>`
  })
}

// ---------- routing ----------

let adminBound = false
function route() {
  const m = location.hash.match(/^#([ir])=(.+)$/)
  if (m?.[1] === 'i') return renderInvite(m[2])
  if (m?.[1] === 'r') return renderReveal(m[2])
  if (!adminBound) {
    bindAdmin()
    adminBound = true
  }
  renderAdmin()
}

window.addEventListener('hashchange', route)
route()
