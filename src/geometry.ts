import type { Cable, Device, End, Project, Vec } from './model'

export type Reach = 'short' | 'tight' | 'fits' | 'unknown'
export type Measurement = {
  current: number
  worst: number
  height: number
  angle: number
  /** Installed minus route minus allowance, in mm. */
  margin: number | null
  currentMargin: number | null
  status: Reach
  currentStatus: Reach
}

type Frame = { chain: Device[]; lifts: boolean; rotates: boolean; at: Vec }
type Pose = { height: number; cos: number; sin: number }

function pose(height: number, angle: number): Pose {
  const radians = angle * Math.PI / 180
  return { height, cos: Math.cos(radians), sin: Math.sin(radians) }
}

// Resolve attachment chains once per measurement, then vary only the pose.
function frame(p: Project, parent: string, at: Vec): Frame | undefined {
  const chain: Device[] = []
  while (parent !== 'desk' && parent !== 'floor') {
    const device = p.devices.find(d => d.id === parent)
    if (!device || chain.includes(device)) return
    chain.push(device)
    parent = device.parent
  }
  return { chain, lifts: parent === 'desk', rotates: chain.some(d => d.kind === 'arm'), at }
}

function transform(f: Frame, {height, cos, sin}: Pose): Vec {
  let [x,y,z] = f.at
  for (const d of f.chain) {
    if (d.kind === 'arm') {
      const previousX = x
      x = cos * x + sin * z
      z = cos * z - sin * previousX
    }
    x += d.at[0]
    y += d.at[1]
    z += d.at[2]
  }
  return [x, y + (f.lifts ? height : 0), z]
}

export function world(p: Project, parent: string, at: Vec): Vec {
  const f = frame(p, parent, at)
  return f ? transform(f, pose(p.desk.height, p.desk.angle)) : [NaN, NaN, NaN]
}

function points(p: Project, c: Cable): Frame[] {
  function port(end: End) {
    const device = p.devices.find(d => d.id === end.device)
    const socket = device?.ports.find(s => s.id === end.port)
    return socket && frame(p, end.device, socket.at)
  }
  const all = [port(c.from), ...c.anchors.map(a => frame(p, a.parent, a.at)), port(c.to)]
  return all.every((f): f is Frame => f !== undefined) ? all : []
}

/** An unresolved endpoint or anchor invalidates the entire route. */
export function route(p: Project, c: Cable): Vec[] {
  const current = pose(p.desk.height, p.desk.angle)
  return points(p,c).map(f => transform(f, current))
}

function distance(frames: Frame[], at: Pose) {
  if (!frames.length) return NaN
  let previous = transform(frames[0], at)
  let sum = 0
  for (let i = 1; i < frames.length; i++) {
    const next = transform(frames[i], at)
    sum += Math.hypot(next[0]-previous[0], next[1]-previous[1], next[2]-previous[2])
    previous = next
  }
  return sum
}

export const ANGLE_STEP = 5
const angles = Array.from({length: 120 / ANGLE_STEP + 1}, (_, i) => -60 + i * ANGLE_STEP)
const EPSILON = 1e-8 // mm, absorb floating point noise at exact equality
function compare(c: Cable, length: number): {status: Reach; margin: number | null} {
  if (c.length == null || !Number.isFinite(c.length) || !Number.isFinite(length) || !Number.isFinite(c.slack))
    return {status: 'unknown', margin: null}
  const extra = c.length - length
  const margin = extra - c.slack
  return {
    status: extra < -EPSILON ? 'short' : margin < -EPSILON ? 'tight' : 'fits',
    margin: Math.abs(margin) < EPSILON ? 0 : margin,
  }
}

/** Raw lengths exclude service slack. Compare the present pose and sampled maximum separately. */
export function measure(p: Project, c: Cable): Measurement {
  const frames = points(p,c)
  const desk = p.desk
  const current = distance(frames, pose(desk.height, desk.angle))
  let worst = current
  let {height, angle} = desk
  // For a fixed angle each segment length is convex in height. A sum of those
  // lengths reaches its maximum at one of the travel limits.
  const heights = frames.some(f => f.lifts) && frames.some(f => !f.lifts)
    ? [desk.min, desk.max] : [desk.height]
  const orientations = frames.some(f => f.rotates) ? [desk.angle, ...angles] : [desk.angle]
  for (const a of orientations) {
    for (const h of heights) {
      const length = distance(frames, pose(h,a))
      if (length > worst + EPSILON) {
        worst = length
        height = h
        angle = a
      }
    }
  }
  const {status,margin} = compare(c,worst)
  const {status: currentStatus, margin: currentMargin} = compare(c,current)
  return {current, worst, height, angle, status, margin, currentStatus, currentMargin}
}
