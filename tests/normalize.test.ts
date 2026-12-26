import { describe, expect, it } from 'vitest'
// @ts-expect-error 순수 JS 스크립트
import { fieldOf, intro, pickBurial, yearOf } from '../scripts/normalize.mjs'

const coord = (longitude: number, latitude: number) => ({ mainsnak: { datavalue: { value: { longitude, latitude } } }, rank: 'normal' })
const ref = (id: string) => ({ mainsnak: { datavalue: { value: { id } } }, rank: 'normal' })
const place = (type: string, c?: any) => ({ claims: { P31: [ref(type)], ...(c && { P625: [c] }) } })
const ctx = {
  places: {
    cem: place('cemetery', coord(1, 1)), tomb: place('tomb', coord(2, 2)), city: place('city', coord(3, 3)),
    castle: { claims: { P31: [ref('city'), ref('church')], P625: [coord(6, 6)] } }, land: place('country', coord(4, 4)), sea: place('ocean', coord(5, 5)), nowhere: place('cemetery'),
  },
  areaTypes: new Set(['city']), tooBroadTypes: new Set(['country', 'ocean']), tombTypes: new Set(['tomb']), builtTypes: new Set(['church']),
}
const burial = (id: string, qualifiers = {}, rank = 'normal') => ({ ...ref(id), qualifiers, rank })
const at = (longitude: number, latitude: number) => ({ P625: [{ datavalue: { value: { longitude, latitude } } }] })

describe('pickBurial', () => {
  it('무덤 자체의 좌표를 묘지 좌표보다 우선한다', () => {
    expect(pickBurial([burial('cem', at(9, 8))], ctx)).toEqual({ place: 'cem', lng: 9, lat: 8, precision: 'exact' })
  })
  it('묘지는 site, 영묘는 exact, 도시는 area', () => {
    expect(pickBurial([burial('cem')], ctx).precision).toBe('site')
    expect(pickBurial([burial('tomb')], ctx).precision).toBe('exact')
    expect(pickBurial([burial('city')], ctx).precision).toBe('area')
  })
  it('이장되기 전 무덤은 고르지 않는다', () => {
    expect(pickBurial([burial('tomb', { P582: [{}] }), burial('cem')], ctx).place).toBe('cem')
  })
  it('더 구체적인 곳을 고르고, 우선 순위로 지정된 항목이 있으면 그것을 따른다', () => {
    expect(pickBurial([burial('city'), burial('cem')], ctx).place).toBe('cem')
    expect(pickBurial([burial('tomb'), burial('cem', {}, 'preferred')], ctx).place).toBe('cem')
  })
  it('국가·바다뿐이거나 좌표가 없거나 폐기된 항목이면 null', () => {
    expect(pickBurial([burial('land')], ctx)).toBeNull()
    expect(pickBurial([burial('sea')], ctx)).toBeNull()
    expect(pickBurial([burial('nowhere')], ctx)).toBeNull()
    expect(pickBurial([burial('cem', {}, 'deprecated')], ctx)).toBeNull()
  })
})

describe('무덤이 아닌 기록', () => {
  it('심장·뇌만 있거나 시신 없는 기념비는 고르지 않는다', () => {
    expect(pickBurial([burial('tomb', { part: 'heart' }), burial('cem')], ctx).place).toBe('cem')
    expect(pickBurial([burial('cem', { part: "Albert Einstein's brain" })], ctx)).toBeNull()
    expect(pickBurial([burial('cem', { part: 'body' })], ctx).place).toBe('cem')
  })
  it('도시로도 분류된 교회는 도시가 아니라 건물로 본다', () => {
    expect(pickBurial([burial('castle')], ctx).precision).toBe('site')
  })
})

describe('yearOf', () => {
  const t = (time: string, precision = 11) => [{ rank: 'normal', mainsnak: { datavalue: { value: { time, precision } } } }]
  it('기원전은 음수, 세기 단위 이하로 불확실하면 null', () => {
    expect(yearOf(t('-0100-07-12T00:00:00Z'))).toBe(-100)
    expect(yearOf(t('+1756-01-27T00:00:00Z'))).toBe(1756)
    expect(yearOf(t('+0600-00-00T00:00:00Z', 7))).toBeNull()
    expect(yearOf(undefined)).toBeNull()
  })
})

describe('fieldOf', () => {
  it('설명을 가장 강한 근거로 삼고, 없으면 직업의 다수를 따른다', () => {
    expect(fieldOf('폴란드의 작곡가', ['작가', '교사', '피아노 연주자'])).toBe('music')
    expect(fieldOf('', ['소설가', '시인', '정치인'])).toBe('letters')
    expect(fieldOf('조선의 제4대 국왕', ['언어학자'])).toBe('power')
    expect(fieldOf('미국의 군인, 제40대 대통령', ['영화 배우'])).toBe('power')
    expect(fieldOf('', ['영화 배우', '가수', '텔레비전 배우'])).toBe('screen')
    expect(fieldOf('', [])).toBe('etc')
  })
})

describe('intro', () => {
  it('괄호를 걷어내고 문장 단위로 자른다', () => {
    expect(intro('홍길동(洪吉童, 1500년 (추정) ~ )은 의적이다. 둘째 문장이다. 셋째다.', 20)).toBe('홍길동은 의적이다. 둘째 문장이다.')
  })
  it('짝이 안 맞는 괄호도 걷어내고, 못 고치면 빈 글을 준다', () => {
    expect(intro('이순신(李舜臣, 1545년 4월 28일~1598년 12월 16일은 조선 중기 한국의 무신이다.')).toBe('이순신은 조선 중기 한국의 무신이다.')
    expect(intro('호찌민, 1890년 5월 19일~1969년 9월 2일)은 베트남의 공산주의 혁명가이다.')).toBe('호찌민은 베트남의 공산주의 혁명가이다.')
    expect(intro('루이 14세(프랑스어: Louis XIV, 본명: 루이 디외도네는 프랑스의 국왕이다.')).toBe('')
    expect(intro('샬럿 브론테(Charlotte Brontë, 1816년 ~ 1855년)는 영국')).toBe('')
    expect(intro('티베리우스 율리우스 카이사르 아우구스투스(라틴어: Tiberius Julius Caesar')).toBe('')
  })
})
