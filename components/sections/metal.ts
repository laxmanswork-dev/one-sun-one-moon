// The site's antique-gold metal, shared by the founder frames and the celestial mark. Surfaces are lit from one light
// (top left): a band's height profile gives its slope, the slope a surface normal, and the normal is lit with a soft,
// restrained metallic response, then mapped onto an antique champagne-gold ramp.

export type V3 = [number, number, number]

export const norm = ([x, y, z]: V3): V3 => {
  const l = Math.hypot(x, y, z)
  return [x / l, y / l, z / l]
}
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const LIGHT = norm([-0.55, -0.8, 0.95])
const HALF = norm([LIGHT[0], LIGHT[1], LIGHT[2] + 1])

/** Brushed antique metal: mostly a broad soft sheen, a small restrained specular. */
export function shade(n: V3, ao = 1) {
  const d = Math.max(0, dot(n, LIGHT))
  const h = Math.max(0, dot(n, HALF))
  return ao * (0.08 + 0.36 * d + 0.62 * h ** 8) + 0.3 * h ** 60
}

// Antique champagne gold, from bronze recesses to a pale, never-white highlight.
const RAMP: [number, [number, number, number]][] = [
  [0, [20, 14, 7]],
  [0.15, [48, 34, 17]],
  [0.32, [96, 70, 36]],
  [0.5, [148, 114, 64]],
  [0.68, [186, 152, 98]],
  [0.86, [212, 184, 132]],
  [1.05, [230, 210, 166]],
  [1.4, [244, 233, 204]],
]

export function gold(v: number) {
  const x = Math.max(0, Math.min(1.4, v))
  let prev = RAMP[0]!
  for (const stop of RAMP) {
    const [b, cb] = stop
    if (x <= b) {
      const [a, ca] = prev
      const t = b === a ? 0 : (x - a) / (b - a)
      return `rgb(${ca.map((c, k) => Math.round(c + (cb[k]! - c) * t)).join(' ')})`
    }
    prev = stop
  }
  return 'rgb(244 233 204)'
}

/** A raised semicircular bead in a profile: centre c, radius r, sitting on a base height. */
export const bead = (s: number, c: number, r: number, base: number) =>
  base + Math.sqrt(Math.max(0, r * r - (s - c) ** 2))

/** A profile's height at s, where s runs from the band's edge (0) into the metal. */
export type Profile = (s: number) => number
/** The metal's own tone at s: 1 is champagne gold, lower values read as darker antique bronze. */
export type Tone = (s: number) => number

/** The lit colour of a profile at s, for a band whose edge-to-inside direction in the plane is dir. */
export function litColor(profile: Profile, s: number, dir: [number, number], maxH: number, tone: Tone = () => 1) {
  const [dx, dy] = dir
  const m = Math.max(-5, Math.min(5, (profile(s + 0.05) - profile(s - 0.05)) / 0.1))
  const n = norm([-m * dx, -m * dy, 1])
  const ao = 0.6 + 0.4 * Math.min(1, Math.max(0, profile(s)) / maxH)
  return gold(shade(n, ao) * tone(s))
}

/**
 * Gradient stops across one side of a band. The profile gives height at s (0 = outer edge, width = inner edge); dir
 * is the in-plane direction from the outer edge inwards for this side.
 */
export function bandStops(profile: Profile, width: number, dir: [number, number], maxH: number, tone?: Tone) {
  const stops: [number, string][] = []
  const step = width / 96
  for (let s = 0; s <= width + 1e-6; s += step) {
    stops.push([+(s / width).toFixed(4), litColor(profile, s, dir, maxH, tone)])
  }
  return stops
}
