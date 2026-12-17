'use client'

import { Component, useEffect, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from 'react'
import { MoonGlyph, SunGlyph } from '@/components/brand/Glyphs'
import { Logo } from '@/components/brand/Logo'
import { flashAt, intro } from '@/lib/intro'
import styles from './Intro.module.css'
import type { DesertSceneProps, Quality } from './scene/DesertScene'

/**
 * Releasing the page after an unmount waits a tick: a remount in that time (React re-runs effects in development, and
 * may remount a tree) cancels it and carries on, while a real departure lets it run.
 */
let pendingRelease = 0

function webglAvailable() {
  try {
    const c = document.createElement('canvas')
    return Boolean(c.getContext('webgl2') ?? c.getContext('webgl'))
  } catch {
    return false
  }
}

/** If the 3D scene throws (a lost or refused GL context), the intro goes straight to the brand instead of a blank. */
class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    this.props.onError()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

type Scene = { Film: ComponentType<DesertSceneProps>; quality: Quality; still?: number }

/**
 * Plays the ten-second film under its title, and when the camera enters the gateway's light, flashes the homepage into
 * view: the light builds to full the instant the camera arrives, and the page is clear through it. For reduced motion
 * it holds one still frame under the title instead, then the brand, then steps aside.
 *
 * The overlay is in the server markup but hidden unless <html data-intro> was set before paint (see Intro). The 3D
 * code is only loaded when the intro actually plays, so returning visitors never download it. Progress lives on the
 * DOM as data-phase, so nothing re-renders while the film plays. It can be skipped at any moment, with the button or
 * Escape.
 */
export function IntroPlayer() {
  const rootRef = useRef<HTMLDivElement>(null)
  const skipRef = useRef<HTMLButtonElement>(null)
  const startedAt = useRef(0)
  const skip = useRef<() => void>(() => {})
  const ready = useRef<() => void>(() => {})
  const frame = useRef<(t: number) => void>(() => {})
  const failed = useRef<() => void>(() => {})
  const [scene, setScene] = useState<Scene | null>(null)

  useEffect(() => {
    const html = document.documentElement
    const root = rootRef.current
    const mode = html.dataset.intro
    if ((mode !== 'play' && mode !== 'still') || !root) return
    const still = mode === 'still'
    root.dataset.mode = mode
    window.clearTimeout(pendingRelease)

    try {
      sessionStorage.setItem(intro.seenKey, '1')
    } catch {}

    let active = true
    let done = false
    let revealed = false
    const timers: number[] = []
    const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms))

    // The hero's film waits behind the intro instead of playing unseen, and starts as the page is revealed.
    const held = still ? [] : Array.from(document.querySelectorAll<HTMLVideoElement>('#main video'))
    held.forEach((v) => v.pause())
    const resumeVideos = () => {
      held.splice(0).forEach((v) => void v.play().catch(() => {}))
    }

    const release = () => {
      resumeVideos()
      delete html.dataset.intro
      html.style.overflow = ''
    }
    const unmountFilm = () => {
      // Unmounting the canvas frees the GPU: the renderer, and every geometry, texture and material it held. It waits
      // for a quiet moment once the page is up, so the work never lands on a frame anyone is watching.
      const run = () => active && setScene(null)
      if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 2500 })
      else later(1200, run)
    }
    const finish = (quick: boolean) => {
      if (done) return
      done = true
      root.dataset.phase = 'leaving'
      later(quick ? 450 : 1200, () => {
        release()
        unmountFilm()
      })
    }
    // The brand on Desert Cream: after the still frame, or in place of a film that cannot play.
    const reveal = () => {
      if (revealed || done) return
      revealed = true
      root.dataset.phase = 'brand'
      later(intro.brandHoldMs, () => finish(false))
    }

    // The film's ending, driven by the film's own frames: each frame drawn reports its time, and in that same frame the
    // flash is set and the page brought in. Nothing here runs on a separate timer or a CSS clock.
    const flash = root.querySelector<HTMLElement>('[data-flash]')
    let shownFlash = 0
    const setPhase = (phase: string) => {
      if (root.dataset.phase !== phase) root.dataset.phase = phase
    }
    let prepared = false
    // The end of the intro: the page is already in view; this lets it scroll and takes the overlay away.
    const end = () => {
      if (done) return
      done = true
      setPhase('reveal')
      if (flash) flash.style.opacity = '0'
      release()
      unmountFilm()
    }
    frame.current = (t) => {
      if (!active || done || revealed || !startedAt.current || still) return
      // A little ahead of the reveal, the page's first images are decoded, so they are ready the moment it shows.
      if (!prepared && t >= intro.impactAt - 2) {
        prepared = true
        document.querySelectorAll<HTMLImageElement>('#main img').forEach((img, i) => {
          if (i < 6) void img.decode().catch(() => {})
        })
      }
      const f = flashAt(t)
      if (f !== shownFlash && flash) {
        flash.style.opacity = String(f)
        shownFlash = f
      }
      if (t >= intro.endAt) end()
      else if (t >= intro.impactAt) {
        setPhase('reveal')
        resumeVideos()
      } else if (f > 0) setPhase('impact')
    }

    ready.current = () => {
      if (!active || done || revealed || startedAt.current) return
      startedAt.current = performance.now()
      root.dataset.phase = 'film'
      if (still) {
        later(intro.stillHoldMs, reveal)
        return
      }
      // A safety net only: if frames stop coming (a hidden tab), the intro still ends on time.
      later(intro.endAt * 1000 + 500, end)
    }
    failed.current = () => active && reveal()
    skip.current = () => finish(true)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish(true)
    }
    window.addEventListener('keydown', onKey)
    // Keyboard users land on Skip; the ring only shows once they use the keyboard.
    skipRef.current?.focus({ preventScroll: true, focusVisible: false } as FocusOptions)

    const small = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches
    if (!webglAvailable()) {
      reveal()
    } else {
      const quality: Quality = small || (navigator.hardwareConcurrency ?? 8) <= 4 ? 'low' : 'high'
      import('./scene/DesertScene')
        .then((m) => {
          if (active && !done && !revealed)
            setScene({ Film: m.default, quality, still: still ? intro.stillAt : undefined })
        })
        .catch(() => active && reveal())
      later(intro.loadTimeoutMs, () => !startedAt.current && reveal())
    }

    return () => {
      active = false
      timers.forEach(clearTimeout)
      window.removeEventListener('keydown', onKey)
      // Leaving the page mid-intro must never leave it held still.
      pendingRelease = window.setTimeout(release, 0)
    }
  }, [])

  return (
    <div ref={rootRef} className={styles.overlay} data-phase="waiting">
      <div className={styles.stage} aria-hidden="true">
        <div className={styles.film}>
          {scene && (
            <SceneBoundary onError={() => failed.current()}>
              <scene.Film
                quality={scene.quality}
                still={scene.still}
                getTime={() => (startedAt.current ? (performance.now() - startedAt.current) / 1000 : 0)}
                onReady={() => ready.current()}
                onFrame={(t) => frame.current(t)}
              />
            </SceneBoundary>
          )}
        </div>
        <div className={styles.vignette} />
        {/* While the film loads: the Moon and the Sun, quietly, if the wait is long enough to notice. */}
        <div className={styles.loading}>
          <MoonGlyph />
          <SunGlyph />
        </div>
        <p className={styles.title}>
          {/* Word by word, each rising into place in turn, the full stop last. */}
          {intro.title.split(' ').map((word, i) => (
            <span key={word} className={styles.word} style={{ '--i': i } as CSSProperties}>
              {i > 0 ? ' ' : ''}
              {word}
            </span>
          ))}
          <span
            className={`${styles.word} ${styles.stop}`}
            style={{ '--i': intro.title.split(' ').length } as CSSProperties}
          >
            .
          </span>
        </p>
        <div className={styles.flash} data-flash="" />

        <div className={styles.brand}>
          <Logo size="lg" className={styles.logo} />
          <p className={styles.tagline}>{intro.tagline}</p>
        </div>
      </div>

      <button ref={skipRef} type="button" className={styles.skip} onClick={() => skip.current()}>
        Skip intro
      </button>
    </div>
  )
}
