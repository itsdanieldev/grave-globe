import type { StyleSpecification } from 'maplibre-gl'

const name: any = ['coalesce', ['get', 'name:ko'], ['get', 'name:latin'], ['get', 'name']]
const font = ['Noto Sans Regular']
const ink = { 'text-color': '#3f3d2e', 'text-halo-color': 'rgba(252,246,228,0.9)', 'text-halo-width': 1.6, 'text-halo-blur': 0.4 }
const v = (layer: string) => ({ source: 'omt', 'source-layer': layer })
const cls = (...c: string[]): any => ['match', ['get', 'class'], c, true, false]
const grow = (z1: number, a: number, z2: number, b: number): any => ['interpolate', ['exponential', 1.6], ['zoom'], z1, a, z2, b]
const fade = (z1: number, a: number, z2: number, b: number): any => ['interpolate', ['linear'], ['zoom'], z1, a, z2, b]
const SEA: any = ['interpolate', ['linear'], ['zoom'], 0, '#17608c', 6, '#2f86a5', 14, '#4d9fae']
/** 건물마다 다른 색을 고르되 늘 같은 색이 나온다. */
const pick = (...c: string[]): any => ['match', ['%', ['to-number', ['id'], 0], c.length], ...c.slice(1).flatMap((x, i) => [i, x]), c[0]]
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
    { id: 'land', type: 'background', paint: { 'background-color': '#8fae69' } },
    { id: 'relief', type: 'raster', source: 'relief', maxzoom: 9, paint: {
      'raster-opacity': fade(5, 1, 8.5, 0), 'raster-brightness-max': 0.56, 'raster-saturation': 0.02, 'raster-contrast': 0.28, 'raster-hue-rotate': 4 } },
    { id: 'wood', type: 'fill', ...v('landcover'), minzoom: 6, filter: cls('wood', 'grass'), paint: { 'fill-color': '#648f4e', 'fill-opacity': fade(6, 0, 9, 0.85) } },
    { id: 'town', type: 'fill', ...v('landuse'), minzoom: 8, filter: cls('residential', 'commercial', 'industrial'), paint: { 'fill-color': '#d3cbb0', 'fill-opacity': 0.8 } },
    { id: 'park', type: 'fill', ...v('park'), minzoom: 10, paint: { 'fill-color': '#7aa658', 'fill-opacity': 0.8 } },
    { id: 'hills', type: 'hillshade', source: 'heights', minzoom: 4, maxzoom: 16, paint: {
      'hillshade-exaggeration': fade(5, 0.3, 11, 0.45), 'hillshade-shadow-color': '#2f5f63', 'hillshade-highlight-color': '#fff0be', 'hillshade-accent-color': '#4b7d52', 'hillshade-illumination-direction': 300 } },
    { id: 'water', type: 'fill', ...v('water'), paint: { 'fill-color': SEA } },
    { id: 'shore', type: 'line', ...v('water'), maxzoom: 12, paint: { 'line-color': '#9fdad6', 'line-width': grow(1, 1.2, 14, 9), 'line-blur': grow(1, 1, 14, 7), 'line-opacity': fade(9, 0.6, 12, 0) } },
    { id: 'river', type: 'line', ...v('waterway'), minzoom: 8, paint: { 'line-color': '#458fa3', 'line-width': grow(8, 0.6, 18, 10) } },
    { id: 'cemetery', type: 'fill', ...v('landuse'), filter: cls('cemetery'), paint: { 'fill-color': '#86b05c', 'fill-opacity': 0.95 } },
    { id: 'cemetery-edge', type: 'line', ...v('landuse'), minzoom: 13, filter: cls('cemetery'), paint: { 'line-color': '#55803f', 'line-width': 2.2, 'line-opacity': 0.8 } },
    { id: 'border', type: 'line', ...v('boundary'), filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': '#fff8e0', 'line-opacity': fade(1, 0.22, 8, 0.5), 'line-width': grow(1, 0.5, 10, 1.8) } },
    { id: 'path', type: 'line', ...v('transportation'), minzoom: 14, filter: cls('path', 'track'), layout: { 'line-cap': 'round' }, paint: { 'line-color': '#e9dcb6', 'line-width': grow(14, 0.4, 19, 5), 'line-opacity': 0.7 } },
    { id: 'street', type: 'line', ...v('transportation'), minzoom: 11.5, filter: cls('minor', 'service', 'tertiary'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#e6dfcc', 'line-width': grow(12, 0.4, 19, 13), 'line-opacity': fade(11.5, 0.3, 14, 0.9) } },
    { id: 'road', type: 'line', ...v('transportation'), minzoom: 6, filter: cls('motorway', 'trunk', 'primary', 'secondary'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#f0cf8c', 'line-width': grow(6, 0.4, 19, 20), 'line-opacity': fade(6, 0.35, 12, 0.85) } },
    { id: 'rail', type: 'line', ...v('transportation'), minzoom: 13, filter: cls('rail'), paint: { 'line-color': '#8d8172', 'line-width': 1.1, 'line-dasharray': [4, 3] } },
    {
      id: 'building', type: 'fill-extrusion', ...v('building'), minzoom: 14,
      paint: {
        'fill-extrusion-color': pick('#e6d9bd', '#dccaa8', '#e3d3b8', '#d9c0a3', '#ece3cf', '#cfc6b2', '#d8bb98'),
        'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': true,
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, ['coalesce', ['get', 'render_height'], 4]],
        'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, ['coalesce', ['get', 'render_min_height'], 0]],
      },
    },
    // 건물 꼭대기에 얇은 판을 얹어 지붕 색을 낸다.
    { id: 'roof', type: 'fill-extrusion', ...v('building'), minzoom: 15, paint: {
      'fill-extrusion-color': pick('#a9604a', '#b87454', '#8f5644', '#6f7f86', '#bd8a5f', '#84888a', '#a1664f'),
      'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 15, 0, 15.5, tall], 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 15, 0, 15.5, ['+', tall, 0.9]] } },
    { id: 'road-name', type: 'symbol', ...v('transportation_name'), minzoom: 15.5, layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': name, 'text-font': font, 'text-size': 11.5 }, paint: { ...ink } },
    { id: 'poi-name', type: 'symbol', ...v('poi'), minzoom: 15, filter: cls('cemetery', 'place_of_worship', 'monument', 'castle', 'museum', 'attraction'), layout: { 'text-field': name, 'text-font': font, 'text-size': 12, 'text-max-width': 8, 'text-padding': 12 }, paint: { ...ink } },
    { id: 'town-name', type: 'symbol', ...v('place'), minzoom: 9, maxzoom: 16, filter: cls('town', 'village', 'suburb'), layout: { 'text-field': name, 'text-font': font, 'text-size': 13, 'text-padding': 10 }, paint: { ...ink } },
    { id: 'city-name', type: 'symbol', ...v('place'), minzoom: 4.5, maxzoom: 14, filter: cls('city'), layout: { 'text-field': name, 'text-font': font, 'text-size': fade(4, 13, 10, 17), 'symbol-sort-key': ['get', 'rank'], 'text-padding': 8 }, paint: { ...ink } },
    { id: 'country-name', type: 'symbol', ...v('place'), minzoom: 2.4, maxzoom: 7, filter: ['all', cls('country'), ['step', ['zoom'], ['<=', ['get', 'rank'], 2], 3.2, ['<=', ['get', 'rank'], 4], 4.2, true]], layout: { 'text-field': name, 'text-font': font, 'text-size': fade(2, 13, 6, 18), 'text-max-width': 7, 'symbol-sort-key': ['get', 'rank'], 'text-padding': 14 }, paint: { ...ink } },
  ],
}
