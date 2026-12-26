import '@fontsource/gowun-batang/400.css'
import '@fontsource/gowun-batang/700.css'
import '@fontsource/gowun-dodum/400.css'
import './style.css'
import { groupCard, h, personCard, personRow } from './card'
import { applyFilters, ERAS, type Era, type Filters } from './filters'
import { FIELDS } from './format'
import { Globe, HOME } from './globe'
import type { Field, Grave } from './types'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const card = $('card'), results = $('results'), notice = $('notice'), home = $('home')
const q = $<HTMLInputElement>('q'), field = $<HTMLSelectElement>('field'), era = $<HTMLSelectElement>('era')
const MAX_ROWS = 60

for (const [k, v] of Object.entries(FIELDS)) field.append(new Option(v, k))
for (const [k, v] of Object.entries(ERAS)) era.append(new Option(v, k))

function drawStars() {
  const c = $<HTMLCanvasElement>('stars'), r = Math.min(devicePixelRatio, 2)
  c.width = innerWidth * r; c.height = innerHeight * r
  const x = c.getContext('2d')!
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 420; i++) {
    x.fillStyle = `rgb(219 228 236 / ${0.15 + rnd() * 0.6})`
    x.beginPath(); x.arc(rnd() * c.width, rnd() * c.height, (0.3 + rnd() ** 4 * 1.1) * r, 0, 7); x.fill()
  }
}
drawStars(); addEventListener('resize', drawStars)

const tell = (msg: string) => { notice.textContent = msg; notice.hidden = false }

let all: Grave[] = [], shown: Grave[] = []
let byId = new Map<string, Grave>()
let globe: Globe | undefined
const at = (g: Grave) => all.filter((x) => x.lng.toFixed(5) === g.lng.toFixed(5) && x.lat.toFixed(5) === g.lat.toFixed(5))

const actions = { close: closeCard, pick: (g: Grave) => openPerson(g), list: openGroup }

function openCard(nodes: Node[], flat: boolean) {
  card.replaceChildren(...nodes)
  card.classList.toggle('flat', flat)
  card.classList.remove('rise'); void card.offsetWidth; card.classList.add('rise')
  card.hidden = false; card.scrollTop = 0
  card.focus({ preventScroll: true })
  document.body.classList.add('reading')
}
function openPerson(g: Grave, fly = true) {
  results.hidden = true
  clearTimeout(turning)
  openCard(personCard(g, at(g), actions), false)
  history.replaceState(null, '', '#' + g.id)
  globe?.mark(g)
  if (fly) globe?.flyTo(g)
}
function openGroup(gs: Grave[]) { openCard(groupCard(gs, actions), true); globe?.stopSpin() }
function closeCard() {
  card.hidden = true
  globe?.mark(null)
  document.body.classList.remove('reading')
  history.replaceState(null, '', location.pathname + location.search)
}

const filters = (): Filters => ({ q: q.value, field: (field.value || null) as Field | null, era: (era.value || null) as Era | null })
let turning = 0
function refresh() {
  const f = filters()
  shown = applyFilters(all, f)
  globe?.show(shown)
  clearTimeout(turning)
  results.hidden = !(f.q.trim() || f.field || f.era)
  if (results.hidden) return
  if (!shown.length) {
    results.replaceChildren(h('p', {}, '조건에 맞는 인물이 없어요. 유골을 뿌렸거나 무덤이 알려지지 않은 인물은 싣지 않았어요.'),
      h('button', { type: 'button', className: 'reset', onclick: reset }, '조건 지우기'))
    return
  }
  results.replaceChildren(h('p', {}, shown.length > MAX_ROWS ? `${shown.length}명 중 많이 알려진 ${MAX_ROWS}명` : `${shown.length}명`),
    h('ul', {}, ...shown.slice(0, MAX_ROWS).map((g) => personRow(g, openPerson))))
  results.scrollTop = 0
  if (card.hidden) turning = window.setTimeout(() => globe?.turnTo(shown[0]), 350)
}
function reset() { q.value = field.value = era.value = ''; refresh(); q.focus() }

q.addEventListener('input', refresh)
q.addEventListener('focus', refresh)
q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && shown[0] && q.value.trim()) { q.blur(); openPerson(shown[0]) } })
field.addEventListener('change', refresh)
era.addEventListener('change', refresh)
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!card.hidden) closeCard(); else results.hidden = true } })
$('random').addEventListener('click', () => { const pool = shown.length ? shown : all; if (pool.length) openPerson(pool[Math.floor(Math.random() * pool.length)]) })
home.addEventListener('click', () => { closeCard(); globe?.home() })
const openFromHash = () => { const g = byId.get(location.hash.slice(1)); if (g) openPerson(g) }
addEventListener('hashchange', openFromHash)

try {
  globe = new Globe($('map'), (ids) => {
    const gs = ids.flatMap((id) => byId.get(id) ?? [])
    if (gs.length === 1) openPerson(gs[0]); else if (gs.length) openGroup(gs)
  }, (z) => { home.hidden = z < HOME.zoom + 1.5 })
  let warned = false
  globe.map.on('error', (e) => {
    console.warn(e.error)
    if (!warned && !globe!.map.areTilesLoaded()) { warned = true; tell('지도를 다 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.') }
  })
  globe.map.on('idle', () => { if (warned) { notice.hidden = true; warned = false } })
} catch (e) {
  console.error(e)
  tell('이 브라우저에서는 지구본을 그릴 수 없어요. 검색으로 인물을 찾아볼 수는 있어요.')
}

try {
  const res = await fetch(import.meta.env.BASE_URL + 'data/graves.json')
  if (!res.ok) throw new Error(String(res.status))
  all = shown = await res.json()
  byId = new Map(all.map((g) => [g.id, g]))
  refresh()
  openFromHash()
} catch (e) {
  console.error(e)
  tell('인물 목록을 불러오지 못했어요. 새로고침해 주세요.')
}
