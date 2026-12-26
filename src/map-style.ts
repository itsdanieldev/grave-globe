import type { StyleSpecification } from 'maplibre-gl'

const name: any = ['coalesce', ['get', 'name:ko'], ['get', 'name:latin'], ['get', 'name']]
const font = ['Noto Sans Regular']
const halo = { 'text-halo-color': 'rgba(14,24,28,0.85)', 'text-halo-width': 1.3, 'text-halo-blur': 0.6 }
const v = (layer: string) => ({ source: 'omt', 'source-layer': layer })
const cls = (...c: string[]): any => ['match', ['get', 'class'], c, true, false]
const grow = (z1: number, a: number, z2: number, b: number): any => ['interpolate', ['exponential', 1.6], ['zoom'], z1, a, z2, b]
const fade = (z1: number, a: number, z2: number, b: number): any => ['interpolate', ['linear'], ['zoom'], z1, a, z2, b]
const SEA: any = ['interpolate', ['linear'], ['zoom'], 0, '#12303b', 8, '#173843']

/** 해 질 녘의 지구. 멀리서는 산맥과 사막이, 가까이서는 묘지의 잔디와 길이 보인다. */
export const duskStyle: StyleSpecification = {
  version: 8,
  projection: { type: 'globe' },
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
    relief: { type: 'raster', tiles: ['https://tiles.openfreemap.org/natural_earth/ne2sr/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 6 },
    heights: { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 13, encoding: 'terrarium', attribution: '지형: Tilezen Joerd' },
  },
  sky: {
    'sky-color': '#1d3a48', 'horizon-color': '#d59a6a', 'fog-color': '#39474a', 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.75,
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.55, 6, 0.4, 8, 0],
  },
  light: { anchor: 'map', position: [1.4, 285, 55], color: '#fff0de', intensity: 0.36 },
  layers: [
    { id: 'land', type: 'background', paint: { 'background-color': '#46503f' } },
    { id: 'relief', type: 'raster', source: 'relief', maxzoom: 9, paint: {
      'raster-opacity': fade(5, 1, 8.5, 0), 'raster-brightness-max': 0.56, 'raster-saturation': 0.02, 'raster-contrast': 0.28, 'raster-hue-rotate': 4 } },
    { id: 'wood', type: 'fill', ...v('landcover'), minzoom: 6, filter: cls('wood', 'grass'), paint: { 'fill-color': '#3a4a35', 'fill-opacity': fade(6, 0, 9, 0.75) } },
    { id: 'town', type: 'fill', ...v('landuse'), minzoom: 8, filter: cls('residential', 'commercial', 'industrial'), paint: { 'fill-color': '#54564a', 'fill-opacity': 0.6 } },
    { id: 'park', type: 'fill', ...v('park'), minzoom: 10, paint: { 'fill-color': '#3d5038', 'fill-opacity': 0.8 } },
    { id: 'hills', type: 'hillshade', source: 'heights', minzoom: 4, maxzoom: 16, paint: {
      'hillshade-exaggeration': fade(5, 0.3, 11, 0.45), 'hillshade-shadow-color': '#1a2320', 'hillshade-highlight-color': '#c9a877', 'hillshade-accent-color': '#2b352c', 'hillshade-illumination-direction': 300 } },
    { id: 'water', type: 'fill', ...v('water'), paint: { 'fill-color': SEA } },
    { id: 'river', type: 'line', ...v('waterway'), minzoom: 8, paint: { 'line-color': '#173843', 'line-width': grow(8, 0.6, 18, 10) } },
    { id: 'cemetery', type: 'fill', ...v('landuse'), filter: cls('cemetery'), paint: { 'fill-color': '#495c41', 'fill-opacity': 0.92 } },
    { id: 'cemetery-edge', type: 'line', ...v('landuse'), minzoom: 13, filter: cls('cemetery'), paint: { 'line-color': '#a8b682', 'line-width': 1.4, 'line-opacity': 0.8 } },
    { id: 'border', type: 'line', ...v('boundary'), filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': '#e6d8b8', 'line-opacity': fade(1, 0.22, 8, 0.5), 'line-width': grow(1, 0.5, 10, 1.8) } },
    { id: 'path', type: 'line', ...v('transportation'), minzoom: 14, filter: cls('path', 'track'), layout: { 'line-cap': 'round' }, paint: { 'line-color': '#cbbf9c', 'line-width': grow(14, 0.4, 19, 5), 'line-opacity': 0.7 } },
    { id: 'street', type: 'line', ...v('transportation'), minzoom: 11.5, filter: cls('minor', 'service', 'tertiary'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#847e6b', 'line-width': grow(12, 0.4, 19, 13), 'line-opacity': fade(11.5, 0.3, 14, 0.9) } },
    { id: 'road', type: 'line', ...v('transportation'), minzoom: 6, filter: cls('motorway', 'trunk', 'primary', 'secondary'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#b29a72', 'line-width': grow(6, 0.4, 19, 20), 'line-opacity': fade(6, 0.35, 12, 0.85) } },
    { id: 'rail', type: 'line', ...v('transportation'), minzoom: 13, filter: cls('rail'), paint: { 'line-color': '#7d7a6c', 'line-width': 1.1, 'line-dasharray': [4, 3] } },
    {
      id: 'building', type: 'fill-extrusion', ...v('building'), minzoom: 14,
      paint: {
        'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 4], 0, '#8b897e', 25, '#9b978a', 90, '#b3ad9d'],
        'fill-extrusion-opacity': 0.92, 'fill-extrusion-vertical-gradient': true,
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, ['coalesce', ['get', 'render_height'], 4]],
        'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, ['coalesce', ['get', 'render_min_height'], 0]],
      },
    },
    { id: 'road-name', type: 'symbol', ...v('transportation_name'), minzoom: 15.5, layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': name, 'text-font': font, 'text-size': 11.5 }, paint: { 'text-color': '#d9d0b8', ...halo } },
    { id: 'poi-name', type: 'symbol', ...v('poi'), minzoom: 15, filter: cls('cemetery', 'place_of_worship', 'monument', 'castle', 'museum', 'attraction'), layout: { 'text-field': name, 'text-font': font, 'text-size': 12, 'text-max-width': 8, 'text-padding': 12 }, paint: { 'text-color': '#d3dbb8', ...halo } },
    { id: 'town-name', type: 'symbol', ...v('place'), minzoom: 9, maxzoom: 16, filter: cls('town', 'village', 'suburb'), layout: { 'text-field': name, 'text-font': font, 'text-size': 13, 'text-padding': 10 }, paint: { 'text-color': '#d8d2c0', ...halo } },
    { id: 'city-name', type: 'symbol', ...v('place'), minzoom: 4.5, maxzoom: 14, filter: cls('city'), layout: { 'text-field': name, 'text-font': font, 'text-size': fade(4, 13, 10, 17), 'symbol-sort-key': ['get', 'rank'], 'text-padding': 8 }, paint: { 'text-color': '#efe8d6', ...halo } },
    { id: 'country-name', type: 'symbol', ...v('place'), minzoom: 2.4, maxzoom: 7, filter: ['all', cls('country'), ['step', ['zoom'], ['<=', ['get', 'rank'], 2], 3.2, ['<=', ['get', 'rank'], 4], 4.2, true]], layout: { 'text-field': name, 'text-font': font, 'text-size': fade(2, 13, 6, 18), 'text-max-width': 7, 'symbol-sort-key': ['get', 'rank'], 'text-padding': 14 }, paint: { 'text-color': '#efe6cf', 'text-opacity': 0.85, ...halo } },
  ],
}
