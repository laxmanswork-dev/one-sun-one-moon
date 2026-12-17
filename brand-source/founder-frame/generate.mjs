// Generates the ONE SUN ONE MOON founder portrait frame (frame.svg).
// Every gold surface is shaded from a single studio light: the moulding profile is a height
// function, its slope gives a surface normal, and each normal is lit (diffuse + specular +
// occlusion in the recesses). Art Deco linework is engraved into the moulding's flat band.
// Drawn on the website's founder-frame canvas (352 x 550, photo window at x 32-320, y 59-491),
// at 3.2 design units per canvas unit, so the result drops straight over the existing photographs.
// Run: node generate.mjs  →  frame.svg (presentation, on black) and frame-transparent.svg (for the site)
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const U = 3.2
const W = 352 * U
const H = 550 * U
const CX = W / 2
const OUTPUT = { width: 352 * 3, height: 550 * 3 }

// Frame geometry: the site's 2:3 photo window inside a moulding of constant width T.
const T = 96
const IN = { x0: 32 * U, y0: 59 * U, x1: 320 * U, y1: 491 * U }
const OUT = { x0: IN.x0 - T, y0: IN.y0 - T, x1: IN.x1 + T, y1: IN.y1 + T }

// ---------- lighting ----------
const norm = ([x, y, z]) => {
  const l = Math.hypot(x, y, z)
  return [x / l, y / l, z / l]
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const LIGHT = norm([-0.55, -0.8, 0.95]) // from the top left, towards the viewer
const HALF = norm([LIGHT[0], LIGHT[1], LIGHT[2] + 1])

// Metal: little diffuse, mostly reflection — a broad softbox lobe plus a tight specular.
function shade(n, ao = 1) {
  const d = Math.max(0, dot(n, LIGHT))
  const h = Math.max(0, dot(n, HALF))
  // Matte: mostly diffuse, a wide soft sheen, no sharp specular.
  if (BLACK) return ao * (0.12 + 0.75 * d + 0.3 * Math.pow(h, 4))
  // Reflection kept ~13% below full polish for an aged, brushed finish.
  return ao * (0.07 + 0.34 * d + 0.71 * Math.pow(h, 8)) + 0.46 * Math.pow(h, 70)
}

// Antique champagne gold: deep bronze in the recesses, warm brass, pale champagne highlights.
// Finish: `node generate.mjs` antique brass, `node generate.mjs white` porcelain white, `node generate.mjs black` matte black.
const FINISH = process.argv[2] || 'brass'
const WHITE = FINISH === 'white'
const BLACK = FINISH === 'black'
// Matte black: soft charcoal light on the raised carving, no polish.
const BLACK_RAMP = [
  [0.0, [5, 5, 5]],
  [0.15, [12, 12, 11]],
  [0.32, [22, 21, 20]],
  [0.5, [33, 32, 30]],
  [0.68, [46, 44, 42]],
  [0.86, [62, 60, 57]],
  [1.05, [80, 77, 73]],
  [1.4, [104, 100, 95]],
]
const WHITE_RAMP = [
  [0.0, [46, 40, 34]],
  [0.15, [96, 88, 78]],
  [0.32, [156, 147, 135]],
  [0.5, [204, 197, 186]],
  [0.68, [230, 226, 218]],
  [0.86, [243, 240, 234]],
  [1.05, [251, 249, 245]],
  [1.4, [255, 255, 255]],
]
const BRASS_RAMP = [
  [0.0, [14, 9, 4]],
  [0.15, [42, 27, 11]],
  [0.32, [98, 63, 22]],
  [0.5, [160, 112, 46]],
  [0.68, [202, 154, 78]],
  [0.86, [226, 188, 112]],
  [1.05, [241, 218, 160]],
  [1.4, [255, 246, 222]],
]
const RAMP = BLACK ? BLACK_RAMP : WHITE ? WHITE_RAMP : BRASS_RAMP
function gold(v) {
  v = Math.max(0, Math.min(1.4, v))
  for (let i = 1; i < RAMP.length; i++) {
    if (v <= RAMP[i][0]) {
      const [a, ca] = RAMP[i - 1]
      const [b, cb] = RAMP[i]
      const t = (v - a) / (b - a)
      const c = ca.map((x, k) => Math.round(x + (cb[k] - x) * t))
      return `#${c.map((x) => x.toString(16).padStart(2, '0')).join('')}`
    }
  }
  return '#fcf3da'
}

// ---------- moulding profile ----------
// Height across the moulding, s = 0 at the outer edge to s = T at the window.
const bead = (s, c, r, base) => base + Math.sqrt(Math.max(0, r * r - (s - c) * (s - c)))
function profile(s) {
  if (s < 3) return s * 4 // outer wall
  if (s < 15) return bead(s, 9, 6, 12) // outer bead
  if (s < 24) return 12 - 4 * Math.sin((Math.PI * (s - 15)) / 9) // cove
  if (s < 26) return 12 + (s - 24) * 2 // step up
  if (s < 58) return 16 - 1.4 * Math.sin((Math.PI * (s - 26)) / 32) // the engraved flat
  if (s < 60) return 16 - (s - 58) * 3 // step down
  if (s < 72) return bead(s, 66, 6, 10) // inner bead
  if (s < 80) return 10 - 3 * Math.sin((Math.PI * (s - 72)) / 8) // cove
  return 10 - 8 * Math.pow((s - 80) / 16, 1.3) // sight edge falling into the window
}
const slope = (f, s) => Math.max(-6, Math.min(6, (f(s + 0.25) - f(s - 0.25)) / 0.5))
const occlusion = (h) => 0.58 + 0.42 * Math.min(1, Math.max(0, h / 18))

// Normal for a profile running in in-plane direction d.
const profileNormal = (m, d) => norm([-m * d[0], -m * d[1], 1])

// ---------- svg helpers ----------
const defs = []
const layers = []
let uid = 0
const id = (p) => `${p}${++uid}`
const f = (n) => +n.toFixed(2)
const poly = (pts) => pts.map(([x, y]) => `${f(x)},${f(y)}`).join(' ')

// One side of the mitred moulding, filled with a lit gradient across its profile.
function side(points, from, to, dir) {
  const gid = id('g')
  const stops = []
  for (let s = 0; s <= T; s += 0.5) {
    const n = profileNormal(slope(profile, s), dir)
    stops.push(`<stop offset="${f(s / T)}" stop-color="${gold(shade(n, occlusion(profile(s))))}"/>`)
  }
  defs.push(
    `<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${from[0]}" y1="${from[1]}" x2="${to[0]}" y2="${to[1]}">${stops.join('')}</linearGradient>`,
  )
  return `<polygon points="${poly(points)}" fill="url(#${gid})"/>`
}

// A raised block with 45-degree bevels; each facet lit by its own normal.
function raisedRect(x0, y0, x1, y1, b, faceTone = 1) {
  const k = Math.SQRT1_2
  const facets = [
    [[[x0, y0], [x1, y0], [x1 - b, y0 + b], [x0 + b, y0 + b]], [0, -k, k]],
    [[[x1, y0], [x1, y1], [x1 - b, y1 - b], [x1 - b, y0 + b]], [k, 0, k]],
    [[[x1, y1], [x0, y1], [x0 + b, y1 - b], [x1 - b, y1 - b]], [0, k, k]],
    [[[x0, y1], [x0, y0], [x0 + b, y0 + b], [x0 + b, y1 - b]], [-k, 0, k]],
  ]
  const gid = id('f')
  const flat = shade([0, 0, 1]) * faceTone
  defs.push(
    `<linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${gold(flat + 0.08)}"/><stop offset="1" stop-color="${gold(flat - 0.1)}"/></linearGradient>`,
  )
  return [
    ...facets.map(([p, n]) => `<polygon points="${poly(p)}" fill="${gold(shade(norm(n)))}"/>`),
    `<rect x="${x0 + b}" y="${y0 + b}" width="${x1 - x0 - 2 * b}" height="${y1 - y0 - 2 * b}" fill="url(#${gid})"/>`,
  ].join('')
}

// Small raised stud with a rounded-square silhouette (the reference's square terminals, cast in metal).
function stud(x, y, size = 16) {
  const h = size / 2
  const gid = id('s')
  defs.push(
    `<radialGradient id="${gid}" cx="0.35" cy="0.3" r="0.85"><stop offset="0" stop-color="${gold(1.3)}"/><stop offset="0.35" stop-color="${gold(0.95)}"/><stop offset="0.8" stop-color="${gold(0.45)}"/><stop offset="1" stop-color="${gold(0.25)}"/></radialGradient>`,
  )
  return [
    `<rect x="${f(x - h + 1.8)}" y="${f(y - h + 2.2)}" width="${size}" height="${size}" rx="${f(size / 4)}" fill="#0d0904" opacity="0.55"/>`,
    `<rect x="${f(x - h)}" y="${f(y - h)}" width="${size}" height="${size}" rx="${f(size / 4)}" fill="url(#${gid})"/>`,
  ].join('')
}

// Engraving: a cut line reads as shadow on the lit wall, highlight on the far wall.
function engrave(d, w = 3) {
  return [
    `<path d="${d}" fill="none" stroke="${gold(1.25)}" stroke-width="${w * 0.75}" stroke-linecap="round" stroke-linejoin="round" opacity="0.75" transform="translate(1.6 1.6)"/>`,
    `<path d="${d}" fill="none" stroke="#24180a" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>`,
  ].join('')
}

// A curved band (ring segment) shaded along its own profile, sampled in thin lit arcs.
function ringBand(cx, cy, rOut, rIn, a0, a1, prof, aoBase = 1) {
  const out = []
  const width = rOut - rIn
  const steps = Math.ceil(width / 0.75)
  const segs = 72
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps // 0 = outer edge, 1 = inner edge
    const r = rOut - t * width
    const m = Math.max(-6, Math.min(6, (prof(t + 0.01) - prof(t - 0.01)) / (0.02 * width)))
    for (let j = 0; j < segs; j++) {
      const ta = a0 + ((a1 - a0) * j) / segs
      const tb = a0 + ((a1 - a0) * (j + 1.04)) / segs
      const am = (ta + tb) / 2
      const inward = [-Math.cos(am), -Math.sin(am), 0]
      const n = profileNormal(m, inward)
      const col = gold(shade(n, aoBase * (0.62 + 0.38 * Math.min(1, prof(t) / 10))))
      const p = (a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)]
      const [xa, ya] = p(ta)
      const [xb, yb] = p(Math.min(tb, a1))
      out.push(`<path d="M${f(xa)} ${f(ya)}A${f(r)} ${f(r)} 0 0 1 ${f(xb)} ${f(yb)}" stroke="${col}" stroke-width="${f(width / steps + 0.45)}" fill="none"/>`)
    }
  }
  return out.join('')
}

// The celestial crest: a stepped plinth and a pleated half-sun of fluted rays.
// dirSign -1 rises above the top rail, +1 hangs below the bottom rail.
const CREST_R = 68
function crest(baseY, dirSign) {
  const parts = []
  // Ziggurat plinth.
  const s1 = { x0: CX - 112, x1: CX + 112, h: 12 }
  const s2 = { x0: CX - 84, x1: CX + 84, h: 10 }
  const y1a = baseY
  const y1b = baseY + dirSign * s1.h
  const y2b = y1b + dirSign * s2.h
  parts.push(raisedRect(s1.x0, Math.min(y1a, y1b), s1.x1, Math.max(y1a, y1b), 3.5, 0.98))
  parts.push(raisedRect(s2.x0, Math.min(y1b, y2b), s2.x1, Math.max(y1b, y2b), 3, 1.02))
  // Engraved parallel lines along the lower plinth face.
  const ly = (y1a + y1b) / 2
  parts.push(engrave(`M${s1.x0 + 24} ${ly}H${s1.x1 - 24}`, 2))
  parts.push(stud(s1.x0 + 12, ly, 9), stud(s1.x1 - 12, ly, 9))

  const cy = y2b
  const a0 = dirSign < 0 ? Math.PI : 0
  const a1 = a0 + Math.PI
  const R = { rim: CREST_R, bead: 62, fan: 55, hubRing: 18, hub: 13 }

  // Outer stepped rim, then a half-round bead.
  parts.push(ringBand(CX, cy, R.rim, R.bead, a0, a1, (t) => 4 + 6 * t))
  parts.push(ringBand(CX, cy, R.bead, R.fan, a0, a1, (t) => 8 + 6 * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2))))

  // Pleated fan: each ray is a ridge with two facets tilted away from it.
  const rays = 14
  const tilt = (24 * Math.PI) / 180
  const dome = (9 * Math.PI) / 180
  for (let i = 0; i < rays; i++) {
    const ta = a0 + (Math.PI * i) / rays
    const tb = a0 + (Math.PI * (i + 1)) / rays
    const tm = (ta + tb) / 2
    const P = (r, a) => [CX + r * Math.cos(a), cy + r * Math.sin(a)]
    for (const [from, to, sign] of [
      [ta, tm, -1],
      [tm, tb, 1],
    ]) {
      const am = (from + to) / 2
      const tangent = [-Math.sin(tm) * sign, Math.cos(tm) * sign]
      const radial = [Math.cos(am), Math.sin(am)]
      const n = norm([
        tangent[0] * Math.sin(tilt) + radial[0] * Math.sin(dome),
        tangent[1] * Math.sin(tilt) + radial[1] * Math.sin(dome),
        Math.cos(tilt),
      ])
      const v = shade(n)
      const gid = id('r')
      const [hx, hy] = P(R.hubRing, am)
      const [ox, oy] = P(R.fan, am)
      defs.push(
        `<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${f(hx)}" y1="${f(hy)}" x2="${f(ox)}" y2="${f(oy)}"><stop offset="0" stop-color="${gold(v * 0.82)}"/><stop offset="0.55" stop-color="${gold(v)}"/><stop offset="1" stop-color="${gold(v * 0.88)}"/></linearGradient>`,
      )
      parts.push(
        `<polygon points="${poly([P(R.hubRing, from), P(R.fan + 0.6, from), P(R.fan + 0.6, to), P(R.hubRing, to)])}" fill="url(#${gid})" stroke="url(#${gid})" stroke-width="0.4"/>`,
      )
    }
    // Crisp ridge highlight and valley shadow.
    const [rx0, ry0] = P(R.hubRing + 2, tm)
    const [rx1, ry1] = P(R.fan - 2, tm)
    parts.push(`<line x1="${f(rx0)}" y1="${f(ry0)}" x2="${f(rx1)}" y2="${f(ry1)}" stroke="${gold(1.2)}" stroke-width="1.2" opacity="0.55"/>`)
    if (i > 0) {
      const [vx0, vy0] = P(R.hubRing, ta)
      const [vx1, vy1] = P(R.fan, ta)
      parts.push(`<line x1="${f(vx0)}" y1="${f(vy0)}" x2="${f(vx1)}" y2="${f(vy1)}" stroke="#1d1308" stroke-width="1.6" opacity="0.75"/>`)
    }
  }

  // Hub: a bead ring around a polished half-dome — the sun itself.
  parts.push(ringBand(CX, cy, R.hubRing, R.hub, a0, a1, (t) => 6 + 5 * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2))))
  const gid = id('h')
  defs.push(
    `<radialGradient id="${gid}" gradientUnits="userSpaceOnUse" cx="${CX}" cy="${cy}" r="${R.hub}" fx="${CX - 8}" fy="${cy + dirSign * 8 - 2}"><stop offset="0" stop-color="${gold(1.38)}"/><stop offset="0.35" stop-color="${gold(1.05)}"/><stop offset="0.8" stop-color="${gold(0.6)}"/><stop offset="1" stop-color="${gold(0.32)}"/></radialGradient>`,
  )
  const sweep = dirSign < 0 ? 1 : 0
  parts.push(`<path d="M${CX - R.hub} ${cy}A${R.hub} ${R.hub} 0 0 ${sweep} ${CX + R.hub} ${cy}Z" fill="url(#${gid})"/>`)
  // Seat line where the half-sun meets the plinth.
  parts.push(`<line x1="${CX - R.rim}" y1="${cy}" x2="${CX + R.rim}" y2="${cy}" stroke="#1a1107" stroke-width="1.2" opacity="0.8"/>`)
  return parts.join('')
}

// ---------- build ----------
const { x0: ox0, y0: oy0, x1: ox1, y1: oy1 } = OUT
const { x0: ix0, y0: iy0, x1: ix1, y1: iy1 } = IN

const moulding = [
  side([[ox0, oy0], [ox1, oy0], [ix1, iy0], [ix0, iy0]], [0, oy0], [0, iy0], [0, 1]),
  side([[ox1, oy0], [ox1, oy1], [ix1, iy1], [ix1, iy0]], [ox1, 0], [ix1, 0], [-1, 0]),
  side([[ox1, oy1], [ox0, oy1], [ix0, iy1], [ix1, iy1]], [0, oy1], [0, iy1], [0, -1]),
  side([[ox0, oy1], [ox0, oy0], [ix0, iy0], [ix0, iy1]], [ox0, 0], [ix0, 0], [1, 0]),
].join('')
// (Mitre joints sit under the corner blocks.)
const seams = ''

// Engraved Art Deco linework on the flat band (s 26-58).
const S_OUT = 31
const S_MID = 42
const S_IN = 53
const P1 = T // corner blocks cover the full moulding width
const r = 4
const at = (s) => ({ L: ox0 + s, R: ox1 - s, T: oy0 + s, B: oy1 - s })

const lines = []
// Top and bottom rails: two parallel lines between the corner plaques.
for (const s of [S_OUT, S_IN]) {
  const p = at(s)
  lines.push(`M${ox0 + P1 + 4} ${p.T}H${ox1 - P1 - 4}`, `M${ox0 + P1 + 4} ${p.B}H${ox1 - P1 - 4}`)
}
// Long sides: the outer and inner lines interlock in a stepped key at mid-height.
const yMid = (oy0 + oy1) / 2
function keyedLine(x, xKey, k0, k1, dir) {
  const yTop = oy0 + P1 + 4
  const yBot = oy1 - P1 - 4
  const s = Math.sign(xKey - x)
  return [
    `M${x} ${yTop}V${yMid - k0 - r}`,
    `Q${x} ${yMid - k0} ${x + s * r} ${yMid - k0}`,
    `H${xKey - s * r}`,
    `Q${xKey} ${yMid - k0} ${xKey} ${yMid - k0 + r}`,
    `V${yMid + k0 - r}`,
    `Q${xKey} ${yMid + k0} ${xKey - s * r} ${yMid + k0}`,
    `H${x + s * r}`,
    `Q${x} ${yMid + k0} ${x} ${yMid + k0 + r}`,
    `V${yBot}`,
  ].join('')
}
const KEY_OUT = 100
const KEY_IN = 70
const KEY_OUT_S = 45
const KEY_IN_S = 39
lines.push(keyedLine(ox0 + S_OUT, ox0 + KEY_OUT_S, KEY_OUT, 0), keyedLine(ox0 + S_IN, ox0 + KEY_IN_S, KEY_IN, 0))
lines.push(keyedLine(ox1 - S_OUT, ox1 - KEY_OUT_S, KEY_OUT, 0), keyedLine(ox1 - S_IN, ox1 - KEY_IN_S, KEY_IN, 0))
// A third, centre line on selected stretches of the long sides only.
const midStretch = [
  [iy0 + 20, yMid - KEY_OUT - 20],
  [yMid + KEY_OUT + 20, iy1 - 20],
]
const thin = []
for (const x of [ox0 + S_MID, ox1 - S_MID]) for (const [a, b] of midStretch) thin.push(`M${x} ${a}V${b}`)

// Inward sunrises engraved into the top and bottom rails: rays fanning from a small half-sun on
// the outer line towards the window, continuing the crests into the frame.
const rayLines = []
for (const sign of [1, -1]) {
  const yA = sign > 0 ? oy0 + S_OUT : oy1 - S_OUT
  const yB = sign > 0 ? oy0 + S_IN - 3 : oy1 - S_IN + 3
  const r0 = 9
  rayLines.push(`M${CX - r0} ${yA}A${r0} ${r0} 0 0 ${sign > 0 ? 0 : 1} ${CX + r0} ${yA}`)
  for (let i = -6; i <= 6; i++) {
    const a = (i * 10 * Math.PI) / 180
    const len = Math.abs(yB - yA) / Math.cos(a)
    const x = (r) => CX + r * Math.sin(a)
    const y = (r) => yA + sign * r * Math.cos(a)
    const rEnd = Math.min(len, 46)
    rayLines.push(`M${f(x(r0 + 3))} ${f(y(r0 + 3))}L${f(x(rEnd))} ${f(y(rEnd))}`)
  }
}

// Corner blocks: the full moulding width, raised in two steps, carrying concentric quarter arcs
// centred on the window's corner (the reference's curved Art Deco corners, carved into the metal).
const plaques = []
for (const [cx, cy, sx, sy] of [
  [ox0, oy0, 1, 1],
  [ox1, oy0, -1, 1],
  [ox1, oy1, -1, -1],
  [ox0, oy1, 1, -1],
]) {
  const box = (i) => {
    const xa = cx + sx * i
    const xb = cx + sx * (T - i)
    const ya = cy + sy * i
    const yb = cy + sy * (T - i)
    return [Math.min(xa, xb), Math.min(ya, yb), Math.max(xa, xb), Math.max(ya, yb)]
  }
  plaques.push(`<rect x="${box(0)[0] + 3}" y="${box(0)[1] + 4}" width="${T}" height="${T}" fill="#0b0703" opacity="0.5"/>`)
  plaques.push(raisedRect(...box(0), 9, 0.96))
  plaques.push(raisedRect(...box(15), 6, 1.04))
  // Arcs centred on the inner corner (towards the window).
  const ccx = cx + sx * (T - 15)
  const ccy = cy + sy * (T - 15)
  const sweep = sx * sy > 0 ? 1 : 0
  for (const rad of [18, 32, 46]) {
    plaques.push(engrave(`M${ccx - sx * rad} ${ccy}A${rad} ${rad} 0 0 ${sweep} ${ccx} ${ccy - sy * rad}`, 2.4))
  }
  plaques.push(stud(cx + sx * 27, cy + sy * 27, 13))
}

// Studs where the keyed lines cross.
const keyStuds = []
for (const x of [ox0 + KEY_OUT_S, ox1 - KEY_OUT_S]) for (const y of [yMid - KEY_IN, yMid + KEY_IN]) keyStuds.push(stud(x, y, 14))

// Material: brushed grain along each rail, a fine aged patina, and a broad studio falloff.
defs.push(`
<filter id="richness" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="${WHITE || BLACK ? 1 : 1.4}"/></filter>
<filter id="grainH" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.004 0.55" numOctaves="2" seed="3"/><feColorMatrix type="saturate" values="0"/></filter>
<filter id="grainV" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.55 0.004" numOctaves="2" seed="7"/><feColorMatrix type="saturate" values="0"/></filter>
<filter id="patina" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="5" seed="11"/><feColorMatrix type="matrix" values="0 0 0 0 ${WHITE ? 0.35 : 0.09}  0 0 0 0 ${WHITE ? 0.31 : 0.07}  0 0 0 0 ${WHITE ? 0.26 : 0.03}  0 0 0 -2.6 1.45"/></filter>
<filter id="pits" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="5"/><feColorMatrix type="matrix" values="0 0 0 0 ${WHITE ? 0.4 : 0.08}  0 0 0 0 ${WHITE ? 0.36 : 0.05}  0 0 0 0 ${WHITE ? 0.3 : 0.02}  0 0 0 -6 3.9"/></filter>
<linearGradient id="falloff" gradientUnits="userSpaceOnUse" x1="${ox0}" y1="${oy0 - 120}" x2="${ox1}" y2="${oy1 + 120}"><stop offset="0" stop-color="${WHITE ? '#ffffff' : '#ffd98a'}" stop-opacity="${BLACK ? 0.05 : 0.18}"/><stop offset="0.45" stop-color="#fff6e0" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${WHITE ? 0.22 : 0.32}"/></linearGradient>
<clipPath id="rails"><polygon points="${poly([[ox0, oy0], [ox1, oy0], [ix1, iy0], [ix0, iy0]])}"/><polygon points="${poly([[ox1, oy1], [ox0, oy1], [ix0, iy1], [ix1, iy1]])}"/><rect x="0" y="0" width="${W}" height="${oy0}"/><rect x="0" y="${oy1}" width="${W}" height="${H - oy1}"/></clipPath>
<clipPath id="stiles"><polygon points="${poly([[ox1, oy0], [ox1, oy1], [ix1, iy1], [ix1, iy0]])}"/><polygon points="${poly([[ox0, oy1], [ox0, oy0], [ix0, iy0], [ix0, iy1]])}"/></clipPath>
`)

const metal = (body) => `<g>${body}</g>`
const frameGroup = [
  moulding,
  seams,
  engrave(lines.join(''), 3),
  engrave(thin.join(''), 2.2),
  engrave(rayLines.join(''), 2.2),
  plaques.join(''),
  keyStuds.join(''),
  crest(oy0, -1),
  crest(oy1, 1),
].join('')

// The metal's outline, for the texture mask: moulding ring, plinths and half-suns.
const half = (cy, sign) => `M${CX - CREST_R} ${cy}A${CREST_R} ${CREST_R} 0 0 ${sign < 0 ? 1 : 0} ${CX + CREST_R} ${cy}Z`
const silhouette = [
  `M${ox0} ${oy0}H${ox1}V${oy1}H${ox0}Z M${ix0} ${iy0}V${iy1}H${ix1}V${iy0}Z`,
  `M${CX - 112} ${oy0 - 12}H${CX + 112}V${oy0}H${CX - 112}Z M${CX - 84} ${oy0 - 22}H${CX + 84}V${oy0 - 12}H${CX - 84}Z`,
  `M${CX - 112} ${oy1}H${CX + 112}V${oy1 + 12}H${CX - 112}Z M${CX - 84} ${oy1 + 12}H${CX + 84}V${oy1 + 22}H${CX - 84}Z`,
  half(oy0 - 22, -1),
  half(oy1 + 22, 1),
].join(' ')

// The moulding's shadow falling into the window, deepest under the lit top-left edges: the photograph sits recessed.
const sh = (id, x1, y1, x2, y2, a) =>
  `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="#0c0703" stop-opacity="${a}"/><stop offset="0.45" stop-color="#0c0703" stop-opacity="${a * 0.3}"/><stop offset="1" stop-color="#0c0703" stop-opacity="0"/></linearGradient>`
defs.push(sh('shT', 0, 0, 0, 1, 0.72), sh('shL', 0, 0, 1, 0, 0.6), sh('shR', 1, 0, 0, 0, 0.4), sh('shB', 0, 1, 0, 0, 0.35))
const D = 34
const windowShadow = [
  `<rect x="${ix0}" y="${iy0}" width="${ix1 - ix0}" height="${D}" fill="url(#shT)"/>`,
  `<rect x="${ix0}" y="${iy0}" width="${D}" height="${iy1 - iy0}" fill="url(#shL)"/>`,
  `<rect x="${ix1 - D * 0.7}" y="${iy0}" width="${D * 0.7}" height="${iy1 - iy0}" fill="url(#shR)"/>`,
  `<rect x="${ix0}" y="${iy1 - D * 0.6}" width="${ix1 - ix0}" height="${D * 0.6}" fill="url(#shB)"/>`,
].join('')

function svg({ transparentWindow }) {
  // The transparent version has no background at all, ready to sit over a portrait on the site.
  const bg = transparentWindow ? '' : `<rect width="${W}" height="${H}" fill="#0b0b0b"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(W)} ${f(H)}" width="${OUTPUT.width}" height="${OUTPUT.height}">
<defs>${defs.join('')}
<mask id="metalMask"><rect width="${W}" height="${H}" fill="#000"/><path d="${silhouette}" fill="#fff" fill-rule="evenodd"/></mask>
</defs>
${bg}
${transparentWindow ? '' : `<rect x="${ix0}" y="${iy0}" width="${ix1 - ix0}" height="${iy1 - iy0}" fill="#0e0d0c"/>`}
${windowShadow}
<g filter="url(#richness)">
${metal(frameGroup)}
<g mask="url(#metalMask)">
  <rect width="${W}" height="${H}" filter="url(#grainH)" clip-path="url(#rails)" opacity="${BLACK ? 0.06 : 0.38}" style="mix-blend-mode:overlay"/>
  <rect width="${W}" height="${H}" filter="url(#grainV)" clip-path="url(#stiles)" opacity="${BLACK ? 0.06 : 0.38}" style="mix-blend-mode:overlay"/>
  <rect width="${W}" height="${H}" filter="url(#patina)" opacity="${BLACK ? 0 : 0.17}"/>
  <rect width="${W}" height="${H}" filter="url(#pits)" opacity="${BLACK ? 0.1 : 0.18}"/>
  <rect width="${W}" height="${H}" fill="url(#falloff)" style="mix-blend-mode:soft-light"/>
</g>
</g>
<rect x="${ix0}" y="${iy0}" width="${ix1 - ix0}" height="${iy1 - iy0}" fill="none" stroke="#000" stroke-width="1.5" opacity="0.8"/>
</svg>`
}

const tag = FINISH === 'brass' ? '' : `-${FINISH}`
writeFileSync(join(here, `frame${tag}.svg`), svg({ transparentWindow: false }))
writeFileSync(join(here, `frame${tag}-transparent.svg`), svg({ transparentWindow: true }))
console.log(`wrote frame${tag}.svg, frame${tag}-transparent.svg`)
