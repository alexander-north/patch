import { Vector3 } from 'three'
import { drape, footprints, obstructed, skirt } from './desktopRouting'
import { resolveEnd } from './analysis'
import { desktopDepth, edgeTolerance } from './deskParts'
import type { Cable, Desk, End, Project, Vec } from './model'
import { facePosition, faces } from './portFace'

// Representative bend targets in mm. See README
// for example assemblies. A mixed lead takes the stiffer known end.
function radius(connector = '') {
  const tag = connector.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (/^(MINI)?(DISPLAYPORT|DP)/.test(tag)) return 76
  if (/HDMI|DVI|VGA/.test(tag)) return 48
  if (/^AC$|^IEC|^MAINS/.test(tag)) return 40
  if (/RJ45|ETHERNET/.test(tag)) return 25
  if (/USB|LIGHTNING|THUNDERBOLT/.test(tag)) return 20
  if (/35MM|635MM|AUDIO|RCA|XLR/.test(tag)) return 15
  return 0
}

export function bendRadius(p: Project, c: Cable) {
  return (
    Math.max(
      radius(resolveEnd(p, c.from).port?.connector),
      radius(resolveEnd(p, c.to).port?.connector),
    ) || 30
  )
}

const normals: Vec[] = [
  [0, 0, -1],
  [0, 0, 1],
  [-1, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
]
const up = new Vector3(0, 1, 0)

// A single edge clip can leave a small diagonal shortcut through the lip.
// Guide the sleeve just outside the adjoining face within the same tolerance
// used by the clearance warning. Deeper shortcuts still require a user edit.
function guide(desk: Desk, a: Vector3, b: Vector3) {
  const depth = desktopDepth(desk, a.toArray(), b.toArray())
  if (!depth || depth > edgeTolerance) return
  const low = desk.height - desk.thickness
  for (const [outer, inner] of [
    [a, b],
    [b, a],
  ]) {
    const y = inner.y <= low ? low - 6 : inner.y >= desk.height ? desk.height + 6 : undefined
    if (y === undefined) continue
    for (const axis of ['x', 'z'] as const) {
      const limit = (axis === 'x' ? desk.width : desk.depth) / 2
      if (Math.abs(outer[axis]) < limit || Math.abs(inner[axis]) >= limit) continue
      const edge = Math.sign(outer[axis]) * (limit + 6)
      const t = Math.min(1, (edge - inner[axis]) / (outer[axis] - inner[axis]))
      const corner = inner.clone().lerp(outer, t)
      corner[axis] = edge
      corner.y = y
      return corner
    }
  }
}

export const defaultSag = 16
export function autoSag(c: Cable) {
  return !c.bend && c.sag == null && c.length != null && Number.isFinite(c.length)
}
export type Cubic = [Vector3, Vector3, Vector3, Vector3]
const steps = 32

export function splitCurve([a, b, c, d]: Cubic, t: number): [Cubic, Cubic] {
  const ab = a.clone().lerp(b, t),
    bc = b.clone().lerp(c, t),
    cd = c.clone().lerp(d, t)
  const left = ab.clone().lerp(bc, t),
    right = bc.clone().lerp(cd, t)
  const point = left.clone().lerp(right, t)
  return [
    [a, ab, left, point],
    [point, right, cd, d],
  ]
}

// Keep virtual bends (the lip of a desk or a rounded elbow) on the
// appropriate side when a user splits a multi-part span.
function section(base: Cubic[], a: Vector3, b: Vector3, start = 0, end = base.length) {
  const result: Cubic[] = []
  for (let i = 0; i < base.length; i++) {
    const lo = Math.max(0, start - i),
      hi = Math.min(1, end - i)
    if (hi <= lo) continue
    let part: Cubic = [...base[i]]
    if (hi < 1) part = splitCurve(part, hi)[0]
    if (lo > 0) part = splitCurve(part, lo / hi)[1]
    result.push(part)
  }
  if (!result.length) return [line(a, b)]
  result[0][0] = a
  result.at(-1)![3] = b
  return result
}

// Draw, measure, check clearance and hit-test the same 3D centreline.
// Samples are independent of the zoom, projection and visible portions.
export function sampleSpan(curves: Cubic[], uniform = false): Vec[] {
  const result: Vec[] = [curves[0][0].toArray()]
  for (const [a, b, c, d] of curves) {
    if (
      !uniform &&
      curves.length === 1 &&
      b.equals(a.clone().lerp(d, 1 / 3)) &&
      c.equals(a.clone().lerp(d, 2 / 3))
    )
      return [a.toArray(), d.toArray()]
    for (let i = 1; i < steps; i++) {
      const t = i / steps,
        u = 1 - t
      const p = u * u * u,
        q = 3 * u * u * t,
        r = 3 * u * t * t,
        s = t * t * t
      result.push([
        p * a.x + q * b.x + r * c.x + s * d.x,
        p * a.y + q * b.y + r * c.y + s * d.y,
        p * a.z + q * b.z + r * c.z + s * d.z,
      ])
    }
    result.push(d.toArray())
  }
  return result
}

export function pathLength(spans: Cubic[][]) {
  let length = 0
  for (const span of spans) {
    const line = sampleSpan(span)
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i]
      length += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    }
  }
  return length
}

export function rotateOffset(v: Vec, degrees: number) {
  return new Vector3(...v).applyAxisAngle(up, (degrees * Math.PI) / 180)
}

function socket(p: Project, end: End) {
  const { device, port } = resolveEnd(p, end)
  if (!device || !port) return
  const index = faces.findIndex((face) => facePosition(face, device.size, port.at).inside)
  return normals[index]
}

function line(a: Vector3, b: Vector3): Cubic {
  return [a, a.clone().lerp(b, 1 / 3), a.clone().lerp(b, 2 / 3), b]
}

// Existing orthogonal and elliptical routes use the original turning plane.
// The arc joins the legs tangentially, with enough room for short legs.
function preset(a: Vector3, b: Vector3, horizontal: boolean, r: number, ellipse: boolean): Cubic[] {
  const corner = horizontal
    ? new Vector3(b.x, a.y, a.z)
    : Math.hypot(a.x, a.z) >= Math.hypot(b.x, b.z)
      ? new Vector3(a.x, b.y, a.z)
      : new Vector3(b.x, a.y, b.z)
  const x = a.distanceTo(corner),
    y = b.distanceTo(corner)
  if (Math.min(x, y) < 1e-6) return [line(a, b)]
  const radius = Math.min(r, x, y)
  const start = ellipse ? a : corner.clone().lerp(a, radius / x)
  const end = ellipse ? b : corner.clone().lerp(b, radius / y)
  const k = (4 * (Math.SQRT2 - 1)) / 3
  const arc: Cubic = [start, start.clone().lerp(corner, k), end.clone().lerp(corner, k), end]
  const curves = [arc]
  if (!ellipse && x > radius) curves.unshift(line(a, start))
  if (!ellipse && y > radius) curves.push(line(end, b))
  return curves
}

function blendJoins(desk: Desk, spans: Cubic[][], r: number, blocked?: (curves: Cubic[]) => boolean) {
  for (let i = 1; i < spans.length; i++) {
    const a = spans[i - 1].at(-1)!,
      b = spans[i][0],
      point = b[0]
    const before = point.clone().sub(a[0]),
      after = b[3].clone().sub(point)
    const reach = Math.min(before.length() * 0.35, after.length() * 0.35, 2 * r)
    const dir = before.normalize().add(after.normalize()).normalize()
    if (reach < 0.01 || !dir.lengthSq()) continue
    const left = a[2],
      right = b[1]
    a[2] = point.clone().addScaledVector(dir, -reach)
    b[1] = point.clone().addScaledVector(dir, reach)
    if (penetrates(desk, [a]) || penetrates(desk, [b]) || blocked?.([a, b])) {
      a[2] = left
      b[1] = right
    }
  }
}

function penetrates(desk: Desk, curves: Cubic[]) {
  const points = sampleSpan(curves)
  return points.some((v, i) => i > 0 && desktopDepth(desk, points[i - 1], v) > 0)
}

function pull(
  a: Vector3,
  b: Vector3,
  drop: number,
  normal: Vec | undefined,
  angle: number,
  r: number,
  surface: boolean,
) {
  const offset = b
    .clone()
    .sub(a)
    .multiplyScalar(1 / 3)
  // On the desk, sweep out from the socket face instead of adding a short
  // straight stub and another sharp turn. Suspended runs hang under gravity.
  if (normal && normal[1] === 0) {
    const axis = rotateOffset(normal, angle)
    const reach = Math.min(offset.length() * 1.35, Math.max(2 * r, offset.length() * 0.85))
    if (surface && axis.dot(offset) < offset.length() * 0.85) {
      // If the target is directly behind the socket, a pull along the
      // normal alone would double back over itself. Sweep to one side.
      const side = axis.clone().cross(up)
      const across = side.dot(offset)
      const turn = Math.max(0, -axis.dot(offset) - 2 * Math.abs(across))
      const sweep = Math.min(reach, turn) * (across < 0 ? -1 : 1)
      offset.x = axis.x * reach + side.x * sweep
      offset.z = axis.z * reach + side.z * sweep
    } else offset.addScaledVector(axis, Math.min(reach * 0.45, r))
  }
  // A rising chord can cancel the pull of gravity at the lower port.
  // Ease that tangent downward too, fading to a straight drop when the
  // sockets are stacked without room for a return bend.
  const room = Math.min(1, Math.hypot(b.x - a.x, b.z - a.z) / (2 * r))
  const rise = Math.max(0, b.y - a.y)
  offset.y -= room * (drop + Math.min(2 * drop, rise / 2))
  return offset
}

// Smooth joins at clips can cancel the bow completely. Restore the
// missing deflection in the middle, preserving each end and its tangent.
function hangAtClips(desk: Desk, segment: Cubic, sag: number, floor: number): Cubic[] {
  const [a, b, c, d] = segment
  const bow = (3 / 8) * (a.y + d.y - b.y - c.y)
  // Keep the parameterization stable for user edits as the desk moves.
  const [left, right] = splitCurve(segment, 0.5)
  const middle = [left[2], left[3], right[1]]
  const drop = Math.min(sag - bow, ...middle.map((p) => p.y - floor))
  if (sag > 0 && drop > 0) {
    for (const p of middle) p.y -= drop
    if (
      floor < desk.height &&
      Math.max(a.y, b.y, c.y, d.y) > desk.height - desk.thickness &&
      penetrates(desk, [left, right])
    )
      return splitCurve(segment, 0.5)
  }
  return [left, right]
}

// The two halves meet with a horizontal tangent at full drop. A fixed clip
// keeps its tangent, while a free port can point down towards the bight.
function fullDrop(
  span: Cubic[],
  floor: number,
  fromPort: boolean,
  toPort: boolean,
  radius: number,
): Cubic[] {
  const [a, b, c, m] = span[0],
    [, d, e, f] = span[1]
  const y = floor + 3
  const low = m.clone().setY(y)
  // Give the long side of an uneven drop more room to turn at the bottom.
  const slope = (a.y - f.y) / Math.max(1, a.distanceTo(f))
  const width = d.clone().sub(c).setY(0).multiplyScalar(0.5)
  // Vertically stacked sockets still need space for the return bend.
  if (width.lengthSq() < 1e-6) width.set(radius, 0, 0)
  low.addScaledVector(width, 0.5 * slope)
  const first = fromPort ? b.clone().setY(y + (a.y - y) / 3) : b
  const last = toPort ? e.clone().setY(y + (f.y - y) / 3) : e
  return [
    [a, first, low.clone().sub(width), low],
    [low, low.clone().add(width), last, f],
  ]
}

// Each chord is affine in the amount paid out. Its length is convex, so
// find the minimum first (a clip or handle may give the taut curve a bow)
// and then solve on the increasing side. This avoids a jump at tension.
function fitLength(taut: Cubic[][], loose: Cubic[][], moving: boolean[], installed: number) {
  const result = [...taut]
  let fixed = 0
  const groups = [true, false].map((travel) => {
    const indices = taut.flatMap((s, i) => (s !== loose[i] && moving[i] === travel ? [i] : []))
    const chords: number[][] = []
    for (const i of indices) {
      const a = sampleSpan(taut[i], true),
        b = sampleSpan(loose[i], true)
      for (let j = 1; j < a.length; j++) {
        const x = a[j][0] - a[j - 1][0],
          y = a[j][1] - a[j - 1][1],
          z = a[j][2] - a[j - 1][2]
        const u = b[j][0] - b[j - 1][0] - x,
          v = b[j][1] - b[j - 1][1] - y,
          w = b[j][2] - b[j - 1][2] - z
        chords.push([x * x + y * y + z * z, x * u + y * v + z * w, u * u + v * v + w * w])
      }
    }
    function evaluate(t: number, slope = false) {
      let sum = 0
      for (const [a, b, c] of chords) {
        const length = Math.sqrt(Math.max(0, a + t * (2 * b + t * c)))
        sum += slope ? (b + t * c) / (length || 1) : length
      }
      return sum
    }
    function solve(start: number, goal: number, slope = false) {
      let lo = start,
        hi = 1
      for (let step = 0; step < 24; step++) {
        const t = (lo + hi) / 2
        const delta = evaluate(t, slope) - goal
        if (Math.abs(delta) < 0.0001) return t
        if (delta < 0) lo = t
        else hi = t
      }
      return (lo + hi) / 2
    }
    const start = evaluate(0, true) < -0.0001 ? solve(0, 0, true) : 0
    const minimum = evaluate(start)
    return { indices, start, minimum, maximum: evaluate(1), solve }
  })
  if (installed > 0)
    for (let i = 0; i < taut.length; i++) if (taut[i] === loose[i]) fixed += pathLength([taut[i]])
  let extra = Math.max(0, installed - fixed - groups[0].minimum - groups[1].minimum)
  // Pay out slack between moving and fixed supports first, then elsewhere.
  for (const { indices, start, minimum, maximum, solve } of groups) {
    const take = Math.min(extra, Math.max(0, maximum - minimum))
    extra -= take
    const t = take < 0.0001 ? start : minimum + take >= maximum ? 1 : solve(start, minimum + take)
    if (!t) continue
    for (const i of indices)
      result[i] = taut[i].map(
        (curve, j) => curve.map((v, k) => v.clone().lerp(loose[i][j][k], t)) as Cubic,
      )
  }
  return result
}

// Construct the entire spline together. A guide has a common direction on
// both sides, while the distances to its neighbours set independent pulls.
function natural(
  desk: Desk,
  nodes: Vector3[],
  c: Cable,
  angles: number[],
  r: number,
  sockets: (Vec | undefined)[],
  trays: Set<string>,
  drops?: Map<number, Cubic[]>,
) {
  const segments: { curve: Cubic; floor: number; bow?: number; tray: boolean }[] = []
  const auto = autoSag(c)
  const sag = auto ? 0 : (c.sag ?? defaultSag) / 100
  const guides = new Set<number>()
  for (let i = 0; i < nodes.length - 1; i++) {
    const start = nodes[i],
      end = nodes[i + 1]
    const corner = guide(desk, start, end)
    if (corner) guides.add(segments.length)
    for (const [a, b] of corner
      ? [
          [start, corner],
          [corner, end],
        ]
      : [[start, end]]) {
      const length = a.distanceTo(b)
      const onTop =
        Math.min(a.y, b.y) >= desk.height &&
        desktopDepth(desk, [a.x, desk.height - 1, a.z], [b.x, desk.height - 1, b.z]) > 0
      const support = onTop ? desk.height : 0
      const supportId =
        i > 0 && c.anchors[i - 1].parent === c.anchors[i]?.parent ? c.anchors[i - 1].parent : undefined
      const tray = supportId !== undefined && trays.has(supportId)
      // A cubic with both controls lowered by 4/3 of the desired sag
      // reproduces a parabola. Leave the floor and desktop as supports.
      // The two clips around a lip and the short feed into the tray
      // restrain the jacket. Paying out slack here makes it loop through
      // the tray bottom or double back along the edge.
      const prev = c.anchors[i - 1]?.parent,
        next = c.anchors[i]?.parent
      const wrap =
        supportId === 'desk' &&
        Math.hypot(a.x - b.x, a.z - b.z) < 1 &&
        Math.max(a.y, b.y) >= desk.height &&
        Math.min(a.y, b.y) <= desk.height - desk.thickness
      const feed = (prev === 'desk' && trays.has(next)) || (next === 'desk' && trays.has(prev))
      const mounted = wrap || feed || (supportId && supportId !== 'desk' && supportId !== 'floor')
      const drop = mounted
        ? 0
        : Math.max(
            0,
            Math.min((4 * length * sag) / 3, Math.min(a.y, b.y) - support - 5 + Math.abs(a.y - b.y) / 3),
          )
      const surface = onTop && Math.max(a.y, b.y) - desk.height < 80
      const bow =
        !corner && !mounted && (auto || nodes.length > 2)
          ? Math.min(drop * 0.75, Math.hypot(a.x - b.x, a.z - b.z) * sag)
          : undefined
      const left = pull(a, b, drop, a === nodes[0] ? sockets[0] : undefined, angles[0], r, surface)
      const right = pull(
        b,
        a,
        drop,
        b === nodes.at(-1) ? sockets[1] : undefined,
        angles.at(-1)!,
        r,
        surface,
      )
      segments.push({ curve: [a, left.add(a), right.add(b), b], floor: support, bow, tray })
    }
  }
  for (let i = 1; i < segments.length; i++) {
    const prev = segments[i - 1].curve,
      next = segments[i].curve,
      point = next[0]
    const incoming = point.clone().sub(prev[2]),
      outgoing = next[1].clone().sub(point)
    const tangent = incoming.clone().normalize().add(outgoing.clone().normalize())
    if (segments[i - 1].tray || segments[i].tray) {
      if (segments[i].tray && Math.abs(point.y - next[3].y) < 1e-6) tangent.copy(outgoing)
      else if (segments[i].tray && segments[i - 1].tray && Math.abs(point.y - prev[0].y) < 1e-6)
        tangent.copy(incoming)
      else if (!segments[i].tray) tangent.y = 0
    }
    if (tangent.lengthSq() < 1e-8) continue
    tangent.normalize()
    const size = Math.min(prev[0].distanceTo(point), next[3].distanceTo(point))
    const limit = Math.min(size * 0.45, Math.max(size * 0.28, r))
    prev[2] = point.clone().addScaledVector(tangent, -Math.min(incoming.length(), limit))
    next[1] = point.clone().addScaledVector(tangent, Math.min(outgoing.length(), limit))
  }
  const spans: Cubic[][] = []
  for (let i = 0; i < segments.length; i++) {
    const { floor, bow } = segments[i]
    let segment = segments[i].curve
    const [a, b, d, e] = segment
    // Avoid an automatic bow cutting through the surface on which it rests.
    for (const v of [b, d]) v.y = Math.max(floor, v.y)
    if (
      !desktopDepth(desk, a.toArray(), e.toArray()) &&
      Math.min(a.y, b.y, d.y, e.y) < desk.height &&
      Math.max(a.y, b.y, d.y, e.y) > desk.height - desk.thickness
    ) {
      // Shrink a crowded tangent before giving up its direction.
      for (let j = 0; j < 6 && penetrates(desk, [segment]); j++) {
        b.lerp(a, 0.5)
        d.lerp(e, 0.5)
      }
      if (penetrates(desk, [segment])) segment = line(a, e)
    }
    if (guides.has(i - 1)) spans.at(-1)!.push(segment)
    else {
      const span = bow === undefined ? [segment] : hangAtClips(desk, segment, bow, floor)
      if (drops && bow !== undefined && Math.max(a.y, e.y) > floor + 3) {
        const loose = fullDrop(span, floor, i === 0, i === segments.length - 1, r)
        if (
          floor === desk.height ||
          Math.max(a.y, b.y, d.y, e.y) <= desk.height - desk.thickness ||
          !penetrates(desk, loose)
        )
          drops.set(spans.length, loose)
      }
      spans.push(span)
    }
  }
  return spans
}

export function curveBuilder(
  p: Project,
  c: Cable,
  horizontal: (a: number, b: number) => boolean,
  lifts: boolean[],
) {
  const r = bendRadius(p, c)
  const bodies = c.bend ? [] : footprints(p)
  const sockets = [socket(p, c.from), socket(p, c.to)]
  const trays = new Set(p.devices.filter((d) => d.kind === 'tray').map((d) => d.id))
  // An inserted control splits one span. Keep computing tangents outside
  // that span from the original supports, until a handle is reset to Auto.
  const keep = [0]
  c.anchors.forEach((a, i) => {
    if (a.split == null || !a.incoming || !a.outgoing) keep.push(i + 1)
  })
  keep.push(c.anchors.length + 1)
  const automatic =
    keep.length === c.anchors.length + 2
      ? c
      : { ...c, anchors: keep.slice(1, -1).map((i) => c.anchors[i - 1]) }
  const planes = keep.slice(1).map((b, i) => horizontal(keep[i], b))
  const moving = keep
    .slice(1)
    .flatMap((j, i) => Array<boolean>(j - keep[i]).fill(lifts[j] !== lifts[keep[i]]))
  return (height: number, points: Vec[], angles: number[], release: boolean) => {
    const drops = autoSag(c) ? new Map<number, Cubic[]>() : undefined
    const nodes = points.map((v) => new Vector3(...v))
    const desk = { ...p.desk, height }
    const supports = automatic === c ? nodes : keep.map((i) => nodes[i])
    const base = c.bend
      ? supports.slice(1).map((b, i) => {
          const a = supports[i]
          return c.bend === 'straight' ? [line(a, b)] : preset(a, b, planes[i], r, c.bend === 'ellipse')
        })
      : natural(desk, supports, automatic, angles, r, sockets, trays, drops)
    if (c.bend === 'ellipse' || c.bend === 'elbow') blendJoins(desk, base, r)
    function avoid(span: Cubic[], i: number, j: number, drop?: Cubic[]) {
      const a = span[0][0],
        b = span.at(-1)![3]
      if (!bodies.length || Math.min(a.y, b.y) < height) return
      const boxes = bodies.filter(
        (box) =>
          span.some((curve) => curve.some((v) => v.y <= height + box.top + 6)) ||
          drop?.some((curve) => curve.some((v) => v.y <= height + box.top + 6)),
      )
      if (!boxes.length) return
      const start = i === 0 ? c.from.device : undefined,
        end = j === nodes.length - 1 ? c.to.device : undefined
      const blocked = (curves: Cubic[]) => obstructed(boxes, sampleSpan(curves), height, start, end)
      if (!blocked(span) && !(drop && blocked(drop))) return
      const left = start && sockets[0] ? rotateOffset(sockets[0], angles[i]) : undefined
      const right = end && sockets[1] ? rotateOffset(sockets[1], angles[j]) : undefined
      const detour = skirt(boxes, a, b, r, left, right)
      if (!detour || blocked(detour)) return
      const draped = drape(detour, height, drops ? 1 : (c.sag ?? defaultSag) / 100)
      const hanging = draped === detour || blocked(draped) ? detour : draped
      return { tight: drops ? detour : hanging, hanging }
    }
    const diverted = new Set<number>()
    for (let i = 0; i < base.length; i++) {
      const detour = avoid(base[i], keep[i], keep[i + 1], drops?.get(i))
      if (detour) {
        if (keep[i + 1] === keep[i] + 1) diverted.add(keep[i])
        base[i] = detour.tight
        if (detour.tight === detour.hanging) drops?.delete(i)
        else drops?.set(i, detour.hanging)
      }
    }
    let k = 0
    const loose: Cubic[][] = []
    const taut = nodes.slice(1).map((b, i) => {
      const a = nodes[i]
      if (i === keep[k + 1]) k++
      const split = keep[k + 1] - keep[k] > 1
      const left = i === 0 ? c.startHandle : c.anchors[i - 1].outgoing
      const right = i === nodes.length - 2 ? c.endHandle : c.anchors[i].incoming
      function shape(source: Cubic[]) {
        const span = split
          ? section(
              source,
              a,
              b,
              i === keep[k] ? 0 : c.anchors[i - 1].split,
              i + 1 === keep[k + 1] ? undefined : c.anchors[i].split,
            )
          : source
        if (left) span[0][1] = rotateOffset(left, angles[i]).add(a)
        if (right) span.at(-1)![2] = rotateOffset(right, angles[i + 1]).add(b)
        return span
      }
      const span = shape(base[k])
      const drop = drops?.get(k)
      const relaxed = drop ? shape(drop) : span
      if (split || left || right) {
        const detour = avoid(span, i, i + 1, relaxed)
        if (detour) {
          diverted.add(i)
          loose.push(detour.hanging)
          return detour.tight
        }
      }
      if (drops) loose.push(relaxed)
      return span
    })
    // Restore a common tangent at a dragged guide when a neighbouring
    // span took a detour. Never round back into the obstacle.
    if (diverted.size)
      c.anchors.forEach((anchor, i) => {
        if (!anchor.free || !(diverted.has(i) || diverted.has(i + 1))) return
        const blocked = (curves: Cubic[]) =>
          obstructed(
            bodies,
            sampleSpan(curves),
            height,
            i === 0 ? c.from.device : undefined,
            i === c.anchors.length - 1 ? c.to.device : undefined,
          )
        blendJoins(desk, [taut[i], taut[i + 1]], r, blocked)
        if (drops) blendJoins(desk, [loose[i], loose[i + 1]], r, blocked)
      })
    return drops && loose.some((span, i) => span !== taut[i])
      ? fitLength(taut, loose, moving, release ? c.length! : 0)
      : taut
  }
}
