// Generates the matte terracotta plaster texture behind the manifesto ribbon (PillarsBand).
//
// A seamless tile, built in layers over the brand's Blood Orange (#8e241b):
//   1. uneven pigment: broad, soft shifts in tone, as when mineral pigment is worked into plaster by hand;
//   2. trowel relief: long, shallow, horizontal undulations, lit from the top left with a purely matte (Lambert)
//      response, so the surface reads as tactile without any sheen;
//   3. mineral grain: fine, irregular grain lit the same way;
//   4. aggregate: sparse, tiny lighter and darker flecks of mineral;
//   5. a whisper of per-pixel matte noise.
// Every layer is periodic over the tile, so it repeats without a seam, and the result is balanced so the tile's
// average colour stays the brand red.
//
// Run from the project root:  node brand-source/terracotta/generate.mjs
// Writes public/textures/terracotta-band.webp (drawn at 2x: shown at half its pixel size in CSS).

import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const W = 1536 // shown at 768 x 128 CSS px
const H = 256
const BASE = [142, 36, 27] // #8e241b
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/textures/terracotta-band.webp')

// ---------- deterministic randomness and periodic noise ----------
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10)

/** Value noise on a lattice of nx x ny cells across the tile, wrapping at its edges, so it tiles exactly. */
function periodicNoise(nx, ny, seed) {
  const r = rng(seed)
  const grid = Float32Array.from({ length: nx * ny }, () => r() * 2 - 1)
  const at = (i, j) => grid[((j % ny) + ny) % ny * nx + (((i % nx) + nx) % nx)]
  return (x, y) => {
    const fx = (x / W) * nx
    const fy = (y / H) * ny
    const i = Math.floor(fx)
    const j = Math.floor(fy)
    const u = smooth(fx - i)
    const v = smooth(fy - j)
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * u
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u
    return a + (b - a) * v
  }
}
/** Fractal sum of periodic noise: octaves of [nx, ny, weight]. */
function fbm(octaves, seed) {
  const layers = octaves.map(([nx, ny, w], k) => [periodicNoise(nx, ny, seed + k * 101), w])
  const total = octaves.reduce((s, [, , w]) => s + w, 0)
  return (x, y) => layers.reduce((s, [n, w]) => s + n(x, y) * w, 0) / total
}

// ---------- the layers ----------
// Lattice counts must divide evenly into the tile for it to wrap; W/H = 6, so x counts are larger for round features.
const pigment = fbm([[3, 1, 1], [6, 2, 0.6], [12, 3, 0.35]], 11)
const pigmentWarm = fbm([[4, 1, 1], [9, 2, 0.5]], 23)
// Trowel relief: stretched horizontally (few x cells per y cell), as a plasterer's strokes run along the wall.
const trowel = fbm([[12, 6, 1], [24, 10, 0.55], [48, 16, 0.3]], 37)
// Mineral grain: fine and close to isotropic.
const grain = fbm([[256, 48, 1], [512, 96, 0.5]], 53)

const r = rng(71)
const height = new Float32Array(W * H)
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) height[y * W + x] = trowel(x, y) * 4.6 + grain(x, y) * 0.75
}

// Matte lighting: the slope of the height field gives a normal, lit by a soft light from the top left.
const L = (() => {
  const v = [-0.5, -0.7, 1.4]
  const l = Math.hypot(...v)
  return v.map((c) => c / l)
})()
const flat = L[2]
const h = (x, y) => height[(((y % H) + H) % H) * W + (((x % W) + W) % W)]

const shade = new Float32Array(W * H)
const tone = new Float32Array(W * H)
const warm = new Float32Array(W * H)
let sumShade = 0
let sumTone = 0
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const dx = (h(x + 1, y) - h(x - 1, y)) / 2
    const dy = (h(x, y + 1) - h(x, y - 1)) / 2
    const n = [-dx, -dy, 1]
    const nl = Math.hypot(...n)
    const lambert = (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / nl
    const i = y * W + x
    shade[i] = 1 + (lambert - flat) * 1.0
    tone[i] = 1 + pigment(x, y) * 0.26
    warm[i] = pigmentWarm(x, y)
    sumShade += shade[i]
    sumTone += tone[i]
  }
}
const meanShade = sumShade / (W * H)
const meanTone = sumTone / (W * H)

// Aggregate: sparse flecks of mineral, a touch lighter or darker than the plaster around them. Each is 2 x 2 tile
// pixels, one CSS pixel, so it survives being drawn at half size on standard screens.
const fleck = new Float32Array(W * H)
for (let k = 0; k < W * H * 0.0035; k++) {
  const x = Math.floor(r() * W)
  const y = Math.floor(r() * H)
  const v = (r() < 0.5 ? -1 : 1) * (0.06 + r() * 0.08)
  for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) fleck[((y + oy) % H) * W + ((x + ox) % W)] += v
}

const lin = new Float32Array(W * H * 3)
const sum = [0, 0, 0]
for (let i = 0; i < W * H; i++) {
  const s = (shade[i] / meanShade) * (tone[i] / meanTone) * (1 + fleck[i] + (r() - 0.5) * 0.035)
  // Pigment also drifts slightly in hue: towards burnt sienna in places, towards a deeper oxide red in others.
  const w = warm[i] * 0.06
  const rgb = [BASE[0] * s * (1 + w * 0.4), BASE[1] * s * (1 + w * 1.6), BASE[2] * s * (1 + w * 0.6)]
  for (let c = 0; c < 3; c++) sum[c] += rgb[c]
  rgb.forEach((v, c) => (lin[i * 3 + c] = v))
}
// Re-centre on the brand red, so the panel reads as exactly the same colour from a distance.
const gain = sum.map((v, c) => BASE[c] / (v / (W * H)))
const px = Buffer.alloc(W * H * 3)
for (let i = 0; i < W * H; i++) {
  for (let c = 0; c < 3; c++) px[i * 3 + c] = Math.max(0, Math.min(255, Math.round(lin[i * 3 + c] * gain[c])))
}

const raw = sharp(px, { raw: { width: W, height: H, channels: 3 } })
// Quality 92: lower settings smooth away the fine grain, which is the point of the texture.
const info = await raw.webp({ quality: 92, effort: 6, smartSubsample: true }).toFile(OUT)
console.log(`${path.relative(process.cwd(), OUT)}: ${W} x ${H}, ${(info.size / 1024).toFixed(1)} KB`)
