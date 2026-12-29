import * as THREE from 'three'

/** 아래에서 위로 색이 번지게 칠한다. */
export function paint(geo: THREE.BufferGeometry, color: number, top = color) {
  const p = geo.attributes.position, a = new THREE.Color(color), b = new THREE.Color(top), c = new Float32Array(p.count * 3)
  geo.computeBoundingBox()
  const { min, max } = geo.boundingBox!
  for (let i = 0; i < p.count; i++) a.clone().lerp(b, (p.getY(i) - min.y) / (max.y - min.y || 1)).toArray(c, i * 3)
  return geo.setAttribute('color', new THREE.BufferAttribute(c, 3))
}
export function join(parts: THREE.BufferGeometry[]) {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g)), out = new THREE.BufferGeometry()
  for (const k of ['position', 'normal', 'color']) out.setAttribute(k, new THREE.Float32BufferAttribute(flat.flatMap((g) => Array.from(g.attributes[k].array)), 3))
  return out
}
