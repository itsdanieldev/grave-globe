import type { CustomLayerInterface, Map as GlMap } from 'maplibre-gl'
import * as maplibregl from 'maplibre-gl'
import * as THREE from 'three'
import type { Building, Pt, Surroundings } from './surroundings'
import { join, paint, treeShapes } from './toon'

const small = matchMedia('(max-width: 760px)').matches
/** 건물은 REACH, 나무와 묘비는 WOODS, 그림자는 SHADE 미터 안에만 그린다. */
const REACH = small ? 900 : 1700, WOODS = small ? 480 : 800, SHADE = small ? 420 : 760
const MIN_ZOOM = 14.3
/** 이만큼 움직일 때마다 다시 짓는다. */
const STEP = 35, CELL = 7

/** 어디서 봐도 같은 자리에 같은 나무가 서도록 칸 번호로 정하는 난수 */
const hash = (x: number, y: number, k: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s) }

// 외벽 종류마다: 벽 색들, 창 한 칸의 너비, 한 층의 높이
const WALLS: [number[], number, number][] = [
  [[0xcdc7b4, 0xc6c1b0, 0xd3cbb6, 0xbfbcae, 0xd0c6ac], 3.4, 2.95],
  [[0x8097a3, 0x6f8894, 0x9aabb1, 0x5f7885, 0xa7b0ae], 2.6, 3.7],
  [[0xa4604b, 0x8f5644, 0xb0745a, 0x9b6a52, 0xa98a6c], 3.3, 3.5],
  [[0xe0d3b6, 0xd8c8a6, 0xe6dcc6, 0xcdb795, 0xdcc3a2, 0xc9beab], 2.9, 3],
  [[0xd2c5a6, 0xc9bda2, 0xd9cfb6], 5, 6.5],
  [[0xb9b3a2, 0xa89f8c, 0xc3bda9], 0, 0],
]
const FLAT_ROOFS = [0xb7b3a5, 0xaaa79b, 0xc0bba9, 0x9d9c94]
const GREEN_ROOFS = [0x7fa283, 0x8aab8a, 0x739a7e, 0xb5b1a3, 0xa9a697]
const PITCHED = [0xa9604a, 0xb5705a, 0x97533f, 0x6d7a80, 0x7d6a5c, 0xb87b58]

/** 벽에 창문을 그린다. 멀어서 잘게 뭉개질 크기가 되면 평균 색으로 바꿔 어른거리지 않게 한다. */
function facades(mat: THREE.MeshLambertMaterial) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute vec4 wall; varying vec4 vWall;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = wall;')
    sh.fragmentShader = `varying vec4 vWall;
      float rnd(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float box(vec2 f, vec2 lo, vec2 hi, vec2 a){ vec2 s = smoothstep(lo - a, lo + a, f) * (1. - smoothstep(hi - a, hi + a, f)); return s.x * s.y; }
      ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      if (vWall.z < 4.5 && vWall.x >= 0.) {
        vec2 a = max(fwidth(vWall.xy), vec2(1e-4)), f = fract(vWall.xy), id = floor(vWall.xy);
        float s = floor(vWall.z + .5), near = 1. - smoothstep(.28, .75, max(a.x, a.y));
        vec2 lo = s < .5 ? vec2(.13, .30) : s < 1.5 ? vec2(.06, .14) : s < 2.5 ? vec2(.24, .28) : s < 3.5 ? vec2(.29, .26) : vec2(.34, .18);
        vec2 hi = s < .5 ? vec2(.87, .84) : s < 1.5 ? vec2(.94, .92) : s < 2.5 ? vec2(.76, .82) : s < 3.5 ? vec2(.71, .82) : vec2(.66, .80);
        float r = rnd(id + vWall.w * 17.);
        vec3 glass = s < .5 ? vec3(.12, .13, .12) : s < 1.5 ? vec3(.10, .17, .21) : vec3(.10, .11, .12);
        glass = mix(glass, vec3(.42, .52, .57), r * r * (s < 1.5 && s > .5 ? .55 : .30));
        vec3 wallC = diffuseColor.rgb;
        // 아파트는 층마다 난간 띠, 벽돌과 회벽은 창틀을 두른다.
        if (s < .5) wallC *= 1. - .13 * box(f, vec2(-1., .84), vec2(2., .93), a);
        else if (s > 1.5) wallC = mix(wallC, vec3(.80, .76, .66), .55 * box(f, lo - vec2(.05, .06), hi + vec2(.05, .04), a));
        float mask = box(f, lo, hi, a);
        float bar = s > .5 && s < 1.5 ? 0. : box(f, vec2((lo.x + hi.x) * .5 - .018, lo.y), vec2((lo.x + hi.x) * .5 + .018, hi.y), a);
        vec3 fine = mix(wallC, glass, mask * (1. - .7 * bar));
        vec3 far = mix(diffuseColor.rgb, vec3(.17, .19, .20), (hi.x - lo.x) * (hi.y - lo.y) * .8);
        diffuseColor.rgb = mix(far, fine, near);
      }
      if (vWall.z < 5.5) diffuseColor.rgb *= mix(.80, 1., smoothstep(0., 1.6, vWall.y));`)
      // 지도 좌표는 거울상이라 앞뒤 판정이 뒤집힌다. 넣어 준 방향을 그대로 쓴다.
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
  }
  return mat
}

/** 네모와 세모를 이어 붙여 한 덩어리로 만든다. */
class Mesher {
  at: number[] = []; normal: number[] = []; color: number[] = []; wall: number[] = []; index: number[] = []
  private c = new THREE.Color()
  corner(x: number, y: number, z: number, n: number[], hex: number, w: number[]) {
    this.at.push(x, y, z); this.normal.push(n[0], n[1], n[2]); this.wall.push(w[0], w[1], w[2], w[3])
    this.c.setHex(hex); this.color.push(this.c.r, this.c.g, this.c.b)
    return this.at.length / 3 - 1
  }
  side(p: Pt, q: Pt, low: number, high: number, hex: number, style: number, bays: number, floors: number, seed: number) {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, n = [-(q[1] - p[1]) / len, 0, (q[0] - p[0]) / len]
    const u = bays ? [0, bays] : [-1, -1]
    const a = this.corner(p[0], low, p[1], n, hex, [u[0], 0, style, seed]), b = this.corner(q[0], low, q[1], n, hex, [u[1], 0, style, seed])
    const c = this.corner(q[0], high, q[1], n, hex, [u[1], floors, style, seed]), d = this.corner(p[0], high, p[1], n, hex, [u[0], floors, style, seed])
    this.index.push(a, b, c, a, c, d)
  }
  tri(p: number[], q: number[], r: number[], hex: number) {
    const u = new THREE.Vector3(...(q.map((v, i) => v - p[i]) as [number, number, number])), v = new THREE.Vector3(...(r.map((w, i) => w - p[i]) as [number, number, number]))
    const n = u.cross(v).normalize(); if (n.y < 0) { n.negate(); [q, r] = [r, q] }
    const w = [-1, 9, 9, 0], a = n.toArray()
    this.index.push(this.corner(p[0], p[1], p[2], a, hex, w), this.corner(q[0], q[1], q[2], a, hex, w), this.corner(r[0], r[1], r[2], a, hex, w))
  }
  build() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3)); g.setAttribute('wall', new THREE.Float32BufferAttribute(this.wall, 4)); g.setIndex(this.index)
    return g
  }
}

/** 건물 하나. 색과 지붕을 모르면 종류와 크기로 짐작한다. */
function raise(m: Mesher, b: Building, seed: number, korea: boolean) {
  const size = Math.abs(b.rings[0].reduce((s, [x, z], i, r) => { const [a, c] = r[(i + 1) % r.length]; return s + x * c - a * z }, 0)) / 2
  const style = b.style ?? (b.height > 45 ? 1 : b.height > 24 ? 0 : size < 30 ? 5 : seed < 0.18 ? 2 : 3), base = b.base ?? 0
  const pick = (list: number[], k: number) => list[Math.floor(((seed * k) % 1) * list.length)]
  const [colors, bay, floor] = WALLS[style], hue = b.color !== undefined && b.color >= 0 ? b.color : pick(colors, 7.3)
  const outer = b.rings[0], pitched = !korea && b.height < 16 && style !== 5 && size < 420
  const shape = b.shape !== undefined && b.shape >= 0 ? b.shape : pitched && outer.length === 4 ? 1 : 0
  const top = b.roof !== undefined && b.roof >= 0 ? b.roof : shape || (pitched && style > 1) ? pick(PITCHED, 3.7) : korea && b.height < 26 ? pick(GREEN_ROOFS, 5.1) : pick(FLAT_ROOFS, 5.1)
  const span = Math.sqrt(size), slope = shape === 0 ? 0 : b.rise || Math.min(b.height * 0.45, shape === 1 ? span * 0.32 : shape === 2 ? span * 0.8 : span * 0.5)
  const eaves = Math.max(base + 0.5, b.height - slope), floors = floor ? Math.max(1, Math.round((eaves - base) / floor)) : 1
  b.rings.forEach((ring, hole) => {
    const turn = ring.reduce((s, [x, z], i) => { const [a, c] = ring[(i + 1) % ring.length]; return s + x * c - a * z }, 0) > 0 !== hole > 0
    const r = turn ? [...ring].reverse() : ring
    r.forEach((p, i) => { const q = r[(i + 1) % r.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]); m.side(p, q, base, eaves, hue, style, bay && len > 1.5 ? Math.max(1, Math.round(len / bay)) : 0, floors, seed) })
  })
  if (shape === 1 && outer.length === 4) {
    // 긴 변과 나란히 용마루를 얹는다.
    const d = (i: number) => Math.hypot(outer[i][0] - outer[(i + 1) % 4][0], outer[i][1] - outer[(i + 1) % 4][1])
    const o = d(0) >= d(1) ? outer : [outer[1], outer[2], outer[3], outer[0]]
    const P = o.map(([x, z]) => [x, eaves, z]), mid = (a: Pt, c: Pt) => [(a[0] + c[0]) / 2, b.height, (a[1] + c[1]) / 2], s = mid(o[3], o[0]), e = mid(o[1], o[2])
    m.tri(P[0], P[1], e, top); m.tri(P[0], e, s, top); m.tri(P[2], P[3], s, top); m.tri(P[2], s, e, top); m.tri(P[1], P[2], e, hue); m.tri(P[3], P[0], s, hue)
  } else if (shape >= 2 && b.rings.length === 1) {
    const cx = outer.reduce((s, p) => s + p[0], 0) / outer.length, cz = outer.reduce((s, p) => s + p[1], 0) / outer.length
    const steps = shape === 3 ? 5 : 1
    for (let k = 0; k < steps; k++) {
      const at = (t: number, [x, z]: Pt) => { const w = shape === 3 ? Math.cos((t * Math.PI) / 2) : 1 - t, y = shape === 3 ? Math.sin((t * Math.PI) / 2) : t; return [cx + (x - cx) * w, eaves + slope * y, cz + (z - cz) * w] }
      outer.forEach((p, i) => { const q = outer[(i + 1) % outer.length], a = at(k / steps, p), c = at(k / steps, q), d = at((k + 1) / steps, q), e = at((k + 1) / steps, p); m.tri(a, c, d, top); if (k < steps - 1) m.tri(a, d, e, top) })
    }
  } else {
    const v = b.rings.map((r) => r.map(([x, z]) => new THREE.Vector2(x, z))), all = b.rings.flat()
    const y = shape ? b.height : eaves, start = m.at.length / 3
    for (const [x, z] of all) m.corner(x, y, z, [0, 1, 0], top, [-1, 9, 9, 0])
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(v[0], v.slice(1))) m.index.push(start + i, start + j, start + k)
    if (shape && y > eaves) b.rings[0].forEach((p, i, r) => m.side(p, r[(i + 1) % r.length], eaves, y, top, 5, 0, 1, seed))
  }
}

/** 가까이 다가가면 서는 마을: 건물, 담, 나무, 묘비, 건널목과 그 그림자. 나무와 묘비 자리는 기록이 없으면 상상으로 채운다. */
export function town(read: (at: number[], reach: number) => Surroundings): CustomLayerInterface & { refresh(): void } {
  let map: GlMap, renderer: THREE.WebGLRenderer, key = ''
  let origin: maplibregl.MercatorCoordinate | null = null
  const scene = new THREE.Scene(), camera = new THREE.Camera(), built = new THREE.Group()
  const brick = facades(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))
  const plain = new THREE.MeshLambertMaterial({ vertexColors: true })
  const { round, cypress, blossom } = treeShapes(small ? 7 : 9)
  const stone = join([paint(new THREE.BoxGeometry(1, 0.9, 0.3).translate(0, 0.45, 0), 0x8f9185, 0xb9b8aa), paint(new THREE.CylinderGeometry(0.5, 0.5, 0.3, 14).rotateX(Math.PI / 2).translate(0, 0.9, 0), 0xa6a698, 0xc9c7b8)])
  const stripe = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const paper = new THREE.MeshBasicMaterial({ color: 0xf1efe6, transparent: true, opacity: 0.85, depthWrite: false })
  scene.add(new THREE.HemisphereLight(0xeef3ff, 0xc9c1a8, 2.25), built)
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.1)
  sun.position.set(-620, 900, 430); sun.castShadow = true
  sun.shadow.mapSize.setScalar(small ? 2048 : 4096); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.35
  Object.assign(sun.shadow.camera, { left: -SHADE, right: SHADE, top: SHADE, bottom: -SHADE, near: 1, far: 2600 })
  scene.add(sun)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(SHADE * 2, SHADE * 2).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: 0x24363f, opacity: 0.36, depthWrite: false }))
  ground.receiveShadow = true; ground.position.y = 0.05
  scene.add(ground)

  type Spot = { x: number; z: number; size: number; turn: number; tint: number; long?: number }
  const plant = (geo: THREE.BufferGeometry, mat: THREE.Material, spots: Spot[], shadow = true, y = 0) => {
    if (!spots.length) return
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color()
    spots.forEach((s, i) => {
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(s.x, y, s.z), q.setFromAxisAngle(up, s.turn), new THREE.Vector3(s.long ?? s.size, s.size, s.size)))
      mesh.setColorAt(i, c.setRGB(s.tint, s.tint, s.tint * 0.94))
    })
    mesh.castShadow = shadow; mesh.frustumCulled = false; built.add(mesh)
  }

  function clear() {
    for (const o of built.children) { if (o instanceof THREE.InstancedMesh) o.dispose(); else (o as THREE.Mesh).geometry.dispose() }
    built.clear()
  }

  function grow() {
    if (map.getZoom() < MIN_ZOOM) return
    const c = map.getCenter(), cellLat = CELL / 111_195, cell = cellLat / Math.cos((Math.round(c.lat * 10) / 10 * Math.PI) / 180)
    const gx = Math.round(c.lng / cell / STEP), gy = Math.round(c.lat / cellLat / STEP)
    const lng = gx * STEP * cell, lat = gy * STEP * cellLat
    const around = read([lng, lat], REACH)
    const now = [gx, gy, around.buildings.length, around.paths.length, around.green.length, around.cemetery.length, around.trees?.length].join()
    if (now === key) return
    key = now
    clear()
    origin = maplibregl.MercatorCoordinate.fromLngLat([lng, lat])
    const korea = lng > 124 && lng < 132 && lat > 33 && lat < 43

    const mesher = new Mesher()
    for (const b of around.buildings) { const [x, z] = b.rings[0][0]; if (Math.hypot(x, z) < REACH) raise(mesher, b, hash(Math.round((x + gx * STEP * CELL) / 3) % 9973, Math.round((z - gy * STEP * CELL) / 3) % 9973, 1), korea) }
    const tint = [0xb9b09a, 0x6f9455, 0x8b8a80, 0xb7a988], thick = [0.35, 0.9, 0.08, 2.2]
    for (const w of around.walls ?? []) for (let i = 1; i < w.line.length; i++) {
      const [p, q] = [w.line[i - 1], w.line[i]], len = Math.hypot(q[0] - p[0], q[1] - p[1])
      if (len < 0.3 || Math.hypot(p[0], p[1]) > WOODS) continue
      const t = thick[w.kind] / 2 / len, ox = -(q[1] - p[1]) * t, oz = (q[0] - p[0]) * t
      raise(mesher, { rings: [[[p[0] + ox, p[1] + oz], [q[0] + ox, q[1] + oz], [q[0] - ox, q[1] - oz], [p[0] - ox, p[1] - oz]]], height: w.height, style: 5, color: tint[w.kind], roof: tint[w.kind], shape: 0 }, 0.5, korea)
    }
    if (mesher.index.length) { const mesh = new THREE.Mesh(mesher.build(), brick); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; built.add(mesh) }

    // 심을 땅을 1m 격자에 칠해 놓고 그 색을 읽는다: 빨강은 묘지, 초록은 숲과 공원, 검정은 길과 건물
    const size = WOODS * 2, board = document.createElement('canvas')
    board.width = board.height = size
    const g = board.getContext('2d', { willReadFrequently: true })!
    g.translate(WOODS, WOODS); g.lineJoin = g.lineCap = 'round'
    const trace = (rings: Pt[][]) => { g.beginPath(); for (const r of rings) { r.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.closePath() } }
    const fill = (list: Pt[][][], color: string, edge = 0) => { g.fillStyle = g.strokeStyle = color; g.lineWidth = edge; for (const p of list) { trace(p); g.fill('evenodd'); if (edge) g.stroke() } }
    fill(around.green, '#0f0'); fill(around.cemetery, '#f00'); fill(around.water, '#000', 5); fill(around.buildings.map((b) => b.rings), '#000', 5)
    g.strokeStyle = '#000'
    for (const p of around.paths) { g.lineWidth = p.width + 3; g.beginPath(); p.line.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.stroke() }
    const px = g.getImageData(0, 0, size, size).data
    const kinds: Spot[][] = [[], [], []], stones: Spot[] = [], taken = new Set<string>()
    const spot = (x: number, z: number, r: (k: number) => number): Spot => ({ x, z, size: 0.75 + r(5) * 0.6, turn: r(6) * 6.28, tint: 0.88 + r(7) * 0.2 })
    // 기록된 나무와 무덤은 제자리에 세운다.
    for (const [x, z] of around.trees ?? []) if (Math.hypot(x, z) < WOODS) { const r = (k: number) => hash(Math.round(x * 3), Math.round(z * 3), k); taken.add(`${Math.round(x / CELL)},${Math.round(z / CELL)}`); kinds[r(4) < 0.86 ? 0 : 1].push({ ...spot(x, z, r), size: 0.7 + r(5) * 0.35 }) }
    for (const [x, z] of around.stones ?? []) if (Math.hypot(x, z) < WOODS) { const r = (k: number) => hash(Math.round(x * 3), Math.round(z * 3), k); stones.push({ x, z, size: 1.1 + r(1) * 0.6, turn: (r(2) - 0.5) * 0.5, tint: 0.95 + r(3) * 0.15 }) }
    const real = stones.length > 60
    const n = Math.floor(WOODS / CELL)
    for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) {
      const X = gx * STEP + i, Y = gy * STEP - j, r = (k: number) => hash(X % 5003, Y % 5003, k)
      const x = (i + r(1) * 0.8) * CELL, z = (j + r(2) * 0.8) * CELL, far = Math.hypot(x, z) / WOODS
      if (far > 1 || taken.has(`${Math.round(x / CELL)},${Math.round(z / CELL)}`)) continue
      const at = (Math.floor(z + WOODS) * size + Math.floor(x + WOODS)) * 4, yard = px[at] > 128, wood = px[at + 1] > 128
      if ((yard && r(3) < 0.2 * (1 - far ** 4)) || (wood && r(3) < 0.36 * (1 - far ** 1.6))) kinds[r(4) < (yard ? 0.45 : 0.75) ? 0 : r(4) < (yard ? 0.975 : 1) ? 1 : 2].push(spot(x, z, r))
      else if (yard && far < 0.75) for (let k = 0; k < 3; k++) {
        const sx = i * CELL + k * 2.3 + r(60 + k), sz = j * CELL + 1.5 + (r(50 + k) - 0.5) * 2.6, s = (Math.floor(sz + WOODS) * size + Math.floor(sx + WOODS)) * 4
        if (px[s] > 128 && r(10 + k) < (real ? 0.35 : 0.6)) stones.push({ x: sx, z: sz, size: 0.9 + r(20 + k) * 0.5, turn: (r(30 + k) - 0.5) * 0.2, tint: 0.85 + r(40 + k) * 0.2 })
      }
    }
    ;[round, cypress, blossom].forEach((geo, i) => plant(geo, plain, kinds[i]))
    plant(stone, plain, stones)

    // 건널목은 가장 가까운 찻길을 가로질러 줄무늬로 깐다.
    const bars: Spot[] = [], drive = around.paths.filter((p) => p.cls && p.cls <= 4)
    for (const [x, z] of around.crossings ?? []) {
      if (Math.hypot(x, z) > WOODS) continue
      for (const p of drive) {
        const i = p.line.findIndex(([a, b], k) => k > 0 && seg([x, z], p.line[k - 1], [a, b]) < 0.8)
        if (i < 1) continue
        const dx = p.line[i][0] - p.line[i - 1][0], dz = p.line[i][1] - p.line[i - 1][1], len = Math.hypot(dx, dz), half = p.width / 2 - 0.5
        for (let s = -half + 0.3; s < half; s += 1) bars.push({ x: x - (dz / len) * s, z: z + (dx / len) * s, size: 0.5, long: 3.2, turn: -Math.atan2(dz, dx), tint: 1 })
        break
      }
    }
    plant(stripe, paper, bars, false, 0.04)
    renderer.shadowMap.needsUpdate = true
    map.triggerRepaint()
  }

  return {
    id: 'houses', type: 'custom', renderingMode: '3d',
    refresh: () => { grow() },
    onAdd(m, gl) {
      map = m as GlMap
      renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true })
      renderer.autoClear = false
      renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = THREE.PCFShadowMap
      map.on('idle', grow)
    },
    onRemove() { map.off('idle', grow); clear(); renderer.dispose() },
    render(gl, { defaultProjectionData: d }) {
      const zoom = map.getZoom()
      if (!origin || zoom < MIN_ZOOM) return
      const s = origin.meterInMercatorCoordinateUnits(), rise = Math.min(1, (zoom - MIN_ZOOM) / 0.5), cv = map.getCanvas()
      camera.projectionMatrix.fromArray(d.mainMatrix as number[]).multiply(new THREE.Matrix4().set(s, 0, 0, origin.x, 0, 0, s, origin.y, 0, s * rise, 0, 0, 0, 0, 0, 1))
      renderer.resetState()
      renderer.setViewport(0, 0, cv.width, cv.height)
      // 지도가 좁혀 둔 깊이 범위로 그림자를 구우면 지붕이 제 그림자에 묻힌다. 굽는 동안만 넓힌다.
      const span = gl.getParameter(gl.DEPTH_RANGE)
      if (renderer.shadowMap.needsUpdate) { gl.depthRange(0, 1); map.triggerRepaint() }
      renderer.render(scene, camera)
      gl.depthRange(span[0], span[1])
      renderer.resetState()
    },
  }
}
const seg = ([x, z]: Pt, [ax, az]: Pt, [bx, bz]: Pt) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - t * dx, z - az - t * dz) }
