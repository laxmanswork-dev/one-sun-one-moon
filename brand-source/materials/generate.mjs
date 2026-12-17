// Generates the ONE SUN ONE MOON material textures: the matte plaster, limewash and mineral finishes behind the site's
// backgrounds. Used through the --material-* variables in app/globals.css.
//
// Each material has two seamless layers:
//   <name>-<version>.webp         the surface: matte relief lit from the top left, mineral grain and aggregate flecks. For solid
//                       backgrounds it is an opaque tile whose average is exactly the palette colour. For the dark
//                       sections, which are gradients, it is instead a pair of translucent maps, <name>-light.webp and
//                       <name>-deep.webp, each a single tone with only its opacity varying, laid over the gradient.
//   <name>-clouds.webp  uneven pigment: broad, soft tonal drift as a translucent overlay, drawn much larger and at an
//                       unrelated size, so the two layers never line up into a visible repeat.
// All variation is made of a slightly lighter and a slightly deeper tone of the material's own colour, balanced so the
// surface's average stays the colour beneath it. Strength, scale and character differ by material.
//
// Run from the project root:  node brand-source/materials/generate.mjs
// Writes public/textures/*.webp

import sharp from 'sharp'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const OUT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/textures')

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

/** Value noise with nx x ny lattice cells across a w x h tile, wrapping at its edges, so it tiles exactly. */
function periodicNoise(w, h, nx, ny, seed) {
  const r = rng(seed)
  const grid = Float32Array.from({ length: nx * ny }, () => r() * 2 - 1)
  const at = (i, j) => grid[(((j % ny) + ny) % ny) * nx + (((i % nx) + nx) % nx)]
  return (x, y) => {
    const fx = (x / w) * nx
    const fy = (y / h) * ny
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
function fbm(w, h, octaves, seed) {
  const layers = octaves.map(([nx, ny, wt], k) => [periodicNoise(w, h, nx, ny, seed + k * 101), wt])
  const total = octaves.reduce((s, [, , wt]) => s + wt, 0)
  return (x, y) => layers.reduce((s, [n, wt]) => s + n(x, y) * wt, 0) / total
}

const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b
function normalise(field) {
  let mean = 0
  for (const v of field) mean += v
  mean /= field.length
  let sd = 0
  for (const v of field) sd += (v - mean) ** 2
  sd = Math.sqrt(sd / field.length) || 1
  for (let i = 0; i < field.length; i++) field[i] = (field[i] - mean) / sd
  return field
}

/**
 * Turns a signed field, in luminance levels (multiplied by strength), into an RGBA overlay of the material's light and
 * deep tones, with lightening and darkening balanced.
 */
function overlay(field, m, strength) {
  const base = lum(m.base)
  const kLight = strength / (lum(m.light) - base)
  const kDeep = strength / (base - lum(m.deep))
  const px = Buffer.alloc(field.length * 4)
  for (let i = 0; i < field.length; i++) {
    const v = field[i]
    const [tone, a] = v >= 0 ? [m.light, v * kLight] : [m.deep, -v * kDeep]
    px[i * 4] = tone[0]
    px[i * 4 + 1] = tone[1]
    px[i * 4 + 2] = tone[2]
    px[i * 4 + 3] = Math.round(Math.min(1, a) * 255)
  }
  return px
}

/** The same field composited onto the base colour: an opaque tile, re-centred so its average is exactly the base. */
function tile(field, m, strength) {
  const px = overlay(field, m, strength)
  const lin = new Float32Array(field.length * 3)
  const sum = [0, 0, 0]
  for (let i = 0; i < field.length; i++) {
    const a = px[i * 4 + 3] / 255
    for (let c = 0; c < 3; c++) {
      const v = m.base[c] + (px[i * 4 + c] - m.base[c]) * a
      lin[i * 3 + c] = v
      sum[c] += v
    }
  }
  const shift = sum.map((v, c) => m.base[c] - v / field.length)
  const out = Buffer.alloc(field.length * 3)
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(255, Math.round(lin[i] + shift[i % 3])))
  return out
}
/** The overlay split into two single-tone opacity maps, which compress far better than one map switching tones. */
function split(field, m, strength) {
  const px = overlay(field, m, strength)
  const light = Buffer.alloc(px.length)
  const deep = Buffer.alloc(px.length)
  for (let i = 0; i < field.length; i++) {
    const isLight = field[i] >= 0
    for (const [buf, tone, on] of [
      [light, m.light, isLight],
      [deep, m.deep, !isLight],
    ]) {
      buf[i * 4] = tone[0]
      buf[i * 4 + 1] = tone[1]
      buf[i * 4 + 2] = tone[2]
      buf[i * 4 + 3] = on ? px[i * 4 + 3] : 0
    }
  }
  return [light, deep]
}

// ---------- the surface ----------
// Every component is normalised and then scaled to a set number of luminance levels (its standard deviation, on the
// 0-255 scale), so each material's character is stated directly and can be checked against the rendered page.
const L = (() => {
  const v = [-0.5, -0.7, 1.4]
  const l = Math.hypot(...v)
  return v.map((c) => c / l)
})()

/** A field sampled from fn over the tile, normalised to mean 0 and sd 1. */
function sample(S, fn) {
  const f = new Float32Array(S * S)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) f[y * S + x] = fn(x, y)
  return normalise(f)
}

function surface(m) {
  const { size: S, seed } = m
  const r = rng(seed + 29)
  const wrap = (v) => ((v % S) + S) % S

  // Relief: soft undulation plus small pits, the plaster's imperfections, lit with a matte (Lambert) light from the top
  // left. No specular at all.
  const reliefNoise = fbm(S, S, m.relief.octaves, seed)
  const height = new Float32Array(S * S)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) height[y * S + x] = reliefNoise(x, y) * m.relief.depth
  for (let k = 0; k < S * S * m.pits.density; k++) {
    const [cx, cy, rad] = [r() * S, r() * S, 0.8 + r() * 1.6]
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const d2 = ((Math.floor(cx) + dx - cx) ** 2 + (Math.floor(cy) + dy - cy) ** 2) / (rad * rad)
        height[wrap(Math.floor(cy) + dy) * S + wrap(Math.floor(cx) + dx)] -= m.pits.depth * Math.exp(-d2)
      }
  }
  const h = (x, y) => height[wrap(y) * S + wrap(x)]
  const relief = sample(S, (x, y) => {
    const dx = (h(x + 1, y) - h(x - 1, y)) / 2
    const dy = (h(x, y + 1) - h(x, y - 1)) / 2
    return (-dx * L[0] - dy * L[1] + L[2]) / Math.hypot(dx, dy, 1)
  })

  // Brush mottling: the soft, uneven patches a limewash brush leaves, each worked in a slightly different direction.
  // Mid-scale noise with its coordinates warped by more noise, so nothing lines up into a grid or a weave.
  const mottle = fbm(S, S, m.strokes.octaves, seed + 3)
  const warpX = fbm(S, S, [[4, 4, 1], [8, 8, 0.5]], seed + 5)
  const warpY = fbm(S, S, [[4, 4, 1], [8, 8, 0.5]], seed + 9)
  const strokes = sample(S, (x, y) => mottle(x + warpX(x, y) * 40, y + warpY(x, y) * 40))

  // Mineral grain: fine, irregular, about a pixel across; a colour variation of the sand in the plaster, not a relief.
  const grainNoise = fbm(S, S, [[S / 2, S / 2, 1], [S / 4, S / 4, 0.6]], seed + 7)
  const grain = sample(S, grainNoise)
  const noise = sample(S, () => r() - 0.5)
  const pigmentNoise = fbm(S, S, [[4, 4, 1], [8, 8, 0.5], [16, 16, 0.25]], seed + 13)
  const pigment = sample(S, pigmentNoise)

  const field = new Float32Array(S * S)
  for (let i = 0; i < field.length; i++) {
    field[i] =
      relief[i] * m.relief.levels +
      strokes[i] * m.strokes.levels +
      grain[i] * m.grain.levels +
      noise[i] * m.noise +
      pigment[i] * m.pigment
  }
  // Aggregate: sparse flecks of mineral, lighter or deeper than the plaster around them.
  for (let k = 0; k < S * S * m.flecks.density; k++) {
    const [x, y] = [Math.floor(r() * S), Math.floor(r() * S)]
    const v = (r() < 0.55 ? 1 : -1) * m.flecks.levels * (0.6 + r() * 0.8)
    field[y * S + x] += v
    if (r() < 0.4) field[y * S + wrap(x + 1)] += v * 0.6
  }
  return field
}

// ---------- clay brushwork (the advertising poster's finish) ----------
// Simulated brushwork rather than noise: a few hundred soft-edged strokes with bristle striations and dry, broken
// ends, laid on a tile that wraps at its edges, with the coats' slight ridges lit by a low, raking light.
const RAKE = (() => {
  const v = [-0.62, -0.5, 0.6]
  const l = Math.hypot(...v)
  return v.map((c) => c / l)
})()
const lerp = ([lo, hi], t) => lo + (hi - lo) * t
const smoothstep = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** Box blur on a wrapping tile, radius r, in place. */
function blur(f, S, r) {
  const tmp = new Float32Array(S * S)
  const n = 2 * r + 1
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      let sum = 0
      for (let k = -r; k <= r; k++) sum += f[y * S + ((x + k + S) % S)]
      tmp[y * S + x] = sum / n
    }
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      let sum = 0
      for (let k = -r; k <= r; k++) sum += tmp[((y + k + S) % S) * S + x]
      f[y * S + x] = sum / n
    }
  return f
}

function brushwork(m) {
  const { size: S, seed } = m
  const b = m.brush
  const r = rng(seed)
  const tone = new Float32Array(S * S)
  const thick = new Float32Array(S * S)
  // Bilinear deposit onto the wrapping tile.
  const deposit = (x, y, t, h) => {
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const fx = x - x0
    const fy = y - y0
    for (const [dx, dy, w] of [
      [0, 0, (1 - fx) * (1 - fy)],
      [1, 0, fx * (1 - fy)],
      [0, 1, (1 - fx) * fy],
      [1, 1, fx * fy],
    ]) {
      const i = ((((y0 + dy) % S) + S) % S) * S + ((((x0 + dx) % S) + S) % S)
      tone[i] += t * w
      thick[i] += h * w
    }
  }
  const strokes = Math.round(((S * S) / (lerp(b.length, 0.5) * lerp(b.width, 0.5))) * b.coats)
  for (let k = 0; k < strokes; k++) {
    const angle = (r() < 0.5 ? b.angles[0] : b.angles[1]) + (r() - 0.5) * b.jitter
    const len = lerp(b.length, r())
    const W = lerp(b.width, r())
    const bend = (r() - 0.5) * b.bend
    const amount = (r() - 0.5) * 2
    const dry = 0.4 + r() * 0.6
    // The bristles: a fine, irregular comb across the brush, giving each stroke its parallel striations.
    const comb = Array.from({ length: Math.ceil(W) + 2 }, () => r())
    for (let i = 1; i < comb.length - 1; i++) comb[i] = (comb[i - 1] + comb[i] * 2 + comb[i + 1]) / 4
    let [x, y] = [r() * S, r() * S]
    const step = 0.8
    for (let s = 0; s < len; s += step) {
      const t = s / len
      const heading = angle + bend * (t - 0.5)
      const [cx, cy] = [Math.cos(heading), Math.sin(heading)]
      x += cx * step
      y += cy * step
      // Pressure: the brush lands softly and runs dry towards the end of the stroke.
      const pressure = smoothstep(0, 0.12, t) * (1 - dry * smoothstep(0.45, 1, t))
      for (let o = -W / 2; o <= W / 2; o += step) {
        const edge = smoothstep(0, W * 0.22, W / 2 - Math.abs(o))
        const bristle = comb[Math.min(comb.length - 1, Math.floor(o + W / 2))]
        const cover = edge * smoothstep(1 - pressure - 0.15, 1 - pressure + 0.15, bristle)
        if (cover <= 0.001) continue
        const ridge = 0.35 + 0.65 * Math.abs(o / (W / 2)) ** 3
        deposit(x - cy * o, y + cx * o, amount * cover * (0.75 + 0.25 * bristle), cover * ridge)
      }
    }
  }
  return { tone, thick }
}

function brushSurface(m) {
  const { size: S, seed } = m
  const { tone, thick } = brushwork(m)
  blur(thick, S, 1)
  const h = (x, y) => thick[(((y % S) + S) % S) * S + (((x % S) + S) % S)] * m.relief.depth
  const relief = sample(S, (x, y) => {
    const dx = (h(x + 1, y) - h(x - 1, y)) / 2
    const dy = (h(x, y + 1) - h(x, y - 1)) / 2
    return (-dx * RAKE[0] - dy * RAKE[1] + RAKE[2]) / Math.hypot(dx, dy, 1)
  })
  const wash = normalise(blur(tone, S, 1))
  const grain = sample(S, fbm(S, S, [[S / 2, S / 2, 1], [S / 4, S / 4, 0.6]], seed + 7))
  const field = new Float32Array(S * S)
  for (let i = 0; i < field.length; i++) field[i] = wash[i] * m.wash + relief[i] * m.relief.levels + grain[i] * m.grain
  return field
}

/** Uneven pigment: organic, swirling clouds (fractal noise with its coordinates warped by more noise). */
function clouds(m) {
  const [W, H] = m.clouds.size
  const n = fbm(W, H, [[3, 2, 1], [6, 4, 0.55], [12, 8, 0.3], [24, 16, 0.15]], m.seed + 41)
  const wx = fbm(W, H, [[2, 2, 1], [4, 3, 0.5]], m.seed + 43)
  const wy = fbm(W, H, [[2, 2, 1], [4, 3, 0.5]], m.seed + 47)
  const field = new Float32Array(W * H)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) field[y * W + x] = n(x + wx(x, y) * W * 0.12, y + wy(x, y) * H * 0.12)
  normalise(field)
  for (let i = 0; i < field.length; i++) field[i] *= m.clouds.levels
  return overlay(field, m, 1)
}

// ---------- the materials ----------
// base: the palette colour (must match app/globals.css); light / deep: the tones its variation is made of.
// Levels are standard deviations on the 0-255 scale. The site's ground and text-carrying cards stay calmer; the
// colour finishes carry more.
const stroke = [[10, 8, 1], [20, 16, 0.55], [40, 32, 0.3]]
const MATERIALS = [
  {
    // Desert Cream: handcrafted limewash. Crossing brush strokes, fine mineral grain, a few pits and flecks.
    name: 'cream',
    base: [244, 235, 221],
    light: [255, 253, 248],
    deep: [200, 178, 148],
    size: 512,
    seed: 101,
    relief: { octaves: [[6, 5, 1], [14, 11, 0.5], [28, 22, 0.25]], depth: 2, levels: 1.4 },
    pits: { density: 0.00022, depth: 1.2 },
    strokes: { octaves: stroke, levels: 2.6 },
    grain: { levels: 2.4 },
    noise: 1,
    pigment: 1.5,
    flecks: { density: 0.003, levels: 9 },
    clouds: { size: [480, 360], levels: 3.2 },
  },
  {
    // Sand: the same plaster family, a little more worked, for panels and closing sections.
    name: 'sand',
    base: [235, 220, 197],
    light: [252, 244, 230],
    deep: [190, 162, 124],
    size: 512,
    seed: 211,
    relief: { octaves: [[8, 4, 1], [18, 9, 0.55], [36, 16, 0.3]], depth: 2.6, levels: 2 },
    pits: { density: 0.00016, depth: 1.3 },
    strokes: { octaves: stroke, levels: 2.4 },
    grain: { levels: 2.8 },
    noise: 1.1,
    pigment: 1.8,
    flecks: { density: 0.0022, levels: 7 },
    clouds: { size: [440, 340], levels: 3.4 },
  },
  {
    // Ivory: cards that carry text. Fine microcement, kept calm for reading.
    name: 'ivory',
    base: [250, 245, 236],
    light: [255, 254, 251],
    deep: [218, 202, 178],
    size: 384,
    seed: 307,
    relief: { octaves: [[5, 5, 1], [11, 11, 0.4]], depth: 1.2, levels: 0.8 },
    pits: { density: 0.00015, depth: 1 },
    strokes: { octaves: stroke, levels: 1.4 },
    grain: { levels: 1.6 },
    noise: 0.8,
    pigment: 1,
    flecks: { density: 0.002, levels: 6 },
    clouds: { size: [400, 320], levels: 2 },
  },
  {
    // Burnt Sienna: warm clay plaster, a slightly coarser grain and visible pigment.
    name: 'sienna',
    base: [185, 74, 36],
    light: [218, 116, 74],
    deep: [122, 40, 16],
    size: 512,
    seed: 401,
    relief: { octaves: [[10, 5, 1], [22, 11, 0.55], [44, 20, 0.3]], depth: 3, levels: 2.6 },
    pits: { density: 0.0003, depth: 1.6 },
    strokes: { octaves: stroke, levels: 2 },
    grain: { levels: 3 },
    noise: 1.2,
    pigment: 2.4,
    flecks: { density: 0.004, levels: 10 },
    clouds: { size: [440, 340], levels: 4 },
  },
  {
    // Blood Orange: a rich, deep mineral finish, the same family as the manifesto ribbon's terracotta.
    name: 'blood',
    base: [142, 36, 27],
    light: [180, 66, 50],
    deep: [88, 16, 10],
    size: 512,
    seed: 503,
    relief: { octaves: [[10, 5, 1], [22, 11, 0.55], [44, 20, 0.3]], depth: 3, levels: 2.4 },
    pits: { density: 0.0003, depth: 1.6 },
    strokes: { octaves: stroke, levels: 1.8 },
    grain: { levels: 2.6 },
    noise: 1.1,
    pigment: 2.2,
    flecks: { density: 0.0035, levels: 9 },
    clouds: { size: [440, 340], levels: 3.6 },
  },
  {
    // Sun Gold: a muted, natural pigment wash. Soft and matte; no metallic sheen on large surfaces.
    name: 'gold',
    base: [231, 165, 46],
    light: [246, 200, 104],
    deep: [186, 120, 26],
    size: 512,
    seed: 601,
    relief: { octaves: [[7, 6, 1], [16, 12, 0.5]], depth: 2, levels: 1.4 },
    pits: { density: 0.0002, depth: 1.2 },
    strokes: { octaves: stroke, levels: 2.4 },
    grain: { levels: 2.2 },
    noise: 1,
    pigment: 2.4,
    flecks: { density: 0.0025, levels: 8 },
    clouds: { size: [440, 340], levels: 4 },
  },
  {
    // Espresso and the dark sections (all gradients, so this one is an overlay): a dark mineral microcement. Light
    // aggregate shows best on dark ground, so the flecks carry more of the character here.
    name: 'espresso',
    overlay: true,
    base: [38, 23, 20],
    light: [86, 60, 50],
    deep: [12, 7, 5],
    size: 512,
    seed: 701,
    relief: { octaves: [[7, 5, 1], [16, 11, 0.5], [32, 22, 0.25]], depth: 2.4, levels: 1.6 },
    pits: { density: 0.0002, depth: 1.2 },
    strokes: { octaves: stroke, levels: 1.2 },
    grain: { levels: 1.8 },
    noise: 0.8,
    pigment: 1.2,
    flecks: { density: 0.0022, levels: 7 },
    clouds: { size: [440, 340], levels: 2.4 },
  },
  {
    // Blood Orange clay: brushed clay plaster with a broad, flat stroke. Only the advertising poster uses it.
    name: 'blood-clay',
    technique: 'brushwork',
    base: [142, 36, 27],
    light: [180, 66, 50],
    deep: [88, 16, 10],
    size: 768,
    seed: 503,
    brush: { angles: [-0.25, 0.3], jitter: 0.7, bend: 0.7, length: [140, 320], width: [70, 160], coats: 5 },
    wash: 3.6,
    relief: { depth: 3.2, levels: 2.2 },
    grain: 1.1,
    clouds: { size: [440, 340], levels: 3.2 },
  },
]

// Encoding: high colour quality keeps the low-contrast grain that ordinary settings smooth away (the script reports how
// much survives); opacity maps tolerate much lower quality without visible loss.
const ENCODE = { quality: 95, alphaQuality: 40, effort: 6 }
// Part of every file name. Bump it whenever the textures change, so browsers fetch the new files instead of serving
// cached copies, and update the --material-* paths in app/globals.css to match.
const VERSION = 'v2'

mkdirSync(OUT_DIR, { recursive: true })
for (const m of MATERIALS) {
  const field = m.technique === 'brushwork' ? brushSurface(m) : surface(m)
  const S = m.size
  const files = m.overlay
    ? split(field, m, 1).map((px, k) => [`${m.name}-${k ? 'deep' : 'light'}-${VERSION}.webp`, px, 4, S, S])
    : [[`${m.name}-${VERSION}.webp`, tile(field, m, 1), 3, S, S]]
  files.push([`${m.name}-clouds-${VERSION}.webp`, clouds(m), 4, ...m.clouds.size])
  for (const [file, px, channels, w, h] of files) {
    const raw = { raw: { width: w, height: h, channels } }
    const opts = process.env.Q ? JSON.parse(process.env.Q) : ENCODE
    const buf = await sharp(px, raw).webp(opts).toBuffer()
    // How much of the texture survived encoding: low-contrast grain is the first thing a lossy encoder smooths away.
    const sd = async (input, o) => (await sharp(input, o).stats()).channels.map((c) => c.stdev)
    const [before, after] = [await sd(px, raw), await sd(buf)]
    const kept = Math.min(...before.map((b, c) => (b > 0.05 ? after[c] / b : 1)))
    if (!process.env.Q) await sharp(buf).toFile(path.join(OUT_DIR, file))
    console.log(`${file}: ${w} x ${h}, ${(buf.length / 1024).toFixed(1)} KB, detail kept ${(kept * 100).toFixed(0)}%`)
  }
}
