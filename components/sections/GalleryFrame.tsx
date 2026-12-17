import type { CSSProperties, ReactNode } from 'react'
import styles from './GalleryFrame.module.css'
import { bandStops, bead, type Profile, type Tone } from './metal'

/*
 * The ONE SUN ONE MOON gallery frame: a slim, architectural bronze frame, drawn as vector geometry.
 *
 * Outside in: a fine rounded bead, a narrow brushed face in muted champagne bronze, and a chamfer stepping down to a
 * recessed dark-bronze lining, finished with a fine bevelled sight edge, inside which the photograph sits. The face is
 * satin-brushed along each rail, as real metal is finished, varies gently in tone along its length, is worn a little
 * brighter at the outer corners where hands touch it, and carries a faint patina and the odd tiny casting pore. Each corner is a mitre joint, engraved as a hairline, with a pair of small
 * joinery marks on both rails close by. Nothing else: the photograph is the subject.
 *
 * The bronze is lit from one light (top left): the moulding's height profile gives each side's surface normals, and
 * those are shaded with a soft, matte metallic response (see metal.ts). It is computed once, at module load.
 */

const PHOTO_W = 288
const PHOTO_H = 432 // the photographs' 2:3 crop, unchanged
const BRONZE = 10
const LINING = 4.5
const EDGE = BRONZE + LINING
const W = PHOTO_W + EDGE * 2 // 317
const H = PHOTO_H + EDGE * 2 // 461
const WIN = { x0: EDGE, y0: EDGE, x1: W - EDGE, y1: H - EDGE }

// ---------- the bronze profile: height across the band, s from the outer edge ----------
const FACE_START = 2.5
const FACE_END = 8.2
const profile: Profile = (s) => {
  if (s < 0.3) return (Math.max(0, s) / 0.3) * 1.4 // outer wall
  if (s < 1.9) return bead(s, 1.1, 0.8, 1.4) // fine bead
  if (s < FACE_START) return 1.4 - 0.3 * Math.sin((Math.PI * (s - 1.9)) / 0.6) // quirk
  if (s < FACE_END) return 1.4 + 0.12 * Math.sin((Math.PI * (s - FACE_START)) / (FACE_END - FACE_START)) // face
  return Math.max(0.2, 1.4 - (s - FACE_END) * 0.67) // inner chamfer
}
// Muted: champagne bronze rather than gold, a touch deeper on the bead and the chamfer.
const tone: Tone = (s) => (s < FACE_START ? 0.84 : s < FACE_END ? 0.9 : 0.78)

type Side = 'top' | 'right' | 'bottom' | 'left'
const SIDES: Record<Side, { dir: [number, number]; vec: [number, number, number, number] }> = {
  top: { dir: [0, 1], vec: [0, 0, 0, 1] },
  right: { dir: [-1, 0], vec: [1, 0, 0, 0] },
  bottom: { dir: [0, -1], vec: [0, 1, 0, 0] },
  left: { dir: [1, 0], vec: [0, 0, 1, 0] },
}
const SIDE_NAMES = Object.keys(SIDES) as Side[]
const STOPS = Object.fromEntries(
  SIDE_NAMES.map((side) => [side, bandStops(profile, BRONZE, SIDES[side].dir, 2.2, tone)]),
) as Record<Side, [number, string][]>

const pts = (list: number[][]) => list.map(([x, y]) => `${x},${y}`).join(' ')
const B = BRONZE
const RAILS: Record<Side, string> = {
  top: pts([
    [0, 0],
    [W, 0],
    [W - B, B],
    [B, B],
  ]),
  right: pts([
    [W, 0],
    [W, H],
    [W - B, H - B],
    [W - B, B],
  ]),
  bottom: pts([
    [W, H],
    [0, H],
    [B, H - B],
    [W - B, H - B],
  ]),
  left: pts([
    [0, H],
    [0, 0],
    [B, B],
    [B, H - B],
  ]),
}

// ---------- engraving ----------
const ENGRAVE_DARK = 'rgb(38 26 14)'
const ENGRAVE_LIGHT = 'rgb(238 222 186)'
const MITRES = `M0 0L${B} ${B}M${W} 0L${W - B} ${B}M${W} ${H}L${W - B} ${H - B}M0 ${H}L${B} ${H - B}`
// A pair of fine marks across the face of each rail, a short way from every corner.
const MARK_AT = 18
const MARK_GAP = 1.7
const JOINERY = [MARK_AT, MARK_AT + MARK_GAP]
  .flatMap((d) => [
    // Top and bottom rails: short vertical lines across the face.
    `M${d} ${FACE_START}V${FACE_END}`,
    `M${W - d} ${FACE_START}V${FACE_END}`,
    `M${d} ${H - FACE_START}V${H - FACE_END}`,
    `M${W - d} ${H - FACE_START}V${H - FACE_END}`,
    // Left and right rails: short horizontal lines across the face.
    `M${FACE_START} ${d}H${FACE_END}`,
    `M${FACE_START} ${H - d}H${FACE_END}`,
    `M${W - FACE_START} ${d}H${W - FACE_END}`,
    `M${W - FACE_START} ${H - d}H${W - FACE_END}`,
  ])
  .join('')

function Engrave({ d, width = 0.32 }: { d: string; width?: number }) {
  return (
    <g fill="none" strokeLinecap="round">
      <path d={d} stroke={ENGRAVE_LIGHT} strokeWidth={width * 0.8} opacity={0.45} transform="translate(0.3 0.35)" />
      <path d={d} stroke={ENGRAVE_DARK} strokeWidth={width} opacity={0.75} />
    </g>
  )
}

const pct = (n: number, of: number) => `${(n / of) * 100}%`
const ROOT_STYLE: CSSProperties = { aspectRatio: `${W} / ${H}` }
const WINDOW_STYLE: CSSProperties = {
  left: pct(WIN.x0, W),
  top: pct(WIN.y0, H),
  width: pct(PHOTO_W, W),
  height: pct(PHOTO_H, H),
}
// The hover highlight is masked to the bronze band: inset by the band's width (padding % resolves against width).
const SHEEN_STYLE: CSSProperties = { padding: pct(BRONZE, W) }

type GalleryFrameProps = {
  /** Unique per instance: the SVG's gradient and filter ids are scoped with it. */
  id: string
  /** The artwork, filling the frame's 2:3 opening. */
  children: ReactNode
}

/**
 * A slim bronze gallery frame around its children. An ancestor may set --px and --py (0-1, the pointer's position over
 * it) to place the faint reflection that crosses the bronze on hover.
 */
export function GalleryFrame({ id, children }: GalleryFrameProps) {
  const ref = (name: string) => `${id}-${name}`
  const url = (name: string) => `url(#${ref(name)})`
  const ring = `M0 0H${W}V${H}H0Z M${B} ${B}V${H - B}H${W - B}V${B}Z`

  return (
    <div className={styles.root} style={ROOT_STYLE}>
      <div className={styles.window} style={WINDOW_STYLE}>
        {children}
      </div>

      <svg className={styles.metal} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
        <defs>
          {SIDE_NAMES.map((side) => {
            const [x1, y1, x2, y2] = SIDES[side].vec
            return (
              <linearGradient key={side} id={ref(side)} x1={x1} y1={y1} x2={x2} y2={y2}>
                {STOPS[side].map(([o, c]) => (
                  <stop key={o} offset={o} stopColor={c} />
                ))}
              </linearGradient>
            )
          })}
          {/* Satin brushing: fine noise stretched along the rail, read as the parallel strokes of the finishing brush. */}
          {(['h', 'v'] as const).map((dir) => (
            <filter key={dir} id={ref(`brush-${dir}`)} x="0" y="0" width="100%" height="100%">
              <feTurbulence
                type="fractalNoise"
                baseFrequency={dir === 'h' ? '0.003 1.9' : '1.9 0.003'}
                numOctaves="3"
                seed={dir === 'h' ? 3 : 7}
              />
              <feColorMatrix type="saturate" values="0" />
            </filter>
          ))}
          {/* Tonal drift: long, gentle variations in tone along each rail, as no length of cast bronze is even. */}
          {(['h', 'v'] as const).map((dir) => (
            <filter key={dir} id={ref(`drift-${dir}`)} x="0" y="0" width="100%" height="100%">
              <feTurbulence
                type="fractalNoise"
                baseFrequency={dir === 'h' ? '0.012 0.08' : '0.08 0.012'}
                numOctaves="2"
                seed={dir === 'h' ? 19 : 23}
              />
              <feColorMatrix type="saturate" values="0" />
            </filter>
          ))}
          {/* Casting pores: sparse, tiny pits in the metal, the marks of a real cast rather than a perfect surface. */}
          <filter id={ref('pores')} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="1" seed="31" />
            <feColorMatrix values="0 0 0 0 0.16  0 0 0 0 0.11  0 0 0 0 0.05  12 0 0 0 -8.2" />
          </filter>
          {/* Wear: the outer corners, handled most, are rubbed a little brighter. */}
          <radialGradient id={ref('wear')} r="0.5">
            <stop offset="0" stopColor="rgb(255 238 200)" stopOpacity="0.32" />
            <stop offset="1" stopColor="rgb(255 238 200)" stopOpacity="0" />
          </radialGradient>
          {/* Patina: soft, uneven darkening, as on bronze that has been handled and has aged. */}
          <filter id={ref('patina')} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="3" seed="11" />
            <feColorMatrix values="0 0 0 0 0.16  0 0 0 0 0.1  0 0 0 0 0.04  0 0 0 -2.4 1.3" />
          </filter>
          {/* The lining: dark, oil-rubbed bronze, matte, catching a little more light towards the lower right. */}
          <linearGradient id={ref('lining')} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={W} y2={H}>
            <stop offset="0" stopColor="rgb(40 30 19)" />
            <stop offset="1" stopColor="rgb(58 44 28)" />
          </linearGradient>
          {/* The sight edge: a hairline bevel where the lining turns down to the photograph, shaded on the sides that
              face away from the light. */}
          <linearGradient
            id={ref('sight')}
            gradientUnits="userSpaceOnUse"
            x1={WIN.x0}
            y1={WIN.y0}
            x2={WIN.x1}
            y2={WIN.y1}
          >
            <stop offset="0" stopColor="rgb(78 60 38)" />
            <stop offset="1" stopColor="rgb(150 122 82)" />
          </linearGradient>
          <linearGradient id={ref('shade-up')} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="rgb(10 6 3)" stopOpacity="0.3" />
            <stop offset="1" stopColor="rgb(10 6 3)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={ref('shade-left')} x1="1" y1="0" x2="0" y2="0">
            <stop offset="0" stopColor="rgb(10 6 3)" stopOpacity="0.26" />
            <stop offset="1" stopColor="rgb(10 6 3)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={ref('shade-down')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="rgb(10 6 3)" stopOpacity="0.55" />
            <stop offset="1" stopColor="rgb(10 6 3)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={ref('shade-right')} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="rgb(10 6 3)" stopOpacity="0.45" />
            <stop offset="1" stopColor="rgb(10 6 3)" stopOpacity="0" />
          </linearGradient>
          <clipPath id={ref('h-rails')}>
            <polygon points={RAILS.top} />
            <polygon points={RAILS.bottom} />
          </clipPath>
          <clipPath id={ref('v-rails')}>
            <polygon points={RAILS.left} />
            <polygon points={RAILS.right} />
          </clipPath>
          <clipPath id={ref('bronze')}>
            <path d={ring} clipRule="evenodd" />
          </clipPath>
        </defs>

        {/* The lining, between the bronze and the photograph, with the bronze's shadow falling across it. */}
        <path
          d={`M${B} ${B}H${W - B}V${H - B}H${B}Z M${WIN.x0} ${WIN.y0}V${WIN.y1}H${WIN.x1}V${WIN.y0}Z`}
          fill={url('lining')}
          fillRule="evenodd"
        />
        {/* Ambient occlusion in the recess: deepest under the lit top and left rails, lighter along the others. */}
        <rect x={B} y={B} width={W - B * 2} height={LINING} fill={url('shade-down')} />
        <rect x={B} y={B} width={LINING * 0.8} height={H - B * 2} fill={url('shade-right')} />
        <rect x={B} y={H - B - LINING * 0.7} width={W - B * 2} height={LINING * 0.7} fill={url('shade-up')} />
        <rect x={W - B - LINING * 0.6} y={B} width={LINING * 0.6} height={H - B * 2} fill={url('shade-left')} />

        {/* The bronze: four mitred rails, each lit across its profile, then brushed along its length. */}
        {SIDE_NAMES.map((side) => (
          <polygon key={side} points={RAILS[side]} fill={url(side)} />
        ))}
        <g style={{ mixBlendMode: 'soft-light' }}>
          <g opacity="0.42">
            <rect width={W} height={H} filter={url('brush-h')} clipPath={url('h-rails')} />
            <rect width={W} height={H} filter={url('brush-v')} clipPath={url('v-rails')} />
          </g>
          <g opacity="0.5">
            <rect width={W} height={H} filter={url('drift-h')} clipPath={url('h-rails')} />
            <rect width={W} height={H} filter={url('drift-v')} clipPath={url('v-rails')} />
          </g>
        </g>
        <rect width={W} height={H} filter={url('patina')} clipPath={url('bronze')} opacity="0.32" />
        <rect width={W} height={H} filter={url('pores')} clipPath={url('bronze')} opacity="0.4" />
        <g clipPath={url('bronze')}>
          {[
            [0, 0],
            [W, 0],
            [W, H],
            [0, H],
          ].map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r={B * 2.2} fill={url('wear')} />
          ))}
        </g>

        <Engrave d={MITRES} width={0.3} />
        <Engrave d={JOINERY} />

        {/* The sight edge, then the photograph set just below it: a soft occlusion along all four edges, deeper at
            the lit top and left. */}
        <rect
          x={WIN.x0 - 0.55}
          y={WIN.y0 - 0.55}
          width={PHOTO_W + 1.1}
          height={PHOTO_H + 1.1}
          fill="none"
          stroke={url('sight')}
          strokeWidth="1.1"
        />
        <rect x={WIN.x0} y={WIN.y0} width={PHOTO_W} height="3" fill={url('shade-down')} opacity="0.5" />
        <rect x={WIN.x0} y={WIN.y0} width="2.4" height={PHOTO_H} fill={url('shade-right')} opacity="0.5" />
        <rect x={WIN.x0} y={WIN.y1 - 1.8} width={PHOTO_W} height="1.8" fill={url('shade-up')} opacity="0.6" />
        <rect x={WIN.x1 - 1.6} y={WIN.y0} width="1.6" height={PHOTO_H} fill={url('shade-left')} opacity="0.6" />
        <rect
          x={WIN.x0}
          y={WIN.y0}
          width={PHOTO_W}
          height={PHOTO_H}
          fill="none"
          stroke="rgb(14 8 4)"
          strokeWidth="0.4"
          opacity="0.7"
        />
      </svg>

      {/* A soft highlight that follows the pointer across the bronze only. */}
      <div className={styles.sheen} style={SHEEN_STYLE} aria-hidden="true" />
    </div>
  )
}
