import type { Grave } from './types'

/** 무덤을 원점으로 한 미터 좌표. x 는 동쪽, z 는 남쪽. */
export type Pt = [number, number]
export type Polygon = Pt[][]
export interface Path { line: Pt[]; width: number }
export interface Surroundings {
  buildings: { rings: Polygon; height: number }[]
  paths: Path[]
  cemetery: Polygon[]
  green: Polygon[]
  water: Polygon[]
}
export const EMPTY: Surroundings = { buildings: [], paths: [], cemetery: [], green: [], water: [] }

const METERS = 111_195
export const toLocal = ([lng, lat]: number[], [lng0, lat0]: number[]): Pt =>
  [(lng - lng0) * METERS * Math.cos((lat0 * Math.PI) / 180), (lat0 - lat) * METERS]

export function inside([x, z]: Pt, rings: Polygon) {
  let hit = false
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, zi] = r[i], [xj, zj] = r[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit
  }
  return hit
}

export function nearestOnLines([x, z]: Pt, paths: Path[]) {
  let best: { point: Pt; distance: number } | null = null
  for (const { line } of paths) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], dx = line[i][0] - ax, dz = line[i][1] - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    const point: Pt = [ax + t * dx, az + t * dz], distance = Math.hypot(point[0] - x, point[1] - z)
    if (!best || distance < best.distance) best = { point, distance }
  }
  return best
}

export type Kind = 'stone' | 'mound' | 'indoor'
const OUTDOOR = /묘지|묘역|파크|공원|정원|현충원|목장/
const INDOOR = /성당|교회|대성전|사원|예배당|팡테옹|판테온|영묘|기념당|성전|모스크|묘실|박물관|도서관|수도원|궁전|묘당|카타콤|납골당/
const KOREA = /대한민국|조선민주주의|북한/

/** 어떤 모습으로 그릴지 정한다. 실제 비석 모양은 알 수 없으므로 장소의 성격만 따른다. */
export function graveKind(g: Pick<Grave, 'place' | 'country' | 'death'>, inBuilding: boolean): Kind {
  const outdoor = OUTDOOR.test(g.place)
  if (!outdoor && (inBuilding || INDOOR.test(g.place))) return 'indoor'
  if (KOREA.test(g.country) && ((g.death ?? 0) < 1900 || /현충원|[릉묘]$/.test(g.place))) return 'mound'
  return 'stone'
}
