import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'

/*
 * The film's lens and grade, after the scene is drawn: what a camera and a colourist would add. Shafts of light stream
 * from the brightest source through the dust; light blooms off the glints and the sun; the picture smears along the
 * camera's own motion as a real shutter would; then a warm grade (espresso in the shadows, Sun Gold in the
 * highlights), a gentle filmic contrast and a fine grain.
 */

/**
 * Light scattered by the dust between the lens and a bright source: only what is brighter than white (the Sun's
 * corona, the gateway's light) is smeared outwards from the source's place on screen, fading with each step.
 */
const raysShader = (taps: number) => ({
  uniforms: {
    tDiffuse: { value: null },
    center: { value: new THREE.Vector2(0.5, 0.5) },
    strength: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 center; uniform float strength;
    varying vec2 vUv;
    void main() {
      vec3 base = texture2D(tDiffuse, vUv).rgb;
      vec2 step = (vUv - center) * (0.85 / ${taps}.0);
      // Each pixel starts its walk a random fraction of a step along, so the steps never show as rings.
      vec2 uv = vUv - step * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      float w = 1.0;
      vec3 acc = vec3(0.0);
      for (int i = 0; i < ${taps}; i++) {
        uv -= step;
        acc += max(texture2D(tDiffuse, uv).rgb - 1.0, 0.0) * w;
        w *= 0.955;
      }
      gl_FragColor = vec4(base + acc * strength / ${taps}.0, 1.0);
    }`,
})

const gradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    blur: { value: new THREE.Vector2() },
    radial: { value: 0 },
    grain: { value: 0.035 },
    time: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 blur; uniform float radial; uniform float grain; uniform float time;
    varying vec2 vUv;
    float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main() {
      // Motion blur: along the camera's pan, and outwards from the centre as the world rushes at the lens. The centre,
      // where the eye is, stays sharp.
      vec2 c = vUv - 0.5;
      vec2 dir = blur + c * radial * smoothstep(0.05, 0.6, length(c));
      vec3 col = vec3(0.0);
      if (dot(dir, dir) > 1e-8) {
        for (int i = 0; i < 9; i++) col += texture2D(tDiffuse, vUv + dir * (float(i) / 8.0 - 0.5)).rgb;
        col /= 9.0;
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }
      // The grade, in display space: warm, with lifted espresso blacks and a soft filmic S-curve.
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col *= mix(vec3(0.97, 0.95, 0.96), vec3(1.05, 1.0, 0.9), smoothstep(0.1, 0.8, l));
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.3);
      col = col * 0.965 + vec3(0.022, 0.012, 0.008);
      // Grain, finer than a pixel at the brightest, strongest in the mid-tones, as on film.
      float g = hash(gl_FragCoord.xy + fract(time * 7.13) * 431.0) - 0.5;
      col += g * grain * (0.35 + 0.65 * (1.0 - abs(l - 0.45) * 1.6));
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
}

export type Motion = {
  blurX: number
  blurY: number
  radial: number
  time: number
  /** The shafts of light: where their source is on screen (0-1, from the bottom left), and how strong. */
  rays: { x: number; y: number; strength: number }
}
export type Post = {
  render: (motion: Motion) => void
  dispose: () => void
  /** The target the scene is drawn into: shaders compiled ahead of time must be built for it, not for the screen. */
  target: THREE.WebGLRenderTarget
}

export function createPost(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, high: boolean): Post {
  const size = gl.getSize(new THREE.Vector2())
  // No multisampling on the float target: some WebGL implementations draw nothing into one. SMAA smooths the edges
  // instead, on the graded picture.
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType })
  const composer = new EffectComposer(gl, target)
  composer.addPass(new RenderPass(scene, camera))
  // Off until there is a source bright enough to stream (switching a pass on and off recompiles nothing).
  const rays = new ShaderPass(raysShader(high ? 32 : 18))
  rays.enabled = false
  composer.addPass(rays)
  const ru = rays.uniforms as ReturnType<typeof raysShader>['uniforms']
  // Only what is truly bright blooms: the lamps, the sun's disc, the Moon.
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.32, 0.5, 0.98)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())
  const smaa = high ? new SMAAPass() : null
  if (smaa) composer.addPass(smaa)
  const grade = new ShaderPass(gradeShader)
  composer.addPass(grade)
  const u = grade.uniforms as typeof gradeShader.uniforms

  let w = 0
  let h = 0
  let ratio = 0
  return {
    target,
    render: (m) => {
      const el = gl.domElement
      const r = gl.getPixelRatio()
      if (el.clientWidth !== w || el.clientHeight !== h || r !== ratio) {
        w = el.clientWidth
        h = el.clientHeight
        ratio = r
        composer.setPixelRatio(r)
        composer.setSize(w, h)
      }
      u.blur.value.set(m.blurX, m.blurY)
      u.radial.value = m.radial
      u.time.value = m.time
      rays.enabled = m.rays.strength > 0.001
      ru.center.value.set(m.rays.x, m.rays.y)
      ru.strength.value = m.rays.strength
      composer.render()
    },
    dispose: () => {
      composer.dispose()
      bloom.dispose()
      smaa?.dispose()
      grade.dispose()
      rays.dispose()
      target.dispose()
    },
  }
}
