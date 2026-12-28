import type { StyleSpecification } from 'maplibre-gl'

const name: any = ['coalesce', ['get', 'name:ko'], ['get', 'name:latin'], ['get', 'name']]
const font = ['Noto Sans Regular']
const ink = { 'text-color': '#3f3d2e', 'text-halo-color': 'rgba(252,246,228,0.9)', 'text-halo-width': 1.6, 'text-halo-blur': 0.4 }
const v = (layer: string) => ({ source: 'omt', 'source-layer': layer })
const cls = (...c: string[]): any => ['match', ['get', 'class'], c, true, false]
const grow = (z1: number, a: number, z2: number, b: number): any => ['interpolate', ['exponential', 1.6], ['zoom'], z1, a, z2, b]
const fade = (z1: number, a: number, z2: number, b: number): any => ['interpolate', ['linear'], ['zoom'], z1, a, z2, b]
const SEA: any = ['interpolate', ['linear'], ['zoom'], 0, '#17608c', 6, '#2f86a5', 14, '#8fbfcb']
/** 다가갈수록 자연색 땅이 차분한 모형 도시의 바탕색으로 바뀐다. */
const near = (far: string, close: string): any => ['interpolate', ['linear'], ['zoom'], 9.5, far, 13.5, close]
const LAND = '#d5d3c4', ASPHALT = '#8f9290', KERB = '#c3bda9'
/** 땅 위 너비를 지키는 선: 확대 단계 20 에서의 너비를 주면 한 단계마다 두 배가 된다. */
export const wide = (at20: any): any => ['interpolate', ['exponential', 2], ['zoom'], 10, ['/', at20, 1024], 20, at20]
/** 길 종류마다 가운데 위도에서의 대략 너비 */
const width = (extra: number): any => ['match', ['get', 'class'], ['motorway', 'trunk'], 165 + extra, ['primary'], 120 + extra, ['secondary'], 98 + extra, ['tertiary'], 76 + extra, ['minor'], 62 + extra, 36 + extra]
const drive = cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service')
const main = cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary')
const round: any = { 'line-cap': 'round', 'line-join': 'round' }
const pill = (dark = false): any => ({ 'icon-image': dark ? 'plate-blue' : 'plate', 'icon-text-fit': 'both', 'icon-text-fit-padding': [3, 6, 3, 6] })
const plate = { 'text-color': '#24282a' }

const tall: any = ['coalesce', ['get', 'render_height'], 4]

/** 3D 애니메이션 배경처럼 그린 맑은 낮의 지구. 색은 실제 땅을 따른다. 구름은 clouds.ts, 나무와 묘비는 groves.ts 가 얹는다. */
export const storyStyle: StyleSpecification = {
  version: 8,
  projection: { type: 'globe' },
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
    relief: { type: 'raster', tiles: ['https://tiles.openfreemap.org/natural_earth/ne2sr/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 6 },
    heights: { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 13, encoding: 'terrarium', attribution: '지형: Tilezen Joerd' },
  },
  sky: {
    'sky-color': '#6fb2da', 'horizon-color': '#f6e6c8', 'fog-color': '#cfe0e0', 'sky-horizon-blend': 0.75, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.8,
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.62, 5, 0.4, 7, 0],
  },
  light: { anchor: 'map', position: [1.4, 230, 42], color: '#fff3d9', intensity: 0.45 },
  layers: [
    { id: 'land', type: 'background', paint: { 'background-color': near('#8fae69', LAND) } },
    { id: 'relief', type: 'raster', source: 'relief', maxzoom: 9, paint: {
      'raster-opacity': fade(5, 1, 8.5, 0), 'raster-brightness-max': 0.56, 'raster-saturation': 0.02, 'raster-contrast': 0.28, 'raster-hue-rotate': 4 } },
    { id: 'wood', type: 'fill', ...v('landcover'), minzoom: 6, filter: cls('wood', 'grass'), paint: { 'fill-color': ['interpolate', ['linear'], ['zoom'], 9.5, '#648f4e', 13.5, ['match', ['get', 'class'], 'wood', '#93b27c', '#a9c08f']], 'fill-opacity': fade(6, 0, 9, 0.85) } },
    { id: 'town', type: 'fill', ...v('landuse'), minzoom: 8, filter: cls('residential', 'commercial', 'industrial'), paint: { 'fill-color': near('#d3cbb0', LAND), 'fill-opacity': 0.8 } },
    { id: 'park', type: 'fill', ...v('park'), minzoom: 10, paint: { 'fill-color': near('#7aa658', '#a3bf8a'), 'fill-opacity': 0.8 } },
    { id: 'hills', type: 'hillshade', source: 'heights', minzoom: 4, maxzoom: 16, paint: {
      'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 5, 0.3, 11, 0.42, 14, 0.2], 'hillshade-shadow-color': '#2f5f63', 'hillshade-highlight-color': '#fff0be', 'hillshade-accent-color': '#4b7d52', 'hillshade-illumination-direction': 300 } },
    { id: 'water', type: 'fill', ...v('water'), paint: { 'fill-color': SEA } },
    { id: 'shore', type: 'line', ...v('water'), maxzoom: 12, paint: { 'line-color': '#9fdad6', 'line-width': grow(1, 1.2, 14, 9), 'line-blur': grow(1, 1, 14, 7), 'line-opacity': fade(9, 0.6, 12, 0) } },
    { id: 'river', type: 'line', ...v('waterway'), minzoom: 8, paint: { 'line-color': near('#458fa3', '#8fbfcb'), 'line-width': grow(8, 0.6, 18, 10) } },
    { id: 'cemetery', type: 'fill', ...v('landuse'), filter: cls('cemetery'), paint: { 'fill-color': near('#86b05c', '#a5c08c'), 'fill-opacity': 0.95 } },
    { id: 'cemetery-edge', type: 'line', ...v('landuse'), minzoom: 13, filter: cls('cemetery'), paint: { 'line-color': '#7f9a6c', 'line-width': 2.2, 'line-opacity': 0.8 } },
    // 가까이서는 잔디결을 얹는다.
    ...(['landcover', 'park', 'landuse'] as const).map((l): any => ({ id: `turf-${l}`, type: 'fill', ...v(l), minzoom: 14.5, ...(l === 'park' ? {} : { filter: l === 'landuse' ? cls('cemetery') : cls('wood', 'grass') }), paint: { 'fill-pattern': 'turf', 'fill-opacity': fade(14.5, 0, 16, 0.9) } })),
    { id: 'border', type: 'line', ...v('boundary'), filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': '#fff8e0', 'line-opacity': fade(1, 0.22, 8, 0.5), 'line-width': grow(1, 0.5, 10, 1.8) } },
    { id: 'pitch', type: 'fill', ...v('landuse'), minzoom: 13, filter: cls('school', 'pitch', 'stadium', 'playground', 'university', 'college', 'hospital'), paint: { 'fill-color': ['match', ['get', 'class'], ['pitch', 'stadium', 'playground'], '#9fbd8b', '#cbc9b6'] } },
    // 멀리서는 큰길만 가늘게, 가까이서는 갓길이 달린 아스팔트로 그린다.
    { id: 'road-far', type: 'line', ...v('transportation'), minzoom: 6, maxzoom: 14, filter: cls('motorway', 'trunk', 'primary', 'secondary'), layout: round, paint: { 'line-color': ['interpolate', ['linear'], ['zoom'], 9, '#f0cf8c', 13, '#a3a49f'], 'line-width': grow(6, 0.4, 14, 3.4), 'line-opacity': fade(6, 0.35, 11, 0.9) } },
    { id: 'path', type: 'line', ...v('transportation'), minzoom: 14.5, filter: cls('path', 'track'), layout: round, paint: { 'line-color': '#c9c2ac', 'line-width': wide(17) } },
    { id: 'rail', type: 'line', ...v('transportation'), minzoom: 13, filter: cls('rail'), paint: { 'line-color': '#a39c8b', 'line-width': wide(26) } },
    { id: 'rail-tie', type: 'line', ...v('transportation'), minzoom: 15, filter: cls('rail'), paint: { 'line-color': '#7f7a70', 'line-width': wide(17), 'line-dasharray': [0.25, 0.4] } },
    { id: 'kerb', type: 'line', ...v('transportation'), minzoom: 13, filter: drive, layout: round, paint: { 'line-color': KERB, 'line-width': wide(width(26)), 'line-opacity': fade(13, 0, 14, 1) } },
    { id: 'road', type: 'line', ...v('transportation'), minzoom: 13, filter: drive, layout: round, paint: { 'line-color': ASPHALT, 'line-width': wide(width(0)), 'line-opacity': fade(13, 0, 14, 1) } },
    { id: 'center', type: 'line', ...v('transportation'), minzoom: 15, filter: ['all', main, ['!=', ['get', 'oneway'], 1]], paint: { 'line-color': '#e0b64a', 'line-width': wide(2.6), 'line-opacity': fade(15, 0, 15.8, 0.9) } },
    // town.ts 의 건물이 다 올라오면 물러난다. 투명하게 남겨 두면 보이지 않는 채로 새 건물을 가린다.
    { id: 'building', type: 'fill-extrusion', ...v('building'), minzoom: 13.4, maxzoom: 14.8, paint: {
      'fill-extrusion-color': ['case', ['>', tall, 45], '#93a3a8', ['>', tall, 20], '#cbc8b9', '#cfccbd'], 'fill-extrusion-vertical-gradient': true, 'fill-extrusion-opacity': 1,
      'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13.4, 0, 14.4, tall], 'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 13.4, 0, 14.4, ['coalesce', ['get', 'render_min_height'], 0]] } },
    { id: 'road-name', type: 'symbol', ...v('transportation_name'), minzoom: 15.5, layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': name, 'text-font': font, 'text-size': 11.5 }, paint: { ...ink } },
    { id: 'poi-name', type: 'symbol', ...v('poi'), minzoom: 15.2, filter: ['all', cls('school', 'hospital', 'cemetery', 'place_of_worship', 'monument', 'castle', 'museum', 'attraction', 'town_hall', 'stadium'), ['!', ['in', ['get', 'subclass'], ['literal', ['clinic', 'doctors', 'dentist', 'kindergarten', 'artwork', 'gallery', 'viewpoint']]]], ['<=', ['get', 'rank'], ['step', ['zoom'], 6, 16.2, 14, 17.4, 40]]],
      layout: { 'text-field': name, 'text-font': font, 'text-size': 12.5, 'text-max-width': 9, 'text-padding': 14, 'symbol-sort-key': ['get', 'rank'], ...pill() }, paint: plate },
    { id: 'station-name', type: 'symbol', ...v('poi'), minzoom: 14.6, filter: cls('railway'), layout: { 'text-field': name, 'text-font': font, 'text-size': 12.5, 'text-padding': 10, ...pill(true) }, paint: { 'text-color': '#ffffff' } },
    { id: 'town-name', type: 'symbol', ...v('place'), minzoom: 9, maxzoom: 16, filter: cls('town', 'village', 'suburb'), layout: { 'text-field': name, 'text-font': font, 'text-size': 13, 'text-padding': 10 }, paint: { ...ink } },
    { id: 'city-name', type: 'symbol', ...v('place'), minzoom: 4.5, maxzoom: 14, filter: cls('city'), layout: { 'text-field': name, 'text-font': font, 'text-size': fade(4, 13, 10, 17), 'symbol-sort-key': ['get', 'rank'], 'text-padding': 8 }, paint: { ...ink } },
    { id: 'country-name', type: 'symbol', ...v('place'), minzoom: 2.4, maxzoom: 7, filter: ['all', cls('country'), ['step', ['zoom'], ['<=', ['get', 'rank'], 2], 3.2, ['<=', ['get', 'rank'], 4], 4.2, true]], layout: { 'text-field': name, 'text-font': font, 'text-size': fade(2, 13, 6, 18), 'text-max-width': 7, 'symbol-sort-key': ['get', 'rank'], 'text-padding': 14 }, paint: { ...ink } },
  ],
}
