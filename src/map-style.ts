import type { StyleSpecification } from 'maplibre-gl'

const name: any = ['coalesce', ['get', 'name:ko'], ['get', 'name:latin'], ['get', 'name']]
const font = ['Noto Sans Regular']
const halo = { 'text-halo-color': '#0b1526', 'text-halo-width': 1.4 }
const v = (layer: string) => ({ source: 'omt', 'source-layer': layer })
const cls = (...c: string[]): any => ['match', ['get', 'class'], c, true, false]
const grow = (z1: number, a: number, z2: number, b: number): any => ['interpolate', ['exponential', 1.6], ['zoom'], z1, a, z2, b]

/** 밤의 지구. 묘지를 이끼색으로 도드라지게 그린다. */
export const nightStyle: StyleSpecification = {
  version: 8,
  projection: { type: 'globe' },
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
  sky: {
    'sky-color': '#0b1526', 'horizon-color': '#27486b', 'fog-color': '#14263f', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.8,
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.7, 6, 0.5, 8, 0],
  },
  light: { anchor: 'viewport', color: '#cfe0f2', intensity: 0.25 },
  layers: [
    { id: 'land', type: 'background', paint: { 'background-color': '#2b3f4b' } },
    { id: 'ice', type: 'fill', ...v('landcover'), filter: cls('ice'), paint: { 'fill-color': '#6d8698', 'fill-opacity': 0.6 } },
    { id: 'wood', type: 'fill', ...v('landcover'), filter: cls('wood', 'grass'), paint: { 'fill-color': '#2f4a48', 'fill-opacity': 0.7 } },
    { id: 'park', type: 'fill', ...v('park'), minzoom: 9, paint: { 'fill-color': '#2f4a48' } },
    { id: 'water', type: 'fill', ...v('water'), paint: { 'fill-color': '#14263f' } },
    { id: 'river', type: 'line', ...v('waterway'), minzoom: 8, paint: { 'line-color': '#14263f', 'line-width': grow(8, 0.6, 18, 10) } },
    { id: 'cemetery', type: 'fill', ...v('landuse'), filter: cls('cemetery'), paint: { 'fill-color': '#587455', 'fill-opacity': 0.85, 'fill-outline-color': '#93b189' } },
    { id: 'border', type: 'line', ...v('boundary'), filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': '#5d7a8e', 'line-width': grow(1, 0.5, 10, 2) } },
    { id: 'path', type: 'line', ...v('transportation'), minzoom: 13, filter: cls('path', 'track'), paint: { 'line-color': '#a9b8a4', 'line-width': grow(13, 0.5, 19, 4), 'line-opacity': 0.75 } },
    { id: 'street', type: 'line', ...v('transportation'), minzoom: 11, filter: cls('minor', 'service', 'tertiary'), layout: { 'line-cap': 'round' }, paint: { 'line-color': '#4d6677', 'line-width': grow(11, 0.4, 19, 14) } },
    { id: 'road', type: 'line', ...v('transportation'), minzoom: 6, filter: cls('motorway', 'trunk', 'primary', 'secondary'), layout: { 'line-cap': 'round' }, paint: { 'line-color': '#6d8799', 'line-width': grow(6, 0.4, 19, 20) } },
    { id: 'rail', type: 'line', ...v('transportation'), minzoom: 12, filter: cls('rail'), paint: { 'line-color': '#47606f', 'line-width': 1.2, 'line-dasharray': [4, 3] } },
    {
      id: 'building', type: 'fill-extrusion', ...v('building'), minzoom: 14,
      paint: {
        'fill-extrusion-color': '#4a6174', 'fill-extrusion-opacity': 0.8,
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, ['coalesce', ['get', 'render_height'], 4]],
        'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, ['coalesce', ['get', 'render_min_height'], 0]],
      },
    },
    { id: 'road-name', type: 'symbol', ...v('transportation_name'), minzoom: 14, layout: { 'symbol-placement': 'line', 'text-field': name, 'text-font': font, 'text-size': 12 }, paint: { 'text-color': '#b6c5d1', ...halo } },
    { id: 'poi-name', type: 'symbol', ...v('poi'), minzoom: 15, filter: cls('cemetery', 'place_of_worship', 'monument', 'castle', 'museum', 'attraction', 'park'), layout: { 'text-field': name, 'text-font': font, 'text-size': 12, 'text-max-width': 8 }, paint: { 'text-color': '#bcd3b4', ...halo } },
    { id: 'town-name', type: 'symbol', ...v('place'), minzoom: 9, filter: cls('town', 'village', 'suburb'), layout: { 'text-field': name, 'text-font': font, 'text-size': 13 }, paint: { 'text-color': '#a9bccb', ...halo } },
    { id: 'city-name', type: 'symbol', ...v('place'), minzoom: 4, maxzoom: 14, filter: cls('city'), layout: { 'text-field': name, 'text-font': font, 'text-size': 14, 'symbol-sort-key': ['get', 'rank'] }, paint: { 'text-color': '#c9d7e2', ...halo } },
    { id: 'country-name', type: 'symbol', ...v('place'), maxzoom: 7, filter: cls('country'), layout: { 'text-field': name, 'text-font': font, 'text-size': 14, 'text-max-width': 7, 'symbol-sort-key': ['get', 'rank'] }, paint: { 'text-color': '#aec1d1', ...halo } },
  ],
}
