import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { duneHeight, GATE, GATE_FRONT, rng } from './procedural'

/*
 * The gateway: monumental sandstone, built here in code. Two battered pylons flank a tall passage, crossed by a lintel;
 * cavetto cornices with roll mouldings crown them; stepped jambs frame the passage; on the lintel, a carved Sun held
 * in a crescent Moon. Its edges are worn round and pitted by centuries of blown sand (in the geometry); its coursed
 * blocks, strata, incised panels, wind-scoured streaks and the sand settled on its ledges are in its shader, at the
 * stone's own scale. When it wakes, light runs down the incised lines of its carvings.
 */

// ---------- erosion ----------

function hash3(i: number, j: number, k: number) {
  let h = (i * 374761393 + j * 668265263 + k * 1274126177) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function noise3(x: number, y: number, z: number) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const iz = Math.floor(z)
  const f = (v: number) => v * v * (3 - 2 * v)
  const u = f(x - ix)
  const v = f(y - iy)
  const w = f(z - iz)
  const l = (a: number, b: number, t: number) => a + (b - a) * t
  const c = (a: number, b: number, d: number) => hash3(ix + a, iy + b, iz + d)
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  )
}
/** How deeply the stone is worn at a point, 0-1: broad hollows, with smaller pits and flaking in them. */
function wear(x: number, y: number, z: number) {
  return (
    noise3(x * 0.32, y * 0.32, z * 0.32) * 0.55 +
    noise3(x * 1.1 + 9, y * 1.1, z * 1.1) * 0.3 +
    noise3(x * 3.4, y * 3.4 + 4, z * 3.4) * 0.15
  )
}

type Block = {
  x0: number
  x1: number
  y0: number
  y1: number
  z0: number
  z1: number
  /** The outer face's lean: how far it moves in (negative: out) over the block's height, and on which side (+x or -x). */
  lean?: { side: -1 | 1; by: number }
  /** The front and back faces' lean, the same way, metres. */
  leanZ?: number
  /** How worn: the depth of its erosion at its edges, metres. */
  worn: number
  cell: number
}

/**
 * One block of masonry, subdivided finely enough to be worn: its faces lean as given, and its surface is eaten away,
 * deepest at its edges and corners. The wear moves each point towards the block's inside by an amount that depends on
 * position alone, so the faces stay joined at their edges.
 */
function block(b: Block) {
  const w = b.x1 - b.x0
  const h = b.y1 - b.y0
  const d = b.z1 - b.z0
  const seg = (n: number) => Math.max(1, Math.ceil(n / b.cell))
  const g = new THREE.BoxGeometry(w, h, d, seg(w), seg(h), seg(d))
  const p = g.attributes.position as THREE.BufferAttribute
  const cx = (b.x0 + b.x1) / 2
  const cy = (b.y0 + b.y1) / 2
  const cz = (b.z0 + b.z1) / 2
  for (let i = 0; i < p.count; i++) {
    const lx = p.getX(i)
    const ly = p.getY(i)
    const lz = p.getZ(i)
    const ex = w / 2 - Math.abs(lx)
    const ey = h / 2 - Math.abs(ly)
    const ez = d / 2 - Math.abs(lz)
    // Distance to the nearest edge: on a face one of the three is zero, so it is the smaller of the other two.
    const e = [ex, ey, ez].sort((m, n) => m - n)
    const edge = Math.exp(-e[1]! / 0.8)
    const f = (v: number) => Math.exp(-v / 0.5)
    let nx = -Math.sign(lx) * f(ex)
    let ny = -Math.sign(ly) * f(ey)
    let nz = -Math.sign(lz) * f(ez)
    const nl = Math.hypot(nx, ny, nz) || 1
    nx /= nl
    ny /= nl
    nz /= nl
    let x = cx + lx
    let y = cy + ly
    let z = cz + lz
    const k = (y - b.y0) / h
    // The faces' lean, from the foot up.
    if (b.lean) {
      const outer = (lx / w + 0.5) * (b.lean.side > 0 ? 1 : -1) + (b.lean.side > 0 ? 0 : 1)
      x -= b.lean.side * b.lean.by * k * outer
    }
    if (b.leanZ) z -= Math.sign(lz) * b.leanZ * k * (Math.abs(lz) / (d / 2))
    const depth = b.worn * (0.12 + 0.88 * edge) * wear(x, y, z)
    x += nx * depth
    y += ny * depth
    z += nz * depth
    p.setXYZ(i, x, y, z)
  }
  g.computeVertexNormals()
  return g.toNonIndexed()
}

/** A round moulding from a to b: the torus roll along a cornice's foot or up a pylon's corner. */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, high: boolean) {
  const len = a.distanceTo(b)
  const g = new THREE.CylinderGeometry(r, r, len, high ? 14 : 8, Math.max(1, Math.round(len / 1.2)))
  const p = g.attributes.position as THREE.BufferAttribute
  // Worn like the rest: its surface pitted, the same way along its length.
  const dir = b.clone().sub(a).normalize()
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
  const mid = a.clone().add(b).multiplyScalar(0.5)
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const radial = Math.hypot(v.x, v.z)
    const world = v.clone().applyQuaternion(q).add(mid)
    const s = 1 - (0.28 * wear(world.x, world.y, world.z) * radial) / r
    v.x *= s
    v.z *= s
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.applyQuaternion(q)
  g.translate(mid.x, mid.y, mid.z)
  g.computeVertexNormals()
  return g.toNonIndexed()
}

/** The lintel's carving: a Sun disc, cradled by a crescent Moon, horns up. Centred on the origin, facing +z. */
function emblem(high: boolean) {
  const curve = high ? 96 : 48
  const sunShape = new THREE.Shape().absarc(0, 0.62, 1.72, 0, Math.PI * 2, false)
  const crescent = new THREE.Shape()
  // The outer edge, round the bottom from horn to horn, then back round the inner edge.
  const R = 2.8
  const r = 2.42
  const oy = 0
  const iy = 0.66
  // Where the two circles cross: the horns' tips.
  const yc = (R * R - r * r + iy * iy) / (2 * iy)
  const xc = Math.sqrt(Math.max(0, R * R - yc * yc))
  const a0 = Math.atan2(yc - oy, xc)
  const a1 = Math.PI - a0
  crescent.absarc(0, oy, R, a1, a0 + Math.PI * 2, false)
  const b0 = Math.atan2(yc - iy, xc)
  const b1 = Math.PI - b0
  crescent.absarc(0, iy, r, b0 + Math.PI * 2, b1, true)
  const opts = (depth: number) => ({
    depth,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.07,
    bevelSegments: high ? 3 : 1,
    curveSegments: curve,
  })
  const sunGeo = new THREE.ExtrudeGeometry(sunShape, opts(0.32))
  const moonGeo = new THREE.ExtrudeGeometry(crescent, opts(0.42))
  const g = mergeGeometries([sunGeo, moonGeo])!
  sunGeo.dispose()
  moonGeo.dispose()
  return g
}

// ---------- the stone's surface ----------

const STONE_GLSL = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vWN;
  uniform float glowFront;
  uniform float glow;
  uniform float time;
  uniform vec3 glowColor;
  float sh21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float sn(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(sh21(i), sh21(i + vec2(1.0, 0.0)), u.x), mix(sh21(i + vec2(0.0, 1.0)), sh21(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float sfbm(vec2 p) { float s = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { s += sn(p) * a; p = p * 2.07 + 5.3; a *= 0.5; } return s; }
  // A groove's profile across its width: a V-cut, softened.
  float groove(float d, float w) { return 1.0 - smoothstep(w * 0.45, w, d); }
  float segment(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a; vec2 ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
  // One incised sign in a cell of [-0.5, 0.5]: a few strokes, chosen by the cell's hash, from a small vocabulary of
  // discs, crescents, rays, bars, steps and waves: an inscription that is never quite read.
  float glyph(vec2 q, float id) {
    float k = floor(id * 8.0);
    float k2 = fract(id * 17.31);
    float d = 1e3;
    if (k < 1.0) d = abs(length(q) - 0.27);
    else if (k < 2.0) d = max(abs(length(q) - 0.27), -(length(q - vec2(0.13, 0.06)) - 0.24));
    else if (k < 3.0) { d = abs(length(q - vec2(0.0, 0.08)) - 0.13); d = min(d, segment(q, vec2(-0.3, -0.24), vec2(0.3, -0.24))); }
    else if (k < 4.0) { d = segment(q, vec2(0.0, -0.36), vec2(0.0, 0.36)); d = min(d, segment(q, vec2(-0.22, 0.12), vec2(0.22, 0.12))); }
    else if (k < 5.0) { d = segment(q, vec2(-0.3, -0.3), vec2(0.0, 0.3)); d = min(d, segment(q, vec2(0.0, 0.3), vec2(0.3, -0.3))); }
    else if (k < 6.0) { float w = q.y - 0.12 * sin(q.x * 14.0); d = min(abs(w - 0.1), abs(w + 0.12)); d = max(d, abs(q.x) - 0.33); }
    else if (k < 7.0) { d = min(segment(q, vec2(-0.3, -0.25), vec2(-0.3, 0.05)), segment(q, vec2(-0.3, 0.05), vec2(0.3, 0.05))); d = min(d, segment(q, vec2(0.3, 0.05), vec2(0.3, 0.3))); }
    else { d = abs(length(q) - 0.17); for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472; vec2 r = vec2(cos(a), sin(a)); d = min(d, segment(q, r * 0.25, r * 0.36)); } }
    if (k2 < 0.35) d = min(d, length(q - vec2(0.3, 0.32)) - 0.035);
    return groove(d, 0.06);
  }
  // A panel of signs in columns, its frame incised round it. Coordinates in metres on the face.
  float inscription(vec2 p, vec2 lo, vec2 hi, float seed) {
    if (p.x < lo.x - 0.3 || p.x > hi.x + 0.3 || p.y < lo.y - 0.3 || p.y > hi.y + 0.3) return 0.0;
    float frame = 0.7 * groove(min(min(abs(p.x - lo.x + 0.18), abs(p.x - hi.x - 0.18)), min(abs(p.y - lo.y + 0.18), abs(p.y - hi.y - 0.18))), 0.05);
    frame *= step(lo.x - 0.25, p.x) * step(p.x, hi.x + 0.25) * step(lo.y - 0.25, p.y) * step(p.y, hi.y + 0.25);
    if (p.x < lo.x || p.x > hi.x || p.y < lo.y || p.y > hi.y) return frame;
    float colW = 1.08;
    float rowH = 0.92;
    vec2 c = vec2((p.x - lo.x) / colW, (hi.y - p.y) / rowH);
    vec2 cell = floor(c);
    vec2 q = (fract(c) - 0.5) * vec2(colW, rowH) / 0.86;
    // The dividing lines between columns.
    float divider = groove(abs(fract(c.x) - 0.0) * colW, 0.035) + groove(abs(fract(c.x) - 1.0) * colW, 0.035);
    float id = sh21(cell + seed);
    // Some cells worn blank, many worn shallow: centuries of sand have blurred the inscription.
    float worn = step(0.2, sh21(cell * 1.7 + seed + 3.0)) * (0.35 + 0.65 * sn(cell * 0.45 + seed));
    return max(frame, max(divider * 0.55, glyph(q, id) * worn));
  }
`

/**
 * Sandstone: coursed blocks with their joints, strata running through them, incised panels, streaks and pits from the
 * wind, sand lying on every ledge. Shading only; the stone's form is in its geometry.
 */
function stoneMaterial(high: boolean) {
  const uniforms = {
    glowFront: { value: GATE.height + 1 },
    glow: { value: 0 },
    time: { value: 0 },
    glowColor: { value: new THREE.Color(1, 0.6, 0.18) },
  }
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 })
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;\nvarying vec3 vWN;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWN = normalize(mat3(modelMatrix) * objectNormal);`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${STONE_GLSL}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 an = abs(vWN);
        bool side = an.x > an.z;
        bool up = an.y > 0.72;
        // Along the face: x on the front and back, z on the sides.
        float u = side ? vWorld.z : vWorld.x;
        // Coursed masonry: rows of blocks 1.15 m high, each row's joints staggered, each block its own length and tone.
        float course = 1.15;
        float row = floor(vWorld.y / course);
        float len = 2.1 + 0.9 * sh21(vec2(row, 3.0));
        float uo = u + sh21(vec2(row, 9.0)) * len;
        float blockId = sh21(vec2(row, floor(uo / len)) + (side ? 41.0 : 0.0));
        vec2 inBlock = vec2(fract(uo / len) * len, fract(vWorld.y / course) * course);
        float toJoint = min(min(inBlock.x, len - inBlock.x), min(inBlock.y, course - inBlock.y));
        float jw = 0.035 + 0.03 * sn(vWorld.xy * 3.0 + vWorld.z);
        float joint = up ? 0.0 : groove(toJoint, jw);
        // Strata: layers of the bed it was quarried from, warped, running through block after block.
        float sy = vWorld.y * 1.4 + sfbm(vec2(u * 0.06, vWorld.y * 0.05)) * 3.0;
        float strata = sn(vec2(sy, 0.5)) * 0.65 + sn(vec2(sy * 3.1, 2.0)) * 0.35;
        vec3 cream = vec3(0.66, 0.48, 0.3);
        vec3 ochre = vec3(0.52, 0.3, 0.14);
        vec3 sienna = vec3(0.36, 0.15, 0.07);
        vec3 stone = mix(cream, ochre, smoothstep(0.32, 0.72, strata));
        stone = mix(stone, sienna, smoothstep(0.62, 0.9, sfbm(vec2(u * 0.11 + 7.0, vWorld.y * 0.35))) * 0.55);
        stone *= 0.88 + 0.24 * blockId;
        // Pits and flaking, and streaks the wind and the rare rain have drawn down the faces.
        float pits = sfbm(vec2(u, vWorld.y) * 2.3 + vWorld.z * 0.7);
        float streak = smoothstep(0.5, 0.85, sfbm(vec2(u * 1.6, vWorld.y * 0.07 + 3.0)));
        stone *= 1.0 - 0.22 * streak - 0.18 * smoothstep(0.55, 0.8, pits);
        // The carvings: inscribed panels on the pylons' fronts and down the passage's walls; a band of waves along the
        // lintel; paired lines down the jambs.
        float cut = 0.0;
        float ax = abs(vWorld.x);
        // One inscription call for whichever face this is: the shader compiler inlines every call, and on Windows
        // (Direct3D) a second copy of the panel code doubled the stone shader's compile time before the film could start.
        bool front = !side && !up && vWN.z > 0.0;
        bool wall = side && !up && ax < 4.7;
        if (front || wall) {
          float outer = ${GATE.halfWidth.toFixed(2)} - 2.6 * clamp(vWorld.y / 29.2, 0.0, 1.0) - 2.4;
          vec2 pp = front ? vec2(ax, vWorld.y) : vec2(vWorld.z - ${GATE.z.toFixed(1)}, vWorld.y);
          vec2 lo = front ? vec2(8.2, 7.6) : vec2(-4.4, 4.0);
          vec2 hi = front ? vec2(outer - 0.6, 24.6) : vec2(4.4, 16.6);
          float seed = front ? (vWorld.x > 0.0 ? 11.0 : 23.0) : 5.0;
          cut = inscription(pp, lo, hi, seed);
        }
        if (front) {
          if (ax < 6.3 && vWorld.y > 18.6 && vWorld.y < 19.8) {
            float wv = vWorld.y - 19.2 - 0.2 * sin(vWorld.x * 2.4);
            cut = max(cut, groove(abs(wv), 0.05) * step(ax, 6.0));
          }
          if (ax > 4.1 && ax < 6.3 && vWorld.y < 18.4) cut = max(cut, groove(abs(ax - 4.75), 0.04) + groove(abs(ax - 5.75), 0.04));
        }
        cut = clamp(cut, 0.0, 1.0);
        stone *= 1.0 - 0.42 * cut - 0.35 * joint;
        // Sand: settled on every ledge and top, and dusting the foot of the walls.
        float sandy = (up ? smoothstep(0.35, 0.65, sfbm(vWorld.xz * 0.9)) : 0.0) + (1.0 - smoothstep(2.0, 5.5, vWorld.y + 2.5 * pits));
        stone = mix(stone, vec3(0.62, 0.4, 0.2), clamp(sandy, 0.0, 1.0) * 0.75);
        diffuseColor.rgb *= stone;
        // The surface's relief, for the light to rake across: joints and carvings cut in, the pitted face.
        float relief = -0.03 * joint - 0.045 * cut + 0.02 * pits;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 dpx = dFdx(-vViewPosition);
          vec3 dpy = dFdy(-vViewPosition);
          vec3 r1 = cross(dpy, normal);
          vec3 r2 = cross(normal, dpx);
          float det = dot(dpx, r1);
          vec2 dh = vec2(dFdx(relief), dFdy(relief));
          normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // The waking light, running down the carvings from the crown: brightest at its leading edge.
        float lit = smoothstep(glowFront - 0.7, glowFront + 0.7, vWorld.y);
        float lead = exp(-abs(vWorld.y - glowFront) * 0.9);
        float shimmer = 0.8 + 0.2 * sn(vec2(vWorld.x * 2.0 + time * 3.0, vWorld.y * 2.0 - time * 5.0));
        totalEmissiveRadiance += glowColor * cut * glow * (lit + lead * 2.6) * shimmer;`,
      )
  }
  m.customProgramCacheKey = () => `gate-stone-${high ? 'h' : 'l'}`
  return { material: m, uniforms }
}

export type Gateway = {
  group: THREE.Group
  /** Each frame: where the light has reached down the carvings, how bright it is, and the emblem's own light. */
  update: (o: { front: number; glow: number; emblem: number; time: number }) => void
  dispose: () => void
}

export function createGateway(high: boolean): Gateway {
  const cell = high ? 0.55 : 0.95
  const parts: THREE.BufferGeometry[] = []
  const zf = GATE_FRONT
  const zb = GATE.z - GATE.depth / 2
  const P = GATE.passage
  const pylonTop = 29.2
  for (const s of [-1, 1] as const) {
    const xi = s * P
    const xo = s * GATE.halfWidth
    // The pylon, its outer face and its front and back battered inwards as it rises.
    parts.push(
      block({
        x0: Math.min(xi, xo),
        x1: Math.max(xi, xo),
        y0: -1,
        y1: pylonTop,
        z0: zb,
        z1: zf,
        lean: { side: s, by: 2.6 },
        leanZ: 0.28,
        worn: 0.55,
        cell,
      }),
    )
    // Its cornice: a cavetto flaring out over the top.
    const topOuter = s * (GATE.halfWidth - 2.6)
    parts.push(
      block({
        x0: Math.min(s * (P - 0.15), topOuter),
        x1: Math.max(s * (P - 0.15), topOuter),
        y0: pylonTop,
        y1: GATE.height,
        z0: zb + 0.28,
        z1: zf - 0.28,
        lean: { side: s, by: -0.95 },
        leanZ: -0.9,
        worn: 0.32,
        cell,
      }),
    )
    // The roll mouldings: under the cornice, front, back and outer side, and up the battered corners.
    const yRoll = pylonTop - 0.35
    const zr = zf - 0.28 + 0.05
    const zrb = zb + 0.28 - 0.05
    const xr = topOuter + s * 0.05
    parts.push(rod(new THREE.Vector3(xi, yRoll, zr), new THREE.Vector3(xr, yRoll, zr), 0.36, high))
    parts.push(rod(new THREE.Vector3(xi, yRoll, zrb), new THREE.Vector3(xr, yRoll, zrb), 0.36, high))
    parts.push(rod(new THREE.Vector3(xr, yRoll, zrb), new THREE.Vector3(xr, yRoll, zr), 0.36, high))
    for (const z of [zf + 0.05, zb - 0.05])
      parts.push(
        rod(
          new THREE.Vector3(xo + s * 0.05, -1, z),
          new THREE.Vector3(xr, yRoll, z - Math.sign(z - GATE.z) * 0.33),
          0.32,
          high,
        ),
      )
    // The jamb: a raised frame down each side of the passage's mouth, and a step in, narrowing it.
    parts.push(
      block({
        x0: Math.min(s * (P - 0.6), s * 6.4),
        x1: Math.max(s * (P - 0.6), s * 6.4),
        y0: -1,
        y1: GATE.lintel + 1.4,
        z0: zf - 1.4,
        z1: zf + 0.55,
        worn: 0.2,
        cell,
      }),
    )
  }
  // The lintel across the passage, its architrave over the mouth, and its cornice and roll.
  parts.push(block({ x0: -6.6, x1: 6.6, y0: GATE.lintel, y1: 25.6, z0: zb + 0.4, z1: zf + 0.1, worn: 0.35, cell }))
  parts.push(
    block({ x0: -6.4, x1: 6.4, y0: GATE.lintel, y1: GATE.lintel + 1.4, z0: zf - 0.3, z1: zf + 0.55, worn: 0.18, cell }),
  )
  parts.push(
    block({ x0: -6.7, x1: 6.7, y0: 25.6, y1: 27.1, z0: zb + 0.4, z1: zf + 0.1, leanZ: -0.75, worn: 0.25, cell }),
  )
  parts.push(rod(new THREE.Vector3(-6.6, 25.4, zf + 0.12), new THREE.Vector3(6.6, 25.4, zf + 0.12), 0.3, high))
  // Fallen blocks, half sunk in the sand before it.
  const r = rng(5)
  for (const [x, z, sx, sy, sz] of [
    [-15.5, zf + 9, 3.4, 1.7, 2.2],
    [-11.8, zf + 13.5, 2.2, 1.2, 1.6],
    [17.5, zf + 6.5, 3.0, 1.5, 2.6],
  ] as const) {
    const g = block({
      x0: -sx / 2,
      x1: sx / 2,
      y0: -sy / 2,
      y1: sy / 2,
      z0: -sz / 2,
      z1: sz / 2,
      worn: 0.4,
      cell: cell * 0.6,
    })
    g.rotateZ((r() - 0.5) * 0.35)
    g.rotateY(r() * 1.2)
    g.translate(x, duneHeight(x, z) - sy * 0.18, z)
    parts.push(g)
  }
  const geometry = mergeGeometries(parts)!
  parts.forEach((g) => g.dispose())
  geometry.computeBoundingSphere()

  const stone = stoneMaterial(high)
  const mesh = new THREE.Mesh(geometry, stone.material)
  mesh.castShadow = true
  mesh.receiveShadow = true

  // The emblem on the lintel: finer stone, and the first thing the light wakes.
  const emblemGeo = emblem(high)
  const emblemMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0.62, 0.44, 0.27),
    roughness: 0.72,
    metalness: 0,
    emissive: new THREE.Color(1, 0.62, 0.2),
    emissiveIntensity: 0,
  })
  const mark = new THREE.Mesh(emblemGeo, emblemMat)
  mark.position.set(0, 22.5, zf + 0.1)
  mark.scale.setScalar(0.85)
  mark.castShadow = true
  mark.receiveShadow = true

  const group = new THREE.Group()
  group.add(mesh, mark)
  return {
    group,
    update: ({ front, glow, emblem: e, time }) => {
      stone.uniforms.glowFront.value = front
      stone.uniforms.glow.value = glow
      stone.uniforms.time.value = time
      emblemMat.emissiveIntensity = e
    },
    dispose: () => {
      geometry.dispose()
      stone.material.dispose()
      emblemGeo.dispose()
      emblemMat.dispose()
    },
  }
}
