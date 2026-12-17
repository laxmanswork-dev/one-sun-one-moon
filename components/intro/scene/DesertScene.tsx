'use client'

import { Canvas, useFrame, type RootState } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { createGateway } from './gateway'
import { createPost, type Motion } from './post'
import {
  desertGeometry,
  duneHeight,
  GATE,
  GATE_FRONT,
  moonTextures,
  rippleNormal,
  rng,
  stripGeometry,
  VALLEY_X,
} from './procedural'
import {
  ALIGN,
  DISC_RADIUS,
  PASSAGE_LIGHT,
  T,
  awaken,
  beam,
  camera as cameraAt,
  cameraSpeed,
  carvingFront,
  clamp01,
  direction,
  eclipse,
  easeInOut,
  moodAt,
  moon as moonAt,
  radiance,
  span,
  storm,
  stormApproach,
  sun as sunAt,
  wind,
} from './timeline'

export type Quality = 'high' | 'low'
export type DesertSceneProps = {
  /** Seconds into the film; owned by the player, so the page and the picture share one clock. */
  getTime: () => number
  quality: Quality
  /** Called once everything is built and the first frame has been drawn. */
  onReady: () => void
  /**
   * Called once per displayed frame with the film time of that frame, after the picture is drawn: the player sets the
   * flash and the page from it in the same frame, so picture and page can never drift apart.
   */
  onFrame?: (t: number) => void
  /** For those who prefer less motion: hold this one moment of the film, still, instead of playing it. */
  still?: number
}

/** The film's length: it ends the instant the camera enters the gateway's light, and no 3D frame is drawn after it. */
export const FILM_END = T.impact

const DISC = (DISC_RADIUS * Math.PI) / 180

// ---------- shaders ----------
const NOISE_GLSL = `
  float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float vnoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) { float s = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { s += vnoise(p) * a; p = p * 2.03 + 7.1; a *= 0.5; } return s; }
`

/**
 * The sky: day-to-night gradient, horizon haze, the Sun, the stars, and the storm's dust low over the dunes. At the
 * alignment, the Sun's corona round the Moon, and the bead of light as its edge breaks free.
 */
const skyShader = {
  vertexShader: `
    varying vec3 vDir;
    void main() {
      vDir = position;
      vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      gl_Position = p.xyww;
    }`,
  fragmentShader: `
    uniform vec3 top; uniform vec3 horizon; uniform vec3 haze;
    uniform vec3 sunDir; uniform vec3 sunColor; uniform vec3 beadDir;
    uniform float stars; uniform float dust; uniform vec3 dustColor; uniform float time;
    uniform float corona; uniform float bead;
    varying vec3 vDir;
    float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    void main() {
      vec3 d = normalize(vDir);
      float h = d.y;
      vec3 col = mix(horizon, top, pow(clamp(h, 0.0, 1.0), 0.42));
      col = mix(col, haze, smoothstep(0.07, -0.02, h));

      // Stars, a few brighter than the rest, gently twinkling.
      vec3 g = d * 260.0;
      float r = hash13(floor(g));
      float star = step(0.9963, r) * smoothstep(0.34, 0.0, length(fract(g) - 0.5));
      star *= 0.65 + 0.35 * sin(time * 2.3 + r * 90.0);
      col += vec3(0.88, 0.91, 1.0) * star * stars * smoothstep(0.0, 0.18, h) * (1.0 + 2.0 * step(0.9993, r));

      // The storm's dust: thick over the dunes, thinning upwards, so the sky above still shows through it.
      float veil = dust * (1.0 - 0.62 * smoothstep(0.0, 0.6, h));
      col = mix(col, dustColor, veil);

      // The Sun: its glow lighting the haze round it (dimmed when the Moon covers it), and its disc.
      float s = dot(d, sunDir);
      float present = smoothstep(-0.16, 0.02, sunDir.y);
      col += sunColor * (pow(max(s, 0.0), 6.0) * 0.28 + pow(max(s, 0.0), 40.0) * 0.8) * present * (1.0 - 0.85 * corona) * (1.0 - 0.5 * veil);
      float R = ${DISC.toFixed(5)};
      float ang = acos(clamp(s, -1.0, 1.0));
      float disc = smoothstep(R, R - 0.002, ang) * present;
      vec3 discColor = mix(vec3(1.0, 0.96, 0.84), sunColor, 0.55) * (3.2 - 1.1 * pow(ang / R, 2.0));
      col = mix(col, discColor, disc * (1.0 - 0.45 * veil));

      // The corona: pearl-white streamers round the covered Sun, uneven, as it is.
      vec3 t1 = normalize(cross(sunDir, vec3(0.0, 1.0, 0.001)));
      vec3 t2 = cross(t1, sunDir);
      vec3 q = d - sunDir * s;
      float a = atan(dot(q, t2), dot(q, t1));
      float off = max(ang - R, 0.0);
      float streamers = 0.6 + 0.4 * sin(a * 3.0 + 1.3) * sin(a * 7.0 - 0.4) + 0.2 * sin(a * 19.0 + 2.0);
      col += vec3(1.0, 0.93, 0.82) * corona * (exp(-off / 0.008) * 3.0 + exp(-off / 0.05) * 1.1 * streamers + exp(-off / 0.22) * 0.3);
      // The diamond ring: the first point of the Sun's surface, blazing at the Moon's edge.
      float bd = acos(clamp(dot(d, beadDir), -1.0, 1.0));
      col += vec3(1.0, 0.95, 0.86) * bead * (exp(-bd / 0.0035) * 16.0 + exp(-bd / 0.03) * 1.8 + exp(-bd / 0.12) * 0.4);

      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}

/** A soft radial glow (the Moon's halo). */
const haloShader = {
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform vec3 color; uniform float strength; varying vec2 vUv;
    void main() {
      float d = length(vUv - 0.5) * 2.0;
      float a = (pow(max(0.0, 1.0 - d), 3.0) * 0.55 + pow(max(0.0, 1.0 - d), 9.0) * 0.6) * strength;
      gl_FragColor = vec4(color * a, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}

/**
 * A shaft of light in dusty air, drawn on a strip that always turns its face to the lens: a bright core in a soft
 * sheath, motes drifting along it, fading at its ends.
 */
const beamShader = {
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform vec3 color; uniform float strength; uniform float time; varying vec2 vUv;
    ${NOISE_GLSL}
    void main() {
      float x = (vUv.x - 0.5) * 2.0;
      float core = exp(-x * x * 40.0) * 1.6 + exp(-x * x * 5.0) * 0.4;
      // It fades well short of the sky it falls from, so it never crosses the discs themselves.
      float ends = smoothstep(0.0, 0.004, vUv.y) * (1.0 - smoothstep(0.01, 0.06, vUv.y));
      float motes = 0.75 + 0.5 * fbm(vec2(x * 3.0, vUv.y * 60.0 - time * 2.5));
      float a = core * ends * motes * strength;
      gl_FragColor = vec4(color * a, 1.0);
    }`,
}

/**
 * The light beyond the passage, seen down its length: the far end burning out to white, gold at its edges, sand
 * blowing through it.
 */
const passageShader = {
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform float strength; uniform float time; varying vec2 vUv;
    ${NOISE_GLSL}
    void main() {
      vec2 e = min(vUv, 1.0 - vUv);
      float edge = smoothstep(0.0, 0.08, e.x) * smoothstep(0.0, 0.05, e.y);
      float drift = fbm(vUv * vec2(3.0, 7.0) + vec2(time * 1.8, -time * 0.4));
      vec3 gold = vec3(1.0, 0.6, 0.18);
      vec3 cream = vec3(1.0, 0.95, 0.86);
      vec3 col = mix(gold, cream, clamp(strength * 0.35 * edge, 0.0, 1.0));
      gl_FragColor = vec4(col * edge * (0.8 + 0.3 * drift) * strength, 1.0);
    }`,
}

/** Wind-blown sand: every grain moved on the GPU, wrapped in a box that travels with the camera. */
const grainShader = {
  vertexShader: `
    uniform vec3 camPos; uniform vec3 windDir; uniform float travel; uniform float ground; uniform float lift;
    uniform float time; uniform float pixelRatio; uniform float grow;
    attribute float seed; attribute float size;
    varying float vFade;
    void main() {
      vec3 box = vec3(150.0, 1.0, 150.0);
      vec3 p = position + windDir * travel * (0.75 + seed * 0.5);
      vec3 rel = mod(p - camPos + box * 0.5, box) - box * 0.5;
      float height = position.y * lift + sin(time * 1.7 + seed * 40.0) * 0.25 * lift;
      vec3 world = vec3(camPos.x + rel.x, ground + 0.1 + height, camPos.z + rel.z);
      vec4 mv = modelViewMatrix * vec4(world, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = max(1.0, size * grow * pixelRatio * (300.0 / -mv.z));
      vFade = smoothstep(0.8, 4.0, -mv.z) * (1.0 - smoothstep(55.0, 75.0, -mv.z));
    }`,
  fragmentShader: `
    uniform vec3 color; uniform float opacity; varying float vFade;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      if (d > 0.5) discard;
      gl_FragColor = vec4(color, opacity * vFade * smoothstep(0.5, 0.1, d));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}

/** One billow of the dust storm: animated noise in a soft shape, lit from above, fading near the lens. */
const cloudShader = {
  vertexShader: `
    varying vec2 vUv; varying float vSeed; varying float vNear;
    void main() {
      vUv = uv;
      vSeed = instanceColor.r;
      vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      vNear = smoothstep(1.5, 14.0, -mv.z);
    }`,
  fragmentShader: `
    uniform float time; uniform float density; uniform vec3 lit; uniform vec3 shade;
    varying vec2 vUv; varying float vSeed; varying float vNear;
    ${NOISE_GLSL}
    void main() {
      vec2 q = vUv * 2.0 - 1.0;
      float r = length(q * vec2(0.8, 1.25));
      float n = fbm(vUv * 2.4 + vec2(vSeed * 17.0, vSeed * 9.0) + vec2(-time * 0.32, time * 0.06));
      float shape = smoothstep(1.0, 0.2, r) * smoothstep(0.28, 0.72, n + 0.22 * (1.0 - r));
      float light = smoothstep(0.3, 0.85, n) * (0.55 + 0.45 * (0.5 - q.y * 0.5));
      gl_FragColor = vec4(mix(shade, lit, light), shape * density * vNear);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}

type Film = {
  update: (t: number, dt: number) => void
  /**
   * Has the GPU compile every shader the film will use, in parallel and off the page's main thread, before the first
   * frame. Run synchronously inside warm() instead, the compiles blocked the page for seconds before the film began.
   */
  prepare: () => Promise<void>
  /** Draws, unseen, the moments that bring something new into the picture, so no shader compiles mid-film. */
  warm: () => void
  render: () => void
  dispose: () => void
}

/**
 * Photographed sand (Poly Haven 'Sand 02', CC0), laid over the dunes close to the lens: the grain the eye expects to see
 * where the camera skims the ground. Loaded before the film starts; without it the film plays on the generated sand.
 */
type SandDetail = { albedo: THREE.Texture; normal: THREE.Texture }
function loadSandDetail(gl: THREE.WebGLRenderer): Promise<SandDetail | null> {
  const loader = new THREE.TextureLoader()
  const load = (url: string) =>
    loader.loadAsync(url).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.colorSpace = THREE.NoColorSpace
      t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())
      return t
    })
  return Promise.all([load('/intro/sand-detail.webp'), load('/intro/sand-normal.webp')])
    .then(([albedo, normal]) => ({ albedo, normal }))
    .catch(() => null)
}
/** The detail map's mean brightness, so laying it over the sand varies its tone without darkening it. */
const SAND_DETAIL_MEAN = '0.343'
/** The detail's tiling against the dunes' own texture coordinates (7 m a tile): about 2 m a tile, its real scale. */
const SAND_DETAIL_SCALE = '3.27'

/** Adds the photographed grain to the sand material: its relief and its speckle, fading out with distance. */
function addSandDetail(material: THREE.MeshStandardMaterial, detail: SandDetail) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.detailMap = { value: detail.albedo }
    shader.uniforms.detailNormal = { value: detail.normal }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D detailMap; uniform sampler2D detailNormal;
        float detailFade() { return 1.0 - smoothstep(12.0, 70.0, length(vViewPosition)); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= mix(1.0, texture2D(detailMap, vNormalMapUv * ${SAND_DETAIL_SCALE}).r / ${SAND_DETAIL_MEAN}, 0.55 * detailFade());`,
      )
      .replace(
        'mapN.xy *= normalScale;',
        `mapN.xy *= normalScale;
        vec3 dN = texture2D(detailNormal, vNormalMapUv * ${SAND_DETAIL_SCALE}).xyz * 2.0 - 1.0;
        mapN = normalize(vec3(mapN.xy + dN.xy * 0.5 * detailFade(), mapN.z));`,
      )
  }
  material.customProgramCacheKey = () => 'sand-detail'
  material.needsUpdate = true
}

/**
 * Builds the film into the canvas's scene: sky, dunes, the gateway, the Sun and the Moon, the beam and the passage's
 * light, wind-blown sand and the storm, with their lights. Returns the per-frame update and a dispose that frees every
 * GPU resource it made. Imperative by nature, so it lives outside React.
 */
function createFilm({ gl, scene, camera }: RootState, quality: Quality, detail: SandDetail | null): Film {
  const high = quality === 'high'
  const trash: { dispose: () => void }[] = []
  const keep = <X extends { dispose: () => void }>(x: X) => (trash.push(x), x)
  const cam = camera as THREE.PerspectiveCamera
  cam.rotation.order = 'YXZ'
  gl.shadowMap.enabled = true
  gl.shadowMap.type = THREE.PCFShadowMap
  // The Sun's shadow map is redrawn only while the Sun gives light (see update); switching the light's castShadow on and
  // off instead would recompile every shader mid-film.
  gl.shadowMap.autoUpdate = false
  gl.toneMapping = THREE.ACESFilmicToneMapping
  gl.toneMappingExposure = 0.92
  const fog = new THREE.FogExp2(0x000000, 0.002)
  scene.fog = fog
  scene.background = new THREE.Color(0x000000)

  // ---------- sky ----------
  const skyUniforms = {
    top: { value: new THREE.Color() },
    horizon: { value: new THREE.Color() },
    haze: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3() },
    sunColor: { value: new THREE.Color() },
    beadDir: { value: new THREE.Vector3(0, 1, 0) },
    stars: { value: 0 },
    dust: { value: 0 },
    dustColor: { value: new THREE.Color() },
    time: { value: 0 },
    corona: { value: 0 },
    bead: { value: 0 },
  }
  const sky = new THREE.Mesh(
    keep(new THREE.SphereGeometry(100, 48, 24)),
    keep(new THREE.ShaderMaterial({ ...skyShader, uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false })),
  )
  sky.renderOrder = -1
  sky.frustumCulled = false
  scene.add(sky)

  // ---------- the Moon ----------
  // The same apparent size as the Sun, a hair larger, so that when it covers it the cover is total.
  const MOON_DISTANCE = 2400
  const moonRadius = MOON_DISTANCE * Math.tan(DISC * 1.035)
  // 512 across is already finer than the Moon is ever drawn, and a quarter of the start-up work.
  const moonTex = moonTextures(512)
  keep(moonTex.map)
  keep(moonTex.bump)
  const moonLit = new THREE.Color(1.35, 1.32, 1.24)
  const moonDark = new THREE.Color(0.018, 0.015, 0.016)
  const moonMat = keep(new THREE.MeshBasicMaterial({ map: moonTex.map, color: moonLit.clone(), fog: false }))
  const moon = new THREE.Mesh(keep(new THREE.SphereGeometry(moonRadius, 64, 32)), moonMat)
  moon.rotation.set(0.2, 2.6, 0)
  scene.add(moon)
  const haloMat = keep(
    new THREE.ShaderMaterial({
      ...haloShader,
      uniforms: { color: { value: new THREE.Color(0.75, 0.8, 0.95) }, strength: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  )
  const halo = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), haloMat)
  halo.scale.setScalar(moonRadius * 7)
  scene.add(halo)

  // ---------- the dunes ----------
  const ripples = keep(rippleNormal(high ? 256 : 128))
  ripples.wrapS = ripples.wrapT = THREE.RepeatWrapping
  const sand = keep(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.93,
      metalness: 0,
      normalMap: ripples,
      normalScale: new THREE.Vector2(0.55, 0.55),
    }),
  )
  if (detail) addSandDetail(sand, detail)
  const desert = new THREE.Mesh(keep(desertGeometry(high ? 200 : 110, high ? 320 : 170, 2600, VALLEY_X, -40)), sand)
  desert.receiveShadow = true
  desert.castShadow = true
  // The ground along the camera's line and round the gateway, in fine detail.
  const strip = new THREE.Mesh(keep(stripGeometry(high ? 0.7 : 1.4)), sand)
  strip.receiveShadow = true
  scene.add(desert, strip)

  // ---------- the gateway ----------
  const gate = createGateway(high)
  keep(gate)
  scene.add(gate.group)

  // The beam: from the Moon (by the flood, the aligned Sun and Moon) down to the gateway's crown.
  const beamUniforms = {
    color: { value: new THREE.Color(1, 0.72, 0.36) },
    strength: { value: 0 },
    time: { value: 0 },
  }
  const beamMesh = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0)),
    keep(
      new THREE.ShaderMaterial({
        ...beamShader,
        uniforms: beamUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    ),
  )
  beamMesh.frustumCulled = false
  beamMesh.matrixAutoUpdate = false
  scene.add(beamMesh)
  const crown = new THREE.Vector3(0, GATE.height - 0.6, GATE.z)
  const alignDir = new THREE.Vector3(...direction(ALIGN.azimuth, ALIGN.elevation))

  // The passage's light, a sheet across its mouth, just inside.
  const passageUniforms = { strength: { value: 0 }, time: { value: 0 } }
  const passage = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(GATE.passage * 2 + 0.4, GATE.lintel - GATE.sand + 1.2)),
    keep(
      new THREE.ShaderMaterial({
        ...passageShader,
        uniforms: passageUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    ),
  )
  passage.position.set(0, (GATE.lintel + GATE.sand) / 2 - 0.2, GATE.z - GATE.depth / 2 + 0.3)
  passage.visible = false
  scene.add(passage)

  // ---------- light ----------
  const sun = new THREE.DirectionalLight(0xffffff, 0)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(high ? 2048 : 1024)
  Object.assign(sun.shadow.camera, { left: -150, right: 150, top: 150, bottom: -150, near: 1, far: 1200 })
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.6
  scene.add(sun, sun.target)
  const moonLight = new THREE.DirectionalLight(0xa9b6e0, 0)
  scene.add(moonLight, moonLight.target)
  const bounce = new THREE.HemisphereLight(0xffffff, 0xffffff, 0)
  scene.add(bounce)
  // The waking light: where the beam strikes the crown, a glow on the emblem; then, either side, the light running down
  // the carvings, raking across the stone so every incised line stands out as it passes.
  const crownLight = new THREE.PointLight(0xffb45a, 0, 40, 2)
  crownLight.position.set(0, 24, GATE_FRONT + 3)
  const carveLights = [-1, 1].map((s) => {
    const l = new THREE.PointLight(0xffa64a, 0, 30, 2)
    l.position.set(s * 13, 20, GATE_FRONT + 4)
    return l
  })
  // The light pouring out of the passage, onto the sand before it and the stone round it.
  const passageLight = new THREE.PointLight(0xffd08a, 0, 160, 2)
  passageLight.position.set(PASSAGE_LIGHT.x, PASSAGE_LIGHT.y, GATE.z)
  scene.add(crownLight, ...carveLights, passageLight)

  // ---------- wind-blown sand ----------
  const grainCount = high ? 9000 : 3000
  const r = rng(13)
  const gPos = new Float32Array(grainCount * 3)
  const gSeed = new Float32Array(grainCount)
  const gSize = new Float32Array(grainCount)
  for (let i = 0; i < grainCount; i++) {
    gPos.set([(r() - 0.5) * 150, r() ** 1.6, (r() - 0.5) * 150], i * 3)
    gSeed[i] = r()
    gSize[i] = 0.05 + r() ** 2 * 0.2
  }
  const grainGeo = keep(new THREE.BufferGeometry())
  grainGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3))
  grainGeo.setAttribute('seed', new THREE.BufferAttribute(gSeed, 1))
  grainGeo.setAttribute('size', new THREE.BufferAttribute(gSize, 1))
  const grainUniforms = {
    camPos: { value: new THREE.Vector3() },
    // From behind the gateway, out through it and across the camera's line.
    windDir: { value: new THREE.Vector3(0.55, 0, 0.83).normalize() },
    travel: { value: 0 },
    ground: { value: 0 },
    lift: { value: 2 },
    time: { value: 0 },
    pixelRatio: { value: Math.min(gl.getPixelRatio(), 2) },
    grow: { value: 1 },
    color: { value: new THREE.Color() },
    opacity: { value: 0 },
  }
  const grains = new THREE.Points(
    grainGeo,
    keep(new THREE.ShaderMaterial({ ...grainShader, uniforms: grainUniforms, transparent: true, depthWrite: false })),
  )
  grains.frustumCulled = false
  scene.add(grains)

  // ---------- the storm ----------
  // Billows wheeling round the gateway, drawing in on it; and nearer ones either side of the camera's line, for it to
  // fly past as it rushes in.
  const ringCount = high ? 56 : 32
  const pathCount = high ? 26 : 14
  const cloudCount = ringCount + pathCount
  const cloudUniforms = {
    time: { value: 0 },
    density: { value: 0 },
    lit: { value: new THREE.Color() },
    shade: { value: new THREE.Color() },
  }
  const clouds = new THREE.InstancedMesh(
    keep(new THREE.PlaneGeometry(1, 1)),
    keep(new THREE.ShaderMaterial({ ...cloudShader, uniforms: cloudUniforms, transparent: true, depthWrite: false })),
    cloudCount,
  )
  clouds.frustumCulled = false
  const billows = Array.from({ length: cloudCount }, (_, i) => {
    clouds.setColorAt(i, new THREE.Color(r(), 0, 0))
    return {
      ring: i < ringCount,
      angle: r() * Math.PI * 2,
      radius: r(),
      height: r(),
      size: r(),
      drift: 0.7 + r() * 0.6,
      side: r() < 0.5 ? -1 : 1,
      z: GATE_FRONT + 6 + r() * 70,
    }
  })
  clouds.instanceColor!.needsUpdate = true
  scene.add(clouds)

  // ---------- per frame ----------
  const [ta, tb] = [new THREE.Color(), new THREE.Color()]
  const mix = (out: THREE.Color, a: number, b: number, k: number) => out.copy(ta.setHex(a)).lerp(tb.setHex(b), k)
  const sunColor = new THREE.Color()
  const dustColor = new THREE.Color()
  const v = new THREE.Vector3()
  const w = new THREE.Vector3()
  const forward = new THREE.Vector3()
  const side = new THREE.Vector3()
  const facing = new THREE.Vector3()
  const m4 = new THREE.Matrix4()
  const scale = new THREE.Vector3()
  const sunDir = new THREE.Vector3()
  const moonDir = new THREE.Vector3()
  let travel = 0
  let lastYaw = NaN
  let lastPitch = 0
  const motion: Motion = { blurX: 0, blurY: 0, radial: 0, time: 0, rays: { x: 0.5, y: 0.5, strength: 0 } }
  const post = createPost(gl, scene, cam, high)
  const project = (p: THREE.Vector3) => {
    v.copy(p).project(cam)
    return { x: v.x * 0.5 + 0.5, y: v.y * 0.5 + 0.5, ahead: v.z < 1 }
  }

  const update = (t: number, dt: number) => {
    const portrait = gl.domElement.clientWidth < gl.domElement.clientHeight
    const shot = cameraAt(t)
    const fov = (portrait ? 64 : 42) * shot.zoom
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov
      cam.updateProjectionMatrix()
    }
    const [a, b, k] = moodAt(t)
    const s = storm(t)
    const rush = span(t, T.flood, T.impact)

    // The camera, with the storm's buffeting and the shudder of the rush.
    const shake = 0.035 * s + 0.08 * rush ** 2
    cam.position.set(
      shot.x + Math.sin(t * 7.3) * shake + Math.sin(t * 23.1) * shake * 0.4,
      shot.y + Math.sin(t * 9.1) * shake * 0.8 + Math.sin(t * 27.7) * shake * 0.3,
      shot.z,
    )
    cam.rotation.set((shot.pitch * Math.PI) / 180, (-shot.yaw * Math.PI) / 180, (shot.roll * Math.PI) / 180)
    cam.updateMatrixWorld()
    cam.getWorldDirection(forward)
    // The shutter: how far the picture moved this frame, as a smear across the screen.
    const yawR = Math.atan2(forward.x, -forward.z)
    const pitchR = Math.asin(THREE.MathUtils.clamp(forward.y, -1, 1))
    if (dt > 0 && !Number.isNaN(lastYaw)) {
      const vfov = (cam.fov * Math.PI) / 180
      const dYaw = Math.atan2(Math.sin(yawR - lastYaw), Math.cos(yawR - lastYaw))
      const shutter = 0.5 * Math.min(1, 1 / 60 / dt)
      motion.blurX = THREE.MathUtils.clamp((dYaw / (vfov * cam.aspect)) * shutter, -0.03, 0.03)
      motion.blurY = THREE.MathUtils.clamp(((pitchR - lastPitch) / vfov) * shutter, -0.03, 0.03)
      motion.radial = 0.006 * Math.min(1, cameraSpeed(t) / 30) + 0.085 * rush ** 2
    } else {
      motion.blurX = motion.blurY = motion.radial = 0
    }
    motion.time = t
    lastYaw = yawR
    lastPitch = pitchR

    // Sky and haze.
    mix(skyUniforms.top.value, a.top, b.top, k)
    mix(skyUniforms.horizon.value, a.horizon, b.horizon, k)
    mix(skyUniforms.haze.value, a.haze, b.haze, k)
    mix(sunColor, a.sun, b.sun, k)
    mix(dustColor, a.dust, b.dust, k)
    skyUniforms.sunColor.value.copy(sunColor)
    skyUniforms.dustColor.value.copy(dustColor)
    skyUniforms.stars.value = a.stars + (b.stars - a.stars) * k
    skyUniforms.dust.value = Math.min(1, s * 0.85)
    skyUniforms.time.value = t
    sky.position.copy(cam.position)
    fog.color.copy(skyUniforms.haze.value)
    fog.density = 0.0021 + s * 0.0055

    // The Sun: its direction, its light and its long shadows over the stretch between the camera and the gateway.
    const sp = sunAt(t)
    sunDir.set(...direction(sp.azimuth, sp.elevation))
    skyUniforms.sunDir.value.copy(sunDir)
    const lightDir = w.set(...direction(sp.azimuth, Math.max(1.5, sp.elevation)))
    v.set(cam.position.x * 0.5, 0, (cam.position.z + GATE.z) * 0.5)
    sun.target.position.copy(v)
    sun.position.copy(v).addScaledVector(lightDir, 500)
    sun.color.copy(sunColor)
    const covered = eclipse(t)
    const sunI = (a.sunI + (b.sunI - a.sunI) * k) * clamp01((sp.elevation + 3) / 5) * (1 - 0.7 * covered)
    sun.intensity = sunI * (1 - s * 0.6)
    gl.shadowMap.needsUpdate = sun.intensity > 0.05

    // The Moon: rising from behind the gateway, prominent over it, then the dark disc that covers the Sun.
    const mp = moonAt(t)
    moonDir.set(...direction(mp.azimuth, mp.elevation))
    moon.visible = mp.elevation > -DISC_RADIUS * 2
    moon.position.copy(cam.position).addScaledVector(moonDir, MOON_DISTANCE)
    halo.position.copy(cam.position).addScaledVector(moonDir, MOON_DISTANCE - 10)
    halo.lookAt(cam.position)
    const dark = THREE.MathUtils.smoothstep(covered, 0.15, 0.75)
    moonMat.color.copy(moonLit).lerp(moonDark, dark)
    moonMat.color.multiplyScalar(1 - 0.3 * s * (1 - dark))
    haloMat.uniforms.strength!.value = clamp01((mp.elevation + 4) / 6) * (1 - 0.5 * s) * (1 - dark)
    moonLight.position.copy(cam.position).addScaledVector(w.copy(moonDir).setY(Math.max(0.09, moonDir.y)), 400)
    moonLight.target.position.copy(cam.position)
    const moonI = a.moonI + (b.moonI - a.moonI) * k
    moonLight.intensity = moonI
    // The corona while the cover is near total, and the bead of the Sun's surface as its edge comes clear.
    const total = THREE.MathUtils.smoothstep(covered, 0.82, 0.98)
    skyUniforms.corona.value = total * (1 - 0.4 * rush)
    const emerging = span(t, T.flood - 0.1, T.flood + 0.25)
    skyUniforms.bead.value = emerging * (1 + 2.5 * rush)
    skyUniforms.beadDir.value.copy(sunDir).sub(moonDir).normalize().multiplyScalar(DISC).add(moonDir).normalize()

    mix(bounce.color, a.sky, b.sky, k)
    mix(bounce.groundColor, a.sand, b.sand, k)
    bounce.intensity = a.bounce + (b.bounce - a.bounce) * k

    // The gateway's waking light.
    const lightBeam = beam(t)
    const front = carvingFront(t)
    const waking = awaken(t)
    const flood = span(t, T.align - 0.3, T.flood + 0.2)
    gate.update({
      front,
      glow: waking > 0 ? 0.22 + 0.25 * flood : 0,
      emblem: 1.6 * clamp01(lightBeam / 0.45) + 2.6 * flood,
      time: t,
    })
    crownLight.intensity = 60 * clamp01(lightBeam / 0.45) + 140 * flood
    for (const l of carveLights) {
      // Each follows the light down its pylon, a little in front of the stone.
      l.position.y = THREE.MathUtils.clamp(front + 1.2, 2.5, 27)
      l.intensity = waking > 0 && waking < 1 ? 28 * Math.sin(Math.PI * waking) ** 0.5 : 0
      l.intensity += 90 * flood
    }
    const shine = radiance(t)
    passage.visible = shine > 0.001
    passageUniforms.strength.value = shine * 3.2
    passageUniforms.time.value = t
    passageLight.intensity = shine * 1300

    // The beam, turned about its own length to face the lens.
    beamUniforms.strength.value =
      (0.45 * clamp01(lightBeam / 0.45) + 0.45 * Math.max(0, lightBeam - 0.45)) * (1 - 0.6 * rush)
    beamUniforms.time.value = t
    beamMesh.visible = lightBeam > 0.001
    if (beamMesh.visible) {
      const length = 1800
      const width = 0.8 + 2.4 * flood
      facing.copy(cam.position).sub(crown)
      side.crossVectors(moonDir, facing).normalize().multiplyScalar(width)
      facing.crossVectors(side, moonDir).normalize()
      w.copy(moonDir).multiplyScalar(length)
      m4.makeBasis(side, w, facing).setPosition(crown)
      beamMesh.matrix.copy(m4)
      beamMesh.matrixWorld.copy(m4)
    }

    // The shafts of light through the dust: from the corona first, then from the passage as the camera rushes into it.
    const fromSky = project(v.copy(cam.position).addScaledVector(alignDir, 1000))
    const fromSkyAhead = fromSky.ahead
    const skyX = fromSky.x
    const skyY = fromSky.y
    const fromPassage = project(v.set(PASSAGE_LIGHT.x, PASSAGE_LIGHT.y, GATE_FRONT))
    const toPassage = easeInOut(span(t, T.flood, T.flood + 0.45))
    motion.rays.x = THREE.MathUtils.lerp(skyX, fromPassage.x, toPassage)
    motion.rays.y = THREE.MathUtils.lerp(skyY, fromPassage.y, toPassage)
    const skyRays = fromSkyAhead ? 0.9 * total + 1.4 * emerging : 0
    motion.rays.strength = (fromPassage.ahead || toPassage < 0.5 ? 1 : 0) * (skyRays * (1 - toPassage) + 1.5 * shine)

    // Wind-blown sand: a low drift in the breeze, filling the air in the storm.
    const ground = duneHeight(cam.position.x, cam.position.z)
    travel += wind(t) * dt
    grainUniforms.camPos.value.copy(cam.position)
    grainUniforms.travel.value = travel
    grainUniforms.ground.value = ground
    grainUniforms.lift.value = 1.6 + s * 34
    grainUniforms.time.value = t
    grainUniforms.color.value
      .copy(dustColor)
      .multiplyScalar(1.15)
      .lerp(ta.setRGB(1, 0.78, 0.45), 0.5 * flood)
    grainUniforms.opacity.value = 0.38 + s * 0.5
    grainUniforms.grow.value = 1 + s * 1.8

    // The storm: billows wheeling round the stone, closing in; the nearer ones streaming past the lens.
    const approach = stormApproach(t)
    for (let i = 0; i < cloudCount; i++) {
      const bl = billows[i]!
      let size: number
      if (bl.ring) {
        // The wall: an arc of towering dust behind the gateway and round its sides, wheeling slowly, drawing in.
        const angle = Math.PI + (bl.angle / Math.PI - 1) * 1.45 + Math.sin(t * 0.25 * bl.drift + bl.angle) * 0.12
        const radius = (70 + bl.radius * 190) * (1 - 0.4 * approach)
        size = (40 + bl.size * 80) * (0.55 + 0.45 * approach)
        let x = Math.sin(angle) * radius
        const z = GATE.z + Math.cos(angle) * radius
        // Never across the camera's view of the stone: the storm stands round it, not in front of it.
        const clear = GATE.halfWidth + 6 + size * 0.85
        if (z > GATE.z - 30 && Math.abs(x) < clear) x = Math.sign(x || 1) * clear
        v.set(x, GATE.sand + size * 0.3 + bl.height * 34 * approach, z)
      } else {
        // Streams of sand low over the dunes either side of the camera's line, for it to rush past.
        size = 5 + bl.size * 9
        const x = bl.side * (8 + size * 0.85 + ((bl.radius * 30 + travel * 0.25 * bl.drift) % 30))
        v.set(x, duneHeight(x, bl.z) + size * 0.22 + bl.height * 2, bl.z)
      }
      scale.set(size * 1.7, size, 1)
      m4.compose(v, cam.quaternion, scale)
      clouds.setMatrixAt(i, m4)
    }
    clouds.instanceMatrix.needsUpdate = true
    cloudUniforms.time.value = t
    cloudUniforms.density.value = s * (0.55 + 0.4 * approach)
    cloudUniforms.lit.value
      .copy(dustColor)
      .lerp(ta.setHex(0xe7a52e), 0.25 + 0.35 * flood)
      .multiplyScalar(1.5 + 0.8 * flood)
    cloudUniforms.shade.value.copy(dustColor).multiplyScalar(0.42)
  }

  return {
    update,
    prepare: async () => {
      // Without parallel compilation there is nothing to gain: warm() compiles everything just the same.
      if (!gl.extensions.has('KHR_parallel_shader_compile')) return
      const screen = gl.getRenderTarget()
      // The same moments warm() draws (and the opening), as each brings lights or objects that change which shaders
      // are needed. The post target is bound because a shader built for the screen differs from one built for it.
      for (const t of [0, 4.8, 7.9, 8.5]) {
        update(t, 0)
        gl.setRenderTarget(post.target)
        await gl.compileAsync(scene, cam)
      }
      gl.setRenderTarget(screen)
    },
    warm: () => {
      // The Moon and the thread of light; the corona and its shafts; the beam's flood and the passage's light.
      for (const t of [4.8, 7.9, 8.5]) {
        update(t, 0)
        post.render(motion)
      }
    },
    render: () => post.render(motion),
    dispose: () => {
      post.dispose()
      scene.remove(
        sky,
        moon,
        halo,
        desert,
        strip,
        gate.group,
        beamMesh,
        passage,
        sun,
        sun.target,
        moonLight,
        moonLight.target,
        bounce,
        crownLight,
        ...carveLights,
        passageLight,
        grains,
        clouds,
      )
      scene.fog = null
      clouds.dispose()
      trash.forEach((x) => x.dispose())
    },
  }
}

/**
 * Drives the film from the player's clock, once per displayed frame: one time per frame, read once, for the picture and
 * the page alike. From the impact on no 3D frame is drawn; the frame loop only keeps reporting the time, so the player
 * can carry the page in on the same clock.
 */
function Driver({
  film,
  getTime,
  onReady,
  onFrame,
  still,
}: { film: { current: Film | null } } & Omit<DesertSceneProps, 'quality'>) {
  const last = useRef(0)
  const reported = useRef(false)
  // Frame pacing, sampled as the film fades in: a device that cannot keep up at full resolution drops to a lower one
  // once, before the picture is fully up, rather than stuttering through the rest.
  const pace = useRef({ at: 0, frames: 0, total: 0, settled: false })
  // Priority 1: this frame loop draws the picture itself, through the lens and grade.
  useFrame((state) => {
    const f = film.current
    if (!f) return
    const now = still ?? getTime()
    if (still === undefined && reported.current && now >= FILM_END) {
      onFrame?.(now)
      return
    }
    const t = Math.min(now, FILM_END)
    if (!reported.current) f.warm()
    const dt = Math.min(0.05, Math.max(0, t - last.current))
    last.current = t
    f.update(t, dt)
    f.render()
    if (!reported.current) {
      reported.current = true
      requestAnimationFrame(() => onReady())
    } else if (still === undefined) {
      onFrame?.(now)
      const p = pace.current
      const ms = performance.now()
      if (!p.settled && p.at && t > 0.12) {
        p.frames++
        p.total += ms - p.at
        if (p.frames >= 14) {
          p.settled = true
          const dpr = state.viewport.dpr
          if (p.total / p.frames > 24 && dpr > 1) state.setDpr(Math.max(1, dpr * 0.75))
        }
      }
      p.at = ms
    }
  }, 1)
  return null
}

/**
 * Ten seconds from first light over the dunes to the gateway's light, rendered in real time: the celestial gateway.
 * Everything in it is built in the browser, but for the photographed sand grain laid over the near ground.
 */
export default function DesertScene({ getTime, quality, onReady, onFrame, still }: DesertSceneProps) {
  const film = useRef<Film | null>(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      film.current?.dispose()
      film.current = null
    }
  }, [])
  return (
    <Canvas
      dpr={quality === 'high' ? [1, 1.75] : [1, 1.5]}
      // Antialiasing happens in the lens pass (see post), so the canvas itself needs none.
      gl={{ antialias: false, powerPreference: 'high-performance', alpha: false }}
      camera={{ fov: 42, near: 0.25, far: 6000, position: [0, 3, 70] }}
      shadows
      style={{ position: 'absolute', inset: '0' }}
      onCreated={(state) => {
        // Every GPU resource is freed by hand when the film is done (see createFilm's dispose). Forcing the emptied
        // context lost on top of that blocks the page's main thread for up to a second on some GPUs, just as the visitor
        // starts on the homepage; left alone, the browser reclaims it quietly.
        state.gl.forceContextLoss = () => {}
        void loadSandDetail(state.gl).then((detail) => {
          if (!alive.current) return
          const f = createFilm(state, quality, detail)
          // The frame loop only sees the film once its shaders are ready; if preparing fails, warm() still compiles them.
          const start = () => {
            if (alive.current) film.current = f
            else f.dispose()
          }
          f.prepare().then(start, start)
        })
      }}
    >
      <Driver film={film} getTime={getTime} onReady={onReady} onFrame={onFrame} still={still} />
    </Canvas>
  )
}
