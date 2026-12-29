import * as THREE from 'three'
import { formatYear } from './format'
import { graveKind, inside, nearestOnLines, type Kind, type Pt, type Surroundings } from './surroundings'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { foliageMaterial, treeShape } from './foliage'
import { skyMaterial, surfaces } from './surfaces'
import { facades, Mesher, raise } from './town'
import type { Grave } from './types'

export interface Neighbor { grave: Grave; at: Pt }
interface Options { grave: Grave; around: Surroundings; neighbors: Neighbor[]; calm: boolean; onVisit(g: Grave): void; onTurn(deg: number): void }

const EYE = 1.62
const FAMILY = "'Hahmlet Variable', 'AppleMyungjo', 'Batang', serif"

/** 언제 봐도 같은 풍경이 되도록 인물마다 고정된 난수를 쓴다. */
function randomFor(id: string) {
  let s = [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) || 1
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
}

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, color = true) {
  const el = document.createElement('canvas')
  el.width = w; el.height = h
  draw(el.getContext('2d')!)
  const t = new THREE.CanvasTexture(el)
  if (color) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** 돌에 새긴 이름. 글자 아래쪽 가장자리에 빛을 얹어 파인 것처럼 보이게 한다. */
function inscription(g: Grave, w: number, h: number, vertical = false) {
  const px = 640
  return canvas(px, Math.round((px * h) / w), (c) => {
    const W = c.canvas.width, H = c.canvas.height
    const carve = (text: string, x: number, y: number) => {
      // 파인 홈: 아래 모서리는 빛을 받고, 바닥은 어둡고, 위쪽 벽에는 그늘이 진다.
      c.fillStyle = 'rgba(255,246,222,.62)'; c.fillText(text, x + 1.6, y + 2.6)
      c.fillStyle = 'rgba(50,43,34,.84)'; c.fillText(text, x, y)
      c.save(); c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 3; c.fillStyle = 'rgba(20,17,13,.55)'; c.fillText(text, x - 0.6, y - 1); c.restore()
    }
    c.textAlign = 'center'; c.textBaseline = 'middle'
    if (vertical) {
      const chars = [...g.name.replaceAll(' ', '')]
      const size = Math.min(W * 0.52, (H * 0.84) / chars.length / 1.12)
      c.font = `700 ${size}px ${FAMILY}`
      chars.forEach((ch, i) => carve(ch, W / 2, H / 2 + (i - (chars.length - 1) / 2) * size * 1.12))
      return
    }
    const words = g.name.split(' '), lines: string[] = []
    const target = words.length > 3 ? 3 : words.length > 1 ? 2 : 1
    const each = Math.ceil(g.name.length / target)
    for (const word of words) {
      const last = lines[lines.length - 1]
      if (last !== undefined && (last + ' ' + word).length <= each + 1) lines[lines.length - 1] = last + ' ' + word
      else lines.push(word)
    }
    let size = Math.min(W * 0.2, (H * 0.5) / lines.length / 1.2)
    const fit = () => { c.font = `700 ${size}px ${FAMILY}`; return Math.max(...lines.map((l) => c.measureText(l).width)) }
    while (fit() > W * 0.84) size *= 0.95
    const years = g.birth === null && g.death === null ? '' : `${formatYear(g.birth)} – ${formatYear(g.death)}`
    const small = Math.min(size * 0.55, W * 0.075)
    const total = lines.length * size * 1.2 + (years ? small * 2 : 0)
    let y = (H - total) / 2 + size * 0.6
    for (const l of lines) { carve(l, W / 2, y); y += size * 1.2 }
    if (years) { c.font = `500 ${small}px ${FAMILY}`; while (c.measureText(years).width > W * 0.84) c.font = `500 ${parseFloat(c.font.split(' ')[1]) * 0.93}px ${FAMILY}`; carve(years, W / 2, y + small * 0.35) }
  })
}

const outline = (w: number, h: number, arched: boolean, lift = 0) => {
  const s = new THREE.Shape()
  s.moveTo(-w / 2, lift)
  if (arched) { s.lineTo(-w / 2, lift + h - w * 0.42); s.quadraticCurveTo(-w / 2, lift + h, 0, lift + h); s.quadraticCurveTo(w / 2, lift + h, w / 2, lift + h - w * 0.42) }
  else { s.lineTo(-w / 2, lift + h); s.lineTo(w / 2, lift + h) }
  s.lineTo(w / 2, lift)
  return s
}
const slab = (w: number, h: number, d: number, arched: boolean) => {
  const g = new THREE.ExtrudeGeometry(outline(w, h, arched), { depth: d, bevelEnabled: true, bevelSize: 0.022, bevelThickness: 0.022, bevelSegments: 4, curveSegments: 28 })
  g.translate(0, 0, -d / 2)
  return toCreasedNormals(g, 0.7)
}
/** 비석 앞면에 도드라진 테두리 */
const rim = (w: number, h: number, arched: boolean, gap: number, wide: number) => {
  const s = outline(w - gap * 2, h - gap * 2, arched, gap)
  s.holes.push(outline(w - (gap + wide) * 2, h - (gap + wide) * 2, arched, gap + wide))
  return toCreasedNormals(new THREE.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 2, curveSegments: 28 }), 0.7)
}
/** 모서리가 닳은 돌덩이. 밑면이 y 에 놓인다. */
const block = (w: number, h: number, d: number, x = 0, y = 0, z = 0, round = 0.02) => new RoundedBoxGeometry(w, h, d, 3, Math.min(round, h * 0.45, d * 0.45, w * 0.45)).translate(x, y + h / 2, z)

export async function stand(container: HTMLElement, { grave, around, neighbors, calm, onVisit, onTurn }: Options) {
  await Promise.race([Promise.all([400, 700].map((w) => document.fonts.load(`${w} 80px 'Hahmlet Variable'`, grave.name + '0123456789 –기원전'))), new Promise((r) => setTimeout(r, 2500))])
  
  const rnd = randomFor(grave.id)
  const small = Math.min(innerWidth, innerHeight) < 600
  const inBuilding = around.buildings.some((b) => inside([0, 0], b.rings))
  const kind: Kind = graveKind(grave, inBuilding)
  const outdoors = kind !== 'indoor'

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.75 : 2))
  renderer.shadowMap.enabled = true
  // 그림자를 만드는 것은 모두 움직이지 않으니 한 번만 계산한다.
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = outdoors ? 0.92 : 0.95
  container.append(renderer.domElement)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 1500)
  camera.rotation.order = 'YXZ'

  // 길에서 다가온 사람이 비석 앞면을 보도록, 가장 가까운 길 쪽을 향하게 세운다.
  const near = nearestOnLines([0, 0], around.paths)
  const facing = outdoors && near && near.distance > 0.5 && near.distance < 60 ? Math.atan2(near.point[0], near.point[1]) : 0
  const front: Pt = [Math.sin(facing), Math.cos(facing)]
  const range = kind === 'mound' ? { start: 9.5, min: 5.6, max: 15 } : kind === 'indoor' ? { start: 5.2, min: 2.2, max: 8 } : { start: 3.7, min: 1.7, max: 11 }

  const look = surfaces(() => { renderer.shadowMap.needsUpdate = true; still = 0 })
  const plain = (color: number, roughness = 0.8, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more })
  const stoneMat = outdoors ? look.stone({ color: kind === 'mound' ? 0xb9b4a6 : 0xcbc3b0, moss: kind === 'mound' ? 0.62 : 0.55 }) : look.stone({ color: 0xd8d0c0, moss: 0, rough: 0.42, grain: 0.45 })
  const site = new THREE.Group()
  site.rotation.y = facing
  scene.add(site)
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = site) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true
    parent.add(m)
    return m
  }
  const plate = (w: number, h: number, x: number, y: number, z: number, vertical = false) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), plain(0xffffff, 0.95, { map: inscription(grave, w, h, vertical), transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }))
    m.position.set(x, y, z); m.receiveShadow = true
    site.add(m)
  }

  // 촛불
  const glow = canvas(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,236,190,1)'); g.addColorStop(0.18, 'rgba(255,184,92,.75)'); g.addColorStop(1, 'rgba(255,140,50,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128) })
  const flames: { light?: THREE.PointLight; sprite: THREE.Sprite; seed: number; power: number }[] = []
  const wax = plain(0xeadcbc, 0.55, { emissive: 0xc06a22, emissiveIntensity: outdoors ? 0.12 : 0.4 })
  const candle = (x: number, y: number, z: number, h: number, power: number) => {
    add(new THREE.CylinderGeometry(0.032, 0.036, h, 14), wax, x, y + h / 2, z).castShadow = false
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false }))
    sprite.position.set(x, y + h + 0.05, z)
    site.add(sprite)
    let light: THREE.PointLight | undefined
    if (power) { light = new THREE.PointLight(0xffa04a, power * (outdoors ? 0.05 : 0.16), 14, 1.7); light.position.set(x, y + h + 0.16, z + 0.05); site.add(light) }
    flames.push({ light, sprite, seed: rnd() * 100, power })
  }

  /** 바람. 높은 곳일수록 많이 흔들린다. */
  const time = { value: 0 }
  function sway(mat: THREE.Material, amount: number) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.time = time
      sh.vertexShader = 'uniform float time;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 at = instanceMatrix[3].xyz; float w = sin(time * 1.7 + at.x * .55 + at.z * .4) + .4 * sin(time * 3.9 + at.x * 1.7); transformed.xz += vec2(w, w * .5) * position.y * ${amount.toFixed(3)}; }`)
    }
    mat.customProgramCacheKey = () => 'sway' + amount
    return mat
  }
  const solid: Polygon2[] = []
  let env: THREE.WebGLRenderTarget | undefined
  const lush: THREE.InstancedMesh[] = []
  if (outdoors) buildOutdoors(); else buildIndoors()

  if (kind === 'stone') {
    add(block(1.5, 0.12, 0.74, 0, 0, 0, 0.03), stoneMat); add(block(1.3, 0.12, 0.52, 0, 0.1, 0, 0.035), stoneMat)
    add(slab(1.02, 1.5, 0.17, true), stoneMat, 0, 0.2, 0)
    add(rim(1.02, 1.5, true, 0.035, 0.028), stoneMat, 0, 0.2, 0.107)
    plate(0.88, 1.1, 0, 0.93, 0.11)
    // 무덤을 덮은 돌판과 그 둘레의 낮은 테
    add(block(1.24, 0.1, 1.98, 0, -0.02, 1.38, 0.03), stoneMat); add(block(1, 0.12, 1.76, 0, 0.06, 1.36, 0.035), stoneMat)
    candle(-0.57, 0.215, 0.18, 0.15, 2.4); candle(0.57, 0.215, 0.17, 0.1, 1.2)
    flowers(0.1, 0.185, 0.86)
  } else if (kind === 'mound') {
    const r = 3.1
    const dome = add(new THREE.SphereGeometry(r, 64, 28, 0, Math.PI * 2, 0, Math.PI / 2), look.lawn(), 0, 0, -r)
    dome.scale.y = 0.72
    // 봉분을 두른 병풍석과 모서리 기둥
    const ring: THREE.BufferGeometry[] = []
    for (let i = 0; i < 12; i++) {
      const a = ((i + 0.5) / 12) * Math.PI * 2, b = (i / 12) * Math.PI * 2, wide = 2 * (r + 0.05) * Math.tan(Math.PI / 12)
      ring.push(block(wide - 0.12, 0.5, 0.2, 0, 0, r + 0.04, 0.025).rotateY(a), block(wide, 0.1, 0.34, 0, 0.48, r, 0.03).rotateY(a), block(0.2, 0.62, 0.26, 0, 0, (r + 0.05) / Math.cos(Math.PI / 12), 0.03).rotateY(b))
    }
    add(mergeGeometries(ring), stoneMat, 0, 0, -r)
    // 상석과 받침돌
    add(mergeGeometries([block(1.8, 0.16, 1.06, 0, 0.26, 0, 0.03), ...[-0.68, 0.68].flatMap((x) => [-0.32, 0.32].map((z) => new RoundedBoxGeometry(0.26, 0.28, 0.24, 4, 0.1).translate(x, 0.14, z)))]), stoneMat, 0, 0, 1.1)
    // 비석: 받침, 몸돌, 지붕돌
    add(mergeGeometries([block(1.06, 0.14, 0.7, 0, 0, 0, 0.03), block(0.92, 0.18, 0.56, 0, 0.12, 0, 0.05)]), stoneMat, -2.05, 0, 1)
    add(slab(0.62, 1.75, 0.24, false), stoneMat, -2.05, 0.28, 1)
    const cap = new THREE.CylinderGeometry(0.2, 0.62, 0.26, 4, 1).rotateY(Math.PI / 4).toNonIndexed(); cap.computeVertexNormals()
    add(mergeGeometries([cap.scale(1, 1, 0.62).translate(0, 0.2, 0), block(0.9, 0.09, 0.56, 0, 0, 0, 0.03)]), stoneMat, -2.05, 2.03, 1)
    plate(0.6, 1.6, -2.05, 1.16, 1.146, true)
    // 망주석
    const post = new THREE.LatheGeometry([[0, 0], [0.26, 0], [0.26, 0.14], [0.2, 0.2], [0.15, 0.28], [0.135, 1.45], [0.2, 1.53], [0.2, 1.6], [0.12, 1.66], [0.16, 1.78], [0.13, 1.92], [0.05, 2.02], [0, 2.05]].map(([x, y]) => new THREE.Vector2(x, y)), 8)
    for (const k of [-1, 1]) add(post, stoneMat, k * 3.5, 0, 2)
    // 장명등
    const lamp = new THREE.CylinderGeometry(0.1, 0.46, 0.24, 8).toNonIndexed(); lamp.computeVertexNormals()
    add(mergeGeometries([block(0.6, 0.2, 0.6), block(0.36, 0.46, 0.36, 0, 0.18, 0, 0.04), block(0.52, 0.1, 0.52, 0, 0.62, 0, 0.03), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => block(0.1, 0.3, 0.1, a * 0.16, 0.7, b * 0.16, 0.012))), block(0.46, 0.06, 0.46, 0, 0.98), lamp.translate(0, 1.15, 0)]), stoneMat, 2.15, 0, 1.5)
    candle(-0.62, 0.42, 1.2, 0.17, 5); candle(0.62, 0.42, 1.2, 0.13, 3)
    flowers(0, 0.425, 1.2)
  } else {
    add(block(3.1, 0.14, 1.8, 0, 0, 0, 0.02), stoneMat); add(block(2.86, 0.12, 1.56, 0, 0.13, 0, 0.04), stoneMat)
    add(block(2.5, 1, 1.2, 0, 0.24, 0, 0.02), stoneMat)
    // 모서리 기둥과 앞면 테두리, 두 단으로 물린 뚜껑
    add(mergeGeometries([[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([a, b]) => block(0.17, 1, 0.17, a * 1.21, 0.24, b * 0.56, 0.03))), stoneMat)
    add(mergeGeometries([block(2.2, 0.05, 0.05, 0, 0.27, 0.6, 0.02), block(2.2, 0.05, 0.05, 0, 1.13, 0.6, 0.02)]), stoneMat)
    add(mergeGeometries([block(2.72, 0.07, 1.4, 0, 1.22, 0, 0.03), block(2.86, 0.1, 1.54, 0, 1.28, 0, 0.045), block(2.5, 0.1, 1.2, 0, 1.36, 0, 0.045)]), stoneMat)
    plate(2.1, 0.78, 0, 0.725, 0.606)
    for (const s of [-1, 1]) { candle(s * 1.42, 0.14, 0.82, 0.3, 4.5); candle(s * 1.3, 0.25, 0.71, 0.18, 0); candle(s * 0.95, 1.46, 0.35, 0.16, 0) }
    flowers(0.6, 0.25, 0.7)
  }

  /** 흰 국화 다발 */
  function flowers(x: number, y: number, z: number) {
    const stem = plain(0x4d6b35, 0.7), petal = plain(0xf4efe2, 0.6, { side: THREE.DoubleSide, vertexColors: true }), leaf = plain(0x3f5c2c, 0.65, { side: THREE.DoubleSide })
    const petals: THREE.BufferGeometry[] = [], greens: THREE.BufferGeometry[] = [], blades: THREE.BufferGeometry[] = [], M = new THREE.Matrix4()
    for (let i = 0; i < 9; i++) {
      const fan = (i % 5) - 2, at = M.clone().makeRotationY(fan * 0.2 + 0.3 + (rnd() - 0.5) * 0.08).setPosition(x + (rnd() - 0.5) * 0.03, y + 0.025 + Math.floor(i / 5) * 0.035 + rnd() * 0.01, z + fan * 0.024)
      const len = 0.36 + rnd() * 0.12
      greens.push(new THREE.CylinderGeometry(0.004, 0.005, len, 5).rotateZ(Math.PI / 2).translate(len / 2 - 0.2, 0, 0).applyMatrix4(at))
      const head = new THREE.Matrix4().makeRotationZ(0.75 + rnd() * 0.5).multiply(M.clone().makeRotationX(0)).setPosition(len - 0.2, 0.02, 0)
      for (let row = 0; row < 5; row++) for (let k = 0; k < 15 - row * 2; k++) {
        const open = 1.42 - row * 0.29, long = 0.066 - row * 0.007, p = new THREE.PlaneGeometry(0.018, long, 1, 3).translate(0, long / 2, 0), v = p.attributes.position
        const shade = new Float32Array(v.count * 3)
        for (let q = 0; q < v.count; q++) { const t = v.getY(q) / long; v.setX(q, v.getX(q) * (0.5 + Math.sin(t * 2.6) * 0.7)); v.setZ(q, t * t * 0.016); shade.set([0.5 + t * 0.5, 0.52 + t * 0.48, 0.26 + t * 0.72], q * 3) }
        p.setAttribute('color', new THREE.BufferAttribute(shade, 3))
        petals.push(p.rotateX(open).rotateY((k / (15 - row * 2)) * 6.283 + row).rotateZ(-Math.PI / 2).applyMatrix4(head).applyMatrix4(at))
      }
      for (let k = 0; k < 2; k++) { const l = new THREE.PlaneGeometry(0.03, 0.09, 2, 3).translate(0, 0.045, 0), v = l.attributes.position; for (let q = 0; q < v.count; q++) { const t = v.getY(q) / 0.09; v.setX(q, v.getX(q) * Math.sin(t * 2.8 + 0.2)); v.setZ(q, Math.abs(v.getX(q)) * 0.5 + t * t * 0.02) } blades.push(l.rotateX(0.9).rotateY(k * 2.6 + rnd()).translate(0.02 + k * 0.08, 0.002, 0).applyMatrix4(at)) }
    }
    for (const [list, mat] of [[petals, petal], [greens, stem], [blades, leaf]] as const) { const g = mergeGeometries(list as THREE.BufferGeometry[]); g.computeVertexNormals(); add(g, mat) }
    add(new THREE.TorusGeometry(0.03, 0.006, 6, 20).rotateY(Math.PI / 2 + 0.3), plain(0xe9e2d2, 0.5), x - 0.06, y + 0.03, z + 0.02)
  }

  function buildOutdoors() {
    scene.fog = new THREE.FogExp2(0xc8cac2, 0.0042)
    // 앞쪽 옆에서 낮게 드는 늦은 오후 햇빛
    const sun = new THREE.DirectionalLight(0xffdcae, 4.1)
    sun.position.set(front[0] * 17 - front[1] * 24, 19, front[1] * 17 + front[0] * 24)
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 20), skyMaterial(sun.position, time))
    sky.renderOrder = 1; sky.frustumCulled = false
    scene.add(sky)
    // 하늘과 풀밭의 빛이 돌에 은은하게 비치도록 둘레를 한 번 찍어 둔다.
    const dome = new THREE.Scene(), below = new THREE.Mesh(new THREE.CircleGeometry(900, 32).rotateX(-Math.PI / 2).translate(0, -4, 0), new THREE.MeshBasicMaterial({ color: 0x4d5a2c }))
    dome.add(new THREE.Mesh(sky.geometry, skyMaterial(sun.position, time, false)), below)
    reflect(dome, 0.62)
    scene.add(new THREE.HemisphereLight(0xc4d6ee, 0x7d8656, 1.05))
    sun.castShadow = true
    sun.shadow.mapSize.setScalar(small ? 2048 : 4096)
    Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 110 })
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025; sun.shadow.radius = 2.2
    scene.add(sun)

    const flat = (rings: Polygon2[], y: number, mat: THREE.Material) => rings.forEach((poly) => {
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shapeOf(poly)), mat)
      mesh.rotation.x = -Math.PI / 2; mesh.position.y = y; mesh.receiveShadow = true
      scene.add(mesh)
    })
    const field = new THREE.Mesh(new THREE.CircleGeometry(700, 64), look.lawn())
    field.rotation.x = -Math.PI / 2; field.receiveShadow = true
    scene.add(field)
    flat(around.water, 0.03, plain(0x2f4c50, 0.08))

    const clear = kind === 'mound' ? 7.5 : 2.6
    const lane = (x: number, z: number) => { const f = x * front[0] + z * front[1], s = Math.abs(x * front[1] - z * front[0]); return Math.hypot(x, z) < (kind === 'mound' ? 9 : 4.8) || f > -clear * 0.9 && f < range.max && s < clear }
    const pave = look.path()
    around.paths.forEach((p, i) => { const r = ribbon(p.line, p.width + 0.3); if (r) { const m = new THREE.Mesh(r, pave); m.position.y = 0.015 + (i % 7) * 0.0015; m.receiveShadow = true; m.renderOrder = 1; scene.add(m) } })

    // 둘레 건물은 지도와 같은 방법으로 짓는다.
    const eye: Pt = [front[0] * range.start, front[1] * range.start], mesher = new Mesher(), asia = /대한민국|조선민주주의/.test(grave.country)
    for (const b of around.buildings) {
      if (inside([0, 0], b.rings) || inside(eye, b.rings) || b.rings[0].some(([x, z]) => lane(x, z))) continue
      if (b.rings[0].some(([x, z]) => Math.hypot(x, z) < 40)) solid.push(b.rings)
      raise(mesher, b, Math.abs(Math.sin(b.rings[0][0][0] * 12.9 + b.rings[0][0][1] * 78.2) * 43758.5) % 1, asia)
    }
    if (mesher.index.length) {
      const m = new THREE.Mesh(mesher.build(), facades(plain(0xffffff, 0.9, { vertexColors: true, side: THREE.DoubleSide })))
      m.castShadow = m.receiveShadow = true
      scene.add(m)
    }

    const blocked = (x: number, z: number, gap: number) => {
      const n = nearestOnLines([x, z], nearPaths)
      return (n !== null && n.distance < gap) || lane(x, z) || around.buildings.some((b) => inside([x, z], b.rings)) || around.water.some((w) => inside([x, z], w))
    }
    const nearPaths = around.paths.filter((p) => p.line.some(([x, z]) => Math.hypot(x, z) < 200))
    const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
    const scatter = (geo: THREE.BufferGeometry, mat: THREE.Material, list: { x: number; z: number; turn: number; sx: number; sy: number; sink?: number; tint?: number; hue?: number[] }[], shadow = true, shaded = true) => {
      if (!list.length) return
      const mesh = new THREE.InstancedMesh(geo, mat, list.length), color = new THREE.Color()
      list.forEach((o, i) => {
        mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(o.x, -(o.sink ?? 0), o.z), q.setFromAxisAngle(up, o.turn), new THREE.Vector3(o.sx, o.sy, o.sx)))
        mesh.setColorAt(i, o.hue ? color.setRGB(o.hue[0], o.hue[1], o.hue[2]).multiplyScalar(o.tint ?? 1) : color.setScalar(o.tint ?? 1))
      })
      mesh.castShadow = shadow; mesh.receiveShadow = shaded
      scene.add(mesh)
      return mesh
    }

    // 묘지라면 이웃한 무덤들을 줄지어 세운다. 배치는 상상이다.
    const inCemetery = kind === 'stone' && (/묘지|묘역|파크/.test(grave.place) || around.cemetery.some((c) => inside([0, 0], c)))
    if (inCemetery) {
      const kinds: Parameters<typeof scatter>[2][] = [[], [], [], []]
      for (let r = -13; r <= 13; r++) for (let c = -19; c <= 19; c++) {
        if (rnd() < 0.3) continue
        const s = c * 2.05 + (rnd() - 0.5) * 0.5, f = r * 3.5 + (rnd() - 0.5) * 0.4
        const x = front[0] * f + front[1] * s, z = front[1] * f - front[0] * s
        if (Math.hypot(x, z) > 46 || blocked(x, z, 1.9) || (around.cemetery.length && !around.cemetery.some((p) => inside([x, z], p)))) continue
        const dark = rnd() < 0.14, warm = rnd()
        kinds[Math.floor(rnd() * 3.6)].push({ x, z, turn: facing + (rnd() - 0.5) * 0.08, sx: 0.86 + rnd() * 0.24, sy: 0.75 + rnd() * 0.45, sink: 0.03, tint: dark ? 0.3 : 0.62 + rnd() * 0.42, hue: dark ? [0.95, 1, 1.05] : [1, 0.99 - warm * 0.05, 0.98 - warm * 0.16] })
      }
      // 비석마다 무덤을 덮는 돌판을 함께 놓는다.
      const old = look.stone({ color: 0xc4bcab, moss: 0.85 }), bed = (l = 1.7) => [block(0.98, 0.14, l, 0, 0, l / 2 + 0.16, 0.03), block(0.8, 0.07, l - 0.22, 0, 0.13, l / 2 + 0.16, 0.03)]
      const cross = (h: number) => [block(0.62, 0.2, 0.36, 0, 0, 0, 0.03), block(0.44, 0.16, 0.26, 0, 0.18, 0, 0.03), block(0.15, h, 0.13, 0, 0.3, 0, 0.02), block(0.64, 0.15, 0.125, 0, 0.3 + h * 0.64, 0, 0.02)]
      const shapes = [[slab(0.76, 1.15, 0.13, true), rim(0.76, 1.15, true, 0.03, 0.022).translate(0, 0, 0.088), block(0.94, 0.16, 0.36), ...bed()], [slab(0.72, 0.92, 0.17, false), block(0.9, 0.16, 0.36), ...bed()], [...cross(1.15), ...bed()], [block(1.06, 0.2, 1.96, 0, 0, 0.9, 0.03), block(0.86, 0.44, 1.7, 0, 0.18, 0.9, 0.03), block(1.02, 0.13, 1.9, 0, 0.6, 0.9, 0.05)]]
      shapes.forEach((g, i) => scatter(mergeGeometries(g.map((q) => { q.deleteAttribute('uv'); return q })), old, kinds[i]))
    }

    // 나무: 공원·숲·묘지 안에, 없으면 드문드문
    const groves = [...around.green, ...around.cemetery]
    const oaks: Parameters<typeof scatter>[2] = [], pines: Parameters<typeof scatter>[2] = []
    for (let i = 0; i < 900 && oaks.length + pines.length < (small ? 90 : 170); i++) {
      const a = rnd() * 6.283, d = range.max + 4 + rnd() ** 1.4 * 190, x = Math.cos(a) * d, z = Math.sin(a) * d
      if (groves.length ? !groves.some((g) => inside([x, z], g)) : rnd() > 0.12) continue
      if (blocked(x, z, 2.6)) continue
      ;(rnd() < 0.62 ? oaks : pines).push({ x, z, turn: rnd() * 6, sx: 0.8 + rnd() * 0.6, sy: 0.8 + rnd() * 0.7, tint: 1.15 + rnd() * 0.4, hue: [0.84 + rnd() * 0.36, 1, 0.72 + rnd() * 0.2] })
    }
    // 멀리 보이는 숲은 성긴 나무로 채운다.
    const woods: Parameters<typeof scatter>[2] = []
    for (let i = 0; i < 2600 && woods.length < (small ? 220 : 620); i++) {
      const a = rnd() * 6.283, d = 85 + rnd() ** 0.8 * 420, x = Math.cos(a) * d, z = Math.sin(a) * d
      if (d < 260 && groves.length ? !groves.some((g) => inside([x, z], g)) : rnd() > 0.35) continue
      if (around.buildings.some((b) => Math.hypot(b.rings[0][0][0] - x, b.rings[0][0][1] - z) < 60 && inside([x, z], b.rings)) || around.water.some((w) => inside([x, z], w)) || around.paths.some((p) => p.width > 3 && Math.hypot(p.line[0][0] - x, p.line[0][1] - z) < 150 && (nearestOnLines([x, z], [p])?.distance ?? 99) < p.width)) continue
      woods.push({ x, z, turn: rnd() * 6, sx: 0.9 + rnd() * 0.6, sy: 0.9 + rnd() * 0.7, tint: 1 + rnd() * 0.4, hue: [0.84 + rnd() * 0.36, 1, 0.72 + rnd() * 0.2] })
    }
    const leaves = foliageMaterial(() => { renderer.shadowMap.needsUpdate = true; still = 0 }), ash = oaks.splice(0, Math.ceil(oaks.length * 0.45))
    leaves.alphaToCoverage = true
    for (const [kind, list] of [['oak', oaks], ['ash', ash], [asia ? 'pine' : 'cypress', pines]] as const) for (const seed of [1, 2]) scatter(treeShape(kind, small ? 170 : 420, seed), leaves, list.filter((_, i) => i % 2 === seed - 1))
    for (const [i, kind] of (['oak', 'ash', asia ? 'pine' : 'oak'] as const).entries()) scatter(treeShape(kind, 34, 3), leaves, woods.filter((_, k) => k % 3 === i), false, false)

    // 발밑의 풀
    const blade = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-0.0036, 0, 0, 0.0036, 0, 0, -0.0028, 0.045, 0.004, 0.0032, 0.045, 0.004, 0.002, 0.1, 0.024], 3))
    blade.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, -0.2, 0.95, 0.2, 0.2, 0.95, 0.2, 0, 0.9, 0.4], 3)); blade.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4])
    blade.setAttribute('color', new THREE.Float32BufferAttribute([0.62, 0.66, 0.42, 0.62, 0.66, 0.42, 0.98, 1, 0.78, 0.98, 1, 0.78, 1.45, 1.38, 1.05], 3))
    const close = around.paths.filter((p) => { const n = nearestOnLines([0, 0], [p]); return n && n.distance < 22 })
    const grass: Parameters<typeof scatter>[2] = []
    for (let i = 0; i < (small ? 26000 : 110000); i++) {
      const a = rnd() * 6.283, d = rnd() ** 0.72 * 17, x = Math.cos(a) * d + front[0] * 2, z = Math.sin(a) * d + front[1] * 2
      const f = x * front[0] + z * front[1], s = x * front[1] - z * front[0]
      if (kind === 'stone' ? Math.abs(s) < (f < 0.4 ? 0.76 : 0.63) && f > -0.38 && f < 2.38 : (Math.abs(s) < 3.3 && f < 0.1 && f > -6.4) || (s > -2.6 && s < 0.9 && f > 0.5 && f < 1.7)) continue
      const on = close.length > 0 && close.some((p) => { const n = nearestOnLines([x, z], [p]); return n && n.distance < p.width / 2 })
      if (on) continue
      // 풀은 군데군데 무리 지어 길고, 더러는 말라 있다.
      const tuft = Math.sin(x * 1.9 + Math.sin(z * 1.3) * 2) * Math.sin(z * 1.7 + 1) * 0.5 + 0.5, dry = rnd() < 0.1 + tuft * 0.08, wide = 1 + d * 0.05
      grass.push({ x, z, turn: rnd() * 6.283, sx: (0.8 + rnd() * 0.7) * wide, sy: (0.3 + rnd() * 0.42 + tuft * 0.32) * (dry ? 1.2 : 1) * Math.min(1, 1.35 - d / 26), tint: 0.72 + rnd() * 0.5, hue: dry ? [1.75, 1.3, 0.75] : [0.86 + rnd() * 0.3, 1, 0.8] })
    }
    const green = sway(plain(0x8c9c4c, 0.85, { side: THREE.DoubleSide, vertexColors: true }), 0.32)
    const lawn = scatter(blade, green, grass, false)
    if (lawn) lush.push(lawn)
    if (kind === 'mound') {
      // 봉분에도 떼를 입힌다.
      const count = small ? 9000 : 42000, mesh = new THREE.InstancedMesh(blade, green, count), n = new THREE.Vector3(), tilt = new THREE.Quaternion(), c = new THREE.Color()
      for (let i = 0; i < count; i++) {
        const a = rnd() * 6.283, h = 0.2 + rnd() * 0.8, w = Math.sqrt(1 - h * h), p = new THREE.Vector3(Math.cos(a) * w * 3.1 - front[0] * 3.1, h * 3.1 * 0.72 - 0.01, Math.sin(a) * w * 3.1 - front[1] * 3.1)
        tilt.setFromUnitVectors(up, n.set(Math.cos(a) * w, h / 0.72 + 0.6, Math.sin(a) * w).normalize()).multiply(q.setFromAxisAngle(up, rnd() * 6.283))
        const k = 1 + rnd() * 0.6; mesh.setMatrixAt(i, matrix.compose(p, tilt, new THREE.Vector3(k * 1.2, 0.35 + rnd() * 0.5, k))); mesh.setColorAt(i, rnd() < 0.12 ? c.setRGB(1.6, 1.25, 0.7) : c.setRGB(0.9, 1, 0.8).multiplyScalar(0.8 + rnd() * 0.45))
      }
      mesh.receiveShadow = true; scene.add(mesh); lush.push(mesh)
    }

    // 떨어진 잎
    const fallen = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0.004, -0.04, 0.022, 0.012, 0, -0.022, 0.014, 0, 0, 0.006, 0.045, 0, 0.004, 0], 3))
    fallen.setIndex([0, 4, 1, 0, 2, 4, 4, 3, 1, 4, 2, 3]); fallen.computeVertexNormals()
    const litter: Parameters<typeof scatter>[2] = []
    for (let i = 0; i < (small ? 160 : 420); i++) {
      const a = rnd() * 6.283, d = 1 + rnd() * 13, x = Math.cos(a) * d, z = Math.sin(a) * d, f = x * front[0] + z * front[1], s = Math.abs(x * front[1] - z * front[0])
      if (kind === 'mound' && f < 2 && s < 3.6) continue
      const onSlab = kind === 'stone' && s < 0.48 && f > 0.5 && f < 2.2, r = 0.7 + rnd() * 0.6
      if (kind === 'stone' && !onSlab && s < 0.8 && f > -0.5 && f < 2.45) continue
      litter.push({ x, z, turn: rnd() * 6, sx: r, sy: 1, sink: onSlab ? -0.182 : -0.03 - rnd() * 0.03, tint: 0.5 + rnd() * 0.7, hue: rnd() < 0.5 ? [0.62, 0.34, 0.12] : [0.58, 0.46, 0.14] })
    }
    scatter(fallen, plain(0xffffff, 0.75, { side: THREE.DoubleSide }), litter)
  }

  /** 둘레 풍경을 한 번 찍어 모든 재질에 비치게 한다. */
  function reflect(from: THREE.Scene, power: number, at?: THREE.Vector3) {
    const maker = new THREE.PMREMGenerator(renderer)
    env?.dispose()
    env = maker.fromScene(from, 0.02, 0.1, 2000, { size: 256, position: at ?? new THREE.Vector3() })
    maker.dispose()
    scene.environment = env.texture; scene.environmentIntensity = power
  }

  function buildIndoors() {
    scene.background = new THREE.Color(0x2a231a)
    scene.fog = new THREE.FogExp2(0x8a7455, 0.014)
    scene.add(new THREE.HemisphereLight(0xdfe2ee, 0xa88a62, 1.5))
    const ray = new THREE.SpotLight(0xffd9a0, 330, 34, 0.42, 0.7, 1.7)
    ray.position.set(5.2, 8.6, 1.5); ray.target.position.set(-0.4, 0.4, 0.2)
    ray.castShadow = true; ray.shadow.mapSize.set(2048, 2048); ray.shadow.bias = -0.0006; ray.shadow.radius = 3
    site.add(ray, ray.target)
    // 비스듬히 내리는 빛줄기
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 2.5, 10.4, 40, 1, true).translate(0, -5.2, 0), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 u; varying vec3 n, v; void main(){ u = uv; n = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying vec2 u; varying vec3 n, v; void main(){ float f = abs(dot(normalize(n), normalize(v))); gl_FragColor = vec4(vec3(1., .8, .5) * f * f * smoothstep(0., .5, u.y) * .085, 1.); }',
    }))
    shaft.position.copy(ray.position); shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), ray.target.position.clone().sub(ray.position).normalize())
    site.add(shaft)
    // 두 가지 대리석을 엇갈려 깐 광낸 바닥
    const tile = canvas(1024, 1024, (c) => {
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const dark = (x + y) % 2, tone = dark ? 74 + rnd() * 14 : 196 + rnd() * 16
        c.save(); c.beginPath(); c.rect(x * 256, y * 256, 256, 256); c.clip(); c.fillStyle = `rgb(${tone},${tone * 0.95},${tone * 0.87})`; c.fillRect(x * 256, y * 256, 256, 256)
        for (let k = 0; k < 16; k++) {
          let px = x * 256 + rnd() * 256, py = y * 256 + rnd() * 256, a = rnd() * 6.283
          c.strokeStyle = dark ? `rgba(214,200,176,${0.05 + rnd() * 0.16})` : `rgba(120,104,84,${0.05 + rnd() * 0.16})`; c.lineWidth = 0.6 + rnd() * 3; c.beginPath(); c.moveTo(px, py)
          for (let q = 0; q < 14; q++) { a += (rnd() - 0.5) * 1.1; px += Math.cos(a) * 18; py += Math.sin(a) * 18; c.lineTo(px, py) }
          c.stroke()
        }
        c.restore(); c.strokeStyle = 'rgba(46,38,28,.75)'; c.lineWidth = 2; c.strokeRect(x * 256, y * 256, 256, 256)
      }
    })
    tile.wrapS = tile.wrapT = THREE.RepeatWrapping; tile.repeat.set(7, 8)
    const floor = add(new THREE.PlaneGeometry(24, 28), plain(0xd8cfc0, 0.2, { map: tile }), 0, 0, 4)
    floor.rotation.x = -Math.PI / 2
    const wallMat = look.stone({ color: 0xc4b596, moss: 0, courses: true }), smooth = look.stone({ color: 0xd2c5a8, moss: 0, grain: 0.7 })
    wallMat.side = THREE.DoubleSide
    // 아치 창이 뚫린 뒷벽
    const s = new THREE.Shape([new THREE.Vector2(-12, 0), new THREE.Vector2(12, 0), new THREE.Vector2(12, 12), new THREE.Vector2(-12, 12)])
    for (const [x, w, y0, y1] of [[-4.1, 1.5, 3.1, 6.4], [0, 2.3, 2.7, 7.2], [4.1, 1.5, 3.1, 6.4]]) {
      const h = new THREE.Path(); h.moveTo(x - w / 2, y0); h.lineTo(x + w / 2, y0); h.lineTo(x + w / 2, y1); h.absarc(x, y1, w / 2, 0, Math.PI, false); s.holes.push(h)
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, y1 - y0 + w / 2), new THREE.MeshBasicMaterial({ map: glass(w, y1 - y0 + w / 2), color: new THREE.Color(1.25, 1.2, 1.1), fog: false }))
      pane.position.set(x, (y0 + y1 + w / 2) / 2, -5.45); site.add(pane)
      // 유리로 든 빛이 벽 가장자리로 번진다.
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0x6f8fc0, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.2, fog: false }))
      halo.scale.set(w * 3.4, (y1 - y0) * 2.2, 1); halo.position.set(x, (y0 + y1 + w / 2) / 2, -4.6); site.add(halo)
    }
    const back = new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: false }); add(back, wallMat, 0, 0, -5.3)
    const side = new THREE.PlaneGeometry(28, 12)
    for (const k of [-1, 1]) { const m = add(side, wallMat, k * 8.4, 6, 4); m.rotation.y = -k * Math.PI / 2 }
    const end = add(new THREE.PlaneGeometry(24, 12), wallMat, 0, 6, 17.5); end.rotation.y = Math.PI
    for (const k of [-1, 1]) for (let z = -2.6; z < 16; z += 4.4) {
      // 받침, 배흘림 몸통, 겹겹이 벌어진 머리를 한 번에 돌려 깎는다.
      add(new THREE.LatheGeometry([[0.56, 0.3], [0.58, 0.36], [0.55, 0.43], [0.47, 0.46], [0.46, 0.52], [0.49, 0.57], [0.44, 0.63], [0.4, 0.68], [0.395, 2.4], [0.36, 5.5], [0.41, 5.54], [0.41, 5.6], [0.37, 5.63], [0.4, 5.8], [0.52, 6.05], [0.6, 6.12], [0.6, 6.18]].map(([x, y]) => new THREE.Vector2(x, y)), 40), smooth, k * 5.1, 0, z)
      add(block(1.24, 0.3, 1.24, 0, 0, 0, 0.03), smooth, k * 5.1, 0, z); add(block(1.3, 0.2, 1.3, 0, 6.18, 0, 0.03), smooth, k * 5.1, 0, z)
    }
    // 기둥을 잇는 둥근 천장
    const vault = add(new THREE.CylinderGeometry(5.1, 5.1, 28, 48, 1, true, Math.PI / 2, Math.PI), wallMat, 0, 6.3, 4)
    vault.rotation.x = Math.PI / 2; vault.castShadow = false; vault.scale.set(1, 1, 0.85)
    // 새긴 글씨가 읽히도록 앞에서 은은하게 비춘다.
    const fill = new THREE.SpotLight(0xffe2b8, 26, 14, 0.36, 0.9, 1.6)
    fill.position.set(0.8, 3.4, 5.5); fill.target.position.set(0, 0.7, 0.6); site.add(fill, fill.target)
    site.updateMatrixWorld(true)
    reflect(scene, 0.8, new THREE.Vector3(0, 2.2, 3))
  }

  /** 납선으로 나눈 창유리 */
  function glass(w: number, h: number) {
    return canvas(Math.round(w * 90), Math.round(h * 90), (c) => {
      const W = c.canvas.width, H = c.canvas.height, tones = ['#2f6fb0', '#1d4f93', '#5fa0cf', '#d9a63a', '#b5452f', '#4d8f5f', '#e9d9a6', '#7a3f86']
      const cell = 24, soft = (x: number, y: number, tone: string) => { const g = c.createRadialGradient(x, y, 1, x, y, cell); g.addColorStop(0, 'rgba(255,250,230,.55)'); g.addColorStop(1, 'rgba(255,250,230,0)'); c.fillStyle = tone; c.fill(); c.fillStyle = g; c.fill(); c.strokeStyle = '#15100b'; c.lineWidth = 2.6; c.stroke() }
      c.fillStyle = '#e6d5a0'; c.fillRect(0, 0, W, H)
      // 마름모꼴 색유리와 가운데 둥근 무늬
      for (let y = -1; y < H / cell + 1; y++) for (let x = -1; x < W / cell + 1; x++) for (const o of [0, 0.5]) {
        const X = (x + o) * cell, Y = (y + o) * cell * 1.3
        c.beginPath(); c.moveTo(X, Y - cell * 0.65); c.lineTo(X + cell / 2, Y); c.lineTo(X, Y + cell * 0.65); c.lineTo(X - cell / 2, Y); c.closePath()
        soft(X, Y, X < 26 || X > W - 26 ? tones[4] : tones[Math.floor(rnd() ** 1.5 * tones.length)])
      }
      for (let y = W * 0.55; y < H; y += W * 0.95) {
        const R = W * 0.3
        for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283; c.beginPath(); c.moveTo(W / 2, y); c.arc(W / 2, y, R, a, a + 0.785); c.closePath(); soft(W / 2 + Math.cos(a + 0.39) * R * 0.6, y + Math.sin(a + 0.39) * R * 0.6, tones[k % 2 ? 0 : 3]) }
        c.beginPath(); c.arc(W / 2, y, R * 0.36, 0, 6.3); soft(W / 2, y, tones[4]); c.lineWidth = 6; c.beginPath(); c.arc(W / 2, y, R, 0, 6.3); c.stroke()
      }
      c.strokeStyle = '#3b3125'; c.lineWidth = 9; for (const x of w > 2 ? [W / 3, (W * 2) / 3] : [W / 2]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke() }
      c.lineWidth = 4; for (let y = 60; y < H; y += 74) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke() }
    })
  }

  // 근처에 실제로 묻힌 다른 인물. 방향과 거리는 실제 좌표를 따른다.
  const signs: THREE.Sprite[] = []
  const placed: { turn: number; row: number }[] = []
  if (outdoors) for (const n of neighbors) {
    const d = Math.hypot(...n.at)
    // 서 있는 자리에서 볼 때 이름표가 겹치면 한 줄 위로 올린다.
    const dx = n.at[0] - front[0] * range.start, dz = n.at[1] - front[1] * range.start, turn = Math.atan2(dx, dz)
    let row = 0
    while (placed.some((p) => p.row === row && Math.abs(Math.atan2(Math.sin(p.turn - turn), Math.cos(p.turn - turn))) < 0.28)) row++
    placed.push({ turn, row })
    const texture = canvas(640, 170, (c) => {
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = 'rgba(10,14,16,.95)'; c.shadowBlur = 14
      c.fillStyle = '#fff1d2'; let size = 56; do c.font = `600 ${size--}px ${FAMILY}`; while (c.measureText(n.grave.name).width > 600)
      for (let i = 0; i < 2; i++) c.fillText(n.grave.name, 320, 52)
      c.font = "500 38px 'Pretendard Variable', sans-serif"; c.fillStyle = '#f0c987'; for (let i = 0; i < 2; i++) c.fillText(`${Math.round(d)}m`, 320, 118)
    })
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true, sizeAttenuation: false, fog: false, toneMapped: false }))
    sp.scale.set(0.27, 0.0717, 1); sp.position.set(n.at[0], EYE + Math.hypot(dx, dz) * (0.085 + row * 0.078), n.at[1]); sp.userData.grave = n.grave; sp.renderOrder = 5
    scene.add(sp); signs.push(sp)
  }

  // 시선과 걸음
  const level = kind === 'indoor' ? 0.95 : kind === 'mound' ? 1.45 : 0.98
  // 무덤을 가운데 두고 돈다. turn 은 정면에서 돌아간 각도, rise 는 올려다보고 내려다보는 각도.
  const pivot: Pt = kind === 'mound' ? [-front[0] * 1.2, -front[1] * 1.2] : [0, 0]
  const eyeRise = Math.asin((EYE - level) / range.start)
  let dist = range.start, wantDist = dist, turn = 0, wantTurn = 0, rise = eyeRise, wantRise = rise
  const orbit = (right: number, up: number) => { wantTurn += right; wantRise = clamp(wantRise + up, -0.16, 1.2) }
  const reset = () => { wantTurn = 0; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); wantRise = eyeRise; wantDist = range.start }
  /** 벽이나 건물에 부딪히면 무덤 쪽으로 다가선다. */
  function place(d: number, a: number, up: number) {
    for (; ; d -= 0.15) {
      const flat = d * Math.cos(up), x = pivot[0] + Math.sin(facing + a) * flat, z = pivot[1] + Math.cos(facing + a) * flat
      const wall = outdoors ? solid.some((r) => inside([x, z], r)) : Math.abs(Math.sin(a) * flat) > 4.4 || Math.cos(a) * flat < -4.5
      if (!wall || d <= 1.5) return { x, z, y: Math.max(0.3, level + d * Math.sin(up)) }
    }
  }
  const start = performance.now(), arrive = calm ? 0 : 2600
  const el = renderer.domElement
  el.tabIndex = 0
  el.setAttribute('aria-label', `${grave.name}의 무덤 앞. 화살표 왼쪽과 오른쪽으로 무덤을 돌고, 위와 아래로 다가가거나 물러나며, Shift 와 함께 누르면 보는 높이가 바뀝니다.`)
  const pointers = new Map<number, { x: number; y: number }>()
  let moved = 0, pinch = 0
  const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
  const step = (d: number) => { wantDist = clamp(wantDist + d, range.min, range.max) }
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pointers.size === 1) moved = 0 })
  el.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId)
    if (!p) return
    const dx = e.clientX - p.x, dy = e.clientY - p.y
    Object.assign(p, { x: e.clientX, y: e.clientY }); moved += Math.abs(dx) + Math.abs(dy)
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()], gap = Math.hypot(a.x - b.x, a.y - b.y)
      if (pinch) step((pinch - gap) * 0.02)
      pinch = gap
    } else orbit(-dx * 0.0065, dy * 0.005)
  })
  const lift = (e: PointerEvent) => {
    pointers.delete(e.pointerId); pinch = 0
    if (e.type !== 'pointerup' || moved > 8 || pointers.size) return
    const r = el.getBoundingClientRect(), ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera)
    const hit = ray.intersectObjects(signs)[0]
    if (hit) onVisit(hit.object.userData.grave)
  }
  el.addEventListener('pointerup', lift); el.addEventListener('pointercancel', lift)
  el.addEventListener('wheel', (e) => { e.preventDefault(); step(clamp(e.deltaY, -90, 90) * 0.009) }, { passive: false })
  el.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') orbit(-0.2, 0); else if (e.key === 'ArrowRight') orbit(0.2, 0); else if (e.shiftKey && e.key === 'ArrowUp') orbit(0, 0.14); else if (e.shiftKey && e.key === 'ArrowDown') orbit(0, -0.14); else if (e.key === 'ArrowUp') step(-0.6); else if (e.key === 'ArrowDown') step(0.6); else return
    e.preventDefault()
  })

  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.fov = w < h ? 66 : 50
    camera.updateProjectionMatrix()
  }
  const observer = new ResizeObserver(() => { resize(); still = 0 })
  observer.observe(container); resize()

  // 느린 기기에서는 해상도를 낮춰 움직임을 지키고, 움직일 것이 없으면 다시 그리지 않는다.
  let last = start, still = 0, frames = 0, spent = 0
  renderer.setAnimationLoop((now) => {
    spent += now - last
    if (++frames === 8) {
      const ratio = renderer.getPixelRatio()
      // 풀을 먼저 솎고, 그래도 느리면 해상도를 낮춘다.
      if (spent / frames > 38 && lush.length) { for (const m of lush.splice(0)) m.count = Math.floor(m.count * 0.45); still = 0 }
      else if (spent / frames > 38 && ratio > 0.6) { renderer.setPixelRatio(Math.max(0.6, ratio * 0.7)); still = 0 }
      frames = spent = 0
    }
    const dt = Math.min((now - last) / 1000, 0.1), ease = calm ? 1 : 1 - Math.exp(-dt * 7)
    last = now
    const settled = Math.abs(wantDist - dist) + Math.abs(wantTurn - turn) + Math.abs(wantRise - rise) < 1e-4
    still = settled ? still + 1 : 0
    if (calm && still > 3) return
    dist += (wantDist - dist) * ease; turn += (wantTurn - turn) * ease; rise += (wantRise - rise) * ease
    // 위에서 내려와 눈높이에 선다.
    const t = arrive ? clamp((now - start) / arrive, 0, 1) : 1, e = 1 - (1 - t) ** 3
    const at = place(dist + (1 - e) * (outdoors ? 9 : 2.5), turn, rise)
    camera.position.set(at.x, at.y + (1 - e) * (outdoors ? 6 : 1.4), at.z)
    camera.lookAt(pivot[0], level, pivot[1])
    onTurn((turn * 180) / Math.PI)
    if (!calm) time.value = (now - start) / 1000
    for (const f of flames) {
      const k = calm ? 1 : 0.86 + 0.1 * Math.sin(now * 0.011 + f.seed) + 0.07 * Math.sin(now * 0.027 + f.seed * 2)
      if (f.light) f.light.intensity = f.power * (outdoors ? 0.05 : 0.16) * k
      f.sprite.scale.set((outdoors ? 0.15 : 0.24) * k, (outdoors ? 0.22 : 0.32) * k, 1)
    }
    for (const s of signs) (s.material as THREE.SpriteMaterial).opacity = t < 1 ? 0 : 1
    renderer.render(scene, camera)
  })
  el.focus({ preventScroll: true })

  return {
    kind, reset,
    /** 오른쪽과 위로 몇 도 돌아가 본다. */
    orbit: (right: number, up: number) => orbit((right * Math.PI) / 180, (up * Math.PI) / 180),
    dispose() {
      renderer.setAnimationLoop(null); observer.disconnect()
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        m.geometry?.dispose()
        for (const mat of [m.material].flat().filter(Boolean) as THREE.Material[]) { for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose(); mat.dispose() }
      })
      look.dispose(); env?.dispose()
      renderer.dispose(); renderer.forceContextLoss(); el.remove()
    },
  }
}

type Polygon2 = Pt[][]
/** 바닥에 눕힐 도형. 회전하면 y 가 -z 가 되므로 미리 뒤집는다. */
function shapeOf(rings: Polygon2) {
  const v = (r: Pt[]) => r.map(([x, z]) => new THREE.Vector2(x, -z))
  const s = new THREE.Shape(v(rings[0]))
  s.holes.push(...rings.slice(1).map((r) => new THREE.Path(v(r))))
  return s
}

function ribbon(line: Pt[], width: number) {
  if (line.length < 2) return null
  const pos: number[] = [], uv: number[] = [], edge: number[] = [], idx: number[] = []
  let along = 0
  line.forEach(([x, z], i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / len) * (width / 2), nz = ((b[0] - a[0]) / len) * (width / 2)
    if (i) along += Math.hypot(x - line[i - 1][0], z - line[i - 1][1])
    pos.push(x + nx, 0, z + nz, x - nx, 0, z - nz); uv.push(0, along, width, along); edge.push(-width / 2, width / 2, width / 2, width / 2)
    if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1) }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 2)); g.setIndex(idx); g.computeVertexNormals()
  if (g.attributes.normal.getY(0) < 0) { g.setIndex(idx.reverse()); g.computeVertexNormals() }
  return g
}
