import type { CustomLayerInterface, Map as GlMap } from 'maplibre-gl'

const FAR = 4.2, GONE = 5.4

/** 구름 모양을 한 번만 계산해 펼친 지도 한 장에 구워 둔다. 매번 계산하면 휴대폰에 무겁다. */
const BAKE = `#version 300 es
        precision highp float; uniform vec2 size; out vec4 color;
        float hash(vec3 q) { q = fract(q * .3183 + vec3(.1, .2, .3)); q *= 17.; return fract(q.x * q.y * q.z * (q.x + q.y + q.z)); }
        float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
          return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float fbm(vec3 x) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * noise(x); x = x * 2.03 + 7.1; a *= .5; } return s; }
        float cover(vec3 n) {
          vec3 q = n * vec3(2.6, 4.4, 2.6) + 11.;
          q += .9 * vec3(fbm(q + 3.), fbm(q + 9.), fbm(q + 17.));
          return fbm(q * 1.25);
        }
        void main() { vec2 a = (gl_FragCoord.xy / size - vec2(.5)) * vec2(6.2831853, 3.14159265);
          color = vec4((cover(vec3(sin(a.x) * cos(a.y), sin(a.y), cos(a.x) * cos(a.y))) - .4) / .4); }`

/** 지구를 감싸는 붓질한 듯한 구름과 그 그림자, 한쪽에서 드는 햇빛. 지구본으로 보일 때만 그린다. */
export function clouds(calm: boolean): CustomLayerInterface {
  let shader: (type: number, src: string) => WebGLShader
  let map: GlMap, program: WebGLProgram | null = null, buffer: WebGLBuffer | null, count = 0, timer = 0
  const u: Record<string, WebGLUniformLocation | null> = {}
  const born = performance.now()
  let sky: WebGLTexture | null = null
  function bake(gl: WebGL2RenderingContext, shader: (type: number, src: string) => WebGLShader) {
    const [w, h] = [1536, 768], frame = gl.getParameter(gl.FRAMEBUFFER_BINDING), view = gl.getParameter(gl.VIEWPORT)
    const p = gl.createProgram()!
    gl.attachShader(p, shader(gl.VERTEX_SHADER, `#version 300 es
        void main() { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3 : -1, gl_VertexID == 2 ? 3 : -1), 0., 1.); }`))
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, BAKE)); gl.linkProgram(p); gl.useProgram(p)
    gl.uniform2f(gl.getUniformLocation(p, 'size'), w, h)
    sky = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sky)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const target = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sky, 0)
    gl.viewport(0, 0, w, h); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.disable(gl.BLEND)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.viewport(view[0], view[1], view[2], view[3]); gl.deleteFramebuffer(target); gl.deleteProgram(p)
  }
  return {
    id: 'clouds', type: 'custom', renderingMode: '2d',
    onAdd(m, gl) {
      map = m as GlMap
      shader = (type, src) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s }
      program = gl.createProgram()!
      gl.attachShader(program, shader(gl.VERTEX_SHADER, `#version 300 es
        in vec3 a; uniform mat4 m; uniform float lift; out vec3 p;
        void main() { p = a; gl_Position = m * vec4(a * lift, 1.); gl_Position.z = 0.; }`))
      gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `#version 300 es
        precision highp float;
        in vec3 p; uniform vec4 plane; uniform float time, fade; uniform int pass; uniform sampler2D sky; out vec4 color;
        float cover(vec3 n) { return texture(sky, vec2(atan(n.x, n.z) / 6.2831853 + .5 + time, asin(clamp(n.y, -1., 1.)) / 3.14159265 + .5)).r * .4 + .4; }
        void main() {
          vec3 n = normalize(p), eye = normalize(plane.xyz);
          float seen = dot(n, plane.xyz) + plane.w;
          if (seen < 0.) discard;
          vec3 right = normalize(cross(vec3(0., 1., 0.), eye)), up = cross(eye, right);
          vec3 sun = normalize(eye * .75 - right * .62 + up * .55);
          float day = dot(n, sun), alpha; vec3 c;
          if (pass == 0) {
            float shade = smoothstep(.58, .66, cover(normalize(n + sun * .018))) * .3;
            float night = (1. - smoothstep(-.25, .55, day)) * .62;
            color = vec4(vec3(.03, .09, .22) , 1.) * max(shade, night) * fade;
          } else {
            float d = cover(n), lit = cover(normalize(n + sun * .03));
            alpha = smoothstep(.565, .625, d) * smoothstep(0., .12, seen);
            float tone = smoothstep(-.02, .05, d - lit) ;
            c = mix(vec3(.70, .79, .90), vec3(1., .99, .95), .35 + .65 * tone);
            c *= mix(vec3(.42, .50, .70), vec3(1.), smoothstep(-.2, .5, day));
            alpha *= .93 * fade; color = vec4(c * alpha, alpha);
          }
        }`))
      gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn('구름을 그리지 못합니다', gl.getProgramInfoLog(program)); program = null; return }
      for (const k of ['m', 'lift', 'plane', 'time', 'fade', 'pass']) u[k] = gl.getUniformLocation(program, k)
      const at = (i: number, j: number) => { const a = (i / 96) * Math.PI * 2, b = (j / 48 - 0.5) * Math.PI; return [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)] }
      const v: number[] = []
      for (let i = 0; i < 96; i++) for (let j = 0; j < 48; j++) v.push(...at(i, j), ...at(i + 1, j), ...at(i, j + 1), ...at(i + 1, j), ...at(i + 1, j + 1), ...at(i, j + 1))
      count = v.length / 3
      buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW)
    },
    onRemove(_m, gl) { clearTimeout(timer); timer = 0; gl.deleteProgram(program); gl.deleteBuffer(buffer); gl.deleteTexture(sky); sky = null },
    render(gl, { defaultProjectionData: d }) {
      const zoom = map.getZoom()
      if (!program || zoom > GONE || d.projectionTransition < 0.99) return
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE)
      ;(gl as WebGL2RenderingContext).bindVertexArray(null)
      if (!sky) bake(gl as WebGL2RenderingContext, shader)
      gl.useProgram(program)
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sky)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      const a = gl.getAttribLocation(program, 'a')
      gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 0, 0)
      gl.uniformMatrix4fv(u.m, false, d.mainMatrix as Float32Array)
      gl.uniform4fv(u.plane, d.clippingPlane as number[])
      gl.uniform1f(u.time, calm ? 0 : (performance.now() - born) * 0.0000012)
      gl.uniform1f(u.fade, Math.min(1, (GONE - zoom) / (GONE - FAR)))
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      for (const [pass, lift] of [[0, 1.0005], [1, 1.012]]) { gl.uniform1i(u.pass, pass); gl.uniform1f(u.lift, lift); gl.drawArrays(gl.TRIANGLES, 0, count) }
      // 천천히 흐르는 구름이라 1초에 20번이면 충분하다.
      if (!calm && !timer) timer = window.setTimeout(() => { timer = 0; map.triggerRepaint() }, 50)
    },
  }
}
