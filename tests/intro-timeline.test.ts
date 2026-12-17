import { describe, expect, it } from 'vitest'
import { flashAt, intro } from '@/lib/intro'
import { duneHeight, GATE, GATE_FRONT } from '@/components/intro/scene/procedural'
import {
  ALIGN,
  DISC_RADIUS,
  MOODS,
  T,
  awaken,
  beam,
  camera,
  cameraSpeed,
  carvingFront,
  eclipse,
  gateDistance,
  moodAt,
  moon,
  radiance,
  separation,
  storm,
  stormApproach,
  sun,
} from '@/components/intro/scene/timeline'

const steps = (a: number, b: number, n = 600) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)
const deg = (r: number) => (r * 180) / Math.PI
/** Elevation of the gateway's crown, degrees, from the camera at time t. */
const crownSeen = (t: number) => {
  const c = camera(t)
  return deg(Math.atan2(GATE.height - c.y, gateDistance(t) + GATE.depth / 2))
}

describe('celestial gateway: the sky', () => {
  it('opens in early morning: a low Sun, for long shadows, in the frame beside the gateway', () => {
    steps(0, T.titleOut).forEach((t) => {
      expect(sun(t).elevation).toBeGreaterThan(3)
      expect(sun(t).elevation).toBeLessThan(10)
      expect(sun(t).azimuth).toBeLessThan(-8)
    })
  })

  it('races the Sun across the sky, over the gateway, and down behind the dunes by four seconds', () => {
    const over = steps(T.dayStart, T.sunset).find((t) => Math.abs(sun(t).azimuth) < 1)!
    expect(sun(over).elevation).toBeGreaterThan(crownSeen(over))
    expect(sun(4).elevation).toBeLessThan(-5)
    expect(sun(4).azimuth).toBeGreaterThan(20)
  })

  it('raises the Moon from behind the gateway and keeps it clear above the crown through the night', () => {
    expect(moon(T.moonrise).elevation).toBeLessThan(crownSeen(T.moonrise))
    steps(5.2, T.align).forEach((t) => {
      expect(moon(t).elevation - DISC_RADIUS).toBeGreaterThan(crownSeen(t))
      expect(Math.abs(moon(t).azimuth)).toBeLessThan(2)
    })
  })

  it('aligns the Sun and the Moon above the gateway: a total eclipse, then the Sun’s edge breaking free', () => {
    expect(ALIGN.elevation - DISC_RADIUS).toBeGreaterThan(crownSeen(T.align))
    expect(separation(sun(T.align), moon(T.align))).toBeLessThan(0.05)
    expect(eclipse(T.align)).toBeCloseTo(1, 3)
    expect(eclipse(6.9)).toBe(0)
    // After the flood the Sun moves on, but no further than its own width: it stays mostly behind the Moon.
    expect(separation(sun(T.impact), moon(T.impact))).toBeGreaterThan(0.5)
    expect(separation(sun(T.impact), moon(T.impact))).toBeLessThan(DISC_RADIUS)
  })

  it('builds the storm to its height by the alignment, and holds it into the light', () => {
    expect(storm(T.stormStart)).toBe(0)
    expect(storm(T.stormPeak)).toBeCloseTo(1)
    expect(storm(T.impact)).toBeCloseTo(1)
    expect(stormApproach(T.stormPeak + 0.4)).toBeCloseTo(1)
  })

  it('passes through the light of the day in order: Sun Gold morning, Burnt Sienna and Blood Orange dusk, cream light', () => {
    const times = MOODS.map((m) => m.t)
    times.slice(1).forEach((t, i) => expect(t).toBeGreaterThan(times[i]!))
    expect(moodAt(3.25)[0].horizon).toBe(0xe0702a)
    expect(moodAt(3.75)[0].horizon).toBe(0x8e241b)
    expect(moodAt(7.6)[0].horizon).toBe(0xb94a24)
    expect(moodAt(8.5)[0].horizon).toBe(0xe7a52e)
    expect(MOODS[MOODS.length - 1]!.horizon).toBe(0xf4ebdd)
    expect(MOODS[MOODS.length - 1]!.t).toBeGreaterThanOrEqual(T.end)
  })
})

describe('the gateway wakes', () => {
  it('first touches the crown with a thin beam, then floods at the alignment', () => {
    expect(beam(T.awaken - 0.3)).toBe(0)
    expect(beam(T.awaken + 0.4)).toBeCloseTo(0.45, 2)
    expect(beam(T.flood + 0.2)).toBeGreaterThan(2.5)
  })

  it('runs its light down the carvings, from the crown to the sand, before the storm peaks', () => {
    expect(awaken(T.awaken)).toBe(0)
    expect(carvingFront(T.awaken)).toBeGreaterThan(GATE.height)
    expect(carvingFront(7.2)).toBeLessThan(0)
    const fronts = steps(T.awaken, 7.2).map(carvingFront)
    fronts.slice(1).forEach((f, i) => expect(f).toBeLessThanOrEqual(fronts[i]!))
  })

  it('lights its passage only from the alignment, rising to blinding at the impact', () => {
    expect(radiance(T.align - 0.01)).toBe(0)
    const rising = steps(T.align, T.impact).map(radiance)
    rising.slice(1).forEach((r, i) => expect(r).toBeGreaterThanOrEqual(rising[i]!))
    expect(radiance(T.impact)).toBeGreaterThan(1.5)
  })
})

describe('the camera', () => {
  it('starts far out: the gateway small on the horizon', () => {
    expect(gateDistance(0)).toBeGreaterThan(150)
    expect(crownSeen(0)).toBeLessThan(12)
  })

  it('moves forward all the way, slow in the morning, a rush at the end, entering the passage at the impact', () => {
    const path = steps(0, T.impact, 900)
    path.slice(1).forEach((t, i) => expect(gateDistance(t)).toBeLessThan(gateDistance(path[i]!)))
    expect(cameraSpeed(1)).toBeLessThan(10)
    expect(cameraSpeed(T.impact)).toBeGreaterThan(60)
    expect(gateDistance(T.impact)).toBeLessThan(0)
    expect(gateDistance(T.impact - 0.15)).toBeGreaterThan(0)
  })

  it('stays low over the sand without touching it, and enters the passage under the lintel, clear of its walls', () => {
    steps(0, T.impact).forEach((t) => {
      const c = camera(t)
      expect(c.y - duneHeight(c.x, c.z)).toBeGreaterThan(1.2)
    })
    expect(camera(0).y - duneHeight(camera(0).x, camera(0).z)).toBeLessThan(3)
    const entry = camera(T.impact)
    expect(Math.abs(entry.x)).toBeLessThan(GATE.passage - 1.5)
    expect(entry.y).toBeGreaterThan(GATE.sand + 3)
    expect(entry.y).toBeLessThan(GATE.lintel - 3)
    expect(entry.z).toBeLessThan(GATE_FRONT)
  })

  it('moves smoothly: no jumps or snaps between frames, even in the rush', () => {
    const path = steps(0, T.impact, 2000).map(camera)
    path.slice(1).forEach((c, i) => {
      const p = path[i]!
      expect(Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z)).toBeLessThan(0.45)
      expect(Math.abs(c.pitch - p.pitch)).toBeLessThan(0.5)
      expect(Math.abs(c.yaw - p.yaw)).toBeLessThan(0.5)
    })
  })
})

describe('ten seconds, and the page', () => {
  it('keeps to the beats: first light, celestial shift, awakening, impact, reveal', () => {
    expect(T.titleOut).toBe(2)
    expect(T.sunset).toBeLessThanOrEqual(4)
    expect(T.awaken).toBeGreaterThanOrEqual(4)
    expect(T.align).toBeGreaterThanOrEqual(7)
    expect(T.impact).toBe(9)
  })

  it('reveals the page as the camera enters the light', () => {
    expect(intro.impactAt).toBe(T.impact)
  })

  it('is over at ten seconds: the page shows just after the impact and is clear well before 10 s', () => {
    expect(intro.endAt).toBe(10)
    expect(intro.impactAt * 1000 + intro.flashHoldMs + intro.flashOutMs).toBeLessThan(10000)
  })

  it('times the flash on the film clock: full exactly at the impact, never jumping', () => {
    expect(flashAt(T.impact - 0.5)).toBe(0)
    expect(flashAt(intro.impactAt)).toBe(1)
    expect(flashAt(intro.impactAt + (intro.flashHoldMs + intro.flashOutMs) / 1000)).toBeCloseTo(0, 9)
    // At 60 frames a second, no frame-to-frame step in the flash is a cut.
    let prev = 0
    for (let t = 8; t <= 10; t += 1 / 60) {
      const f = flashAt(t)
      expect(Math.abs(f - prev)).toBeLessThan(0.4)
      prev = f
    }
  })

  it('holds, for reduced motion, the aligned Sun and Moon over the waking gateway', () => {
    expect(intro.stillAt).toBeGreaterThanOrEqual(T.align)
    expect(intro.stillAt).toBeLessThan(T.impact - 0.5)
    expect(eclipse(intro.stillAt)).toBeGreaterThan(0.95)
  })
})
