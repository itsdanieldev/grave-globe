import type { CustomLayerInterface, Map as GlMap } from 'maplibre-gl'
import * as maplibregl from 'maplibre-gl'
import * as THREE from 'three'
import type { Pt, Surroundings } from './surroundings'

const REACH = matchMedia('(max-width: 760px)').matches ? 460 : 700
const MIN_ZOOM = 14.8

/** 어디서 봐도 같은 자리에 같은 나무가 서도록 칸 번호로 정하는 난수 */
const hash = (x: number, y: number, k: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s) }

function paint(geo: THREE.BufferGeometry, color: number, top = color) {
  const p = geo.attributes.position, a = new THREE.Color(color), b = new THREE.Color(top), c = new Float32Array(p.count * 3)
  geo.computeBoundingBox()
  const { min, max } = geo.boundingBox!
  for (let i = 0; i < p.count; i++) a.clone().lerp(b, (p.getY(i) - min.y) / (max.y - min.y || 1)).toArray(c, i * 3)
  return geo.setAttribute('color', new THREE.BufferAttribute(c, 3))
}
function join(parts: THREE.BufferGeometry[]) {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g)), out = new THREE.BufferGeometry()
  for (const k of ['position', 'normal', 'color']) out.setAttribute(k, new THREE.Float32BufferAttribute(flat.flatMap((g) => Array.from(g.attributes[k].array)), 3))
  return out
}
const ball = (r: number, x: number, y: number, z: number, low: number, high: number) => paint(new THREE.SphereGeometry(r, 9, 6).translate(x, y, z), low, high)

/** 가까이 다가가면 묘지와 공원에 돋는 나무와 작은 묘비들. 놓인 자리는 상상이다. */
export function groves(read: (at: number[], reach: number) => Surroundings): CustomLayerInterface {
  let map: GlMap, renderer: THREE.WebGLRenderer, key = ''
  let origin: maplibregl.MercatorCoordinate | null = null
  const scene = new THREE.Scene(), camera = new THREE.Camera(), planted = new THREE.Group()
  const steps = new THREE.DataTexture(new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]), 3, 1)
  steps.minFilter = steps.magFilter = THREE.NearestFilter; steps.needsUpdate = true
  const toon = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: steps })
  const dark = new THREE.MeshBasicMaterial({ color: 0x1f4a3a, transparent: true, opacity: 0.32, depthWrite: false })
  const trunk = paint(new THREE.CylinderGeometry(0.22, 0.34, 3, 7).translate(0, 1.5, 0), 0x7b5238)
  const round = join([trunk, ball(2.3, 0, 4.7, 0, 0x3a6b3c, 0x86ab52), ball(1.6, 1.5, 4, 0.6, 0x35653a, 0x789f4b), ball(1.7, -1.3, 4.2, -0.7, 0x35653a, 0x7fa54e), ball(1.5, 0.2, 6.2, 0.3, 0x547f42, 0x9cbb5e)])
  const cypress = join([trunk, paint(new THREE.SphereGeometry(1.25, 8, 8).scale(1, 3.3, 1).translate(0, 5.4, 0), 0x28553c, 0x5d8a4a)])
  const blossom = join([trunk, ball(2.1, 0, 4.5, 0, 0xd98a9c, 0xffd6d6), ball(1.5, 1.4, 4.1, 0.4, 0xd98a9c, 0xffcbd0), ball(1.5, -1.2, 4, -0.6, 0xd98a9c, 0xffcbd0)])
  const stone = join([paint(new THREE.BoxGeometry(1, 0.9, 0.3).translate(0, 0.45, 0), 0x8f9185, 0xb9b8aa), paint(new THREE.CylinderGeometry(0.5, 0.5, 0.3, 14).rotateX(Math.PI / 2).translate(0, 0.9, 0), 0xa6a698, 0xc9c7b8)])
  const blot = new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2)
  scene.add(new THREE.AmbientLight(0xcfe0ff, 1.5), planted)
  const sun = new THREE.DirectionalLight(0xfff0cf, 2.6); sun.position.set(-5, 8, 4); scene.add(sun)

  type Spot = { x: number; z: number; size: number; turn: number; tint: number }
  const plant = (geo: THREE.BufferGeometry, mat: THREE.Material, spots: Spot[], shadow = false) => {
    if (!spots.length) return
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color()
    spots.forEach((s, i) => {
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(s.x + (shadow ? s.size * 0.9 : 0), shadow ? 0.08 : 0, s.z - (shadow ? s.size * 0.7 : 0)), q.setFromAxisAngle(up, shadow ? 0 : s.turn), new THREE.Vector3(s.size, s.size, s.size)))
      if (!shadow) mesh.setColorAt(i, c.setRGB(s.tint, s.tint, s.tint * 0.94))
    })
    mesh.frustumCulled = false; planted.add(mesh)
  }

  function grow() {
    if (map.getZoom() < MIN_ZOOM) return
    const c = map.getCenter(), cell = 7 / (111_195 * Math.cos((c.lat * Math.PI) / 180)), cellLat = 7 / 111_195
    const gx = Math.round(c.lng / cell / 12), gy = Math.round(c.lat / cellLat / 12)
    const lng = gx * 12 * cell, lat = gy * 12 * cellLat
    const around = read([lng, lat], REACH)
    const now = [gx, gy, around.buildings.length, around.paths.length, around.green.length, around.cemetery.length].join()
    if (now === key) return
    key = now
    for (const o of planted.children) (o as THREE.InstancedMesh).dispose()
    planted.clear()
    origin = maplibregl.MercatorCoordinate.fromLngLat([lng, lat])
    // 심을 땅을 1m 격자에 칠해 놓고 그 색을 읽는다: 빨강은 묘지, 초록은 숲과 공원, 검정은 길과 건물
    const size = REACH * 2, board = document.createElement('canvas')
    board.width = board.height = size
    const g = board.getContext('2d', { willReadFrequently: true })!
    g.translate(REACH, REACH); g.lineJoin = g.lineCap = 'round'
    const trace = (rings: Pt[][]) => { g.beginPath(); for (const r of rings) { r.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.closePath() } }
    const fill = (list: Pt[][][], color: string, edge = 0) => { g.fillStyle = g.strokeStyle = color; g.lineWidth = edge; for (const p of list) { trace(p); g.fill('evenodd'); if (edge) g.stroke() } }
    fill(around.green, '#0f0'); fill(around.cemetery, '#f00'); fill(around.water, '#000', 5); fill(around.buildings.map((b) => b.rings), '#000', 5)
    g.strokeStyle = '#000'
    for (const p of around.paths) { g.lineWidth = p.width + 3; g.beginPath(); p.line.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.stroke() }
    const px = g.getImageData(0, 0, size, size).data
    const kinds: Spot[][] = [[], [], []], stones: Spot[] = []
    const n = Math.floor(REACH / 7)
    for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) {
      const X = gx * 12 + i, Y = gy * 12 - j, r = (k: number) => hash(X % 5003, Y % 5003, k)
      const x = (i + r(1) * 0.8) * 7, z = (j + r(2) * 0.8) * 7
      const far = Math.hypot(x, z) / REACH
      if (far > 1) continue
      const at = (Math.floor(z + REACH) * size + Math.floor(x + REACH)) * 4, yard = px[at] > 128, wood = px[at + 1] > 128
      if ((yard && r(3) < 0.2 * (1 - far ** 4)) || (wood && r(3) < 0.36 * (1 - far ** 1.6))) kinds[r(4) < (yard ? 0.45 : 0.75) ? 0 : r(4) < (yard ? 0.975 : 1) ? 1 : 2].push({ x, z, size: 0.75 + r(5) * 0.6, turn: r(6) * 6.28, tint: 0.88 + r(7) * 0.2 })
      else if (yard && far < 0.75) for (let k = 0; k < 3; k++) {
        const sx = i * 7 + k * 2.3 + r(60 + k), sz = j * 7 + 1.5 + (r(50 + k) - 0.5) * 2.6, s = (Math.floor(sz + REACH) * size + Math.floor(sx + REACH)) * 4
        if (px[s] > 128 && r(10 + k) < 0.6) stones.push({ x: sx, z: sz, size: 0.9 + r(20 + k) * 0.5, turn: (r(30 + k) - 0.5) * 0.2, tint: 0.85 + r(40 + k) * 0.2 })
      }
    }
    const trees = kinds.flat()
    plant(blot, dark, trees.map((t) => ({ ...t, size: t.size * 2.3 })), true)
    ;[round, cypress, blossom].forEach((geo, i) => plant(geo, toon, kinds[i]))
    plant(stone, toon, stones)
    map.triggerRepaint()
  }

  return {
    id: 'groves', type: 'custom', renderingMode: '3d',
    onAdd(m, gl) {
      map = m as GlMap
      renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true })
      renderer.autoClear = false
      map.on('idle', grow)
    },
    onRemove() { map.off('idle', grow); renderer.dispose() },
    render(_gl, { defaultProjectionData: d }) {
      const zoom = map.getZoom()
      if (!origin || zoom < MIN_ZOOM) return
      const s = origin.meterInMercatorCoordinateUnits(), rise = Math.min(1, (zoom - MIN_ZOOM) / 0.7)
      camera.projectionMatrix.fromArray(d.mainMatrix as number[]).multiply(new THREE.Matrix4().set(s, 0, 0, origin.x, 0, 0, s, origin.y, 0, s * rise, 0, 0, 0, 0, 0, 1))
      renderer.resetState()
      renderer.render(scene, camera)
      renderer.resetState()
    },
  }
}
