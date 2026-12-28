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

/** detail 이 클수록 둥글다. 가까이서 볼 때는 잎 덩어리를 더 울퉁불퉁하게 만든다. */
export function treeShapes(detail: number) {
  const ball = (r: number, x: number, y: number, z: number, low: number, high: number) => {
    const s = new THREE.SphereGeometry(r, detail, Math.ceil(detail * 0.65)), p = s.attributes.position
    if (detail > 12) {
      for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), k = 1 + 0.07 * Math.sin(X * 4.1 + Y * 3.3) * Math.cos(Z * 3.7) + 0.045 * Math.sin(X * 9 + Z * 8) * Math.sin(Y * 10); p.setXYZ(i, X * k, Y * k, Z * k) }
      s.computeVertexNormals()
    }
    return paint(s.translate(x, y, z), low, high)
  }
  const trunk = paint(new THREE.CylinderGeometry(0.22, 0.34, 3, Math.min(detail, 12)).translate(0, 1.5, 0), 0x7b5238)
  const extra = detail > 12 ? [ball(1.3, 0.9, 3.7, -1.3, 0x35653a, 0x729a48), ball(1.25, -0.7, 5.6, 0.9, 0x4a7a3f, 0x93b558), ball(1.1, 1.7, 5.2, -0.5, 0x47763e, 0x8fb255)] : []
  return {
    round: join([trunk, ball(2.3, 0, 4.7, 0, 0x3a6b3c, 0x86ab52), ball(1.6, 1.5, 4, 0.6, 0x35653a, 0x789f4b), ball(1.7, -1.3, 4.2, -0.7, 0x35653a, 0x7fa54e), ball(1.5, 0.2, 6.2, 0.3, 0x547f42, 0x9cbb5e), ...extra]),
    cypress: join([trunk, paint(new THREE.SphereGeometry(1.25, detail, detail).scale(1, 3.3, 1).translate(0, 5.4, 0), 0x28553c, 0x5d8a4a)]),
    blossom: join([trunk, ball(2.1, 0, 4.5, 0, 0xd98a9c, 0xffd6d6), ball(1.5, 1.4, 4.1, 0.4, 0xd98a9c, 0xffcbd0), ball(1.5, -1.2, 4, -0.6, 0xd98a9c, 0xffcbd0)]),
  }
}
