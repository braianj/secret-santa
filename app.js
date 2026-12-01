import { draw, DrawError } from './draw.js'
import { encode, decode } from './codec.js'

const KEY = 'secret-santa:v1'
const app = document.getElementById('app')

const esc = s =>
  String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const uid = () => Math.random().toString(36).slice(2, 10)
const digits = s => String(s ?? '').replace(/\D/g, '')

const newGroup = name => ({ id: uid(), name, budget: '', date: '', participants: [], exclusions: [], result: null, links: {}, sent: {} })

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY))
    if (s && Array.isArray(s.groups) && s.groups.length) return s
  } catch {}
  const groups = [newGroup('Familia'), newGroup('Amigos')]
  return { groups, activeId: groups[0].id }
}

let state = load()
let error = ''

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    error = 'No se pudo guardar en este navegador. Exportá un backup para no perder los datos.'
  }
}

const active = () => state.groups.find(g => g.id === state.activeId) ?? state.groups[0]
const nameOf = (g, id) => g.participants.find(p => p.id === id)?.name ?? '?'

function revealUrl(payload) {
  return `${location.origin}${location.pathname}#r=${payload}`
}

function waUrl(group, p) {
  const lines = [
    `¡Hola ${p.name}! 🎅`,
    `Ya salió el sorteo del Amigo Invisible "${group.name}".`,
    `Abrí tu link para ver a quién le regalás (es solo para vos, no lo compartas):`,
    revealUrl(group.links[p.id]),
  ]
  return `https://wa.me/${digits(p.phone)}?text=${encodeURIComponent(lines.join('\n'))}`
}

// ---------- admin view ----------

function renderAdmin() {
  const g = active()
  const locked = !!g.result
  const ps = g.participants
  const options = ps.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')

  app.innerHTML = `
    <header class="top"><h1>🎅 Amigo Invisible</h1></header>

    <nav class="tabs">
      ${state.groups
        .map(x => `<button class="tab ${x.id === g.id ? 'on' : ''}" data-action="tab" data-id="${x.id}">${esc(x.name || 'Sin nombre')}</button>`)
        .join('')}
      <button class="tab add" data-action="add-group">+ Grupo</button>
    </nav>

    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}

    <section class="card">
      <h2>Grupo</h2>
      <div class="grid3">
        <label>Nombre<input data-field="name" value="${esc(g.name)}" ${locked ? 'disabled' : ''}></label>
        <label>Presupuesto<input data-field="budget" value="${esc(g.budget)}" placeholder="ej. $20.000" ${locked ? 'disabled' : ''}></label>
        <label>Fecha del intercambio<input type="date" data-field="date" value="${esc(g.date)}" ${locked ? 'disabled' : ''}></label>
      </div>
      ${state.groups.length > 1 ? `<button class="link danger" data-action="del-group">Eliminar grupo</button>` : ''}
    </section>

    <section class="card">
      <h2>Participantes <span class="muted">(${ps.length})</span></h2>
      ${ps.length ? '' : '<p class="muted">Todavía no hay nadie.</p>'}
      <ul class="list">
        ${ps
          .map(
            p => `<li>
              <span><strong>${esc(p.name)}</strong> <span class="muted">${p.phone ? '+' + esc(p.phone) : 'sin teléfono'}</span></span>
              ${locked ? '' : `<button class="icon" title="Quitar" data-action="del-person" data-id="${p.id}">✕</button>`}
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
            </form>`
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
          ? `<p class="muted">Mandale a cada uno su link. Nadie ve los resultados de los demás (ni vos, si no abrís los links).</p>
             <ul class="list">
               ${ps
                 .map(
                   p => `<li>
                     <span>${g.sent[p.id] ? '✅' : '⬜'} <strong>${esc(p.name)}</strong></span>
                     <span class="actions">
                       <a class="btn wa" href="${esc(waUrl(g, p))}" target="_blank" rel="noopener" data-action="sent" data-id="${p.id}">WhatsApp</a>
                       <button class="btn ghost" data-action="copy" data-id="${p.id}">Copiar link</button>
                     </span>
                   </li>`,
                 )
                 .join('')}
             </ul>
             <button class="link danger" data-action="reset">Borrar sorteo y editar</button>`
          : `<button class="btn big" data-action="draw" ${ps.length < 2 ? 'disabled' : ''}>🎲 Sortear</button>`
      }
    </section>

    <footer class="foot">
      <p class="muted">Los datos se guardan solo en este navegador. Hacé un backup si vas a cambiar de dispositivo.</p>
      <button class="btn ghost" data-action="export">Exportar backup</button>
      <label class="btn ghost">Importar backup<input type="file" accept="application/json" data-action="import" hidden></label>
    </footer>
  `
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
  draw: () => {
    const g = active()
    try {
      const ids = g.participants.map(p => p.id)
      g.result = draw(ids, g.exclusions)
      g.links = {}
      g.sent = {}
      for (const [giver, receiver] of Object.entries(g.result)) {
        g.links[giver] = encode({ g: nameOf(g, giver), r: nameOf(g, receiver), n: g.name, b: g.budget, d: g.date })
      }
    } catch (e) {
      if (!(e instanceof DrawError)) throw e
      error = e.message
      return
    }
  },
  reset: () => {
    const g = active()
    const sentAny = Object.values(g.sent).some(Boolean)
    const msg = sentAny
      ? 'Ya mandaste links. Los que mandaste siguen mostrando el sorteo viejo, así que tendrías que avisarle a todos que lo ignoren. ¿Borrar igual?'
      : '¿Borrar el sorteo para editar el grupo?'
    if (!confirm(msg)) return false
    g.result = null
    g.links = {}
    g.sent = {}
  },
  sent: el => {
    active().sent[el.dataset.id] = true
  },
  copy: async el => {
    const g = active()
    const url = revealUrl(g.links[el.dataset.id])
    try {
      await navigator.clipboard.writeText(url)
      g.sent[el.dataset.id] = true
    } catch {
      prompt('Copiá el link:', url)
    }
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
  const changed = await actions[name](el)
  if (changed === false && !error) return
  save()
  renderAdmin()
}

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
    save()
    renderAdmin()
  } else if (el.dataset.action === 'import' && el.files?.[0]) {
    try {
      const data = JSON.parse(await el.files[0].text())
      if (!Array.isArray(data?.groups) || !data.groups.length) throw new Error()
      if (!confirm('Esto reemplaza todos los datos actuales. ¿Seguir?')) return
      state = { groups: data.groups, activeId: data.activeId ?? data.groups[0].id }
      error = ''
    } catch {
      error = 'Ese archivo no es un backup válido.'
    }
    save()
    renderAdmin()
  }
})

app.addEventListener('submit', e => {
  e.preventDefault()
  const f = new FormData(e.target)
  const g = active()
  error = ''
  if (e.target.dataset.form === 'person') {
    const name = String(f.get('name')).trim()
    if (!name) return
    if (g.participants.some(p => p.name.toLowerCase() === name.toLowerCase())) {
      error = `Ya hay alguien llamado ${name}. Agregale el apellido o un apodo.`
    } else {
      g.participants.push({ id: uid(), name, phone: digits(f.get('phone')) })
    }
  } else if (e.target.dataset.form === 'excl') {
    const a = String(f.get('a'))
    const b = String(f.get('b'))
    if (a === b) {
      error = 'Elegí dos personas distintas.'
    } else {
      const pairs = f.get('both') ? [[a, b], [b, a]] : [[a, b]]
      for (const [x, y] of pairs) if (!g.exclusions.some(([p, q]) => p === x && q === y)) g.exclusions.push([x, y])
    }
  }
  save()
  renderAdmin()
  app.querySelector(`[data-form="${e.target.dataset.form}"] input, [data-form="${e.target.dataset.form}"] select`)?.focus()
})

// ---------- reveal view ----------

function formatDate(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d ?? '')) return ''
  return new Date(`${d}T12:00:00`).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
}

function renderReveal(payload) {
  const data = decode(payload)
  if (!data) {
    app.innerHTML = `<main class="reveal"><div class="card center"><h1>🤔</h1><p>Este link no es válido. Pedile a quien organiza que te lo mande de nuevo.</p></div></main>`
    return
  }
  const date = formatDate(data.d)
  app.innerHTML = `
    <main class="reveal">
      <div class="card center">
        <p class="muted">Amigo Invisible · ${esc(data.n)}</p>
        <h1>¡Hola ${esc(data.g)}! 🎅</h1>
        <div id="secret">
          <button class="btn big" id="show">Ver a quién le regalo</button>
        </div>
        ${data.b ? `<p>💰 Presupuesto: <strong>${esc(data.b)}</strong></p>` : ''}
        ${date ? `<p>📅 Intercambio: <strong>${esc(date)}</strong></p>` : ''}
        <p class="muted small">Es secreto: no se lo cuentes a nadie 🤫</p>
      </div>
    </main>`
  document.getElementById('show').addEventListener('click', () => {
    document.getElementById('secret').innerHTML = `<p class="muted">Le regalás a</p><p class="receiver">🎁 ${esc(data.r)}</p>`
  })
}

function route() {
  const m = location.hash.match(/^#r=(.+)$/)
  if (m) renderReveal(m[1])
  else renderAdmin()
}

window.addEventListener('hashchange', route)
route()
