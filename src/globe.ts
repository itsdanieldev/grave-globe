import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, LngLatLike } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { clouds } from './clouds'
import { covers, gather, loadAreas, roadLines } from './areas'
import { groupByPlace } from './filters'
import { storyStyle, wide } from './map-style'
import { EMPTY, toLocal, type Polygon, type Pt, type Surroundings } from './surroundings'
import type { Grave } from './types'

maplibregl.setWorkerUrl(workerUrl)

/** 지도 요청이 끊기면 잠시 뒤 다시 받는다. 없는 조각(4xx)은 다시 묻지 않는다. */
maplibregl.addProtocol('again', async ({ url, type, headers }, { signal }) => {
  for (let n = 0; ; n++) {
    let status = 0
    try {
      const res = await fetch(url.slice('again://'.length), { signal, headers })
      if (res.ok) return { data: type === 'json' ? await res.json() : await res.arrayBuffer(), cacheControl: res.headers.get('cache-control'), expires: res.headers.get('expires') }
      status = res.status
      throw new Error(`${res.status} ${url}`)
    } catch (e) {
      if (signal.aborted || n === 2 || (status >= 400 && status < 500 && status !== 429)) throw Object.assign(e as Error, { status })
    }
    await new Promise((r) => setTimeout(r, 400 * 3 ** n + Math.random() * 300))
    signal.throwIfAborted()
  }
})

const calm = matchMedia('(prefers-reduced-motion: reduce)')
const narrow = matchMedia('(max-width: 760px)')
const ZOOM = { exact: 17, site: 15.5, area: 10.5 }
export const HOME: { center: LngLatLike; zoom: number } = { center: [52, 30], zoom: narrow.matches ? 1.2 : 2.3 }

const toGeoJson = (graves: Grave[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: groupByPlace(graves).map((g) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [g[0].lng, g[0].lat] },
    properties: {
      ids: g.map((x) => x.id).join(' '), n: g.length, links: g[0].links, precision: g[0].precision,
      label: g.length > 1 ? `${g[0].name} 외 ${g.length - 1}명` : g[0].name,
    },
  })),
})

export class Globe {
  readonly map: maplibregl.Map
  private spinning = !calm.matches
  private graves: Grave[] = []
  private chosen: Grave | null = null
  private bearing = 0

  constructor(container: HTMLElement, private onPick: (ids: string[]) => void, onZoom: (z: number) => void) {
    this.map = new maplibregl.Map({
      transformRequest: (url) => ({ url: url.startsWith('https://') ? 'again://' + url : url }),
      container, style: storyStyle, ...HOME, maxZoom: 19.5, maxPitch: 70, attributionControl: false, localIdeographFontFamily: "'Pretendard Variable', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif",
    })
    this.map.addControl(new maplibregl.AttributionControl({ compact: narrow.matches, customAttribution: '인물 정보: Wikidata, 위키백과' }), 'bottom-right')
    // 좁은 화면에서는 출처를 접어 두고 버튼으로 펼친다.
    this.map.once('load', () => { if (narrow.matches) container.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show') })
    this.map.on('zoom', () => onZoom(this.map.getZoom()))
    this.map.on('style.load', () => { this.addPlates(); this.addTurf(); this.addGraves(); this.addRoads(); this.addScenery(); this.mark(this.chosen); this.spin() })
    const stop = () => this.stopSpin()
    for (const e of ['mousedown', 'touchstart', 'wheel', 'keydown'] as const) container.addEventListener(e, stop, { passive: true })
  }

  /** 첫 화면에서만 천천히 돈다. 손대는 순간 멈춘다. */
  private spin() {
    let last = performance.now()
    const step = (now: number) => {
      if (!this.spinning) return
      const c = this.map.getCenter()
      c.lng += Math.min(now - last, 100) * 0.0025
      last = now
      this.map.jumpTo({ center: c })
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }
  stopSpin() { this.spinning = false }

  private addScenery() {
    const m = this.map
    m.addLayer(clouds(calm.matches), 'chosen')
    // 나무는 무거우니 처음 가까이 갈 때 불러온다.
    const near = async () => {
      if (m.getZoom() < 13.5) return
      m.off('zoom', near)
      try {
        const { town } = await import('./town')
        if (m.getLayer('houses')) return
        const layer = town((at, reach) => this.read(at, reach))
        m.addLayer(layer, 'road-name')
        this.onArea = () => layer.refresh()
      } catch (e) { console.warn(e) }
    }
    const fetchNear = () => { if (m.getZoom() >= 14) this.detail(m.getCenter().toArray(), 900) }
    m.on('moveend', fetchNear); fetchNear()
    m.on('zoom', near); near()
  }

  private onArea = () => {}
  /** 무덤 둘레의 자세한 원본을 불러온다. 못 받으면 기본 지도로 그린다. */
  private async detail(at: number[], reach: number) {
    try {
      if (!(await loadAreas(at, reach))) return
      this.map.getSource<GeoJSONSource>('streets')?.setData(roadLines())
      this.onArea()
    } catch (e) { console.warn(e) }
  }

  /** 이름표의 바탕이 되는 둥근 네모 */
  private addPlates() {
    for (const [id, fill, edge] of [['plate', '#fffefa', 'rgba(60,60,50,.28)'], ['plate-blue', '#24507e', 'rgba(20,40,70,.5)']]) {
      const c = document.createElement('canvas'), g = c.getContext('2d')!
      c.width = c.height = 32
      g.fillStyle = fill; g.strokeStyle = edge; g.lineWidth = 2; g.beginPath(); g.roundRect(2, 2, 28, 28, 7); g.fill(); g.stroke()
      if (!this.map.hasImage(id)) this.map.addImage(id, g.getImageData(0, 0, 32, 32), { pixelRatio: 2, stretchX: [[12, 20]], stretchY: [[12, 20]], content: [4, 4, 28, 28] })
    }
  }

  private addTurf() {
    const size = 256, c = document.createElement('canvas'), g = c.getContext('2d')!
    c.width = c.height = size
    let s = 11
    const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
    // 가장자리를 넘는 획은 반대편에도 그려 이음매를 없앤다.
    const wrap = (x: number, y: number, r: number, draw: (x: number, y: number) => void) => { for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) if (x + dx > -r && x + dx < size + r && y + dy > -r && y + dy < size + r) draw(x + dx, y + dy) }
    for (let i = 0; i < 46; i++) {
      const r = 14 + rnd() * 38, tone = rnd() < 0.5 ? '74,104,52' : '196,204,140', a = 0.05 + rnd() * 0.08
      wrap(rnd() * size, rnd() * size, r, (x, y) => { const f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, `rgba(${tone},${a})`); f.addColorStop(1, `rgba(${tone},0)`); g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2) })
    }
    for (let i = 0; i < 2600; i++) {
      const a = -1.57 + (rnd() - 0.5) * 1.6, l = 2 + rnd() * 4
      g.strokeStyle = rnd() < 0.55 ? `rgba(62,92,44,${0.1 + rnd() * 0.16})` : `rgba(214,220,158,${0.08 + rnd() * 0.16})`
      wrap(rnd() * size, rnd() * size, 8, (x, y) => { g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke() })
    }
    if (!this.map.hasImage('turf')) this.map.addImage('turf', g.getImageData(0, 0, size, size), { pixelRatio: 1.5 })
  }

  /** 원본의 실제 너비와 차로 수로 길을 다시 그린다. */
  private addRoads() {
    const m = this.map
    m.addSource('streets', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, tolerance: 0.1 })
    const w: any = ['get', 'wide'], car: any = ['<=', ['get', 'cls'], 5], layout: any = { 'line-cap': 'round', 'line-join': 'round' }
    const add = (id: string, filter: any, paint: any, lay: any = layout, minzoom = 14) => m.addLayer({ id, type: 'line', source: 'streets', minzoom, filter, layout: lay, paint }, 'building')
    add('walk', ['>', ['get', 'cls'], 5], { 'line-color': ['match', ['get', 'cls'], 8, '#b9b19c', '#cbc4ae'], 'line-width': wide(w) }, layout, 15)
    add('street-kerb', car, { 'line-color': '#c3bda9', 'line-width': wide(['+', w, 26]) })
    add('street', car, { 'line-color': ['match', ['get', 'cls'], 5, '#9a9c98', '#8b8e8d'], 'line-width': wide(w) })
    const flat = { 'line-join': 'round' }
    // 차로 사이 흰 점선. 가운데에서 짝을 지어 바깥으로 나간다.
    for (const lanes of [2, 3, 4, 5, 6, 7, 8]) for (let i = 1; i < lanes; i++) {
      const off = i - lanes / 2
      add(`lane-${lanes}-${i}`, ['all', ['==', ['get', 'lanes'], lanes], ['<=', ['get', 'cls'], 4], ...(off === 0 ? [['!', ['get', 'two']]] : [])], { 'line-color': '#eeece2', 'line-width': wide(1.9), 'line-offset': wide(['*', ['get', 'lane'], off]), 'line-dasharray': [16, 22], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 15.8, 0, 16.5, 0.85] }, flat, 15.8)
    }
    add('street-center', ['all', ['get', 'two'], ['>=', ['get', 'lanes'], 2], ['<=', ['get', 'cls'], 4]], { 'line-color': '#e0b64a', 'line-width': wide(2.6), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 15, 0, 15.8, 0.95] }, flat, 15)
  }

  private addGraves() {
    const m = this.map
    m.addSource('graves', {
      type: 'geojson', data: toGeoJson(this.graves), cluster: true, clusterRadius: 48, clusterMaxZoom: 15,
      clusterProperties: { people: ['+', ['get', 'n']] },
    })
    const single: any = ['!', ['has', 'point_count']]
    const by = (exact: any, site: any, area: any): any => ['match', ['get', 'precision'], 'exact', exact, 'site', site, area]
    m.addSource('chosen', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
    m.addLayer({ id: 'chosen', type: 'circle', source: 'chosen', paint: { 'circle-radius': 15, 'circle-color': 'rgba(255,199,101,0.18)', 'circle-stroke-width': 2.5, 'circle-stroke-color': '#e8702f' } })
    m.addLayer({ id: 'glow', type: 'circle', source: 'graves', paint: { 'circle-pitch-scale': 'viewport',
      'circle-color': '#ffb04d', 'circle-blur': 1, 'circle-opacity': ['case', single, by(0.75, 0.45, 0), 0.5],
      'circle-radius': ['case', single, 17, ['interpolate', ['linear'], ['get', 'people'], 2, 24, 200, 52]] } })
    m.addLayer({ id: 'cluster', type: 'circle', source: 'graves', filter: ['has', 'point_count'], paint: { 'circle-pitch-scale': 'viewport',
      'circle-color': '#fff1c9', 'circle-stroke-width': 3, 'circle-stroke-color': '#f39a3d', 'circle-radius': ['interpolate', ['linear'], ['get', 'people'], 2, 11, 50, 16, 250, 22] } })
    m.addLayer({ id: 'cluster-n', type: 'symbol', source: 'graves', filter: ['has', 'point_count'],
      layout: { 'text-field': ['to-string', ['get', 'people']], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-allow-overlap': true }, paint: { 'text-color': '#2b1d04' } })
    m.addLayer({ id: 'grave', type: 'circle', source: 'graves', filter: single, paint: { 'circle-pitch-scale': 'viewport',
      'circle-radius': 6, 'circle-color': by('#fff6d8', '#e8702f', '#2f6f8a'), 'circle-stroke-width': 2, 'circle-stroke-color': by('#f08a24', '#fff3d6', '#eef8f8') } })
    m.addLayer({ id: 'grave-name', type: 'symbol', source: 'graves', filter: single, minzoom: 3,
      layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 14, 'text-anchor': 'top', 'text-offset': [0, 0.8], 'text-max-width': 10, 'symbol-sort-key': ['-', 0, ['get', 'links']] },
      paint: { 'text-color': '#4a2c14', 'text-halo-color': '#fff6dc', 'text-halo-width': 2, 'text-halo-blur': 0.4 } })

    // 손가락으로도 누르기 쉽게 주변까지 살핀다.
    const near = (p: maplibregl.Point, r: number) =>
      m.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: ['cluster', 'grave', 'grave-name'] })
        .sort((a, b) => dist(a, p) - dist(b, p))[0]
    const dist = (f: maplibregl.MapGeoJSONFeature, p: maplibregl.Point) => m.project((f.geometry as GeoJSON.Point).coordinates as [number, number]).dist(p)
    m.on('click', async (e) => {
      const f = near(e.point, 10)
      if (!f) return
      if (f.properties.ids) return this.onPick(f.properties.ids.split(' '))
      const zoom = await m.getSource<GeoJSONSource>('graves')!.getClusterExpansionZoom(f.properties.cluster_id)
      m.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: zoom + 0.4, duration: calm.matches ? 0 : 900 })
    })
    m.on('mousemove', (e) => { m.getCanvas().style.cursor = near(e.point, 4) ? 'pointer' : '' })
  }

  show(graves: Grave[]) {
    this.graves = graves
    this.map.getSource<GeoJSONSource>('graves')?.setData(toGeoJson(graves))
  }

  /** 고른 무덤에 고리를 두른다. null 이면 지운다. */
  mark(g: Grave | null) {
    this.chosen = g
    this.map.getSource<GeoJSONSource>('chosen')?.setData({ type: 'FeatureCollection', features: g ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [g.lng, g.lat] } }] : [] })
  }

  /** 지구본을 보고 있을 때만 찾은 인물이 보이도록 돌린다. */
  turnTo(g: Grave) {
    this.stopSpin()
    if (this.map.getZoom() < HOME.zoom + 1.5) this.map.easeTo({ center: [g.lng, Math.max(-50, Math.min(50, g.lat))], duration: calm.matches ? 0 : 1200 })
  }

  private view(g: Grave) {
    const padding = narrow.matches ? { top: 110, bottom: innerHeight * 0.58, left: 0, right: 0 } : { top: 0, bottom: 0, left: 0, right: 390 }
    return { center: [g.lng, g.lat] as [number, number], zoom: ZOOM[g.precision], pitch: g.precision === 'area' ? 0 : 50, padding }
  }

  flyTo(g: Grave) {
    this.stopSpin()
    this.map.flyTo({ ...this.view(g), duration: calm.matches ? 0 : 4200, essential: false })
  }

  /** 지도를 돌리고 기울인다. 오른쪽으로 돌면 땅이 왼쪽으로 돈다. */
  tilt(right: number, up: number) {
    this.stopSpin()
    this.map.jumpTo({ bearing: this.map.getBearing() - right, pitch: Math.max(0, Math.min(70, this.map.getPitch() - up)) })
  }
  /** 북쪽을 위로, 기울기는 처음대로 */
  level() { this.stopSpin(); this.map.easeTo({ bearing: 0, pitch: this.map.getZoom() > 13 ? 50 : 0, duration: calm.matches ? 0 : 600 }) }

  /** 날아가지 않고 바로 그 무덤 위에 놓는다. */
  settle(g: Grave) { this.map.jumpTo({ ...this.view(g), bearing: this.bearing }) }

  home() {
    this.map.flyTo({ zoom: HOME.zoom, pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: calm.matches ? 0 : 2600 })
  }

  /** 무덤 둘레 300m 의 실제 건물·길·녹지를 미터 좌표로 가져온다. 화면이 가려진 동안 부르고, 끝나면 settle 로 되돌린다. */
  async surroundings(g: Grave): Promise<Surroundings> {
    const m = this.map
    // 이미 둘러보던 방향을 기억해 두었다가 돌아올 때 되살린다.
    if (m.getZoom() !== 15 || m.getBearing()) this.bearing = m.getBearing()
    m.stop()
    m.jumpTo({ center: [g.lng, g.lat], zoom: 15, pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } })
    await Promise.all([
      new Promise<void>((done) => { const t = setTimeout(done, 6000); m.once('idle', () => { clearTimeout(t); done() }) }),
      Promise.race([this.detail([g.lng, g.lat], 300), new Promise((r) => setTimeout(r, 6000))]),
    ])
    return this.read([g.lng, g.lat], 300)
  }

  /** 지금 불러와 있는 지도 조각에서 한 지점 둘레의 모양을 읽는다. */
  private read(at: number[], reach: number): Surroundings {
    const m = this.map
    const out: Surroundings = { ...EMPTY, buildings: [], paths: [], cemetery: [], green: [], water: [], trees: [], stones: [], crossings: [], walls: [] }
    gather(at, reach, out)
    const read = (layer: string) => m.querySourceFeatures('omt', { sourceLayer: layer })
    const close = (line: Pt[]) => {
      const xs = line.map((p) => p[0]), zs = line.map((p) => p[1])
      return Math.min(...xs) < reach && Math.max(...xs) > -reach && Math.min(...zs) < reach && Math.max(...zs) > -reach
    }
    const local = (line: GeoJSON.Position[]) => line.map((p) => toLocal(p, at))
    const polygons = (geo: GeoJSON.Geometry): Polygon[] =>
      (geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : []).map((rings) => rings.map(local)).filter((rings) => close(rings[0]))
    const first = (geo: GeoJSON.Geometry) => (geo.type === 'Polygon' ? geo.coordinates[0][0] : geo.type === 'MultiPolygon' ? geo.coordinates[0][0][0] : [0, 0])
    for (const f of read('building')) if (!covers(first(f.geometry))) for (const rings of polygons(f.geometry)) out.buildings.push({ rings, base: Number(f.properties.render_min_height) || 0, height: Math.max(3, Number(f.properties.render_height) || 5) })
    const widths: Record<string, number> = { path: 1.8, track: 2.6, service: 3.6, minor: 6, tertiary: 7, secondary: 9, primary: 11, trunk: 12, motorway: 14 }
    for (const f of read('transportation')) {
      const width = widths[f.properties.class], geo = f.geometry
      if (!width || f.properties.brunnel === 'tunnel') continue
      for (const line of geo.type === 'LineString' ? [geo.coordinates] : geo.type === 'MultiLineString' ? geo.coordinates : []) if (!line.every(covers)) { const l = local(line); if (close(l)) out.paths.push({ line: l, width }) }
    }
    for (const f of read('landuse')) if (f.properties.class === 'cemetery') out.cemetery.push(...polygons(f.geometry))
    for (const f of [...read('landcover'), ...read('park')]) if (f.properties.class !== 'ice' && f.properties.class !== 'sand') out.green.push(...polygons(f.geometry))
    for (const f of read('water')) out.water.push(...polygons(f.geometry))
    return out
  }
}
