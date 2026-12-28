import * as THREE from 'three'
import sheetUrl from './assets/foliage.webp'

/** 지도와 무덤 장면이 함께 쓰는 나무. 실제 가지 사진으로 만든 잎 뭉치를 겹쳐 세운다. (그림: scripts/build-foliage.py) */
export type Species = 'oak' | 'ash' | 'cypress' | 'pine'
const OAK = [0, 0.5], ASH = [0.5, 0.5], NEEDLE = [0, 0], BARK = [0.5, 0]

function dice(seed: number) { let s = seed * 7919 + 13; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296) }

/** cards 는 한 그루에 쓰는 잎 뭉치 수. 적으면 뭉치 하나하나를 키워 부피를 지킨다. */
export function treeShape(kind: Species, cards: number, seed = 1) {
  const rnd = dice(seed + kind.length * 31)
  const at: number[] = [], normal: number[] = [], uv: number[] = [], color: number[] = [], index: number[] = []
  const v = (p: THREE.Vector3, n: THREE.Vector3, u: number, w: number, shade: number, cell: number[]) => {
    at.push(p.x, p.y, p.z); normal.push(n.x, n.y, n.z); color.push(shade, shade, shade)
    uv.push(cell[0] + (0.004 + u * 0.992) * 0.5, cell[1] + (0.004 + w * 0.992) * 0.5)
    return at.length / 3 - 1
  }
  const limb = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, sides: number) => {
    const axis = b.clone().sub(a).normalize(), side = new THREE.Vector3(1, 0, 0.3).cross(axis).normalize(), other = axis.clone().cross(side)
    const start = at.length / 3
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * Math.PI * 2, n = side.clone().multiplyScalar(Math.cos(t)).addScaledVector(other, Math.sin(t))
      v(a.clone().addScaledVector(n, r0), n, (i / sides) * 0.6, 0, 0.8, BARK); v(b.clone().addScaledVector(n, r1), n, (i / sides) * 0.6, 0.9, 0.7, BARK)
    }
    for (let i = 0; i < sides; i++) { const k = start + i * 2; index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3) }
  }
  const middle = new THREE.Vector3()
  /** 잎 뭉치 한 장. 빛은 나무 전체가 둥근 덩어리인 것처럼 받게 해서 종이 조각처럼 보이지 않게 한다. */
  const card = (p: THREE.Vector3, size: number, cell: number[], deep: number, flat = 0) => {
    const out = p.clone().sub(middle).normalize()
    const face = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5 + flat, rnd() - 0.5).multiplyScalar(1.7).add(out).normalize()
    const right = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(face).normalize().multiplyScalar(size / 2), up = face.clone().cross(right)
    const k = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
      const q = p.clone().addScaledVector(right, a).addScaledVector(up, b), n = q.clone().sub(middle).normalize().add(new THREE.Vector3(0, 0.35, 0)).normalize()
      return v(q, n, (a + 1) / 2, (b + 1) / 2, deep, cell)
    })
    index.push(k[0], k[1], k[2], k[0], k[2], k[3])
  }
  const sides = cards > 120 ? 9 : cards > 40 ? 5 : 3, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  const scale = Math.sqrt(90 / cards)

  if (kind === 'cypress') {
    limb(V(0, 0, 0), V(0, 2, 0), 0.2, 0.14, sides); middle.set(0, 4.6, 0)
    for (let i = 0; i < cards; i++) {
      const t = (i + rnd()) / cards, w = Math.sin(Math.min(1, t * 1.35 + 0.16) * Math.PI * 0.92) * 0.95 + 0.08, a = i * 2.4
      middle.y = 0.6 + t * 8.2
      card(V(Math.cos(a) * w * 0.72, 0.8 + t * 8.6, Math.sin(a) * w * 0.72), (1.25 + rnd() * 0.35) * Math.min(1.45, scale) * (1.05 - t * 0.45), NEEDLE, 0.62 + t * 0.34)
    }
  } else if (kind === 'pine') {
    // 굽은 줄기 위에 납작한 솔잎 층이 얹힌 소나무
    const bend = [V(0, 0, 0), V(0.35, 2, 0.1), V(-0.1, 4, 0.35), V(0.4, 6.1, 0.1)]
    for (let i = 1; i < 4; i++) limb(bend[i - 1], bend[i], 0.3 - i * 0.055, 0.25 - i * 0.055, sides)
    const layers = [[1.6, 4.1, 0.6, 1.25], [-1.6, 4.7, -0.4, 1.35], [0.3, 5.3, 1.7, 1.2], [0.2, 5.6, -1.6, 1.25], [0.4, 6.7, 0.1, 1.75]]
    if (cards > 40) for (const [x, y, z] of layers) limb(bend[2], V(x, y - 0.25, z), 0.09, 0.04, 4)
    for (let i = 0; i < cards; i++) {
      const [x, y, z, r] = layers[i % 5], a = rnd() * 6.283, d = Math.sqrt(rnd()) * r
      middle.set(x * 0.7, y - 1.3, z * 0.7)
      card(V(x + Math.cos(a) * d, y + (1 - (d / r) ** 2) * 0.45 + (rnd() - 0.5) * 0.2, z + Math.sin(a) * d), (1.35 + rnd() * 0.4) * Math.min(1.5, scale), NEEDLE, 0.72 + rnd() * 0.24, 1.1)
    }
  } else {
    const ash = kind === 'ash', wide = ash ? 2 : 2.6, tall = ash ? 3.1 : 2.4, core = ash ? 5.9 : 5
    const fork = V((rnd() - 0.5) * 0.3, ash ? 2.7 : 2.1, (rnd() - 0.5) * 0.3)
    limb(V(0, 0, 0), fork, ash ? 0.24 : 0.32, ash ? 0.18 : 0.24, sides)
    // 굵은 가지마다 잎 덩어리가 하나씩 달려 윤곽이 울퉁불퉁해진다.
    const lobes = Array.from({ length: 11 }, (_, i) => {
      const y = 1 - ((i + 0.5) / 11) * 1.72, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.4 + rnd() * 0.7, k = 0.52 + rnd() * 0.2
      return V(Math.cos(a) * r * wide * k, core + y * tall * k, Math.sin(a) * r * wide * k)
    })
    lobes.forEach((l, i) => { if (cards > 40 && (i % 2 === 0 || cards > 120)) limb(fork, l, ash ? 0.09 : 0.12, 0.03, 4) })
    for (let i = 0; i < cards; i++) {
      const l = lobes[i % lobes.length], u = rnd() * 2 - 1, a = rnd() * 6.283, s = Math.sqrt(1 - u * u), r = (ash ? 1.05 : 1.25) * (0.5 + rnd() * 0.5)
      const p = V(l.x + Math.cos(a) * s * r, l.y + u * r * 0.85, l.z + Math.sin(a) * s * r)
      middle.set(l.x * 0.45, core - 0.5 + (l.y - core) * 0.5, l.z * 0.45)
      const rim = Math.min(1, Math.hypot(p.x / wide, (p.y - core) / tall, p.z / wide)), high = (p.y - core + tall) / (tall * 2)
      card(p, (1.55 + rnd() * 0.55) * Math.min(1.6, scale), ash ? ASH : OAK, 0.46 + rim * 0.3 + Math.max(0, high) * 0.26)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3)); g.setIndex(index)
  return g
}

/** 잎과 껍질 그림이 도착하면 ready 를 부른다. */
export function foliageMaterial(ready: () => void) {
  const map = new THREE.TextureLoader().load(sheetUrl, ready)
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4
  const mat = new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide })
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      // 멀어져 그림이 작아질수록 잎이 야위므로 그만큼 두텁게 한다.
      .replace('#include <map_fragment>', `#include <map_fragment>
        { vec2 dx = dFdx(vMapUv) * 1024., dy = dFdy(vMapUv) * 1024.; diffuseColor.a *= 1. + .28 * max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy)))); }`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
  }
  return mat
}
