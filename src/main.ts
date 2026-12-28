import '@fontsource-variable/hahmlet/index.css'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './style.css'
import { dial } from './dial'
import { groupCard, h, personCard, personRow, photo, source } from './card'
import { applyFilters, ERAS, type Era, type Filters } from './filters'
import { FIELDS } from './format'
import { Globe, HOME } from './globe'
import { EMPTY, toLocal } from './surroundings'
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
    x.fillStyle = `rgb(239 230 207 / ${0.15 + rnd() * 0.6})`
    x.beginPath(); x.arc(rnd() * c.width, rnd() * c.height, (0.3 + rnd() ** 4 * 1.1) * r, 0, 7); x.fill()
  }
}
drawStars(); addEventListener('resize', drawStars)

const tell = (msg: string) => { notice.textContent = msg; notice.hidden = false }

let all: Grave[] = [], shown: Grave[] = []
let byId = new Map<string, Grave>()
let globe: Globe | undefined
const at = (g: Grave) => all.filter((x) => x.lng.toFixed(5) === g.lng.toFixed(5) && x.lat.toFixed(5) === g.lat.toFixed(5))

const actions = { close: closeCard, pick: (g: Grave) => openPerson(g), list: openGroup, stand: openStand }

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

// 무덤 앞에 서기
const standing = $('stand')
let scene: { dispose(): void; orbit(right: number, up: number): void; reset(): void } | undefined
const standDial = dial({ name: '무덤을 보는 각도', by: (r, u) => scene?.orbit(r, u), reset: () => scene?.reset() })
$('stand-angle').append(standDial.el)
let visit = 0
let visited: Grave | undefined
const behind = [$('map'), card, ...document.querySelectorAll<HTMLElement>('.panel, #home, #angle')]
async function openStand(g: Grave) {
  const mine = ++visit
  visited = g
  for (const el of behind) el.inert = true
  scene?.dispose(); scene = undefined
  standing.hidden = false
  standing.classList.add('waiting')
  document.body.classList.add('standing')
  $('stand-name').textContent = g.name
  $('stand-place').textContent = [g.place, g.country].filter((x, i, a) => x && a.indexOf(x) === i).join(', ')
  $<HTMLAnchorElement>('street').href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${g.lat},${g.lng}`
  const frame = $('real')
  frame.hidden = !g.graveImage
  frame.replaceChildren()
  if (g.graveImage) frame.append(
    h('img', { src: photo(g.graveImage), alt: `${g.name}의 실제 무덤`, referrerPolicy: 'no-referrer', onerror: () => { frame.hidden = true } }),
    h('figcaption', {}, '실제 무덤 사진 ', source(g.graveImage, '출처')))
  $('leave').focus()
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!calm) await new Promise((r) => setTimeout(r, 600))
  try {
    const [around, { stand }] = await Promise.all([globe?.surroundings(g) ?? EMPTY, import('./stand')])
    if (mine !== visit) return
    globe?.settle(g)
    const seen = new Set<string>()
    const neighbors = all.filter((x) => x.precision === 'exact' && x.id !== g.id)
      .map((x) => ({ grave: x, at: toLocal([x.lng, x.lat], [g.lng, g.lat]) }))
      .filter(({ at }) => { const d = Math.hypot(...at), k = at.map(Math.round).join(); return d > 6 && d < 350 && !seen.has(k) && seen.add(k) })
      .sort((a, b) => Math.hypot(...a.at) - Math.hypot(...b.at)).slice(0, 8)
    const made = await stand($('stand-view'), { grave: g, around, neighbors, calm, onTurn: (deg) => standDial.point(deg), onVisit: (n) => { openPerson(n); openStand(n) } })
    if (mine !== visit) return made.dispose()
    scene = made
    $('stand-note').textContent = (made.kind === 'indoor' ? '건물 안의 모습은 상상해 그렸어요.' : '둘레의 길과 건물은 실제 지도에서 가져왔고, 무덤과 나무의 모습은 상상해 그렸어요.')
      + (g.precision === 'site' ? ' 정확한 자리는 기록에 없어 가운데쯤에 세웠어요.' : '')
    standing.classList.remove('waiting')
  } catch (e) {
    if (mine !== visit) return
    console.error(e)
    leaveStand()
    tell('무덤 앞 장면을 그리지 못했어요. 다시 시도해 주세요.')
    setTimeout(() => { notice.hidden = true }, 6000)
  }
}
function leaveStand() {
  visit++
  scene?.dispose(); scene = undefined
  standing.hidden = true
  for (const el of behind) el.inert = false
  if (visited) globe?.settle(visited)
  document.body.classList.remove('standing')
  card.querySelector<HTMLElement>('.enter')?.focus()
}
$('leave').addEventListener('click', leaveStand)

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
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!standing.hidden) leaveStand(); else if (!card.hidden) closeCard(); else results.hidden = true } })
$('random').addEventListener('click', () => { const pool = shown.length ? shown : all; if (pool.length) openPerson(pool[Math.floor(Math.random() * pool.length)]) })
home.addEventListener('click', () => { closeCard(); globe?.home() })
const openFromHash = () => { const g = byId.get(location.hash.slice(1)); if (g) openPerson(g) }
addEventListener('hashchange', openFromHash)

try {
  globe = new Globe($('map'), (ids) => {
    const gs = ids.flatMap((id) => byId.get(id) ?? [])
    if (gs.length === 1) openPerson(gs[0]); else if (gs.length) openGroup(gs)
  }, (z) => { home.hidden = z < HOME.zoom + 1.5 })
  const mapDial = dial({ name: '지도 각도', by: (r, u) => globe!.tilt(r, u), reset: () => globe!.level() })
  $('angle').append(mapDial.el)
  $('angle').hidden = false
  globe.map.on('rotate', () => mapDial.point(-globe!.map.getBearing()))
  const failed = '지도를 다 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.'
  let warned = false
  globe.map.on('error', (e) => {
    console.warn(e.error)
    if (!warned && (e as { sourceId?: string }).sourceId === 'omt') { warned = true; tell(failed) }
  })
  // 지도 조각이 실제로 다시 들어왔을 때만 안내를 거둔다. 다른 안내는 건드리지 않는다.
  globe.map.on('sourcedata', (e) => {
    if (!warned || e.sourceId !== 'omt' || !e.tile || e.tile.state !== 'loaded') return
    warned = false
    if (notice.textContent === failed) notice.hidden = true
  })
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
