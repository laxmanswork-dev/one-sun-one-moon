/**
 * The homepage's intro, the celestial gateway: ten seconds of real-time 3D film (components/intro/scene). A monumental
 * sandstone gateway, half buried in the dunes, seen from far off at first light; the day races into night; the Moon
 * rises over it and its carvings wake; a storm gathers round it; the Sun climbs back to meet the Moon above it, and
 * the aligned light floods through its passage as the camera rushes in. That light becomes the page. The choreography
 * lives in components/intro/scene/timeline.ts; the timings here follow it.
 *
 *   0 – 2 s    WE ARE ARRIVING, over the morning.
 *   8.86 s     The flash builds as the camera rushes into the passage's light.
 *   9.0 s      The camera enters the light (timeline T.impact): the flash is full, the last 3D frame has been drawn.
 *   9.2 s      The page shows through the clearing flash, all clear by 9.62 s.
 *   10 s       The intro is over: the page scrolls and the overlay is gone.
 *
 * The flash follows the film's own frame times (flashAt), never a separate timer, so picture and page stay together.
 */
export const intro = {
  title: 'We are arriving',
  /** The camera enters the gateway's light (timeline T.impact). */
  impactAt: 9,
  /**
   * The flash builds over the last moment of the rush and clears off the page. It holds at full for a fifth of a second
   * first: the page under it is being painted for the first time, and that one long frame is hidden in the light.
   */
  flashInMs: 140,
  flashHoldMs: 200,
  flashOutMs: 420,
  /** The intro's length, in seconds. */
  endAt: 10,
  /**
   * For those who prefer less motion: one still frame of the film (the Sun and the Moon aligned above the gateway, its
   * carvings alight, the storm round it) under the title, then the brand, then the page. Seconds into the film, and how
   * long each is held.
   */
  stillAt: 7.9,
  stillHoldMs: 1800,
  brandHoldMs: 2200,
  tagline: 'We build solutions that scale.',
  /** If the 3D scene is not ready by then (a slow device or connection), the intro goes straight to the brand. */
  loadTimeoutMs: 9000,
  /** sessionStorage key: once set, the intro does not play again in this browser session. */
  seenKey: 'osom-intro-seen',
} as const

/**
 * The flash's brightness at film time t, in seconds: it builds over the last moment of the rush, is full the instant
 * the camera enters the light, and clears off the page straight after.
 */
export function flashAt(t: number) {
  const impact = intro.impactAt
  const rise = intro.flashInMs / 1000
  const hold = intro.flashHoldMs / 1000
  const out = intro.flashOutMs / 1000
  if (t <= impact - rise) return 0
  if (t < impact) return ((t - (impact - rise)) / rise) ** 2
  if (t <= impact + hold) return 1
  const k = Math.min(1, (t - impact - hold) / out)
  return (1 - k) ** 3
}
