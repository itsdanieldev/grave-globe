// .cache/raw.json → public/data/graves.json
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { EXCLUDE, MOVE, NOTES, REPLACE } from './corrections.mjs'
import { fieldOf, intro, pickBurial, yearOf } from './normalize.mjs'

const WORLD_LIMIT = 1000
const raw = JSON.parse(await readFile(new URL('../.cache/raw.json', import.meta.url), 'utf8'))
const texts = JSON.parse(await readFile(new URL('../.cache/texts.json', import.meta.url), 'utf8').catch(() => '{}'))
const ctx = { places: raw.places, areaTypes: new Set(raw.areaTypes), tooBroadTypes: new Set(raw.tooBroadTypes), tombTypes: new Set(raw.tombTypes),
  builtTypes: new Set(raw.builtTypes), partLabel: (id) => id && (raw.labels[id]?.labels?.en?.value ?? raw.labels[id]?.labels?.ko?.value) }
const label = (e) => e?.labels?.ko?.value ?? e?.labels?.mul?.value ?? e?.labels?.en?.value ?? ''
const labelEn = (e) => e?.labels?.en?.value ?? e?.labels?.mul?.value ?? ''
const value = (e, p) => e.claims[p]?.[0]?.mainsnak.datavalue.value

const placeNames = Object.fromEntries((await readFile(new URL('place-names.txt', import.meta.url), 'utf8')).trim().split('\n').map((l) => l.split('=')))
const hasKorean = (s) => /[가-힣]/.test(s)
const applied = new Set()
const addresses = JSON.parse(await readFile(new URL('../.cache/addresses.json', import.meta.url), 'utf8').catch(() => '{}'))
/** 한국·중국·일본은 큰 곳부터, 다른 나라는 작은 곳부터 적는다. */
function address(lat, lng, precision, country) {
  const a = addresses[`${lat},${lng}`]?.address
  if (!a) return undefined
  const first = (...k) => a[k.find((x) => a[x])]
  // 여러 문자로 겹쳐 적은 이름은 읽을 수 있는 첫 부분만 남긴다.
  for (const k in a) a[k] = a[k].match(/^[ -\u024f]+(?= [\u0600-\u06ff\u2d30-\u2d7f])/)?.[0] ?? a[k]
  const parts = [
    ...(precision === 'area' ? [] : [[a.road, a.house_number].filter(Boolean).join(' '), first('suburb', 'neighbourhood', 'quarter', 'hamlet', 'city_block')]),
    a.city && precision !== 'area' ? a.village : undefined, first('city', 'town', 'village', 'municipality', 'borough'), first('city') || !a.county ? undefined : a.county, first('state', 'province', 'region')]
  const big = ['kr', 'kp', 'jp', 'cn', 'tw'].includes(a.country_code)
  const list = [...new Set(parts.filter(Boolean))]
  if (big) { const road = precision !== 'area' && a.road ? list.shift() : ''; return [country, ...list.reverse(), road, precision !== 'area' && a.postcode ? `(${a.postcode})` : ''].filter(Boolean).join(' ') }
  return [...list, precision !== 'area' && a.postcode, country].filter(Boolean).join(', ')
}
const placeByEn = (en) => Object.keys(raw.places).find((id) => labelEn(raw.places[id]) === en)

const korea = new Set(raw.korea)
const skipped = { noPlace: 0 }
const graves = Object.entries(raw.people).flatMap(([id, e]) => {
  if (EXCLUDE[label(e)]) { applied.add(label(e)); return [] }
  const moved = MOVE[label(e)] && placeByEn(MOVE[label(e)])
  if (moved) applied.add(label(e))
  const spot = pickBurial(moved ? [{ rank: 'normal', mainsnak: { datavalue: { value: { id: moved } } } }] : e.claims.P119, ctx)
  if (!spot || !label(e)) { skipped.noPlace++; return [] }
  const place = raw.places[spot.place]
  const original = label(place)
  const placeName = hasKorean(original) ? original : placeNames[spot.place] ?? placeNames[original] ?? (/\b(grave|tomb)\b/i.test(original) ? `${label(e)}의 묘` : original)
  if (NOTES[label(e)] || REPLACE[label(e)]) applied.add(label(e))
  const jobs = [...new Set((e.claims.P106 ?? []).map((s) => label(raw.labels[s.mainsnak.datavalue.value.id])).filter(Boolean))]
  const ko = e.sitelinks?.kowiki?.title, en = e.sitelinks?.enwiki?.title
  const descKo = e.descriptions?.ko?.value ?? ''
  const text = (ko && texts[ko] && intro(texts[ko])) || descKo.replace(/\s*\([^)]*\d[^)]*\)/g, '')
  const url = (lang, t) => `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(t.replaceAll(' ', '_'))}`
  return [{
    id, name: label(e), nameEn: labelEn(e), text,
    birth: yearOf(e.claims.P569), death: yearOf(e.claims.P570),
    field: fieldOf((label(e).startsWith('교황') ? '교황 ' : '') + (descKo ||  e.descriptions?.en?.value || text), jobs),
    jobs: jobs.filter((j) => /[가-힣]/.test(j)).slice(0, 3),
    place: placeName, placeOriginal: placeName !== original && original ? original : undefined, note: NOTES[label(e)], country: label(raw.labels[value(place, 'P17')?.id]),
    lng: +spot.lng.toFixed(6), lat: +spot.lat.toFixed(6), precision: spot.precision, links: raw.links[id],
    image: value(e, 'P18'), graveImage: value(e, 'P1442'),
    ...REPLACE[label(e)],
    wiki: ko ? url('ko', ko) : en ? url('en', en) : `https://www.wikidata.org/wiki/${id}`,
  }]
}).sort((a, b) => b.links - a.links)

const out = graves.filter((g, i) => i < WORLD_LIMIT || korea.has(g.id))
for (const g of out) g.address = address(g.lat, g.lng, g.precision, g.country)
await mkdir(new URL('../public/data/', import.meta.url), { recursive: true })
await writeFile(new URL('../public/data/graves.json', import.meta.url), '[\n' + out.map((g) => JSON.stringify(g)).join(',\n') + '\n]\n')
for (const n of Object.keys({ ...EXCLUDE, ...MOVE, ...NOTES, ...REPLACE })) if (!applied.has(n)) console.warn('적용되지 않은 교정:', n)
console.log('번역 없는 장소:', out.filter((g) => !hasKorean(g.place)).map((g) => `${g.place} <${g.name}>`).join(' | '))
const count = (k) => out.reduce((m, g) => ((m[g[k]] = (m[g[k]] ?? 0) + 1), m), {})
console.log({ total: out.length, available: graves.length, skipped, precision: count('precision'), field: count('field'),
  noText: out.filter((g) => !g.text).length, noImage: out.filter((g) => !g.image).length, graveImage: out.filter((g) => g.graveImage).length, noPlaceName: out.filter((g) => !g.place).length })
