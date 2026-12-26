import { describe, expect, it } from 'vitest'
import { applyFilters, eraOf, groupByPlace } from '../src/filters'
import { formatYear, lifespan } from '../src/format'
import type { Grave } from '../src/types'

const g = (o: Partial<Grave>): Grave => ({
  id: 'Q1', name: '프레데리크 쇼팽', nameEn: 'Frédéric Chopin', text: '', birth: 1810, death: 1849, field: 'music', jobs: [],
  place: '페르 라셰즈 묘지', country: '프랑스', lng: 2.39, lat: 48.86, precision: 'exact', links: 200, wiki: '', ...o })

describe('연도 표기', () => {
  it('기원전과 연도 미상을 표시한다', () => {
    expect(formatYear(-100)).toBe('기원전 100')
    expect(formatYear(null)).toBe('?')
    expect(lifespan(g({ birth: -100, death: -44 }))).toBe('기원전 100–기원전 44')
    expect(lifespan(g({ birth: null, death: 1849 }))).toBe('?–1849')
    expect(lifespan(g({ birth: null, death: null }))).toBe('생몰년 미상')
  })
})

describe('시대', () => {
  it('사망 연도 기준, 없으면 출생 연도로 나눈다', () => {
    expect(eraOf(g({ death: 499 }))).toBe('ancient')
    expect(eraOf(g({ death: 500 }))).toBe('medieval')
    expect(eraOf(g({ death: 1500 }))).toBe('early')
    expect(eraOf(g({ death: 1800 }))).toBe('c19')
    expect(eraOf(g({ death: 1900 }))).toBe('modern')
    expect(eraOf(g({ death: null, birth: 1820 }))).toBe('c19')
    expect(eraOf(g({ death: null, birth: null }))).toBeNull()
  })
})

describe('검색과 필터', () => {
  const list = [g({}), g({ id: 'Q2', name: '조선 세종', nameEn: 'Sejong the Great', field: 'power', death: 1450, place: '영릉', country: '대한민국' })]
  const ids = (f: object) => applyFilters(list, { q: '', field: null, era: null, ...f }).map((x) => x.id)
  it('이름·영문 이름·묘지·나라를 띄어쓰기, 대소문자, 악센트와 상관없이 찾는다', () => {
    expect(ids({ q: '조선세종' })).toEqual(['Q2'])
    expect(ids({ q: 'frederic' })).toEqual(['Q1'])
    expect(ids({ q: '페르라셰즈' })).toEqual(['Q1'])
    expect(ids({ q: ' 대한민국 ' })).toEqual(['Q2'])
  })
  it('분야와 시대를 함께 적용하고, 없으면 빈 목록', () => {
    expect(ids({ field: 'power', era: 'medieval' })).toEqual(['Q2'])
    expect(ids({ field: 'music', era: 'medieval' })).toEqual([])
  })
})

describe('같은 자리 묶기', () => {
  it('좌표가 같은 인물은 한 핀으로 묶고 유명한 사람을 앞에 둔다', () => {
    const groups = groupByPlace([g({ id: 'a', links: 10 }), g({ id: 'b', links: 90 }), g({ id: 'c', lng: 0 })])
    expect(groups.map((x) => x.map((y) => y.id))).toEqual([['b', 'a'], ['c']])
  })
})
