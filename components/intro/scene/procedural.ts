import * as THREE from 'three'

/*
 * Everything the intro draws is generated here, in the browser: no image or model files. Deterministic (seeded), so
 * the desert and the Moon look the same on every visit.
 */

export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------- value noise (2D, smooth) ----------
const PERM = (() => {
  const r = rng(7)
  const p = Array.from({ length: 256 }, (_, i) => i)
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[p[i], p[j]] = [p[j]!, p[i]!]
  }
  return Uint8Array.from([...p, ...p])
})()
const GRAD = Float32Array.from({ length: 256 }, (_, i) => (PERM[i]! / 255) * 2 - 1)
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)

/** Smooth value noise in [-1, 1]. */
export function noise2(x: number, y: number) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const X = xi & 255
  const Y = yi & 255
  const v = (i: number, j: number) => GRAD[PERM[(X + i) & 255]! ^ PERM[(Y + j) & 255]!]!
  const u = fade(xf)
  const w = fade(yf)
  const a = v(0, 0) + (v(1, 0) - v(0, 0)) * u
  const b = v(0, 1) + (v(1, 1) - v(0, 1)) * u
  return a + (b - a) * w
}

export function fbm(x: number, y: number, octaves = 5, gain = 0.5) {
  let sum = 0
  let amp = 1
  let norm = 0
  let f = 1
  for (let o = 0; o < octaves; o++) {
    sum += noise2(x * f, y * f) * amp
    norm += amp
    amp *= gain
    f *= 2.03
  }
  return sum / norm
}

// ---------- the Moon ----------
/** A crater's height profile: a bowl, a raised rim, and ejecta fading outwards. r is distance / radius. */
function craterProfile(r: number) {
  if (r < 1) return (r * r - 1) * 0.55 + 0.12 * r ** 6 // bowl, steepening to the rim
  if (r < 2.2) return 0.12 * Math.exp(-((r - 1) * (r - 1)) * 4.5) // rim and ejecta
  return 0
}

// ---------- textures ----------
function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

/**
 * The Moon seen from space: an equirectangular albedo map (grey highlands, darker maria, bright crater rays) and a
 * matching height map for relief.
 */
export function moonTextures(width: number) {
  const W = width
  const H = width / 2
  const height = new Float32Array(W * H)
  const albedo = new Float32Array(W * H)
  const r = rng(11)
  // Sample noise on the sphere so the map has no seam.
  const sphere = (u: number, v: number): [number, number, number] => {
    const lon = u * Math.PI * 2
    const lat = (v - 0.5) * Math.PI
    return [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)]
  }
  const n3 = (p: [number, number, number], s: number, o = 4) =>
    (fbm(p[0] * s + 3, p[1] * s, o) + fbm(p[1] * s - 7, p[2] * s, o) + fbm(p[2] * s, p[0] * s + 11, o)) / 3
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = sphere(x / W, y / H)
      const maria = Math.max(0, n3(p, 1.4, 4) * 2.2 - 0.15)
      const i = y * W + x
      albedo[i] = 0.62 - maria * 0.32 + n3(p, 9, 3) * 0.06
      height[i] = n3(p, 6, 5) * 0.3 - maria * 0.2
    }
  // Craters, drawn in map space with their width corrected for latitude.
  for (let k = 0; k < (W >= 1024 ? 2400 : 900); k++) {
    const cu = r()
    const cv = 0.08 + r() * 0.84
    const rad = (0.002 + 0.03 * r() ** 5) * W
    const lat = (cv - 0.5) * Math.PI
    const sx = 1 / Math.max(0.2, Math.cos(lat))
    const rays = r() < 0.06
    const reach = rad * (rays ? 5 : 2.2)
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach * sx; dx <= reach * sx; dx++) {
        const px = Math.round(cu * W + dx)
        const py = Math.round(cv * H + dy)
        if (py < 0 || py >= H) continue
        const i = py * W + (((px % W) + W) % W)
        const rr = Math.hypot(dx / sx, dy) / rad
        height[i] = (height[i] ?? 0) + craterProfile(rr) * 0.9
        if (rr < 1) albedo[i] = (albedo[i] ?? 0) - 0.05 * (1 - rr)
        else if (rr < 1.4) albedo[i] = (albedo[i] ?? 0) + 0.06
        if (rays && rr > 1 && rr < 5 && r() < 0.3) albedo[i] = (albedo[i] ?? 0) + 0.05 * (1 - rr / 5)
      }
  }
  const toTexture = (data: Float32Array, lo: number, hi: number, srgb: boolean) => {
    const c = canvas(W, H)
    const ctx = c.getContext('2d')!
    const img = ctx.createImageData(W, H)
    for (let i = 0; i < W * H; i++) {
      const v = Math.round(Math.min(1, Math.max(0, (data[i]! - lo) / (hi - lo))) * 255)
      img.data[i * 4] = v
      img.data[i * 4 + 1] = v
      img.data[i * 4 + 2] = Math.round(v * 0.97)
      img.data[i * 4 + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.anisotropy = 4
    return t
  }
  return { map: toTexture(albedo, 0, 1, true), bump: toTexture(height, -0.6, 0.5, false) }
}

/** Value noise on a lattice of `cells` x `cells` that wraps over a tile of `size` pixels: seamless and isotropic. */
function tileNoise(size: number, cells: number, seed: number) {
  const r = rng(seed)
  const lattice = Float32Array.from({ length: cells * cells }, () => r() * 2 - 1)
  const at = (i: number, j: number) =>
    lattice[(((j % cells) + cells) % cells) * cells + (((i % cells) + cells) % cells)]!
  return (x: number, y: number) => {
    const fx = (x / size) * cells
    const fy = (y / size) * cells
    const i = Math.floor(fx)
    const j = Math.floor(fy)
    const u = fade(fx - i)
    const v = fade(fy - j)
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * u
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u
    return a + (b - a) * v
  }
}
/** Fractal sum of tiling noise, from `cells` upwards in octaves. */
function tileFbm(size: number, cells: number, octaves: number, seed: number, gain = 0.5) {
  const layers = Array.from({ length: octaves }, (_, o) => tileNoise(size, cells * 2 ** o, seed + o * 31))
  return (x: number, y: number) => {
    let sum = 0
    let amp = 1
    let norm = 0
    for (const layer of layers) {
      sum += layer(x, y) * amp
      norm += amp
      amp *= gain
    }
    return sum / norm
  }
}

/** A tiling normal map from a height function sampled on a wrapping grid. */
function normalMap(size: number, heightAt: (x: number, y: number) => number, strength: number) {
  const h = new Float32Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = heightAt(x, y)
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)]!
  const c = canvas(size, size)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength
      const l = Math.hypot(dx, dy, 1)
      const i = (y * size + x) * 4
      img.data[i] = Math.round((-dx / l) * 127.5 + 127.5)
      img.data[i + 1] = Math.round((dy / l) * 127.5 + 127.5)
      img.data[i + 2] = Math.round((1 / l) * 127.5 + 127.5)
      img.data[i + 3] = 255
    }
  ctx.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.NoColorSpace
  return t
}

/** Wind ripples in the sand: fine parallel crests across the wind, wandering a little, tiled across the dunes. */
export function rippleNormal(size: number) {
  const warp = tileFbm(size, 4, 3, 61, 0.5)
  const grain = tileNoise(size, size / 2, 73)
  const rows = 22
  return normalMap(
    size,
    (x, y) => {
      const s = (x / size) * rows + warp(x, y) * 1.6
      const p = s - Math.floor(s)
      // Asymmetric, like real ripples: a long gentle rise and a short steep fall.
      const ripple = p < 0.75 ? p / 0.75 : (1 - p) / 0.25
      return ripple * 0.9 + grain(x, y) * 0.12
    },
    1.4,
  )
}

// ---------- the dunes ----------
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}
/** One dune's cross-section, 0-1 over a wavelength: a long windward slope to a sharp crest, then a steep slip face. */
function duneProfile(s: number) {
  const p = s - Math.floor(s)
  if (p < 0.72) {
    // Windward: a long rise that rounds over into the crest.
    const x = p / 0.72
    return x * x * (1.6 - 0.6 * x)
  }
  // Slip face: a steep fall from the crest, easing out at its foot.
  return 0.5 + 0.5 * Math.cos(Math.PI * ((p - 0.72) / 0.28))
}

/** The camera's line: a broad valley between the dunes, running towards -z, straight at the gateway. */
export const VALLEY_X = 0

/**
 * The gateway, metres: two battered pylons either side of a tall passage, crossed by a lintel, facing the camera (+z).
 * Its stone stands on y = 0; the sand has drifted over its foot, deep behind it and at its sides, shallow in front of
 * the passage. Everything that builds or frames it reads from here.
 */
export const GATE = {
  /** The middle of its depth. */
  z: -110,
  /** Front to back, at the foot. */
  depth: 11,
  /** The pylons' outer faces, at the foot, either side of the centre line. */
  halfWidth: 21.6,
  /** Half the passage's width. */
  passage: 4.6,
  /** The pylons' height, to the top of their cornices. */
  height: 31.4,
  /** The underside of the lintel: the passage's height. */
  lintel: 18.5,
  /** The sand's level in the passage. */
  sand: 1.9,
} as const
/** The gateway's front face, at its foot. */
export const GATE_FRONT = GATE.z + GATE.depth / 2

/** The sand drifted against the gateway, and how much of the ground near it is that drift rather than open dunes. */
function gateSite(x: number, z: number) {
  const dx = Math.max(0, Math.abs(x) - GATE.halfWidth)
  const dz = Math.max(0, Math.abs(z - GATE.z) - GATE.depth / 2)
  const d = Math.hypot(dx, dz)
  // The wind has come from behind it for centuries: the drift is deepest there, banked high against its outer sides,
  // and kept low in front of the passage, where the wind funnels through and scours the sand away.
  const behind = smooth(GATE.z + 4, GATE.z - 26, z)
  const scour = (1 - smooth(5, 15, Math.abs(x))) * smooth(GATE.z - 2, GATE.z + 9, z)
  const n = fbm(x * 0.045 + 3.1, z * 0.045 - 1.7, 3)
  const bank = (2.4 + 5.8 * behind + 2.2 * n + 1.8 * smooth(8, 20, Math.abs(x))) * (1 - 0.8 * scour)
  return { height: GATE.sand + bank * Math.exp(-d / 13), weight: 1 - smooth(28, 95, d) }
}

/**
 * Ground height at (x, z), metres. Great transverse dunes whose crests cross the view and wander, with smaller dunes and
 * undulation over them. Lower and gentler along the valley the camera follows; full giants out to the sides and on the
 * far horizon, behind which the Sun rises and sets.
 */
export function duneHeight(x: number, z: number) {
  const wx = x + fbm(x * 0.0035 + 5, z * 0.0035, 3) * 70
  const wz = z + fbm(x * 0.0035, z * 0.0035 - 9, 3) * 70
  // Fine detail fades with distance from the camera's path: far off, dunes read as long smooth crests, never jagged.
  const detail = 1 - smooth(260, 700, Math.hypot(x - VALLEY_X, z + 20))
  const big = duneProfile(wz * 0.0105 + fbm(x * 0.002, z * 0.002, 2) * 1.6)
  const mid = duneProfile(wz * 0.029 + wx * 0.011 + 3.1)
  const small = duneProfile(wx * 0.055 + wz * 0.075)
  const h = big * 28 + (mid * 7 + fbm(x * 0.01, z * 0.01, 4) * 3.5) * (0.25 + 0.75 * detail) + small * 1.1 * detail
  // The valley: nearly flat along the camera's line, low dunes either side, the giants further out.
  const off = Math.abs(x - VALLEY_X)
  const valley = 0.12 + 0.18 * smooth(10, 30, off) + 0.7 * smooth(22, 150, off)
  // Beyond the gateway the dunes grow again, though never so high as to hide the low Sun behind them.
  const horizon = 0.75 * smooth(-170, -420, z)
  const site = gateSite(x, z)
  const near = h * Math.max(valley, horizon) * (1 - site.weight) + site.height * site.weight
  // Far off, the dunes merge into long, broad swells: smooth sweeping crests on the skyline, never a jagged range
  // (no fine noise out there, which the coarse distant ground would sample into spikes).
  const far = smooth(550, 1200, Math.hypot(x - VALLEY_X, z + 20))
  const swell =
    duneProfile(wz * 0.0024 + fbm(x * 0.0009, z * 0.0009, 2) * 1.2) * 46 + fbm(x * 0.0016, z * 0.0016, 2) * 12
  return near + (swell - near) * far
}

/** Vertex colour of the sand: paler on the crests, deeper and redder in the hollows. */
const CREST = new THREE.Color(0xd9a066)
const HOLLOW = new THREE.Color(0xa8623a)
function sandColor(out: THREE.Color, x: number, z: number, h: number) {
  return out.copy(HOLLOW).lerp(CREST, Math.min(1, Math.max(0, h / 26 + fbm(x * 0.02, z * 0.02, 3) * 0.25)))
}

/**
 * The ground in fine detail: a strip along the camera's line, from its start to past the gateway, wide enough for the
 * drifts at the gateway's sides, where the low camera sees the sand up close. Under it, the coarser desert sinks out of
 * sight (see desertGeometry), so the two never flicker against each other and never leave a gap.
 */
export const STRIP = { x0: VALLEY_X - 62, x1: VALLEY_X + 62, z0: -175, z1: 105 } as const

export function stripGeometry(cell: number) {
  const nx = Math.round((STRIP.x1 - STRIP.x0) / cell)
  const nz = Math.round((STRIP.z1 - STRIP.z0) / cell)
  const positions = new Float32Array((nx + 1) * (nz + 1) * 3)
  const colors = new Float32Array((nx + 1) * (nz + 1) * 3)
  const uvs = new Float32Array((nx + 1) * (nz + 1) * 2)
  const indices: number[] = []
  const c = new THREE.Color()
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = STRIP.x0 + ((STRIP.x1 - STRIP.x0) * i) / nx
      const z = STRIP.z0 + ((STRIP.z1 - STRIP.z0) * j) / nz
      const h = duneHeight(x, z)
      const k = j * (nx + 1) + i
      positions.set([x, h, z], k * 3)
      sandColor(c, x, z, h)
      colors.set([c.r, c.g, c.b], k * 3)
      uvs.set([x / 7, z / 7], k * 2)
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i
      const b = a + nx + 1
      indices.push(a, b, a + 1, a + 1, b, b + 1)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}
/** Inside the strip, clear of its edges: there the strip alone is the ground. */
const insideStrip = (x: number, z: number) =>
  x > STRIP.x0 + 1 && x < STRIP.x1 - 1 && z > STRIP.z0 + 1 && z < STRIP.z1 - 1

/**
 * The desert as a disc of rings spaced ever wider with distance: fine detail near the camera's path, coarse out at
 * the horizon. Vertex colours give the sand its tone: paler on the crests, deeper and redder in the hollows.
 */
export function desertGeometry(rings: number, segments: number, radius: number, cx: number, cz: number) {
  const positions: number[] = []
  const colors: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const c = new THREE.Color()
  const radiusAt = (i: number) => (radius * (Math.exp((i / rings) * 4.6) - 1)) / (Math.exp(4.6) - 1)
  for (let i = 0; i <= rings; i++) {
    const rr = radiusAt(i)
    const count = i === 0 ? 1 : segments
    for (let j = 0; j < count; j++) {
      const a = (j / segments) * Math.PI * 2
      const x = cx + Math.cos(a) * rr
      const z = cz + Math.sin(a) * rr
      const h = duneHeight(x, z)
      // Under the strip, sink below it: the strip is the ground there, and the desert meets it at its edges.
      positions.push(x, insideStrip(x, z) ? h - 0.7 : h, z)
      sandColor(c, x, z, h)
      colors.push(c.r, c.g, c.b)
      uvs.push(x / 7, z / 7)
    }
  }
  const tri = (a: number, b: number, d: number) => indices.push(a, b, d)
  for (let j = 0; j < segments; j++) tri(0, 1 + ((j + 1) % segments), 1 + j)
  for (let i = 1; i < rings; i++) {
    const a0 = 1 + (i - 1) * segments
    const b0 = 1 + i * segments
    for (let j = 0; j < segments; j++) {
      const j1 = (j + 1) % segments
      tri(a0 + j, a0 + j1, b0 + j)
      tri(a0 + j1, b0 + j1, b0 + j)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}
