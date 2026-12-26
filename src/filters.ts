import type { Field, Grave } from './types'

export type Era = 'ancient' | 'medieval' | 'early' | 'c19' | 'modern'
export const ERAS: Record<Era, string> = {
  ancient: '고대 (~499)', medieval: '중세 (500~1499)', early: '근세 (1500~1799)', c19: '19세기', modern: '20세기 이후',
}
export interface Filters { q: string; field: Field | null; era: Era | null }

export function eraOf(g: Pick<Grave, 'birth' | 'death'>): Era | null {
  const y = g.death ?? g.birth
  if (y === null) return null
  return y < 500 ? 'ancient' : y < 1500 ? 'medieval' : y < 1800 ? 'early' : y < 1900 ? 'c19' : 'modern'
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f\s·,.-]/g, '').normalize('NFC').toLowerCase()
const keys = new WeakMap<Grave, string>()
function keyOf(g: Grave) {
  let k = keys.get(g)
  if (k === undefined) keys.set(g, (k = [g.name, g.nameEn, g.place, g.placeOriginal ?? '', g.country].map(fold).join('|')))
  return k
}

export function applyFilters(graves: Grave[], { q, field, era }: Filters) {
  const needle = fold(q)
  return graves.filter((g) => (!field || g.field === field) && (!era || eraOf(g) === era) && (!needle || keyOf(g).includes(needle)))
}

export function groupByPlace(graves: Grave[]): Grave[][] {
  const groups = new Map<string, Grave[]>()
  for (const g of graves) {
    const k = `${g.lng.toFixed(5)},${g.lat.toFixed(5)}`
    groups.get(k)?.push(g) ?? groups.set(k, [g])
  }
  return [...groups.values()].map((l) => l.sort((a, b) => b.links - a.links))
}
