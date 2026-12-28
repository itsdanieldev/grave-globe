import { toLocal, type Pt, type Surroundings } from './surroundings'

/** 무덤 둘레 1km 의 OSM 원본을 확대 단계 15 의 칸으로 나눈 한 조각. scripts/build-areas.mjs 가 만든다. 좌표는 center 를 원점으로 한 미터. */
export interface Area extends Required<Pick<Surroundings, 'buildings' | 'paths' | 'trees' | 'stones' | 'walls' | 'crossings'>> { center: [number, number] }

const base = import.meta.env.BASE_URL + 'areas/'
interface Index { boxes: number[][]; tiles: string[] }
let index: Promise<Index & { set: Set<string> }> | undefined
let boxes: number[][] = []
const files = new Map<string, Promise<Area>>()
const loaded = new Map<string, Area>()

const N = 2 ** 15
const column = (lng: number) => Math.floor(((lng + 180) / 360) * N)
const row = (lat: number) => { const s = Math.sin((lat * Math.PI) / 180); return Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N) }

const points = (d: number[], from = 0): Pt[] => { const out: Pt[] = []; let x = 0, z = 0; for (let i = from; i < d.length; i += 2) { x += d[i]; z += d[i + 1]; out.push([x / 10, z / 10]) } return out }

async function get<T>(name: string): Promise<T> {
  const res = await fetch(base + name)
  if (!res.ok) throw new Error(`${name}: ${res.status}`)
  return res.json()
}

function decode(raw: any): Area {
  return {
    center: raw.c,
    buildings: raw.b.map(([row, ...rings]: number[][]) => ({ rings: rings.map((r) => points(r)), style: row[0], height: row[1] / 10, base: row[2] / 10, color: row[3], roof: row[4], shape: row[5], rise: row[6] / 10 })),
    paths: raw.r.map((r: number[]) => ({ cls: r[0], width: r[1] / 10, lanes: r[2], oneway: r[3] === 1, line: points(r, 4) })),
    trees: points(raw.t), stones: points(raw.s), crossings: points(raw.x),
    walls: raw.w.map((w: number[]) => ({ kind: w[0], height: w[1] / 10, line: points(w, 2) })),
  }
}

/** 이 점 둘레에 걸치는 구역을 불러온다. 새로 들어온 것이 있으면 true. */
export async function loadAreas([lng, lat]: number[], reach: number) {
  index ??= get<Index>('index.json').then((i) => ({ ...i, set: new Set(i.tiles) }))
  const known = await index.catch((e) => { index = undefined; throw e })
  boxes = known.boxes
  const dy = reach / 111_195, dx = dy / Math.cos((lat * Math.PI) / 180)
  const want: string[] = []
  for (let x = column(lng - dx); x <= column(lng + dx); x++) for (let y = row(lat + dy); y <= row(lat - dy); y++) if (known.set.has(`${x}-${y}`)) want.push(`${x}-${y}`)
  const fresh = want.filter((i) => !loaded.has(i))
  await Promise.all(fresh.map(async (i) => {
    if (!files.has(i)) files.set(i, get(`${i}.json`).then(decode))
    try { loaded.set(i, await files.get(i)!) } finally { files.delete(i) }
  }))
  // 멀리 떠나온 구역은 잊는다.
  for (const i of loaded.keys()) if (loaded.size > 24 && !want.includes(i)) loaded.delete(i)
  return fresh.length > 0
}

/** 원본을 불러와 둔 자리인지. 그렇다면 같은 자리의 지도 타일은 쓰지 않는다. */
export const covers = ([lng, lat]: number[]) => loaded.has(`${column(lng)}-${row(lat)}`) && boxes.some((b) => lng > b[0] && lng < b[2] && lat > b[1] && lat < b[3])

/** 불러온 구역에서 at 둘레의 것만 at 기준 좌표로 옮겨 담는다. */
export function gather(at: number[], reach: number, out: Surroundings) {
  for (const a of loaded.values()) {
    const [dx, dz] = toLocal(a.center, at), move = (l: Pt[]) => l.map(([x, z]): Pt => [x + dx, z + dz])
    const near = ([x, z]: Pt) => Math.abs(x + dx) < reach && Math.abs(z + dz) < reach
    for (const b of a.buildings) if (b.rings[0].some(near)) out.buildings.push({ ...b, rings: b.rings.map(move) })
    for (const p of a.paths) if (p.line.some(near)) out.paths.push({ ...p, line: move(p.line) })
    for (const w of a.walls) if (w.line.some(near)) out.walls!.push({ ...w, line: move(w.line) })
    for (const k of ['trees', 'stones', 'crossings'] as const) out[k]!.push(...move(a[k].filter(near)))
  }
}

const back = ([x, z]: Pt, [lng, lat]: number[]) => [lng + x / (111_195 * Math.cos((lat * Math.PI) / 180)), lat - z / 111_195]
/** 지도에 그릴 길. wide 는 확대 단계 20 에서의 화면 너비다. */
export function roadLines(): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = []
  for (const a of loaded.values()) {
    const px = (512 * 2 ** 20) / (40_075_016 * Math.cos((a.center[1] * Math.PI) / 180))
    for (const p of a.paths) features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: p.line.map((q) => back(q, a.center)) },
      properties: { cls: p.cls, lanes: p.lanes, two: !p.oneway, wide: p.width * px, lane: (p.width * px) / Math.max(1, p.lanes!) } })
  }
  return { type: 'FeatureCollection', features }
}
