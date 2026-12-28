import * as THREE from 'three'
import { formatYear } from './format'
import { graveKind, inside, nearestOnLines, type Kind, type Pt, type Surroundings } from './surroundings'
import { foliageMaterial, treeShape } from './foliage'
import { toonMaterial } from './toon'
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

function speckle(size: number, base: [number, number, number], spread: number, rnd: () => number, blotches = 0, grain = spread) {
  const t = canvas(size, size, (c) => {
    c.fillStyle = `rgb(${base})`; c.fillRect(0, 0, size, size)
    for (let i = 0; i < blotches; i++) {
      const r = size * (0.04 + rnd() * 0.14), x = rnd() * size, y = rnd() * size, d = (rnd() - 0.5) * spread * 1.4
      const g = c.createRadialGradient(x, y, 0, x, y, r)
      const col = base.map((b) => Math.round(b + d)).join(',')
      g.addColorStop(0, `rgba(${col},.55)`); g.addColorStop(1, `rgba(${col},0)`)
      c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2)
    }
    const img = c.getImageData(0, 0, size, size)
    for (let i = 0; i < img.data.length; i += 4) { const d = (rnd() - 0.5) * grain; for (let k = 0; k < 3; k++) img.data[i + k] += d }
    c.putImageData(img, 0, 0)
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** 돌에 새긴 이름. 글자 아래쪽 가장자리에 빛을 얹어 파인 것처럼 보이게 한다. */
function inscription(g: Grave, w: number, h: number, vertical = false) {
  const px = 640
  return canvas(px, Math.round((px * h) / w), (c) => {
    const W = c.canvas.width, H = c.canvas.height
    const carve = (text: string, x: number, y: number) => {
      c.fillStyle = 'rgba(255,250,235,.5)'; c.fillText(text, x + 1.5, y + 2.5)
      c.fillStyle = 'rgba(24,24,20,.92)'; c.fillText(text, x, y)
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

const slab = (w: number, h: number, d: number, arched: boolean) => {
  const s = new THREE.Shape()
  s.moveTo(-w / 2, 0)
  if (arched) { s.lineTo(-w / 2, h - w * 0.42); s.quadraticCurveTo(-w / 2, h, 0, h); s.quadraticCurveTo(w / 2, h, w / 2, h - w * 0.42) }
  else { s.lineTo(-w / 2, h); s.lineTo(w / 2, h) }
  s.lineTo(w / 2, 0)
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 2, curveSegments: 20 })
  g.translate(0, 0, -d / 2)
  return g
}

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
  container.append(renderer.domElement)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 1500)
  camera.rotation.order = 'YXZ'

  // 길에서 다가온 사람이 비석 앞면을 보도록, 가장 가까운 길 쪽을 향하게 세운다.
  const near = nearestOnLines([0, 0], around.paths)
  const facing = outdoors && near && near.distance > 0.5 && near.distance < 60 ? Math.atan2(near.point[0], near.point[1]) : 0
  const front: Pt = [Math.sin(facing), Math.cos(facing)]
  const range = kind === 'mound' ? { start: 9.5, min: 5.6, max: 15 } : kind === 'indoor' ? { start: 5.2, min: 2.2, max: 8 } : { start: 3.7, min: 1.7, max: 11 }

  const rock = speckle(512, [206, 203, 190], 26, rnd, 60, 7)
  const stoneMat = toonMaterial({ map: rock, color: 0xf4f1e6 })
  rock.repeat.set(0.9, 0.9)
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
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), toonMaterial({ map: inscription(grave, w, h, vertical), transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }))
    m.position.set(x, y, z); m.receiveShadow = true
    site.add(m)
  }

  // 촛불
  const glow = canvas(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,236,190,1)'); g.addColorStop(0.18, 'rgba(255,184,92,.75)'); g.addColorStop(1, 'rgba(255,140,50,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128) })
  const flames: { light?: THREE.PointLight; sprite: THREE.Sprite; seed: number; power: number }[] = []
  const wax = toonMaterial({ color: 0xf1e3c4, emissive: 0xc06a22, emissiveIntensity: outdoors ? 0.1 : 0.35 })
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
  if (outdoors) buildOutdoors(); else buildIndoors()

  if (kind === 'stone') {
    add(new THREE.BoxGeometry(1.42, 0.2, 0.62), stoneMat, 0, 0.1, 0)
    add(slab(1.02, 1.5, 0.17, true), stoneMat, 0, 0.2, 0)
    plate(0.98, 1.16, 0, 0.92, 0.106)
    const bed = add(new THREE.BoxGeometry(1.02, 0.14, 1.75), stoneMat, 0, 0.05, 1.22)
    bed.receiveShadow = true
    candle(-0.56, 0.2, 0.2, 0.15, 2.4); candle(0.58, 0.2, 0.18, 0.1, 1.2)
    flowers(0.12, 0.13, 0.62)
  } else if (kind === 'mound') {
    const r = 3.1
    const turf = toonMaterial({ color: 0xffffff, map: speckle(512, [126, 164, 84], 30, rnd, 60, 12) })
    turf.map!.repeat.set(9, 4)
    const dome = add(new THREE.SphereGeometry(r, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2), turf, 0, 0, -r)
    dome.scale.y = 0.72
    const ring = add(new THREE.CylinderGeometry(r + 0.06, r + 0.1, 0.42, 48, 1, true), stoneMat, 0, 0.2, -r)
    ring.receiveShadow = true
    add(new THREE.BoxGeometry(1.7, 0.36, 1), stoneMat, 0, 0.18, 1.1)
    add(new THREE.BoxGeometry(0.95, 0.28, 0.6), stoneMat, -2.05, 0.14, 1)
    add(slab(0.62, 1.75, 0.24, false), stoneMat, -2.05, 0.28, 1)
    add(new THREE.BoxGeometry(0.84, 0.16, 0.44), stoneMat, -2.05, 2.1, 1)
    plate(0.6, 1.6, -2.05, 1.16, 1.142, true)
    for (const s of [-1, 1]) { add(new THREE.CylinderGeometry(0.13, 0.17, 1.7, 8), stoneMat, s * 3.3, 0.85, 2); add(new THREE.SphereGeometry(0.17, 12, 10), stoneMat, s * 3.3, 1.78, 2) }
    candle(-0.55, 0.36, 1.2, 0.17, 5); candle(0.55, 0.36, 1.2, 0.13, 3)
    flowers(0, 0.37, 1.2)
  } else {
    add(new THREE.BoxGeometry(3, 0.24, 1.7), stoneMat, 0, 0.12, 0)
    add(new THREE.BoxGeometry(2.5, 0.98, 1.2), stoneMat, 0, 0.73, 0)
    add(new THREE.BoxGeometry(2.78, 0.16, 1.44), stoneMat, 0, 1.3, 0)
    plate(2.2, 0.86, 0, 0.73, 0.606)
    for (const s of [-1, 1]) { candle(s * 1.36, 0.24, 0.66, 0.3, 4.5); candle(s * 1.2, 0.24, 0.74, 0.18, 0); candle(s * 0.95, 1.38, 0.35, 0.16, 0) }
    flowers(0.7, 0.25, 0.76)
  }

  function flowers(x: number, y: number, z: number) {
    const stem = toonMaterial({ color: 0x5f8a45 }), petal = toonMaterial({ color: 0xf3efe2 }), heart = toonMaterial({ color: 0xd9a63f })
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group()
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.42, 5), stem); st.rotation.z = Math.PI / 2; g.add(st)
      for (let k = 0; k < 12; k++) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), petal); const a = (k / 12) * Math.PI * 2; p.scale.set(0.5, 0.45, 1.3); p.position.set(0.21 + 0.012, Math.sin(a) * 0.034, Math.cos(a) * 0.034); p.lookAt(p.position.x, Math.sin(a), Math.cos(a)); g.add(p) }
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), heart); c.position.x = 0.235; g.add(c)
      g.position.set(x + (rnd() - 0.5) * 0.05, y + 0.035 + i * 0.007, z + (i - 2) * 0.035); g.rotation.y = (i - 2) * 0.13 + 0.25
      g.traverse((o) => { o.castShadow = true })
      site.add(g)
    }
  }

  function buildOutdoors() {
    scene.fog = new THREE.FogExp2(0xc4dbe2, 0.0042)
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { time },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position,1.)).xyww; }',
      fragmentShader: `uniform float time; varying vec3 d;
        float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.07 + 5.3; a *= .5; } return s; }
        void main(){ vec3 n = normalize(d); float h = max(n.y, 0.);
          vec3 c = mix(vec3(.80,.90,.93), vec3(.42,.70,.88), smoothstep(0., .22, h));
          c = mix(c, vec3(.18,.46,.74), smoothstep(.18, .8, h));
          vec2 p = n.xz / (h + .16) * .95 + vec2(time * .006, 3.);
          float a = fbm(p), b = fbm(p + vec2(.10, .13));
          float body = smoothstep(.465, .525, a) * smoothstep(.01, .08, h);
          vec3 puff = mix(vec3(.70,.80,.89), vec3(1., .995, .97), smoothstep(-.03, .035, a - b));
          c = mix(c, puff, body * .96);
          gl_FragColor = vec4(c, 1.);
        }`,
    }))
    sky.renderOrder = 1; sky.frustumCulled = false
    scene.add(sky)
    scene.add(new THREE.HemisphereLight(0xcfe3ff, 0xa9bd84, 1.55))
    // 앞쪽 옆에서 드는 맑은 햇빛
    const sun = new THREE.DirectionalLight(0xfff0cf, 2.5)
    sun.position.set(front[0] * 18 - front[1] * 20, 25, front[1] * 18 + front[0] * 20)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 110 })
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03
    scene.add(sun)

    const flat = (rings: Polygon2[], y: number, mat: THREE.Material) => rings.forEach((poly) => {
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shapeOf(poly)), mat)
      mesh.rotation.x = -Math.PI / 2; mesh.position.y = y; mesh.receiveShadow = true
      scene.add(mesh)
    })
    const ground = speckle(1024, [128, 166, 86], 26, rnd, 320, 10)
    ground.repeat.set(160, 160)
    const field = new THREE.Mesh(new THREE.CircleGeometry(700, 64), toonMaterial({ map: ground }))
    field.rotation.x = -Math.PI / 2; field.receiveShadow = true
    scene.add(field)
    flat(around.water, 0.03, toonMaterial({ color: 0x4d9fae }))

    const clear = kind === 'mound' ? 7.5 : 2.6
    const lane = (x: number, z: number) => { const f = x * front[0] + z * front[1], s = Math.abs(x * front[1] - z * front[0]); return Math.hypot(x, z) < (kind === 'mound' ? 9 : 4.8) || f > -clear * 0.9 && f < range.max && s < clear }
    const gravel = speckle(512, [226, 211, 172], 24, rnd, 60, 14)
    gravel.repeat.set(0.4, 0.4)
    const pave = toonMaterial({ map: gravel })
    around.paths.forEach((p, i) => { const r = ribbon(p.line, p.width); if (r) { const m = new THREE.Mesh(r, pave); m.position.y = 0.015 + (i % 7) * 0.0015; m.receiveShadow = true; scene.add(m) } })

    const windows = canvas(256, 256, (c) => {
      c.fillStyle = '#fff'; c.fillRect(0, 0, 256, 256)
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const X = x * 64 + 20, Y = y * 64 + 14
        c.fillStyle = '#8f9a8c'; c.fillRect(X - 9, Y, 8, 36); c.fillRect(X + 25, Y, 8, 36)
        c.fillStyle = rnd() < 0.5 ? '#6d8b9c' : '#7f9fae'; c.fillRect(X, Y, 24, 36)
        c.fillStyle = '#cfe2e6'; c.fillRect(X + 3, Y + 3, 7, 13); c.fillStyle = '#fff'; c.fillRect(X + 11, Y, 2, 36); c.fillRect(X, Y + 17, 24, 2)
        c.fillStyle = '#d8d2c2'; c.fillRect(X - 2, Y + 36, 28, 4)
      }
    })
    windows.wrapS = windows.wrapT = THREE.RepeatWrapping; windows.repeat.set(1 / 13, 1 / 13)
    const walls = [0xe6d9bd, 0xdccaa8, 0xe3d3b8, 0xece3cf, 0xd8bb98].map((color) => [toonMaterial({ color, map: windows }), toonMaterial({ color })])
    const roofs = [0xa9604a, 0xb87454, 0x8f5644, 0x6f7f86, 0xbd8a5f].map((color) => toonMaterial({ color }))
    const eye: Pt = [front[0] * range.start, front[1] * range.start]
    for (const b of around.buildings) {
      if (inside([0, 0], b.rings) || inside(eye, b.rings) || b.rings[0].some(([x, z]) => lane(x, z))) continue
      const geo = new THREE.ExtrudeGeometry(shapeOf(b.rings), { depth: b.height, bevelEnabled: false })
      if (b.rings[0].some(([x, z]) => Math.hypot(x, z) < 40)) solid.push(b.rings)
      const m = new THREE.Mesh(geo, [roofs[Math.floor(rnd() * 5)], walls[Math.floor(rnd() * 5)][b.height > 6.5 ? 0 : 1]])
      m.rotation.x = -Math.PI / 2
      scene.add(m)
    }

    const blocked = (x: number, z: number, gap: number) => {
      const n = nearestOnLines([x, z], nearPaths)
      return (n !== null && n.distance < gap) || lane(x, z) || around.buildings.some((b) => inside([x, z], b.rings)) || around.water.some((w) => inside([x, z], w))
    }
    const nearPaths = around.paths.filter((p) => p.line.some(([x, z]) => Math.hypot(x, z) < 200))
    const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
    const scatter = (geo: THREE.BufferGeometry, mat: THREE.Material, list: { x: number; z: number; turn: number; sx: number; sy: number; sink?: number; tint?: number }[], shadow = true, shaded = true) => {
      if (!list.length) return
      const mesh = new THREE.InstancedMesh(geo, mat, list.length), color = new THREE.Color()
      list.forEach((o, i) => {
        mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(o.x, -(o.sink ?? 0), o.z), q.setFromAxisAngle(up, o.turn), new THREE.Vector3(o.sx, o.sy, o.sx)))
        mesh.setColorAt(i, color.setScalar(o.tint ?? 1))
      })
      mesh.castShadow = shadow; mesh.receiveShadow = shaded
      scene.add(mesh)
    }

    // 묘지라면 이웃한 무덤들을 줄지어 세운다. 배치는 상상이다.
    const inCemetery = kind === 'stone' && (/묘지|묘역|파크/.test(grave.place) || around.cemetery.some((c) => inside([0, 0], c)))
    if (inCemetery) {
      const kinds: Parameters<typeof scatter>[2][] = [[], [], []]
      for (let r = -13; r <= 13; r++) for (let c = -19; c <= 19; c++) {
        if (rnd() < 0.3) continue
        const s = c * 2.05 + (rnd() - 0.5) * 0.5, f = r * 3.5 + (rnd() - 0.5) * 0.4
        const x = front[0] * f + front[1] * s, z = front[1] * f - front[0] * s
        if (Math.hypot(x, z) > 46 || blocked(x, z, 1.9) || (around.cemetery.length && !around.cemetery.some((p) => inside([x, z], p)))) continue
        kinds[Math.floor(rnd() * 3)].push({ x, z, turn: facing + (rnd() - 0.5) * 0.12, sx: 0.75 + rnd() * 0.4, sy: 0.6 + rnd() * 0.5, sink: 0.04, tint: 0.78 + rnd() * 0.24 })
      }
      scatter(slab(0.8, 1.2, 0.14, true), stoneMat, kinds[0])
      scatter(slab(0.75, 1, 0.2, false), stoneMat, kinds[1])
      const cross = [new THREE.BoxGeometry(0.16, 1.5, 0.14), new THREE.BoxGeometry(0.74, 0.16, 0.14)]
      cross[0].translate(0, 0.75, 0); cross[1].translate(0, 1.08, 0)
      cross.forEach((g) => scatter(g, stoneMat, kinds[2]))
    }

    // 나무: 공원·숲·묘지 안에, 없으면 드문드문
    const groves = [...around.green, ...around.cemetery]
    const oaks: Parameters<typeof scatter>[2] = [], pines: Parameters<typeof scatter>[2] = []
    for (let i = 0; i < 900 && oaks.length + pines.length < (small ? 90 : 150); i++) {
      const a = rnd() * 6.283, d = range.max + 4 + rnd() ** 1.4 * 190, x = Math.cos(a) * d, z = Math.sin(a) * d
      if (groves.length ? !groves.some((g) => inside([x, z], g)) : rnd() > 0.12) continue
      if (blocked(x, z, 2.6)) continue
      ;(rnd() < 0.62 ? oaks : pines).push({ x, z, turn: rnd() * 6, sx: 0.8 + rnd() * 0.6, sy: 0.8 + rnd() * 0.7, tint: 0.86 + rnd() * 0.2 })
    }
    const leaves = foliageMaterial(() => { renderer.shadowMap.needsUpdate = true; still = 0 }), ash = oaks.splice(0, Math.ceil(oaks.length * 0.45))
    const korea = /대한민국|조선민주주의/.test(grave.country)
    for (const [kind, list] of [['oak', oaks], ['ash', ash], [korea ? 'pine' : 'cypress', pines]] as const) for (const seed of [1, 2]) scatter(treeShape(kind, small ? 150 : 260, seed), leaves, list.filter((_, i) => i % 2 === seed - 1), true, false)

    // 발밑의 풀
    const blade = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-0.007, 0, 0, 0.007, 0, 0, 0.018, 0.085, 0.012], 3))
    blade.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3))
    const close = around.paths.filter((p) => { const n = nearestOnLines([0, 0], [p]); return n && n.distance < 22 })
    const grass: Parameters<typeof scatter>[2] = []
    for (let i = 0; i < (small ? 16000 : 46000); i++) {
      const a = rnd() * 6.283, d = rnd() ** 0.7 * 15, x = Math.cos(a) * d + front[0] * 2, z = Math.sin(a) * d + front[1] * 2
      const f = x * front[0] + z * front[1], s = x * front[1] - z * front[0]
      if (kind === 'stone' ? Math.abs(s) < 0.72 && f > -0.4 && f < 2.15 : (Math.abs(s) < 3.3 && f < 0.1 && f > -6.4) || (s > -2.6 && s < 0.9 && f > 0.5 && f < 1.7)) continue
      const on = close.some((p) => { const n = nearestOnLines([x, z], [p]); return n && n.distance < p.width / 2 })
      if (!on) grass.push({ x, z, turn: rnd() * 6, sx: 0.8 + rnd() * 0.8, sy: 0.45 + rnd() * 0.9, tint: 0.8 + rnd() * 0.35 })
    }
    scatter(blade, sway(toonMaterial({ color: 0x9cc266, side: THREE.DoubleSide }), 0.32), grass, false)
  }

  function buildIndoors() {
    scene.background = new THREE.Color(0xcdb892)
    scene.fog = new THREE.FogExp2(0xd8c39c, 0.012)
    scene.add(new THREE.HemisphereLight(0xf2ecdf, 0xd0b58a, 2.1))
    const ray = new THREE.SpotLight(0xffe3b0, 70, 30, 0.42, 0.7, 1.7)
    ray.position.set(5.2, 8.6, 1.5); ray.target.position.set(-0.4, 0.4, 0.2)
    ray.castShadow = true; ray.shadow.mapSize.set(1024, 1024); ray.shadow.bias = -0.0008
    site.add(ray, ray.target)
    const tile = speckle(512, [214, 196, 164], 20, rnd, 50, 6)
    const c2 = (tile.image as HTMLCanvasElement).getContext('2d')!
    c2.strokeStyle = 'rgba(120,92,62,.5)'; c2.lineWidth = 3
    for (let i = 0; i <= 2; i++) { c2.strokeRect(i * 256, 0, 256, 256); c2.strokeRect(i * 256, 256, 256, 256) }
    tile.repeat.set(12, 14)
    const floor = add(new THREE.PlaneGeometry(24, 28), toonMaterial({ map: tile }), 0, 0, 4)
    floor.rotation.x = -Math.PI / 2
    const plaster = speckle(512, [226, 210, 180], 18, rnd, 60, 5)
    plaster.repeat.set(5, 2)
    const wallMat = toonMaterial({ map: plaster, side: THREE.DoubleSide })
    // 아치 창이 뚫린 뒷벽
    const s = new THREE.Shape([new THREE.Vector2(-12, 0), new THREE.Vector2(12, 0), new THREE.Vector2(12, 12), new THREE.Vector2(-12, 12)])
    for (const [x, w, y0, y1] of [[-4.1, 1.5, 3.1, 6.4], [0, 2.3, 2.7, 7.2], [4.1, 1.5, 3.1, 6.4]]) {
      const h = new THREE.Path(); h.moveTo(x - w / 2, y0); h.lineTo(x + w / 2, y0); h.lineTo(x + w / 2, y1); h.absarc(x, y1, w / 2, 0, Math.PI, false); s.holes.push(h)
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, y1 - y0 + w / 2), new THREE.MeshBasicMaterial({ map: glass(w, y1 - y0 + w / 2), fog: false }))
      pane.position.set(x, (y0 + y1 + w / 2) / 2, -5.45); site.add(pane)
    }
    const back = new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: false }); add(back, toonMaterial({ color: 0xe6d6b8 }), 0, 0, -5.3)
    const side = new THREE.PlaneGeometry(28, 12)
    for (const k of [-1, 1]) { const m = add(side, wallMat, k * 8.4, 6, 4); m.rotation.y = -k * Math.PI / 2 }
    const end = add(new THREE.PlaneGeometry(24, 12), wallMat, 0, 6, 17.5); end.rotation.y = Math.PI
    const columnMat = toonMaterial({ map: plaster, color: 0xfff4e0 })
    for (const k of [-1, 1]) for (let z = -2.6; z < 16; z += 4.4) {
      add(new THREE.CylinderGeometry(0.36, 0.4, 5.6, 24), columnMat, k * 5.1, 3.1, z)
      add(new THREE.BoxGeometry(1.1, 0.34, 1.1), columnMat, k * 5.1, 0.17, z); add(new THREE.CylinderGeometry(0.62, 0.4, 0.5, 24), columnMat, k * 5.1, 6.1, z)
    }
    // 기둥을 잇는 둥근 천장
    const vault = add(new THREE.CylinderGeometry(5.1, 5.1, 28, 48, 1, true, Math.PI / 2, Math.PI), wallMat, 0, 6.3, 4)
    vault.rotation.x = Math.PI / 2; vault.castShadow = false; vault.scale.set(1, 1, 0.85)
    // 새긴 글씨가 읽히도록 앞에서 은은하게 비춘다.
    const fill = new THREE.SpotLight(0xffe8c4, 7, 14, 0.36, 0.9, 1.6)
    fill.position.set(0.8, 3.4, 5.5); fill.target.position.set(0, 0.7, 0.6); site.add(fill, fill.target)
  }

  /** 납선으로 나눈 창유리 */
  function glass(w: number, h: number) {
    return canvas(Math.round(w * 90), Math.round(h * 90), (c) => {
      const W = c.canvas.width, H = c.canvas.height, tones = ['#8fc3dd', '#b5dbe8', '#6fa9cd', '#f3dc9b', '#e8a878', '#a8cfa6']
      for (let y = 0; y < H; y += 26) for (let x = 0; x < W; x += 22) { c.fillStyle = tones[Math.floor(rnd() * tones.length)]; c.fillRect(x, y, 22, 26); c.strokeStyle = '#5a4a3c'; c.lineWidth = 2.5; c.strokeRect(x, y, 22, 26) }
      c.lineWidth = 6; c.beginPath(); c.moveTo(W / 2, 0); c.lineTo(W / 2, H); c.stroke()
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
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true, sizeAttenuation: false, fog: false }))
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
      if (spent / frames > 38 && ratio > 0.6) { renderer.setPixelRatio(Math.max(0.6, ratio * 0.7)); still = 0 }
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
  const pos: number[] = [], uv: number[] = [], idx: number[] = []
  let along = 0
  line.forEach(([x, z], i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / len) * (width / 2), nz = ((b[0] - a[0]) / len) * (width / 2)
    if (i) along += Math.hypot(x - line[i - 1][0], z - line[i - 1][1])
    pos.push(x + nx, 0, z + nz, x - nx, 0, z - nz); uv.push(0, along, width, along)
    if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1) }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals()
  if (g.attributes.normal.getY(0) < 0) { g.setIndex(idx.reverse()); g.computeVertexNormals() }
  return g
}
