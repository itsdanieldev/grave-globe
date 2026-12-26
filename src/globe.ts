import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, LngLatLike } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { groupByPlace } from './filters'
import { nightStyle } from './map-style'
import type { Grave } from './types'

maplibregl.setWorkerUrl(workerUrl)

const calm = matchMedia('(prefers-reduced-motion: reduce)')
const narrow = matchMedia('(max-width: 760px)')
const ZOOM = { exact: 17, site: 15.5, area: 10.5 }
export const HOME: { center: LngLatLike; zoom: number } = { center: [60, 28], zoom: narrow.matches ? 1.1 : 2.1 }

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
      container, style: nightStyle, ...HOME, maxZoom: 19.5, maxPitch: 65, attributionControl: false, localIdeographFontFamily: "'Gowun Dodum', sans-serif",
    })
    this.map.addControl(new maplibregl.AttributionControl({ compact: narrow.matches, customAttribution: '인물 정보: Wikidata, 위키백과' }), 'bottom-right')
    // 좁은 화면에서는 출처를 접어 두고 버튼으로 펼친다.
    this.map.once('idle', () => { if (narrow.matches) container.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show') })
    this.map.on('zoom', () => onZoom(this.map.getZoom()))
    this.map.on('style.load', () => { this.addGraves(); this.mark(this.chosen); this.spin() })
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

  private addGraves() {
    const m = this.map
    m.addSource('graves', {
      type: 'geojson', data: toGeoJson(this.graves), cluster: true, clusterRadius: 42, clusterMaxZoom: 15,
      clusterProperties: { people: ['+', ['get', 'n']] },
    })
    const single: any = ['!', ['has', 'point_count']]
    const by = (exact: any, site: any, area: any): any => ['match', ['get', 'precision'], 'exact', exact, 'site', site, area]
    m.addSource('chosen', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
    m.addLayer({ id: 'chosen', type: 'circle', source: 'chosen', paint: { 'circle-radius': 15, 'circle-color': 'rgba(255,199,101,0.18)', 'circle-stroke-width': 2.5, 'circle-stroke-color': '#fff3d6' } })
    m.addLayer({ id: 'glow', type: 'circle', source: 'graves', paint: {
      'circle-color': '#ffb545', 'circle-blur': 1, 'circle-opacity': ['case', single, by(0.75, 0.45, 0), 0.5],
      'circle-radius': ['case', single, 17, ['interpolate', ['linear'], ['get', 'people'], 2, 24, 200, 52]] } })
    m.addLayer({ id: 'cluster', type: 'circle', source: 'graves', filter: ['has', 'point_count'], paint: {
      'circle-color': '#ffc765', 'circle-radius': ['interpolate', ['linear'], ['get', 'people'], 2, 11, 50, 16, 250, 23] } })
    m.addLayer({ id: 'cluster-n', type: 'symbol', source: 'graves', filter: ['has', 'point_count'],
      layout: { 'text-field': ['to-string', ['get', 'people']], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-allow-overlap': true }, paint: { 'text-color': '#2b1d04' } })
    m.addLayer({ id: 'grave', type: 'circle', source: 'graves', filter: single, paint: {
      'circle-radius': 6, 'circle-color': by('#fff3d6', '#c98a2b', '#14263f'), 'circle-stroke-width': 2, 'circle-stroke-color': by('#ffc765', '#c98a2b', '#8fb4d6') } })
    m.addLayer({ id: 'grave-name', type: 'symbol', source: 'graves', filter: single, minzoom: 3,
      layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 14, 'text-anchor': 'top', 'text-offset': [0, 0.8], 'text-max-width': 10, 'symbol-sort-key': ['-', 0, ['get', 'links']] },
      paint: { 'text-color': '#ffe6b5', 'text-halo-color': '#0b1526', 'text-halo-width': 1.6 } })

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

  flyTo(g: Grave) {
    this.stopSpin()
    const padding = narrow.matches ? { top: 110, bottom: innerHeight * 0.58, left: 0, right: 0 } : { top: 0, bottom: 0, left: 0, right: 390 }
    this.map.flyTo({ center: [g.lng, g.lat], zoom: ZOOM[g.precision], pitch: g.precision === 'area' ? 0 : 50, padding, duration: calm.matches ? 0 : 4200, essential: false })
  }

  home() {
    this.map.flyTo({ zoom: HOME.zoom, pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: calm.matches ? 0 : 2600 })
  }
}
