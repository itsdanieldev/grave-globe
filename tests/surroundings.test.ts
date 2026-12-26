import { describe, expect, it } from 'vitest'
import { graveKind, inside, nearestOnLines, toLocal } from '../src/surroundings'

describe('무덤 주변 좌표', () => {
  it('경위도를 무덤 기준 미터로 바꾼다 (x 동쪽, z 남쪽)', () => {
    const [x, z] = toLocal([2.4, 48.861], [2.39, 48.86])
    expect(x).toBeCloseTo(731.6, 0)
    expect(z).toBeCloseTo(-111.2, 0)
  })
  it('구멍 뚫린 건물의 안뜰은 건물 안이 아니다', () => {
    const sq = (r: number): [number, number][] => [[-r, -r], [r, -r], [r, r], [-r, r], [-r, -r]]
    expect(inside([0, 0], [sq(5)])).toBe(true)
    expect(inside([0, 0], [sq(5), sq(2)])).toBe(false)
    expect(inside([9, 0], [sq(5)])).toBe(false)
  })
  it('가장 가까운 길 위의 점을 찾고, 길이 없으면 null', () => {
    expect(nearestOnLines([0, 0], [{ line: [[-10, 3], [10, 3]], width: 2 }, { line: [[8, -9], [8, 9]], width: 2 }])).toEqual({ point: [0, 3], distance: 3 })
    expect(nearestOnLines([0, 0], [])).toBeNull()
  })
})

describe('무덤 모습', () => {
  const g = (place: string, country = '프랑스', death = 1850, precision: 'exact' | 'site' = 'exact') => ({ place, country, death, precision })
  it('성당과 영묘는 실내, 교회 묘지와 공동묘지는 바깥', () => {
    expect(graveKind(g('팡테옹'), false)).toBe('indoor')
    expect(graveKind(g('웨스트민스터 사원'), true)).toBe('indoor')
    expect(graveKind(g('지베르니 교회 묘지'), true)).toBe('stone')
    expect(graveKind(g('페르 라셰즈 묘지', '프랑스', 1849, 'site'), true)).toBe('stone')
  })
  it('조선의 능묘와 현충원은 봉분, 요즘 추모공원은 비석', () => {
    expect(graveKind(g('영릉', '대한민국', 1450), false)).toBe('mound')
    expect(graveKind(g('국립서울현충원', '대한민국', 1979), false)).toBe('mound')
    expect(graveKind(g('스카이캐슬', '대한민국', 2019), false)).toBe('stone')
  })
})
