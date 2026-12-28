import * as THREE from 'three'

/** 지도와 무덤 장면이 함께 쓰는 애니메이션 그림체: 세 단계로 끊어지는 명암과 같은 모양의 나무 */
const steps = new THREE.DataTexture(new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]), 3, 1)
steps.minFilter = steps.magFilter = THREE.NearestFilter
steps.needsUpdate = true
export const toonMaterial = (p: THREE.MeshToonMaterialParameters) => new THREE.MeshToonMaterial({ gradientMap: steps, ...p })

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
