import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, LngLatLike } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { clouds } from './clouds'
import { groupByPlace } from './filters'
import { storyStyle } from './map-style'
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

  constructor(container: HTMLElement, private onPick: (ids: string[]) => void, onZoom: (z: number) => void) {
    this.map = new maplibregl.Map({
      transformRequest: (url) => ({ url: url.startsWith('https://') ? 'again://' + url : url }),
      container, style: storyStyle, ...HOME, maxZoom: 19.5, maxPitch: 65, attributionControl: false, localIdeographFontFamily: "'Pretendard Variable', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif",
    })
    this.map.addControl(new maplibregl.AttributionControl({ compact: narrow.matches, customAttribution: '인물 정보: Wikidata, 위키백과' }), 'bottom-right')
    // 좁은 화면에서는 출처를 접어 두고 버튼으로 펼친다.
    this.map.once('load', () => { if (narrow.matches) container.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show') })
    this.map.on('zoom', () => onZoom(this.map.getZoom()))
    this.map.on('style.load', () => { this.addGraves(); this.addScenery(); this.mark(this.chosen); this.spin() })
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
      try { const { groves } = await import('./groves'); if (!m.getLayer('groves')) m.addLayer(groves((at, reach) => this.read(at, reach)), 'road-name') } catch (e) { console.warn(e) }
    }
    m.on('zoom', near); near()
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
    m.addLayer({ id: 'glow', type: 'circle', source: 'graves', paint: {
      'circle-color': '#ffb04d', 'circle-blur': 1, 'circle-opacity': ['case', single, by(0.75, 0.45, 0), 0.5],
      'circle-radius': ['case', single, 17, ['interpolate', ['linear'], ['get', 'people'], 2, 24, 200, 52]] } })
    m.addLayer({ id: 'cluster', type: 'circle', source: 'graves', filter: ['has', 'point_count'], paint: {
      'circle-color': '#fff1c9', 'circle-stroke-width': 3, 'circle-stroke-color': '#f39a3d', 'circle-radius': ['interpolate', ['linear'], ['get', 'people'], 2, 11, 50, 16, 250, 22] } })
    m.addLayer({ id: 'cluster-n', type: 'symbol', source: 'graves', filter: ['has', 'point_count'],
      layout: { 'text-field': ['to-string', ['get', 'people']], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-allow-overlap': true }, paint: { 'text-color': '#2b1d04' } })
    m.addLayer({ id: 'grave', type: 'circle', source: 'graves', filter: single, paint: {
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

  /** 날아가지 않고 바로 그 무덤 위에 놓는다. */
  settle(g: Grave) { this.map.jumpTo(this.view(g)) }

  home() {
    this.map.flyTo({ zoom: HOME.zoom, pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: calm.matches ? 0 : 2600 })
  }

  /** 무덤 둘레 300m 의 실제 건물·길·녹지를 미터 좌표로 가져온다. 화면이 가려진 동안 부르고, 끝나면 settle 로 되돌린다. */
  async surroundings(g: Grave): Promise<Surroundings> {
    const m = this.map
    m.stop()
    m.jumpTo({ center: [g.lng, g.lat], zoom: 15, pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } })
    await new Promise<void>((done) => { const t = setTimeout(done, 6000); m.once('idle', () => { clearTimeout(t); done() }) })
    return this.read([g.lng, g.lat], 300)
  }

  /** 지금 불러와 있는 지도 조각에서 한 지점 둘레의 모양을 읽는다. */
  private read(at: number[], reach: number): Surroundings {
    const m = this.map
    const out: Surroundings = { ...EMPTY, buildings: [], paths: [], cemetery: [], green: [], water: [] }
    const read = (layer: string) => m.querySourceFeatures('omt', { sourceLayer: layer })
    const close = (line: Pt[]) => {
      const xs = line.map((p) => p[0]), zs = line.map((p) => p[1])
      return Math.min(...xs) < reach && Math.max(...xs) > -reach && Math.min(...zs) < reach && Math.max(...zs) > -reach
    }
    const local = (line: GeoJSON.Position[]) => line.map((p) => toLocal(p, at))
    const polygons = (geo: GeoJSON.Geometry): Polygon[] =>
      (geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : []).map((rings) => rings.map(local)).filter((rings) => close(rings[0]))
    for (const f of read('building')) for (const rings of polygons(f.geometry)) out.buildings.push({ rings, height: Math.max(3, Number(f.properties.render_height) || 5) })
    const widths: Record<string, number> = { path: 1.8, track: 2.6, service: 3.6, minor: 6, tertiary: 7, secondary: 9, primary: 11, trunk: 12, motorway: 14 }
    for (const f of read('transportation')) {
      const width = widths[f.properties.class], geo = f.geometry
      if (!width || f.properties.brunnel === 'tunnel') continue
      for (const line of geo.type === 'LineString' ? [geo.coordinates] : geo.type === 'MultiLineString' ? geo.coordinates : []) { const l = local(line); if (close(l)) out.paths.push({ line: l, width }) }
    }
    for (const f of read('landuse')) if (f.properties.class === 'cemetery') out.cemetery.push(...polygons(f.geometry))
    for (const f of [...read('landcover'), ...read('park')]) if (f.properties.class !== 'ice' && f.properties.class !== 'sand') out.green.push(...polygons(f.geometry))
    for (const f of read('water')) out.water.push(...polygons(f.geometry))
    return out
  }
}
