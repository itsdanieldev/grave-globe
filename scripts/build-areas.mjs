// 무덤 둘레를 잘라낸 OSM 원본(.cache/graves.osm.pbf)을 지도 화면이 바로 읽는 작은 파일로 바꾼다: public/areas/*.json
// 한 파일은 지도 확대 단계 15 의 한 칸(약 800m)이고, 좌표는 칸 가운데를 원점으로 한 0.1m 단위 정수이고, 선은 앞 점과의 차이로 적는다. x 는 동쪽, z 는 남쪽.
import { spawn, execFileSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
const root = new URL('..', import.meta.url).pathname
const [SRC, SLIM, OUT] = [root + '.cache/graves.osm.pbf', root + '.cache/slim.osm.pbf', root + 'public/areas/']
execFileSync('osmium', ['tags-filter', SRC, 'wr/building', 'wr/building:part', 'w/highway', 'n/highway=crossing', 'n/natural=tree', 'w/natural=tree_row', 'w/barrier=wall,fence,hedge,city_wall,retaining_wall', 'nw/historic=tomb', 'nw/cemetery=grave', 'nw/tomb', '-o', SLIM, '--overwrite', '--no-progress'])

const boxes = JSON.parse(await readFile(root + '.cache/areas.geojson', 'utf8')).geometry.coordinates.map(([r]) => [...r[0], ...r[2]])
const cells = new Map()
boxes.forEach((b, i) => { for (let x = Math.floor(b[0] * 20); x <= Math.floor(b[2] * 20); x++) for (let y = Math.floor(b[1] * 20); y <= Math.floor(b[3] * 20); y++) { const k = x + ',' + y; cells.set(k, [...(cells.get(k) ?? []), i]) } })
const find = ([x, y]) => (cells.get(Math.floor(x * 20) + ',' + Math.floor(y * 20)) ?? []).find((i) => x >= boxes[i][0] && x <= boxes[i][2] && y >= boxes[i][1] && y <= boxes[i][3])
const N = 2 ** 15, tiles = new Map()
const lngOf = (x) => (x / N) * 360 - 180, latOf = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / N))) * 180) / Math.PI
function tileOf([lng, lat]) {
  const s = Math.sin((lat * Math.PI) / 180), x = Math.floor(((lng + 180) / 360) * N), y = Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N), k = `${x}-${y}`
  if (!tiles.has(k)) tiles.set(k, { c: [+lngOf(x + 0.5).toFixed(6), +latOf(y + 0.5).toFixed(6)], b: [], r: [], t: [], s: [], w: [], x: [] })
  return tiles.get(k)
}
/** 건물 부분들을 자리로 찾는 표 */
const partsAt = new Map(), spot = (v) => Math.floor(v * 1000)

const M = 111195
const local = (a, [lng, lat]) => [Math.round((lng - a.c[0]) * M * Math.cos((a.c[1] * Math.PI) / 180) * 10), Math.round((a.c[1] - lat) * M * 10)]
const near = (p, [ax, ay], [bx, by]) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy) }
/** 눈에 띄지 않는 점을 솎는다. */
function thin(line, gap) {
  if (line.length < 3) return line
  let far = 0, at = 0
  for (let i = 1; i < line.length - 1; i++) { const d = near(line[i], line[0], line.at(-1)); if (d > far) { far = d; at = i } }
  return far <= gap ? [line[0], line.at(-1)] : [...thin(line.slice(0, at + 1), gap).slice(0, -1), ...thin(line.slice(at), gap)]
}
const ring = (pts, gap) => { const open = pts.slice(0, -1); if (open.length < 4) return open; const half = open.length >> 1; return [...thin(open.slice(0, half + 1), gap).slice(0, -1), ...thin([...open.slice(half), open[0]], gap).slice(0, -1)] }
const delta = (pts) => pts.flatMap(([x, z], i) => (i ? [x - pts[i - 1][0], z - pts[i - 1][1]] : [x, z]))
const area = (r) => Math.abs(r.reduce((s, [x, z], i) => { const [a, b] = r[(i + 1) % r.length]; return s + x * b - a * z }, 0)) / 200
const holds = (r, [x, z]) => { let hit = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit; return hit }
const middle = (r) => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length]
const number = (s) => { const n = parseFloat(String(s ?? '').replace(',', '.')); return Number.isFinite(n) ? (/'|ft/.test(s) ? n * 0.3048 : n) : undefined }

const COLORS = { white: 0xeeece4, grey: 0x9b9b96, gray: 0x9b9b96, black: 0x3c3c3c, brown: 0x8a6348, red: 0xa5503f, yellow: 0xdcc583, beige: 0xddd0b2, orange: 0xc98350, green: 0x7f9f7f, blue: 0x7f9bb0, pink: 0xdcb3a6, tan: 0xcdb58c, cream: 0xebe1c4, silver: 0xb4b7b8, maroon: 0x7a3f38, lightgrey: 0xc6c6c0, darkgrey: 0x6f6f6c, lightgray: 0xc6c6c0, darkgray: 0x6f6f6c, lightyellow: 0xece1b6, sandstone: 0xd0b98c }
const MATERIALS = { brick: 0xa2644c, sandstone: 0xcdb58a, limestone: 0xd9ceb0, stone: 0xc3baa3, marble: 0xe4e0d5, wood: 0x9a7552, glass: 0x86a0ad, concrete: 0xb9b6aa, roof_tiles: 0xab6148, slate: 0x68737a, copper: 0x7fa593, metal: 0x98a0a3, zinc: 0x9aa3a6, tar_paper: 0x77756f, gravel: 0xaaa69a, grass: 0x8bab6c, thatch: 0xa38a5c }
const color = (c, m) => { c = String(c ?? '').toLowerCase().replace(/[ _-]/g, ''); if (/^#[0-9a-f]{6}$/.test(c)) return parseInt(c.slice(1), 16); if (/^#[0-9a-f]{3}$/.test(c)) return parseInt([...c.slice(1)].map((x) => x + x).join(''), 16); return COLORS[c] ?? MATERIALS[m] ?? -1 }

// 외벽 종류: 0 아파트, 1 유리 사무실, 2 벽돌 학교·병원·공장, 3 회벽 집과 상가, 4 성당과 기념 건물, 5 창 없는 작은 건물
const HOLY = /church|chapel|cathedral|basilica|temple|mosque|shrine|monastery|religious|synagogue|mausoleum|palace|castle|tomb/
const facade = (t, h) => {
  const k = t.building ?? t['building:part'] ?? ''
  if (HOLY.test(k) || t.amenity === 'place_of_worship' || /castle|monument/.test(t.historic ?? '')) return 4
  if (/garage|shed|roof|hut|carport|greenhouse|service|kiosk|container|tent|transformer/.test(k)) return 5
  if (t['building:material'] === 'glass' || (/office|commercial|hotel|retail/.test(k) && h > 18)) return 1
  if (/school|university|college|hospital|industrial|warehouse|factory|train_station|kindergarten/.test(k) || t.amenity === 'school' || t['building:material'] === 'brick') return 2
  if (/apartments|dormitory/.test(k) ? h > 12 : h > 24) return h > 45 && !/apart|resid/.test(k) ? 1 : 0
  return 3
}
const usual = (t, size) => {
  const k = t.building ?? t['building:part'] ?? ''
  return /garage|shed|hut|carport|kiosk|roof|service|container/.test(k) || size < 25 ? 3 : HOLY.test(k) ? (size > 600 ? 17 : 9) : /apartments|office|hotel|dormitory/.test(k) ? 16 : /house|detached|bungalow|terrace/.test(k) ? 6.5 : size > 250 ? 10 : 7
}
const ROOF = { flat: 0, gabled: 1, hipped: 1, 'half-hipped': 1, gambrel: 1, mansard: 1, saltbox: 1, pyramidal: 2, conical: 2, cone: 2, dome: 3, onion: 3, round: 3 }
const LANE = { motorway: 3, trunk: 3, primary: 2, secondary: 2, tertiary: 2, residential: 1, unclassified: 1, living_street: 1, service: 1 }
const CLASS = { motorway: 4, trunk: 4, primary: 3, secondary: 3, tertiary: 2, unclassified: 1, residential: 1, living_street: 1, pedestrian: 1, service: 5, track: 6, footway: 7, path: 7, steps: 8, cycleway: 7 }

let n = 0
const run = spawn('osmium', ['export', SLIM, '-f', 'geojsonseq', '--geometry-types=point,linestring,polygon', '--no-progress', '-o', '-'], { stdio: ['ignore', 'pipe', 'ignore'] })
for await (const raw of createInterface({ input: run.stdout, crlfDelay: Infinity })) {
  const f = JSON.parse(raw.replace(/^\x1e/, '')), t = f.properties, g = f.geometry
  const first = g.type === 'Point' ? g.coordinates : g.type === 'LineString' ? g.coordinates[0] : g.type === 'Polygon' ? g.coordinates[0][0] : g.coordinates[0][0][0]
  const home = find(first) !== undefined ? first : g.type === 'LineString' ? g.coordinates.find((p) => find(p) !== undefined) : undefined
  if (!home) continue
  const a = tileOf(home), put = (p) => local(a, p)
  n++
  if (t.historic === 'tomb' || t.cemetery === 'grave' || t.tomb) {
    const r = g.type === 'Point' ? [put(first)] : (g.type === 'LineString' ? g.coordinates : g.type === 'Polygon' ? g.coordinates[0] : g.coordinates[0][0]).map(put)
    if (g.type === 'Point' || !(t.building || t['building:part'])) { if (r.length === 1 || area(r) < 40) a.s.push(middle(r).map(Math.round)); continue }
  }
  if (g.type === 'Point') { if (t.natural === 'tree') a.t.push(put(first)); else if (t.highway === 'crossing') a.x.push(put(first)); continue }
  if (t.building || t['building:part']) {
    if (t.building === 'no' || t['building:part'] === 'no' || t.location === 'underground' || g.type === 'LineString') continue
    for (const poly of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) {
      const rings = poly.map((r) => ring(r.map(put), 3)).filter((r) => r.length > 2), size = rings[0] ? area(rings[0]) : 0
      if (size < 6) continue
      const rise = number(t['roof:height']), levels = number(t['building:levels']), least = number(t.min_height) ?? (number(t['building:min_level']) ?? 0) * 3.1
      const h = Math.min(830, Math.max(2.2, number(t.height) ?? (levels ? levels * 3.1 + 0.6 : usual(t, size))))
      const shape = ROOF[t['roof:shape']] ?? -1
      const part = Boolean(t['building:part']) && !t.building, row = [facade(t, h), Math.round(h * 10), Math.round(Math.min(least, h - 1) * 10), color(t['building:colour'] ?? t['building:color'], t['building:material']), color(t['roof:colour'] ?? t['roof:color'], t['roof:material']), shape, rise ? Math.round(Math.min(rise, h) * 10) : 0]
      if (part && t['building:part'] === 'yes') row.plain = true
      if (part) { const mid = middle(poly[0]), k = spot(mid[0]) + ',' + spot(mid[1]); if (!partsAt.has(k)) partsAt.set(k, []); partsAt.get(k).push({ mid, size, row }) }
      a.b.push({ rings, part, size, raw: part ? null : poly[0], row })
    }
    continue
  }
  if (g.type !== 'LineString') { if (t.barrier && g.type === 'Polygon') a.w.push([t.barrier === 'hedge' ? 1 : 0, 18, ...delta(thin(g.coordinates[0].map(put), 4))]); continue }
  const line = thin(g.coordinates.map(put), t.highway ? 2.5 : 4)
  if (t.natural === 'tree_row') {
    for (let k = 1; k < line.length; k++) { const [p, q] = [line[k - 1], line[k]], len = Math.hypot(q[0] - p[0], q[1] - p[1]), c = Math.max(1, Math.round(len / 80)); for (let j = 0; j < c; j++) a.t.push([p[0] + ((q[0] - p[0]) * j) / c, p[1] + ((q[1] - p[1]) * j) / c].map(Math.round)) }
  } else if (t.barrier) {
    const tall = number(t.height) ?? { city_wall: 7, wall: 2, retaining_wall: 1.4, hedge: 1.3, fence: 1.1 }[t.barrier]
    a.w.push([t.barrier === 'hedge' ? 1 : t.barrier === 'fence' ? 2 : t.barrier === 'city_wall' ? 3 : 0, Math.round(Math.min(tall, 20) * 10), ...delta(line)])
  } else if (t.highway) {
    const cls = CLASS[t.highway.replace('_link', '')]
    if (!cls || t.tunnel === 'yes' || t.tunnel === 'building_passage' || t.area === 'yes' || number(t.layer) < 0 || t.indoor === 'yes') continue
    const one = t.oneway === 'yes' || t.oneway === '-1' || t.junction === 'roundabout', lanes = Math.min(12, Math.round(number(t.lanes) ?? (LANE[t.highway.replace('_link', '')] ?? 0) * (one || cls === 1 || cls === 5 ? 1 : cls === 4 ? 2 : 1)))
    const wide = cls >= 6 ? number(t.width) ?? { 6: 2.6, 7: 1.8, 8: 2 }[cls] : cls === 5 ? number(t.width) ?? 3.4 : number(t.width) ?? Math.max(cls === 1 ? 5.4 : 6, lanes * 3.2 + (cls === 1 ? 1.6 : 0.8))
    a.r.push([cls, Math.round(Math.min(wide, 45) * 10), lanes, one ? 1 : 0, ...delta(line)])
  }
}
if (!n) throw new Error('원본에서 읽은 것이 없다')

await rm(OUT, { recursive: true, force: true }); await mkdir(OUT, { recursive: true })
let bytes = 0, worst = 0
const covered = (r, size, own) => {
  const inner = []
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of r) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y) }
  for (let x = spot(w); x <= spot(e); x++) for (let y = spot(s); y <= spot(n); y++) for (const p of partsAt.get(x + ',' + y) ?? []) if (holds(r, p.mid)) inner.push(p)
  const sum = inner.reduce((s, p) => s + p.size, 0)
  if (sum <= size * 0.5) return false
  // 부분에 용도나 색이 없으면 건물 전체의 것을 물려준다.
  for (const { row } of inner) { if (row.plain) row[0] = own[0]; if (row[3] < 0) row[3] = own[3]; if (row[4] < 0) row[4] = own[4] }
  return true
}
// 부분별로 자세히 그린 건물은 겉틀을 빼고 부분만 쓴다.
for (const a of tiles.values()) a.b = a.b.filter((b) => b.part || !covered(b.raw, b.size, b.row))
for (const [name, a] of tiles) {
  const text = JSON.stringify({ ...a, b: a.b.map((b) => [b.row, ...b.rings.map(delta)]), t: delta(a.t), s: delta(a.s), x: delta(a.x) })
  await writeFile(`${OUT}${name}.json`, text)
  bytes += text.length; worst = Math.max(worst, text.length)
}
await writeFile(OUT + 'index.json', JSON.stringify({ boxes: boxes.map((b) => b.map((v) => +v.toFixed(5))), tiles: [...tiles.keys()] }))
const sum = (k) => [...tiles.values()].reduce((s, a) => s + a[k].length, 0)
console.log({ 조각: tiles.size, MB: Math.round(bytes / 1e6), 최대MB: +(worst / 1e6).toFixed(1), 건물: sum('b'), 길: sum('r'), 나무: sum('t'), 묘: sum('s'), 담: sum('w'), 건널목: sum('x') })
