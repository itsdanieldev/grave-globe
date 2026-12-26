// 위키데이터에서 원본을 받아 .cache/raw.json 에 저장한다.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

const UA = { 'User-Agent': 'GraveGlobe/0.1 (static dataset builder)' }
const CACHE = new URL('../.cache/', import.meta.url)
await mkdir(CACHE, { recursive: true })

async function getJson(url, init = {}) {
  const key = createHash('sha1').update(url + (init.body ?? '')).digest('hex')
  const file = new URL(key + '.json', CACHE)
  try { return JSON.parse(await readFile(file, 'utf8')) } catch {}
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { ...init, headers: { ...UA, ...init.headers } }).catch((e) => ({ ok: false, status: e.message }))
    if (res.ok) {
      const json = await res.json()
      if (!json.error) { await writeFile(file, JSON.stringify(json)); await new Promise((r) => setTimeout(r, 300)); return json }
    }
    if (attempt === 5) throw new Error(`${res.status} ${url.slice(0, 120)}`)
    const wait = Number(res.headers?.get('retry-after')) || 3 * 2 ** attempt
    console.error(`${res.status}: ${wait}초 뒤 재시도`)
    await new Promise((r) => setTimeout(r, wait * 1000))
  }
}

export async function sparql(query) {
  const json = await getJson('https://query.wikidata.org/sparql', {
    method: 'POST',
    headers: { Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ query }).toString(),
  })
  return json.results.bindings.map((b) =>
    Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value.replace('http://www.wikidata.org/entity/', '')])))
}

const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n))
async function pool(items, size, fn) {
  const out = []; let i = 0
  await Promise.all(Array.from({ length: size }, async () => { while (i < items.length) { const n = i++; out[n] = await fn(items[n]) } }))
  return out
}

// 일반 API는 요청 제한이 심해서, 필요한 항목만 질의 서비스로 받아 같은 모양(claims)으로 맞춘다.
const values = (ids) => ids.map((i) => 'wd:' + i).join(' ')
const batched = async (ids, size, query) => (await pool(chunk(ids, size), 3, (c) => sparql(query(values(c))))).flat()
const rankOf = (iri) => (iri.endsWith('PreferredRank') ? 'preferred' : iri.endsWith('DeprecatedRank') ? 'deprecated' : 'normal')
const point = (wkt) => { const [longitude, latitude] = wkt.match(/-?[\d.]+(?:[eE]-?\d+)?/g).map(Number); return { longitude, latitude } }
const isEntity = (v) => /^Q\d+$/.test(v)

async function names(ids, out) {
  const rows = await batched(ids, 400, (v) => `SELECT ?e ?l (LANG(?l) AS ?lang) WHERE { VALUES ?e {${v}} ?e rdfs:label ?l FILTER(LANG(?l) IN ("ko","en","mul")) }`)
  for (const r of rows) ((out[r.e] ??= { claims: {} }).labels ??= {})[r.lang] = { value: r.l }
}
async function descriptions(ids, out) {
  const rows = await batched(ids, 400, (v) => `SELECT ?e ?l (LANG(?l) AS ?lang) WHERE { VALUES ?e {${v}} ?e schema:description ?l FILTER(LANG(?l) IN ("ko","en")) }`)
  for (const r of rows) ((out[r.e] ??= { claims: {} }).descriptions ??= {})[r.lang] = { value: r.l }
}
const claim = (out, id, prop, value, extra = {}) =>
  (((out[id] ??= { claims: {} }).claims[prop]) ??= []).push({ rank: 'normal', mainsnak: { datavalue: { value } }, ...extra })

async function loadPeople(ids) {
  const out = {}
  const [burials, dates, facts, wikis] = await Promise.all([
    batched(ids, 400, (v) => `SELECT ?e ?s ?v ?rank ?coord ?end ?part ?role WHERE { VALUES ?e {${v}} ?e p:P119 ?s . ?s ps:P119 ?v; wikibase:rank ?rank . OPTIONAL {?s pq:P625 ?coord} OPTIONAL {?s pq:P582 ?end} OPTIONAL {?s pq:P518 ?part} OPTIONAL {?s pq:P3831 ?role} }`),
    batched(ids, 400, (v) => `SELECT ?e ?prop ?t ?prec ?rank WHERE { VALUES ?e {${v}} VALUES (?prop ?a ?b) {("P569" p:P569 psv:P569) ("P570" p:P570 psv:P570)} ?e ?a ?s . ?s ?b ?n; wikibase:rank ?rank . ?n wikibase:timeValue ?t; wikibase:timePrecision ?prec }`),
    batched(ids, 400, (v) => `SELECT ?e ?prop ?v WHERE { VALUES ?e {${v}} VALUES (?prop ?a) {("P106" wdt:P106) ("P18" wdt:P18) ("P1442" wdt:P1442)} ?e ?a ?v }`),
    batched(ids, 400, (v) => `SELECT ?e ?site ?title WHERE { VALUES ?e {${v}} VALUES (?site ?w) {("kowiki" <https://ko.wikipedia.org/>) ("enwiki" <https://en.wikipedia.org/>)} ?a schema:about ?e; schema:isPartOf ?w; schema:name ?title }`),
    names(ids, out),
    descriptions(ids, out),
  ])
  const seen = new Set()
  for (const r of burials) {
    if (!isEntity(r.v) || seen.has(r.s)) continue
    seen.add(r.s)
    claim(out, r.e, 'P119', { id: r.v }, { rank: rankOf(r.rank), qualifiers: {
      ...(r.coord && { P625: [{ datavalue: { value: point(r.coord) } }] }), ...(r.end && { P582: [r.end] }), ...((r.part || r.role) && { part: r.part ?? r.role }) } })
  }
  for (const r of dates) claim(out, r.e, r.prop, { time: historicalTime(r.t), precision: +r.prec }, { rank: rankOf(r.rank) })
  for (const r of facts) {
    if (r.prop === 'P106') { if (isEntity(r.v)) claim(out, r.e, r.prop, { id: r.v }) }
    else claim(out, r.e, r.prop, decodeURIComponent(r.v.split('/').pop()))
  }
  for (const r of wikis) ((out[r.e] ??= { claims: {} }).sitelinks ??= {})[r.site] = { title: r.title }
  return out
}

/** 질의 서비스는 0년이 있는 달력을 쓴다(기원전 100년 = -0099). 역사 표기로 되돌린다. */
function historicalTime(t) {
  const [, year, rest] = t.match(/^([+-]?\d+)(-.*)$/)
  return `${+year <= 0 ? +year - 1 : '+' + +year}${rest}`
}

async function loadPlaces(ids) {
  const out = {}
  const [rows] = await Promise.all([
    batched(ids, 400, (v) => `SELECT ?e ?prop ?v WHERE { VALUES ?e {${v}} VALUES (?prop ?a) {("P31" wdt:P31) ("P17" wdt:P17) ("P625" wdt:P625)} ?e ?a ?v }`),
    names(ids, out),
  ])
  for (const r of rows) if (r.prop === 'P625' ? r.v.startsWith('Point') : isEntity(r.v)) claim(out, r.e, r.prop, r.prop === 'P625' ? point(r.v) : { id: r.v })
  return out
}

const ranges = [[75, 82], [82, 92], [92, 110], [110, 1000]]
const world = (await pool(ranges, 4, ([a, b]) => sparql(
  `SELECT DISTINCT ?p ?links WHERE { ?p wikibase:sitelinks ?links . FILTER(?links >= ${a} && ?links < ${b}) ?p wdt:P119 []; wdt:P31 wd:Q5 }`))).flat()
const korea = await sparql(
  `SELECT DISTINCT ?p ?links WHERE { VALUES ?c {wd:Q884 wd:Q423} ?pl wdt:P17 ?c . ?p wdt:P119 ?pl; wdt:P31 wd:Q5; wikibase:sitelinks ?links . FILTER(?links >= 10) }`)
const links = Object.fromEntries([...world, ...korea].map((r) => [r.p, +r.links]))
const people = await loadPeople(Object.keys(links))

const refs = (e, p) => (e.claims?.[p] ?? []).map((s) => s.mainsnak.datavalue?.value?.id).filter(Boolean)
const all = Object.values(people)
const placeIds = [...new Set(all.flatMap((e) => refs(e, 'P119')))]
const places = await loadPlaces(placeIds)
const labelIds = [...new Set([...all.flatMap((e) => refs(e, 'P106')), ...Object.values(places).flatMap((e) => refs(e, 'P17')),
  ...all.flatMap((e) => (e.claims.P119 ?? []).map((s) => s.qualifiers.part).filter((v) => v && isEntity(v)))])]
const labels = {}
await names(labelIds, labels)
const typeIds = [...new Set(Object.values(places).flatMap((e) => refs(e, 'P31')))]

// 하위 분류까지 따라가 '도시·지역', '너무 넓은 곳', '무덤 그 자체'를 가른다.
const under = async (roots) => (await pool(chunk(typeIds, 150), 3, (c) => sparql(
  `SELECT DISTINCT ?t WHERE { VALUES ?t {${c.map((t) => 'wd:' + t).join(' ')}} VALUES ?r {${roots.map((t) => 'wd:' + t).join(' ')}} ?t wdt:P279* ?r }`))).flat().map((r) => r.t)
const [areaTypes, tooBroadTypes, tombTypes, builtTypes] = await Promise.all([
  under(['Q486972', 'Q56061', 'Q23442']), // 정착지, 행정구역, 섬
  under(['Q6256', 'Q15324', 'Q5107']), // 국가, 수역, 대륙
  under(['Q173387', 'Q381885', 'Q162875']), // 무덤, 묘실, 영묘
  under(['Q41176', 'Q39614', 'Q1370598']), // 건물, 묘지, 예배 장소
])
await writeFile(new URL('raw.json', CACHE), JSON.stringify({ links, korea: korea.map((r) => r.p), people, places, labels, areaTypes, tooBroadTypes, tombTypes, builtTypes }))
console.log({ world: world.length, korea: korea.length, places: placeIds.length })
