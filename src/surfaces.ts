import * as THREE from 'three'
import turfUrl from './assets/turf.webp'
import stoneUrl from './assets/stone.webp'
import gravelUrl from './assets/gravel.webp'

/** 무덤 장면의 돌, 잔디, 자갈. 실제 사진의 결 위에 이끼·지의류·빗물 자국을 덧입힌다. (그림: scripts/build-surfaces.py) */

/** 이어 붙는 얼룩 그림. R 큰 얼룩, G 중간 얼룩, B 고운 알갱이, A 둥근 반점 */
function blotches() {
  const N = 256, px = new Uint8Array(N * N * 4)
  let s = 77
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
  const layer = (cells: number, octaves: number) => {
    const out = new Float32Array(N * N)
    for (let o = 0, n = cells, amp = 0.5; o < octaves; o++, n *= 2, amp /= 2) {
      const g = Float32Array.from({ length: n * n }, rnd)
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = (x / N) * n, v = (y / N) * n, i = Math.floor(u), j = Math.floor(v), f = (u - i) ** 2 * (3 - 2 * (u - i)), h = (v - j) ** 2 * (3 - 2 * (v - j)), I = (i + 1) % n, J = (j + 1) % n
        out[y * N + x] += amp * ((g[j * n + i] * (1 - f) + g[j * n + I] * f) * (1 - h) + (g[J * n + i] * (1 - f) + g[J * n + I] * f) * h)
      }
    }
    return out
  }
  const low = layer(4, 5), mid = layer(12, 4), spots = Array.from({ length: 90 }, () => [rnd() * N, rnd() * N, 3 + rnd() ** 2 * 11])
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x
    let d = 0
    for (const [a, b, r] of spots) { const u = Math.abs(x - a), v = Math.abs(y - b); d = Math.max(d, 1 - Math.hypot(Math.min(u, N - u), Math.min(v, N - v)) / r) }
    px.set([(low[k] / 0.97) * 255, (mid[k] / 0.94) * 255, rnd() * 255, Math.max(0, d) * 255], k * 4)
  }
  const t = new THREE.DataTexture(px, N, N)
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true
  return t
}

interface Stone { color: number; moss?: number; rough?: number; grain?: number; courses?: boolean }

export function surfaces(ready: () => void) {
  const loader = new THREE.TextureLoader(), load = (url: string, color = false) => {
    const t = loader.load(url, ready)
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8
    if (color) t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const noise = { value: blotches() }, stoneMap = { value: load(stoneUrl) }, turf = { value: load(turfUrl, true) }, gravelMap = { value: load(gravelUrl) }
  const where = (sh: { vertexShader: string }, extra = '') => {
    sh.vertexShader = 'varying vec3 vAt, vGround, vFace;\n' + extra + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec4 w = vec4(transformed, 1.); vec3 n = objectNormal, seed = modelMatrix[3].xyz;
      #ifdef USE_INSTANCING
        w = instanceMatrix * w; seed = instanceMatrix[3].xyz; n = mat3(instanceMatrix) * n;
      #endif
        vAt = transformed + fract(seed * vec3(.37, .0, .53)) * 7. + vec3(0., seed.y, 0.); vFace = objectNormal; vGround = (modelMatrix * w).xyz; }`)
  }
  /** 화면에서 이웃한 점과의 높이 차이로 울퉁불퉁한 결을 만든다. */
  const bump = `vec3 rough3(vec3 n, vec3 p, float h, float k){ vec3 sx = dFdx(p), sy = dFdy(p), a = cross(sy, n), b = cross(n, sx); float det = dot(sx, a);
    vec3 g = sign(det) * (dFdx(h) * a + dFdy(h) * b); return normalize(abs(det) * n - g * k); }\n`

  const stone = ({ color, moss = 0.5, rough = 0.88, grain = 1, courses = false }: Stone) => {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: rough })
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { noiseMap: noise, stoneMap })
      where(sh)
      sh.fragmentShader = 'varying vec3 vAt, vGround, vFace; uniform sampler2D noiseMap, stoneMap; float high;\n' + bump + `
        vec4 around3(sampler2D t, vec3 p, vec3 w){ return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z; }
      ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        vec3 w = pow(abs(vFace), vec3(6.)); w /= w.x + w.y + w.z;
        float up = clamp(vFace.y, 0., 1.), upright = 1. - abs(vFace.y);
        float photo = around3(stoneMap, vAt * .85, w).r, fine = around3(noiseMap, vAt * 2.6, w).b;
        vec4 big = around3(noiseMap, vAt * .28, w), mid = around3(noiseMap, vAt * .9 + .37, w);
        diffuseColor.rgb *= mix(1., mix(.55, 1.42, photo), ${(0.75 * grain).toFixed(2)}) * mix(.80, 1.16, big.r) * mix(1. - ${(0.12 * grain).toFixed(3)}, 1. + ${(0.12 * grain).toFixed(3)}, fine);
        high = photo * .55 + mid.g * .5 + fine * .10;
        ${courses ? `{ // 줄눈을 어긋나게 쌓은 돌벽
          vec2 c = vec2(w.x > .5 ? vAt.z : vAt.x, vAt.y) / vec2(1.25, .56); c.x += .5 * mod(floor(c.y), 2.); vec2 f = fract(c), id = floor(c), a = fwidth(c) * 1.2;
          vec2 e = min(f, 1. - f) * vec2(1.25, .56); float joint = 1. - smoothstep(.006, .016 + a.y * .56, min(e.x, e.y));
          diffuseColor.rgb *= (.88 + .2 * fract(sin(dot(id, vec2(12.98, 78.2))) * 43758.5)) * (1. - .45 * joint * upright); high -= joint * upright * .9; }` : ''}
        ${moss ? `float run = texture2D(noiseMap, vec2((vAt.x + vAt.z) * .9, vAt.y * .06)).g * .6 + texture2D(noiseMap, vec2((vAt.x + vAt.z) * 2.3, vAt.y * .11 + .3)).g * .4;
        diffuseColor.rgb *= 1. - .42 * ${moss.toFixed(2)} * upright * smoothstep(.46, .66, run);
        float damp = 1. - smoothstep(.02, .55, vGround.y);
        float green = smoothstep(.60, .86, mid.g * .55 + big.g * .35 + damp * .26 + up * .14 + (1. - photo) * .12) * ${moss.toFixed(2)};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.115, .145, .045) * (.6 + fine * .9), green * .85); high += green * .5;
        float crust = smoothstep(.12, .3, around3(noiseMap, vAt * .62 + .13, w).a + (mid.g - .5) * .5) * smoothstep(.5, .62, big.g) * ${moss.toFixed(2)};
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.50, .50, .42), vec3(.52, .36, .10), step(.62, big.r)), crust * .6);
        diffuseColor.rgb *= mix(.55, 1., smoothstep(-.02, .22, vGround.y + up * .1));` : ''}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = rough3(normal, -vViewPosition, high, ${(0.0055 * grain).toFixed(4)});`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (high - .55) * .35, .06, 1.);')
    }
    mat.customProgramCacheKey = () => ['stone', moss, grain, courses].join()
    return mat
  }

  /** 땅 좌표에 바로 까는 잔디. 큰 얼룩과 마른 자리를 섞어 반복이 드러나지 않게 한다. */
  const lawn = () => {
    const mat = new THREE.MeshStandardMaterial({ roughness: 1, color: 0xffffff })
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { noiseMap: noise, turf })
      where(sh)
      sh.fragmentShader = 'varying vec3 vAt, vGround, vFace; uniform sampler2D noiseMap, turf; float high;\n' + bump + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        vec2 p = vGround.xz; vec3 a = texture2D(turf, p / 1.9).rgb, b = texture2D(turf, mat2(.8, .6, -.6, .8) * p / 5.3).rgb;
        float wide = texture2D(noiseMap, p / 61.).r, patchy = texture2D(noiseMap, p / 13.).g;
        vec3 g = mix(a, b, .4); high = dot(a, vec3(.4));
        g = mix(g, dot(g, vec3(.33)) * vec3(1.55, 1.32, .72), smoothstep(.5, .78, patchy * .6 + wide * .4) * .55);
        diffuseColor.rgb *= g * mix(.72, 1.3, wide) * mix(.84, 1.14, patchy) * 1.35;`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = rough3(normal, -vViewPosition, high, .05);')
    }
    mat.customProgramCacheKey = () => 'lawn'
    return mat
  }

  /** 가장자리가 풀 속으로 스며드는 자갈길. edge 는 (가운데서 떨어진 거리, 길 너비의 절반) */
  const path = () => {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.96, color: 0xb3a78f, transparent: true, polygonOffset: true, polygonOffsetFactor: -1 })
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { noiseMap: noise, gravelMap })
      where(sh, 'attribute vec2 edge; varying vec2 vEdge;\n')
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdge = edge;')
      sh.fragmentShader = 'varying vec2 vEdge; varying vec3 vAt, vGround, vFace; uniform sampler2D noiseMap, gravelMap; float high;\n' + bump + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        vec2 p = vGround.xz; float a = texture2D(gravelMap, p / 1.1).r, b = texture2D(gravelMap, mat2(.8, .6, -.6, .8) * p / 3.1).r, m = texture2D(noiseMap, p / 7.).g, w = texture2D(noiseMap, p / 1.7).g;
        high = a; float t = vEdge.x / max(vEdge.y, .01);
        diffuseColor.rgb *= mix(.42, 1.35, a * .65 + b * .35) * mix(.8, 1.15, m) * (1. - .16 * smoothstep(.25, .1, abs(abs(t) - .5)));
        diffuseColor.a *= smoothstep(.0, .22, vEdge.y - abs(vEdge.x) - .28 + w * .5);`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = rough3(normal, -vViewPosition, high, .02);')
    }
    mat.customProgramCacheKey = () => 'path'
    return mat
  }
  return { stone, lawn, path, dispose() { for (const t of [noise, stoneMap, turf, gravelMap]) t.value.dispose() } }
}

/** 구름 낀 늦은 오후 하늘. sun 은 해가 있는 방향이다. */
export function skyMaterial(sun: THREE.Vector3, time: { value: number }, disc = true) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { time, sun: { value: sun.clone().normalize() }, disc: { value: disc ? 1 : 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position,1.)).xyww; }',
    fragmentShader: `uniform float time, disc; uniform vec3 sun; varying vec3 d;
      float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
        return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 5.3; a *= .5; } return s; }
      void main(){ vec3 n = normalize(d); float h = max(n.y, 0.), near = max(dot(n, sun), 0.);
        vec3 c = mix(vec3(.80, .82, .80), vec3(.36, .53, .74), pow(smoothstep(0., .62, h), .62));
        c = mix(c, vec3(.13, .28, .52), smoothstep(.3, 1., h));
        c += vec3(1., .72, .42) * (pow(near, 6.) * .22 + pow(near, 60.) * .5) + vec3(1., .85, .62) * smoothstep(.9994, .9998, near) * 9. * disc;
        vec2 p = n.xz / (h + .13) * .62 + vec2(time * .0022, 3.), q = p + .35 * vec2(fbm(p * 1.3), fbm(p * 1.3 + 7.));
        float a = fbm(q), b = fbm(q + sun.xz * .16), veil = fbm(vec2(p.x * .5, p.y * 2.) + 11.);
        float body = smoothstep(.42, .66, a) * smoothstep(.0, .12, h), light = clamp(.62 + (a - b) * 3.2 - (a - .5) * .7, 0., 1.);
        vec3 puff = mix(vec3(.47, .51, .58), vec3(1.18, 1.10, .98), light) + vec3(.5, .34, .18) * pow(near, 8.);
        c = mix(c, vec3(.92, .92, .90), smoothstep(.5, .85, veil) * .4 * smoothstep(.05, .3, h));
        c = mix(c, puff, body * .94);
        c = mix(c, vec3(.80, .80, .76) + vec3(.3, .2, .1) * pow(near, 5.), exp(-h * 16.) * .75);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}
