import type { Cable, Device, End, Project, Vec } from './model'
import { autoSag, curveBuilder, pathLength, sampleSpan } from './cablePath'
import { angleFor, swivels } from './arms'

export type Reach = 'short' | 'tight' | 'fits' | 'unknown'
export type Measurement = {
  /** Drawn route including any loose cable hanging in the current pose. */
  current: number
  /** Required reach before automatic sag, when enabled. */
  required?: number
  /** Maximum required reach during travel. */
  worst: number
  height: number
  /** Primary arm angle kept for existing single-arm documents. */
  angle: number
  /** Independently sampled joints that affect this cable. */
  angles?: Record<string, number>
  /** Installed minus route minus allowance, in mm. */
  margin: number | null
  currentMargin: number | null
  status: Reach
  currentStatus: Reach
}

type Rotation = { degrees: number; cos: number; sin: number }
type Joint = { id: string; start: Rotation; turn: Rotation }
type Step = { device: Device; joint?: Joint; fixed?: Rotation }
type Frame = { chain: Step[]; lifts: boolean; at: Vec }
function rotation(degrees: number): Rotation {
  const radians = (degrees * Math.PI) / 180
  return { degrees, cos: Math.cos(radians), sin: Math.sin(radians) }
}

// Resolve each attachment chain once. Points attached to the same arm share a
// joint for the duration of one calculation, never mutating the saved project.
function frame(
  p: Project,
  parent: string,
  at: Vec,
  joints = new Map<string, Joint>(),
): Frame | undefined {
  const chain: Step[] = []
  while (parent !== 'desk' && parent !== 'floor') {
    const device = p.devices.find((d) => d.id === parent)
    if (!device || chain.some((s) => s.device === device)) return
    let joint = joints.get(device.id)
    if (swivels(device) && !joint) {
      const start = rotation(angleFor(p, device.id))
      joint = { id: device.id, start, turn: start }
      joints.set(device.id, joint)
    }
    chain.push({
      device,
      joint,
      fixed: !joint && device.yaw && device.kind !== 'monitor' ? rotation(device.yaw) : undefined,
    })
    parent = device.parent
  }
  return { chain, lifts: parent === 'desk', at }
}

function transform(f: Frame, height: number): Vec {
  let [x, y, z] = f.at
  for (const { device, joint, fixed } of f.chain) {
    const turn = joint?.turn ?? fixed
    if (turn) {
      const { cos, sin } = turn
      const previousX = x
      x = cos * x + sin * z
      z = cos * z - sin * previousX
    }
    x += device.at[0]
    y += device.at[1]
    z += device.at[2]
  }
  return [x, y + (f.lifts ? height : 0), z]
}

export function normalizeAngle(degrees: number) {
  const turn = degrees % 360
  return turn > 180 ? turn - 360 : turn < -180 ? turn + 360 : turn || 0
}

/** Heading of the local forward axis in plan, including each parent. */
export function heading(p: Project, id: string) {
  const f = frame(p, id, [0, 0, 0])
  const angle =
    f?.chain.reduce((sum, step) => sum + (step.joint?.turn.degrees ?? step.fixed?.degrees ?? 0), 0) ?? 0
  return normalizeAngle(angle)
}

export function world(p: Project, parent: string, at: Vec): Vec {
  const f = frame(p, parent, at)
  return f ? transform(f, p.desk.height) : [NaN, NaN, NaN]
}

/** Express the path of a point as a fixed base plus horizontal offsets from
 * each rotating joint. The innermost offset turns with every ancestor arm. */
export function travel(p: Project, parent: string, at: Vec) {
  const f = frame(p, parent, at)
  if (!f) return
  let [x, y, z] = at
  const offsets: [number, number][] = []
  for (const { device, joint, fixed } of f.chain) {
    if (joint) {
      offsets.push([x, z])
      x = z = 0
    } else if (fixed) {
      const { cos, sin } = fixed
      ;[x, z] = [cos * x + sin * z, cos * z - sin * x]
      // Fixed ancestors rotate the entire path, including inner joint offsets.
      for (const offset of offsets) {
        const [u, v] = offset
        offset[0] = cos * u + sin * v
        offset[1] = cos * v - sin * u
      }
    }
    x += device.at[0]
    y += device.at[1]
    z += device.at[2]
  }
  return { x, y, z, lifts: f.lifts, offsets }
}

function points(p: Project, c: Cable, joints = new Map<string, Joint>()): Frame[] {
  function port(end: End) {
    const device = p.devices.find((d) => d.id === end.device)
    const socket = device?.ports.find((s) => s.id === end.port)
    return socket && frame(p, end.device, socket.at, joints)
  }
  const all = [port(c.from), ...c.anchors.map((a) => frame(p, a.parent, a.at, joints)), port(c.to)]
  return all.every((f): f is Frame => f !== undefined) ? all : []
}

/** An unresolved endpoint or anchor invalidates the entire route. */
export function route(p: Project, c: Cable): Vec[] {
  return points(p, c).map((f) => transform(f, p.desk.height))
}

function pathFor(p: Project, c: Cable, frames: Frame[]) {
  if (!frames.length) return () => []
  // Decide the bending plane once per span so crossing a port's height
  // during the sweep does not switch a preset from vertical to horizontal.
  const build = curveBuilder(
    p,
    c,
    (i, j) => {
      const a = frames[i],
        b = frames[j]
      return a.lifts === b.lifts && Math.abs(transform(a, 0)[1] - transform(b, 0)[1]) < 1e-6
    },
    frames.map((f) => f.lifts),
  )
  return (height: number, release = true) =>
    build(
      height,
      frames.map((f) => transform(f, height)),
      frames.map((f) =>
        f.chain.reduce((n, s) => n + (s.joint?.turn.degrees ?? s.fixed?.degrees ?? 0), 0),
      ),
      release,
    )
}

export function cableCurves(p: Project, c: Cable) {
  return pathFor(p, c, points(p, c))(p.desk.height)
}

export function cableSpans(p: Project, c: Cable) {
  return cableCurves(p, c).map((span) => sampleSpan(span))
}

export function cableLine(p: Project, c: Cable) {
  return cableSpans(p, c).flatMap((span, i) => (i ? span.slice(1) : span))
}

export const ANGLE_STEP = 5
const sweep = Array.from({ length: 120 / ANGLE_STEP + 1 }, (_, i) => rotation(-60 + i * ANGLE_STEP))
const EPSILON = 1e-8 // mm, absorb floating point noise at exact equality
function compare(c: Cable, length: number): { status: Reach; margin: number | null } {
  if (
    c.length == null ||
    !Number.isFinite(c.length) ||
    !Number.isFinite(length) ||
    !Number.isFinite(c.slack)
  )
    return { status: 'unknown', margin: null }
  const extra = c.length - length
  const margin = extra - c.slack
  return {
    status: extra < -EPSILON ? 'short' : margin < -EPSILON ? 'tight' : 'fits',
    margin: Math.abs(margin) < EPSILON ? 0 : margin,
  }
}

/** Test reach with automatic slack pulled out, keeping bends, manual edits
 * and hidden sections. Service slack is a separate sizing allowance. */
export function measure(p: Project, c: Cable): Measurement {
  const joints = new Map<string, Joint>()
  const frames = points(p, c, joints)
  const curves = pathFor(p, c, frames)
  function distance(h: number) {
    if (!frames.length) return NaN
    return pathLength(curves(h, false))
  }
  const active = [...joints.values()].filter(
    (j) => frames.some((f) => !f.chain.some((s) => s.joint === j)) || (c.bend && c.bend !== 'straight'),
  )
  const primary = p.devices.find((d) => d.kind === 'arm')
  const desk = p.desk
  const required = distance(desk.height)
  const current = autoSag(c) && required < c.length! ? pathLength(curves(desk.height)) : required
  let worst = required
  let { height, angle } = desk
  const snapshot = () => Object.fromEntries(active.map((j) => [j.id, j.turn.degrees]))
  let angles = snapshot()
  function consider(length: number, h: number) {
    if (length > worst + EPSILON) {
      worst = length
      height = h
      angle = primary ? (joints.get(primary.id)?.turn.degrees ?? desk.angle) : desk.angle
      angles = snapshot()
    }
  }

  // Include the actual pose, travel limits and off-grid joint positions.
  // Two joints can interact even when separated by a shared guide.
  const heights = frames.some((f) => f.lifts !== frames[0].lifts)
    ? new Set([desk.min, desk.max, desk.height])
    : [desk.height]
  for (const h of heights) {
    for (const j of active) j.turn = j.start
    consider(distance(h), h)
    if (active.length === 2) {
      const [a, b] = active
      for (const x of [a.start, ...sweep])
        for (const y of [b.start, ...sweep]) {
          a.turn = x
          b.turn = y
          consider(distance(h), h)
        }
    } else {
      // Bounded coordinate sweep for larger joint sets. Also check each
      // joint independently at the original pose.
      function optimize(j: Joint) {
        let best = distance(h),
          turn = j.turn
        for (const t of sweep) {
          j.turn = t
          const length = distance(h)
          if (length > best + EPSILON) {
            best = length
            turn = t
          }
        }
        j.turn = turn
        consider(best, h)
      }
      for (const j of active) {
        optimize(j)
        j.turn = j.start
      }
      if (active.length > 1) for (const j of active) optimize(j)
    }
  }
  const { status, margin } = compare(c, worst)
  const { status: currentStatus, margin: currentMargin } = compare(c, required)
  return {
    current,
    ...(autoSag(c) ? { required } : {}),
    worst,
    height,
    angle,
    ...(primary || active.length ? { angles } : {}),
    status,
    margin,
    currentStatus,
    currentMargin,
  }
}
