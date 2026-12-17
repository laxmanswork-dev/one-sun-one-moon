'use client'

import { useEffect, useRef, type ReactNode } from 'react'

/**
 * Tracks the pointer over its children and exposes its position as --px and --py (0-1), so a frame's reflection can
 * follow it. Only on devices that hover, and never where reduced motion is preferred; otherwise it is inert.
 */
export function FrameTilt({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el || !window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return
    let frame = 0
    let [px, py] = [0.5, 0.5]
    const apply = () => {
      frame = 0
      el.style.setProperty('--px', px.toFixed(3))
      el.style.setProperty('--py', py.toFixed(3))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply)
    }
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
      py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
      schedule()
    }
    const leave = () => {
      ;[px, py] = [0.5, 0.5]
      schedule()
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', leave)
    }
  }, [])

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  )
}
