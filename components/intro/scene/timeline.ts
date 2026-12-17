import { duneHeight, GATE, GATE_FRONT } from './procedural'

/*
 * The intro's choreography, as pure functions of time (seconds from the start). Everything that moves, glows or changes
 * colour reads from here, so the film is deterministic and unit-tested. Ten seconds, one continuous camera move, from
 * far out in the dunes into the gateway's light:
 *
 *   0.0 – 2.0   The first light       Early morning. The gateway far off, half buried; a low camera moving towards it.
 *                                     WE ARE ARRIVING.
 *   2.0 – 4.0   The celestial shift   The day races: the Sun climbs, crosses over the gateway and sets; dusk, then night.
 *   4.0 – 7.0   The gateway awakens   The Moon rises above it. A thin beam of gold falls on its crown, and the light runs
 *                                     down its carvings; the wind rises into a storm round the stone. The camera pushes in.
 *   7.0 – 9.0   The celestial impact  The Sun comes back up to meet the Moon above the gateway; they align. The beam
 *                                     floods down through the passage and the camera rushes into its light.
 *   9.0 – 10.0  The reveal            The light becomes the homepage (see IntroPlayer).
 *
 * World: the camera travels towards -z; azimuth 0 looks down -z, positive azimuth turns to the right (+x).
 */

const SCRIPT = {
  /** The title holds over the morning until here. */
  titleOut: 2,
  /** The Sun's race across the sky, from the end of the morning to below the dunes. */
  dayStart: 2,
  sunset: 3.95,
  moonrise: 3.85,
  /** The beam first touches the gateway's crown, and the light starts down its carvings. */
  awaken: 4.6,
  stormStart: 5,
  stormPeak: 7.6,
  /** The Sun reappears, climbing to meet the Moon. */
  sunReturn: 6.5,
  /** The Moon covers the Sun, exactly: the alignment. */
  align: 7.8,
  /** The Sun's edge breaks from behind the Moon: the light floods down through the gateway. */
  flood: 8.15,
} as const
/** The camera reaches the gateway's light at this moment, exactly: its whole approach is measured back from it. */
const IMPACT_AT = 9

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a))
export const easeInOut = (t: number) => {
  const x = clamp01(t)
  return x * x * x * (x * (x * 6 - 15) + 10)
}
const easeOut = (t: number) => 1 - (1 - clamp01(t)) ** 2.4
const easeIn = (t: number) => clamp01(t) ** 2.2
const deg = (r: number) => (r * 180) / Math.PI

// ---------- the camera ----------

/** The Sun's and the Moon's apparent radius, degrees: equal, as in a real total eclipse, and large, as a long lens sees them. */
export const DISC_RADIUS = 3

/**
 * The camera's forward speed, metres a second: an unhurried glide over the morning, quickening through the day, a fast,
 * controlled push as the gateway wakes, holding as the sky aligns, then a rush into the light.
 */
export function cameraSpeed(t: number) {
  return (
    9 +
    5 * easeInOut(span(t, 1.5, 4)) +
    15 * easeInOut(span(t, 4.2, 6.6)) -
    9 * easeInOut(span(t, 6.9, 7.7)) * (1 - easeInOut(span(t, 7.9, 8.4))) +
    48 * easeIn(span(t, 8.05, 9))
  )
}

/** How far the camera ends inside the passage's mouth at the impact, metres: the light is all it sees. */
const IMPACT_DEPTH = 2.2
/** Where the passage's light is: the middle of its opening, above the drifted sand. */
export const PASSAGE_LIGHT = { x: 0, y: (GATE.sand + GATE.lintel) / 2, z: GATE.z } as const
/** The camera's height as it enters the passage, metres. */
const ENTRY_HEIGHT = 8.6

const STEP = 1 / 240
const SAMPLES = Math.round(10 / STEP)

/** Distance to the gateway's front, for every sample: the speed integrated back from the impact. */
const distance = (() => {
  const out = new Float64Array(SAMPLES + 1)
  const impactIndex = Math.round(IMPACT_AT / STEP)
  out[impactIndex] = -IMPACT_DEPTH
  for (let i = impactIndex - 1; i >= 0; i--) out[i] = out[i + 1]! + cameraSpeed((i + 0.5) * STEP) * STEP
  for (let i = impactIndex + 1; i <= SAMPLES; i++) out[i] = out[i - 1]! - cameraSpeed((i - 0.5) * STEP) * STEP
  return out
})()

function sampled(table: ArrayLike<number>, t: number) {
  const f = Math.min(SAMPLES - 0.001, Math.max(0, t / STEP))
  const i = Math.floor(f)
  return table[i]! + (table[i + 1]! - table[i]!) * (f - i)
}

/** The camera's distance from the gateway's front face, metres (negative once inside the passage's mouth). */
export function gateDistance(t: number) {
  return sampled(distance, t)
}

/** A gentle drift across the line in the morning, for parallax against the dunes, centred well before the push. */
function cameraX(t: number) {
  return 6 * (1 - easeInOut(span(t, 0, 6.2))) + 0.7 * Math.sin(0.55 * t) * (1 - easeInOut(span(t, 4.5, 6.5)))
}

/**
 * The ground under the camera, smoothed along its path: the camera rides the dunes' long swell, never their ripples, and
 * lifts in good time over a crest rather than skimming into it.
 */
const ground = (() => {
  const raw = new Float64Array(SAMPLES + 1)
  for (let i = 0; i <= SAMPLES; i++) {
    const t = i * STEP
    const x = cameraX(t)
    const z = GATE_FRONT + distance[i]!
    raw[i] = Math.max(duneHeight(x, z), duneHeight(x, z - 5) - 0.3, duneHeight(x, z - 10) - 0.8)
  }
  const out = new Float64Array(SAMPLES + 1)
  const w = 24
  for (let i = 0; i <= SAMPLES; i++) {
    let s = 0
    let n = 0
    for (let j = Math.max(0, i - w); j <= Math.min(SAMPLES, i + w); j++) {
      s += raw[j]!
      n++
    }
    out[i] = Math.max(raw[i]!, s / n)
  }
  return out
})()

export type Shot = {
  x: number
  y: number
  z: number
  /** Where the lens points: degrees, yaw positive to the right, pitch positive up; and the horizon's lean. */
  yaw: number
  pitch: number
  roll: number
  /** The lens: a multiple of the base field of view. */
  zoom: number
}

/** The height above the ground under it, metres: low over the morning sand, rising as it pushes in. */
function heightAbove(t: number) {
  return lerp(1.7, 4.6, easeInOut(span(t, 0.8, 6.2)))
}

/** Where the camera is at time t (without its aim). */
export function cameraPosition(t: number) {
  const x = cameraX(t)
  const z = GATE_FRONT + gateDistance(t)
  const riding = sampled(ground, t) + heightAbove(t)
  // Over the last seconds it leaves the dunes' swell and lines up on the passage, at the height it enters it.
  const y = lerp(riding, ENTRY_HEIGHT, easeInOut(span(t, 6.8, 8.9)))
  return { x, y, z }
}

/** Elevation, degrees, of a point (height y, ahead by d metres) seen from height h. */
const elevationOf = (y: number, h: number, d: number) => deg(Math.atan2(y - h, Math.max(0.5, d)))

/**
 * Where the alignment happens: straight above the gateway's centre line, just clear of its crown as the camera sees it
 * at that moment, so the two discs stand together over the stone.
 */
export const ALIGN = (() => {
  const p = cameraPosition(SCRIPT.align)
  const d = gateDistance(SCRIPT.align) + GATE.depth / 2
  return { azimuth: 0, elevation: elevationOf(GATE.height, p.y, d) + DISC_RADIUS * 1.9 }
})()

/**
 * The camera at time t. It aims at the gateway, framing the low Sun beside it in the morning, the Moon above it in the
 * night; looks up at the alignment over its crown; then drops its gaze to the passage as it rushes into the light.
 */
export function camera(t: number): Shot {
  const p = cameraPosition(t)
  const d = gateDistance(t)
  const toGate = deg(Math.atan2(PASSAGE_LIGHT.x - p.x, d + GATE.depth / 2))
  // Composition across the frame: the morning Sun on the left, then the gateway centred.
  const yawOffset = -7 * (1 - easeInOut(span(t, 1.2, 3.6)))
  // The gaze: just above the horizon at the start (the gateway small, the sky large), climbing with the Moon and the
  // crown as they rise in the frame, up to the alignment, then down into the passage.
  const crown = elevationOf(GATE.height, p.y, d + GATE.depth / 2)
  const base = elevationOf(GATE.sand, p.y, d)
  const moonEl = moon(t).elevation
  const framing = lerp(
    3.5 + 0.18 * crown,
    0.5 * (base + Math.max(crown, moonEl + DISC_RADIUS)) + 2,
    easeInOut(span(t, 3.4, 5.6)),
  )
  // Looking up: the discs high in the frame, the gateway's crown under them.
  const atAlignment = ALIGN.elevation - 14
  const lookUp = easeInOut(span(t, 6.6, 7.6)) * (1 - easeInOut(span(t, 8.05, 8.75)))
  // Down the passage's length to the light beyond it.
  const intoPassage = elevationOf(PASSAGE_LIGHT.y, p.y, Math.max(0, d) + GATE.depth + 30)
  const pitch = lerp(lerp(framing, atAlignment, lookUp), intoPassage, easeInOut(span(t, 8.3, 8.95)))
  // A slight lean through the push, and the shudder of the rush handled by the scene.
  const roll = 1.3 * Math.sin(Math.PI * span(t, 4.2, 7.4)) - 0.8 * Math.sin(Math.PI * span(t, 7.4, 9))
  return { ...p, yaw: toGate + yawOffset, pitch, roll, zoom: 1 + 0.16 * easeInOut(span(t, 8.2, 9)) }
}

export const T = {
  ...SCRIPT,
  impact: IMPACT_AT,
  end: IMPACT_AT + 0.1,
} as const

// ---------- the Sun and the Moon ----------

export type Sky = { azimuth: number; elevation: number }

/**
 * The Sun: low on the horizon at the left in the morning; then, as the day races, it climbs, crosses above the gateway
 * and sinks behind the dunes on the right. At night it comes back up from behind the dunes on the left, climbing to the
 * Moon; it passes behind it, and its edge breaks out again on the far side.
 */
export function sun(t: number): Sky {
  if (t < SCRIPT.dayStart) return { azimuth: lerp(-16, -12, t / SCRIPT.dayStart), elevation: lerp(5.6, 7.2, t / 2) }
  if (t < SCRIPT.sunReturn) {
    const k = span(t, SCRIPT.dayStart, SCRIPT.sunset)
    return { azimuth: lerp(-12, 34, k), elevation: 7.2 + 12.5 * Math.sin(Math.PI * k) - 13.8 * k * k }
  }
  // Back up: from below the dunes to the alignment, slowing into it, then on past by a fraction of its width.
  const into = easeOut(span(t, SCRIPT.sunReturn, SCRIPT.align))
  const from = { azimuth: -15, elevation: -5 }
  const past = easeInOut(span(t, SCRIPT.flood - 0.2, IMPACT_AT + 0.4)) * DISC_RADIUS * 0.55
  return {
    azimuth: lerp(from.azimuth, ALIGN.azimuth, into) + past * 0.82,
    elevation: lerp(from.elevation, ALIGN.elevation, into) - past * 0.57,
  }
}

/**
 * The Moon: rising out of the dusk from behind the gateway, prominent above its crown through the night, climbing with
 * the crown as the camera nears, to stand at the alignment.
 */
export function moon(t: number): Sky {
  const rise = easeOut(span(t, SCRIPT.moonrise, 5.2))
  const climb = easeInOut(span(t, 6.4, SCRIPT.align - 0.1))
  // Always clear of the crown once risen, however high the crown stands in the frame as the camera nears.
  const p = cameraPosition(t)
  const clear = elevationOf(GATE.height, p.y, gateDistance(t) + GATE.depth / 2) + DISC_RADIUS * 1.7
  // Below the dunes until it rises, never glimpsed through the passage in daylight.
  const risen = lerp(-12, Math.max(15, clear), rise)
  return { azimuth: 1.8 * (1 - climb), elevation: lerp(risen, ALIGN.elevation, climb) }
}

/** Angle between two sky positions, degrees. */
export function separation(a: Sky, b: Sky) {
  const [ax, ay, az] = direction(a.azimuth, a.elevation)
  const [bx, by, bz] = direction(b.azimuth, b.elevation)
  return deg(Math.acos(Math.min(1, ax * bx + ay * by + az * bz)))
}

/** How much of the Sun the Moon covers, 0-1 (1: total). */
export function eclipse(t: number) {
  const s = separation(sun(t), moon(t))
  return clamp01(1 - s / (2 * DISC_RADIUS)) ** 1.5
}

// ---------- the gateway's light and the storm ----------

/**
 * The beam: a thin thread of gold from the sky to the gateway's crown as it wakes, holding faint through the night,
 * then the full flood of the aligned light, 0-1 (and beyond, at the flood).
 */
export function beam(t: number) {
  const thread = 0.45 * easeInOut(span(t, SCRIPT.awaken - 0.25, SCRIPT.awaken + 0.35))
  const flood = 2.6 * easeInOut(span(t, SCRIPT.align - 0.3, SCRIPT.flood + 0.15))
  return thread + flood
}

/**
 * How far the light has run down the gateway's carvings, 0-1: from its crown, where the beam strikes, to the sand.
 * Its leading edge is at height carvingFront(t).
 */
export function awaken(t: number) {
  return easeInOut(span(t, SCRIPT.awaken, 7.2))
}
export function carvingFront(t: number) {
  return lerp(GATE.height + 1, -1, awaken(t))
}

/**
 * The light in the passage, from nothing to blinding as the camera enters it: a glow from the alignment, strong through
 * the rush, and only in its last instant (under the page's own flash) the white-out.
 */
export function radiance(t: number) {
  return 0.55 * easeInOut(span(t, SCRIPT.align, SCRIPT.flood + 0.3)) + 1.2 * span(t, 8.55, IMPACT_AT) ** 3.2
}

/** The storm's strength, 0-1: a rising wind from the gateway's waking, a full storm at the alignment. */
export function storm(t: number) {
  return easeInOut(span(t, SCRIPT.stormStart, SCRIPT.stormPeak))
}
/** How close the storm's billows have drawn round the gateway: 0 far out on the dunes, 1 tight round the stone. */
export function stormApproach(t: number) {
  return easeInOut(span(t, SCRIPT.stormStart - 0.6, SCRIPT.stormPeak + 0.4))
}
/** Wind speed, metres a second: a breeze lifting a little sand, building to the storm's gale. */
export function wind(t: number) {
  return lerp(3.5, 36, storm(t))
}

type V3 = [number, number, number]

/** Unit direction from azimuth and elevation (degrees). */
export function direction(azimuthDeg: number, elevationDeg: number): V3 {
  const a = (azimuthDeg * Math.PI) / 180
  const e = (elevationDeg * Math.PI) / 180
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)]
}

/*
 * The light of each moment, as keyframes in sRGB hex: sky at the zenith and at the horizon, the haze, the sunlight and
 * moonlight, the light bounced from sky and sand, the stars, and the storm's dust. Interpolated between keyframes.
 */
export type Mood = {
  t: number
  top: number
  horizon: number
  haze: number
  sun: number
  sunI: number
  moonI: number
  sky: number
  sand: number
  bounce: number
  stars: number
  dust: number
}
export const MOODS: Mood[] = [
  {
    // Early morning: Desert Cream haze, a low Sun Gold sun, long shadows.
    t: 0,
    top: 0x5f7596,
    horizon: 0xf4ddb0,
    haze: 0xe9d2aa,
    sun: 0xffc778,
    sunI: 2.8,
    moonI: 0,
    sky: 0xb0b4c0,
    sand: 0xd4a46e,
    bounce: 1.45,
    stars: 0,
    dust: 0xe0c49a,
  },
  {
    t: 1.9,
    top: 0x5a7698,
    horizon: 0xf4e0b8,
    haze: 0xead6b0,
    sun: 0xffd590,
    sunI: 3.1,
    moonI: 0,
    sky: 0xb4bccc,
    sand: 0xd4a46e,
    bounce: 1.45,
    stars: 0,
    dust: 0xe0c49a,
  },
  {
    // The race into afternoon: high, intense gold.
    t: 2.6,
    top: 0x4c6c98,
    horizon: 0xf2cf8a,
    haze: 0xe4bd80,
    sun: 0xffdc9a,
    sunI: 3.6,
    moonI: 0,
    sky: 0xa2b4cc,
    sand: 0xc89058,
    bounce: 1.15,
    stars: 0,
    dust: 0xdcb37a,
  },
  {
    // Deep sunset, burning down to Burnt Sienna.
    t: 3.25,
    top: 0x302848,
    horizon: 0xe0702a,
    haze: 0xb85c2c,
    sun: 0xff8a36,
    sunI: 2.3,
    moonI: 0,
    sky: 0x5e4a5c,
    sand: 0x8a4a25,
    bounce: 0.6,
    stars: 0,
    dust: 0xb9622c,
  },
  {
    // Dusk: a Blood Orange band under the night.
    t: 3.75,
    top: 0x120a1a,
    horizon: 0x8e241b,
    haze: 0x5a2016,
    sun: 0xff5a24,
    sunI: 0.7,
    moonI: 0.2,
    sky: 0x2a1622,
    sand: 0x4a2014,
    bounce: 0.45,
    stars: 0.2,
    dust: 0x6e2c18,
  },
  {
    // Moonlight.
    t: 4.4,
    top: 0x060812,
    horizon: 0x2a1818,
    haze: 0x1a1214,
    sun: 0xff5a24,
    sunI: 0,
    moonI: 0.6,
    sky: 0x1c2030,
    sand: 0x2e1c12,
    bounce: 0.5,
    stars: 0.9,
    dust: 0x3a2a24,
  },
  {
    t: 5.4,
    top: 0x05070f,
    horizon: 0x1e171b,
    haze: 0x171316,
    sun: 0xff5a24,
    sunI: 0,
    moonI: 0.7,
    sky: 0x222a3e,
    sand: 0x30200f,
    bounce: 0.55,
    stars: 1,
    dust: 0x40302a,
  },
  {
    // The storm under the Moon, and the Sun about to come back up behind it.
    t: 6.7,
    top: 0x1a1418,
    horizon: 0x4a2a1c,
    haze: 0x3a2418,
    sun: 0xff6a2a,
    sunI: 0,
    moonI: 0.75,
    sky: 0x3a3236,
    sand: 0x3e2414,
    bounce: 0.6,
    stars: 0.25,
    dust: 0x5e3a24,
  },
  {
    // The Sun up again in the dust: the storm lit from within, sienna and gold.
    t: 7.6,
    top: 0x2a1610,
    horizon: 0xb94a24,
    haze: 0x7e3a1c,
    sun: 0xffa040,
    sunI: 1.1,
    moonI: 0.3,
    sky: 0x6a4434,
    sand: 0x6a3a1e,
    bounce: 0.85,
    stars: 0,
    dust: 0x9a4c24,
  },
  {
    // The flood: the aligned light pours through, Sun Gold turning to cream.
    t: 8.5,
    top: 0x3c2414,
    horizon: 0xe7a52e,
    haze: 0xc8823a,
    sun: 0xffd08a,
    sunI: 2.2,
    moonI: 0.2,
    sky: 0x9a6a44,
    sand: 0x9a6030,
    bounce: 1.2,
    stars: 0,
    dust: 0xc8884a,
  },
  {
    t: 9.3,
    top: 0x5a4434,
    horizon: 0xf4ebdd,
    haze: 0xf0dcb8,
    sun: 0xfff0d0,
    sunI: 3,
    moonI: 0,
    sky: 0xd8c0a0,
    sand: 0xc89a68,
    bounce: 1.6,
    stars: 0,
    dust: 0xecd2a4,
  },
]

/** The two keyframes around t, and how far between them (0-1). */
export function moodAt(t: number): [Mood, Mood, number] {
  for (let i = 0; i < MOODS.length - 1; i++) {
    const a = MOODS[i]!
    const b = MOODS[i + 1]!
    if (t < b.t) return [a, b, easeInOut(span(t, a.t, b.t))]
  }
  const last = MOODS[MOODS.length - 1]!
  return [last, last, 0]
}
