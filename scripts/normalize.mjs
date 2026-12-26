// 원본 데이터를 지도에 쓸 값으로 바꾸는 순수 함수들
const RANK = { exact: 3, site: 2, area: 1 }
const valueOf = (s) => s?.mainsnak?.datavalue?.value
const best = (claims) => {
  const live = (claims ?? []).filter((s) => s.rank !== 'deprecated' && valueOf(s) !== undefined)
  const preferred = live.filter((s) => s.rank === 'preferred')
  return preferred.length ? preferred : live
}

// 심장, 뇌, 뼈, 머리, 기념비(시신 없음), 유골 뿌림 → 무덤이 아니다
const NOT_A_GRAVE = /heart|brain|bone|head|relic|cenotaph|scatter|심장|뇌|뼈|머리|기념비|유골/i

/** 매장 기록 중 지금의 무덤을 가장 구체적으로 가리키는 하나를 고른다. */
export function pickBurial(statements, { places, areaTypes, tooBroadTypes, tombTypes, builtTypes, partLabel = (x) => x }) {
  const current = (statements ?? []).filter((s) => !s.qualifiers?.P582 && !NOT_A_GRAVE.test(partLabel(s.qualifiers?.part) ?? ''))
  const candidates = best(current).flatMap((s) => {
    const id = valueOf(s).id
    const own = s.qualifiers?.P625?.[0]?.datavalue?.value
    if (own) return [{ place: id, lng: own.longitude, lat: own.latitude, precision: 'exact' }]
    const place = places[id]
    const at = valueOf(best(place?.claims?.P625)[0])
    if (!at) return []
    const types = best(place.claims.P31).map((t) => valueOf(t).id)
    const has = (set) => types.some((t) => set.has(t))
    const precision = has(tombTypes) ? 'exact' : has(tooBroadTypes) ? null : has(areaTypes) && !has(builtTypes) ? 'area' : 'site'
    return precision ? [{ place: id, lng: at.longitude, lat: at.latitude, precision }] : []
  })
  return candidates.sort((a, b) => RANK[b.precision] - RANK[a.precision])[0] ?? null
}

/** 연도. 기원전은 음수. 10년 단위보다 불확실하면 null. */
export function yearOf(claims) {
  const v = valueOf(best(claims)[0])
  if (!v || v.precision < 8) return null
  return Number(v.time.match(/^[+-]?\d+/)[0])
}

const RULES = [
  ['thought', /교황/],
  ['music', /작곡|음악|피아노|피아니스트|가수|지휘자|싱어|바이올린|기타 연주|기타리스트|오르가|카펠|작사|래퍼|드러머|recording artist|musician|composer|singer|rapper/i],
  ['screen', /배우|영화|감독|무용|안무|코미디|마술사|연극|성우|actor|actress|film|dancer/i],
  ['sport', /선수|체스|축구|복서|권투|레이서|레이싱 드라이버|야구|농구|테니스|무술|athlete|player|racing/i],
  ['science', /물리|수학|화학|천문|생물|식물학|동물학|의사|의학|생리학|과학|발명가|기술자|공학|통계학|지질|박물학|간호사|경제학|고고학|심리학|정신분석|physic|scien|math|chemi|inventor|engineer/i],
  ['art', /화가|조각가|건축|판화|미술|삽화|사진가|디자이너|예술가|서예|painter|sculptor|architect|artist/i],
  ['thought', /철학|신학|교황|주교|신부|성인|선교|종교|수도|수녀|승려|사상가|사회학|예언|랍비|유학자|성리학|사도|목사|philosoph|theolog|saint|priest|prophet|pope/i],
  ['war', /군인|장군|장교|제독|군사|탐험|항해|비행사|우주비행|파일럿|해적|나치|원수|무장|explorer|military|general|admiral|astronaut/i],
  ['letters', /작가|시인|소설|수필|동화|문학|저술|writer|poet|novelist|author|playwright/i],
  ['power', /정치|군주|국왕|황제|왕비|왕후|여왕|대왕|왕조|대통령|총리|통치|파라오|귀족|공주|왕자|왕세자|황후|술탄|칸|차르|\d+대 .*왕|왕$|혁명|외교관|운동가|독립|대공|총통|후궁|politic|king|queen|emperor|president|ruler|pharaoh|empress|consort|sultan|minister|prince|activist|revolution/i],
]

// 설명 어디에 나오든 다른 직업보다 앞서는 자리
const TITLES = /대통령|총리|국왕|임금|군주|황제|여왕|왕비|추존왕|추장|건국자|서기장|통치자|술탄|독재/

/** 한 줄 설명에 먼저 나오는 분야를 가장 강한 근거로, 없으면 직업 목록의 다수로 정한다. */
export function fieldOf(description, jobs) {
  const score = new Map()
  const add = (f, n) => score.set(f, (score.get(f) ?? 0) + n)
  const hits = RULES.map(([f, re]) => [f, description.search(re)]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1])
  if (hits[0]) add(hits[0][0], 4)
  if (TITLES.test(description) && !/교황/.test(description)) add('power', 5)
  for (const job of jobs) for (const [f, re] of RULES) if (re.test(job)) { add(f, 1); break }
  return [...score].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'etc'
}

/** 위키백과 머리말에서 괄호를 걷어내고 max 글자 안팎의 온전한 문장만 남긴다. */
export function intro(text, max = 170) {
  let s = text.split('\n').find((p) => p.trim().length > 20) ?? ''
  for (let prev; prev !== s;) { prev = s; s = s.replace(/\s*[(（][^()（）]*[)）]/g, '') }
  // 원문에서 틀이 빠지며 괄호 한쪽만 남은 경우
  s = s.replace(/\s*[(（][^()（）]*?[일년](?=[은는]\s)/g, '').replace(/^([^,()\d]*?)[,\s]+\d[^()（）]*[)）]/, '$1')
  if (/[()（）]/.test(s)) return ''
  const sentences = s.replace(/\s+/g, ' ').trim().split(/(?<=[다요][.])\s+/)
  let out = ''
  for (const one of sentences) { if (out && (out + ' ' + one).length > max) break; out = out ? out + ' ' + one : one }
  return /[.다]$/.test(out) ? out : '' // 중간에 잘린 원문은 쓰지 않는다
}
