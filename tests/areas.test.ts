import { afterEach, expect, test, vi } from 'vitest'
import { covers, gather, loadAreas, roadLines } from '../src/areas'
import { EMPTY, type Surroundings } from '../src/surroundings'

const files: Record<string, unknown> = {
  'index.json': { boxes: [[1.99, 47.99, 2.01, 48.01], [100, 10, 100.1, 10.1]], tiles: ['16566-11390', '25486-15471'] },
  // 10m 네모 건물, 동쪽으로 100m 뻗은 4차로 길, 나무 두 그루
  '16566-11390.json': { c: [2, 48], b: [[[0, 300, 0, -1, -1, 0, 0], [0, 0, 100, 0, 0, 100, -100, 0]]], r: [[3, 136, 4, 0, 0, 0, 1000, 0]], t: [50, 50, 10, 0], s: [], w: [], x: [] },
}
vi.stubGlobal('fetch', vi.fn(async (url: string) => { const f = files[url.split('areas/')[1]]; return { ok: Boolean(f), status: f ? 200 : 404, json: async () => f } }))
afterEach(() => vi.clearAllMocks())
const blank = (): Surroundings => ({ ...EMPTY, buildings: [], paths: [], trees: [], stones: [], crossings: [], walls: [] })

test('둘레에 걸치는 구역만 한 번 받는다', async () => {
  expect(await loadAreas([2, 48], 500)).toBe(true)
  expect(await loadAreas([2, 48], 500)).toBe(false)
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(covers([2.002, 48.001])).toBe(true)
  expect(covers([2.02, 48])).toBe(false)
})
test('보는 지점을 원점으로 옮겨 담고 먼 것은 뺀다', () => {
  const out = blank()
  gather([2, 48 + 100 / 111_195], 500, out)
  expect(out.buildings[0].height).toBe(30)
  expect(out.buildings[0].rings[0].map((p) => p.map(Math.round))).toEqual([[0, 100], [10, 100], [10, 110], [0, 110]])
  expect(out.trees!.map((p) => p.map(Math.round))).toEqual([[5, 105], [6, 105]])
  const far = blank(); gather([2.1, 48], 500, far)
  expect(far.buildings).toHaveLength(0)
})
test('길은 실제 너비를 화면 너비로 바꿔 넘긴다', () => {
  const [f] = roadLines().features
  expect(f.properties).toMatchObject({ cls: 3, lanes: 4, two: true })
  expect(f.properties!.wide / f.properties!.lane).toBeCloseTo(4)
  expect((f.geometry as GeoJSON.LineString).coordinates[1][0]).toBeCloseTo(2 + 100 / (111_195 * Math.cos((48 * Math.PI) / 180)), 6)
})
