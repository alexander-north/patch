import type { Cable, Device, End, Project, Vec } from './model'
import { angleFor, swivels } from './arms'

export type Reach = 'short' | 'tight' | 'fits' | 'unknown'
export type Measurement = {
  current: number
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
type Joint = { id: string; start: Rotation; turn: Rotation; links: Link[] }
type Step = { device: Device; joint?: Joint; fixed?: Rotation }
type Frame = { chain: Step[]; lifts: boolean; at: Vec }
type Link = { from: Frame; to: Frame; bend?: Cable['bend']; horizontal?: boolean }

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
      joint = { id: device.id, start, turn: start, links: [] }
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

// Each span uses two perpendicular axes. For equal-height rigid supports
// the turn lies in plan. Otherwise it joins a vertical and a horizontal leg.
// Decide the plane once per link so crossing an endpoint height during travel
// never changes the topology of a cable.
function makeLink(from: Frame, to: Frame, bend: Cable['bend']): Link {
  return {
    from,
    to,
    bend,
    horizontal:
      !!bend && from.lifts === to.lifts && Math.abs(transform(from, 0)[1] - transform(to, 0)[1]) < 1e-6,
  }
}
const arc = Array.from({ length: 17 }, (_, i) => [
  Math.sin((Math.PI * i) / 32),
  1 - Math.cos((Math.PI * i) / 32),
])
function turn(a: Vec, b: Vec, horizontal?: boolean): Vec {
  // Keep the vertical leg at the outer end, clear of the desktop where possible.
  if (horizontal) return [b[0], a[1], a[2]]
  return Math.hypot(a[0], a[2]) >= Math.hypot(b[0], b[2]) ? [a[0], b[1], a[2]] : [b[0], a[1], b[2]]
}
function lengthOf(a: Vec, b: Vec) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}
function spanLength(a: Vec, b: Vec, link: Link) {
  if (!link.bend) return lengthOf(a, b)
  const corner = turn(a, b, link.horizontal)
  const x = lengthOf(a, corner),
    y = lengthOf(corner, b)
  if (link.bend === 'elbow') return x + y
  let total = 0
  for (let i = 1; i < arc.length; i++)
    total += Math.hypot(x * (arc[i][0] - arc[i - 1][0]), y * (arc[i][1] - arc[i - 1][1]))
  return total
}

// Preserve the original clip interval for hit-testing a rendered bend.
export function cableSpans(p: Project, c: Cable) {
  const frames = points(p, c)
  const nodes = frames.map((f) => transform(f, p.desk.height))
  return nodes.slice(1).map((b, i) => {
    const a = nodes[i]
    if (!c.bend) return [a, b]
    const corner = turn(a, b, makeLink(frames[i], frames[i + 1], c.bend).horizontal)
    if (lengthOf(a, corner) < 1e-6 || lengthOf(b, corner) < 1e-6) return [a, b]
    if (c.bend === 'elbow') return [a, corner, b]
    return arc.map(([u, v], index) =>
      index === 0
        ? a
        : index === arc.length - 1
          ? b
          : (a.map((n, j) => n + (corner[j] - n) * u + (b[j] - corner[j]) * v) as Vec),
    )
  })
}
export function cableLine(p: Project, c: Cable) {
  return cableSpans(p, c).flatMap((span, i) => (i ? span.slice(1) : span))
}

function distance(links: Link[], height: number) {
  let sum = 0
  for (const link of links) {
    const a = transform(link.from, height),
      b = transform(link.to, height)
    sum += spanLength(a, b, link)
  }
  return sum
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

/** Sweep only links changed by this joint. Leaves it at its best sampled pose. */
function maximize(joint: Joint, h: number) {
  const initial = distance(joint.links, h)
  let best = initial,
    turn = joint.turn
  for (const candidate of sweep) {
    joint.turn = candidate
    const length = distance(joint.links, h)
    if (length > best + EPSILON) {
      best = length
      turn = candidate
    }
  }
  joint.turn = turn
  return best - initial
}

/** Raw lengths exclude service slack. Compare the present pose and sampled maximum separately. */
export function measure(p: Project, c: Cable): Measurement {
  const joints = new Map<string, Joint>()
  const frames = points(p, c, joints)
  const links: Link[] = []
  for (let i = 1; i < frames.length; i++) {
    const link = makeLink(frames[i - 1], frames[i], c.bend)
    links.push(link)
    // A common ancestor rotates the complete segment rigidly. Only joints
    // present on exactly one side of a segment can change its contribution.
    for (const joint of joints.values()) {
      const moves = (step: Step) => step.joint === joint
      const a = link.from.chain.some(moves),
        b = link.to.chain.some(moves)
      if (a !== b || (link.horizontal && a && b)) joint.links.push(link)
    }
  }
  const active = [...joints.values()].filter((j) => j.links.length)
  const primary = p.devices.find((d) => d.kind === 'arm')
  const desk = p.desk
  const current = links.length ? distance(links, desk.height) : NaN
  let worst = current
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

  // At fixed angles each segment is convex in height, so its sum peaks at a limit.
  const heights = links.some((l) => l.from.lifts !== l.to.lifts) ? [desk.min, desk.max] : [desk.height]
  const coupledPair = active.length === 2 && active[0].links.some((l) => active[1].links.includes(l))
  for (const h of heights) {
    for (const joint of active) joint.turn = joint.start
    const base = distance(links, h)
    consider(base, h)
    for (const joint of active) {
      consider(base + maximize(joint, h), h)
      joint.turn = joint.start
    }
    if (coupledPair) {
      // A shared segment depends on both angles. Check the 5° grid plus the
      // current positions, without repeatedly measuring the fixed route.
      const [a, b] = active
      const initialA = distance(a.links, h)
      for (const turn of sweep) {
        a.turn = turn
        b.turn = b.start
        const atA = base + distance(a.links, h) - initialA
        consider(atA + maximize(b, h), h)
      }
    } else if (active.length > 1) {
      // Exact for uncoupled arms. For 3+ coupled arms, also check a bounded
      // greedy combination instead of taking an exponential Cartesian product.
      let length = base
      for (const joint of active) length += maximize(joint, h)
      consider(length, h)
    }
  }
  const { status, margin } = compare(c, worst)
  const { status: currentStatus, margin: currentMargin } = compare(c, current)
  return {
    current,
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
