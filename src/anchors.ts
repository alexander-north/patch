import type { Anchor, Cable, Project, Vec, Device } from './model'
import { heading, normalizeAngle, cableCurves, world } from './geometry'
import { rotateOffset, splitCurve } from './cablePath'
import { Vector3 } from 'three'
import { limits } from './mounts'
import { nextId } from './example'

// Pure inverse of the translated and rotated attachment frame. Reparenting
// a clip should not alter today's route, only which poses it follows.
export function local(p: Project, parent: string, point: Vec): Vec {
  const origin = world(p, parent, [0, 0, 0])
  const z = world(p, parent, [0, 0, 1])
  const cos = z[2] - origin[2],
    sin = z[0] - origin[0]
  const x = point[0] - origin[0],
    y = point[1] - origin[1],
    depth = point[2] - origin[2]
  return [cos * x - sin * depth, y, sin * x + cos * depth]
}
export function reparent(p: Project, a: Anchor, parent: string): Anchor {
  const delta = heading(p, a.parent) - heading(p, parent)
  return {
    ...a,
    parent,
    at: local(p, parent, world(p, a.parent, a.at)),
    ...(a.incoming && { incoming: rotateOffset(a.incoming, delta).toArray() }),
    ...(a.outgoing && { outgoing: rotateOffset(a.outgoing, delta).toArray() }),
  }
}
export function attachment(p: Project, d: Device, parent: string): Vec {
  const support = p.devices.find((x) => x.id === parent)
  if (support?.kind === 'arm' && d.kind === 'monitor') {
    const { min, max } = limits(support, d)
    const y = support.pivot ?? Math.round(support.size[1] * 0.85)
    return [0, Math.max(min, Math.min(max, y)) - d.size[1] / 2, support.size[2]]
  }
  if (d.kind === 'tray' && parent === 'desk')
    return [0, -p.desk.thickness - d.size[1] - 20, -p.desk.depth / 2 + d.size[2] / 2 + 20]
  if (support) return [0, support.size[1], 0]
  const [x, , z] = world(p, d.parent, d.at)
  return [x, 0, z]
}

/** Keep the direction equipment faces when it moves to another support. */
export function facing(p: Project, d: Device, parent: string): Partial<Device> {
  if (d.kind === 'arm' || d.kind === 'monitor') return {}
  const base = p.devices.some((x) => x.id === parent) ? heading(p, parent) : 0
  const yaw = Math.round(normalizeAngle(heading(p, d.id) - base) * 1e6) / 1e6
  return yaw === (d.yaw ?? 0) ? {} : { yaw }
}

type Pt = [number, number]
export function closestSegment(points: Pt[], cursor: Pt) {
  let distance = Infinity,
    segment = 0,
    t = 0.5
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1],
      dx = points[i][0] - x,
      dy = points[i][1] - y
    const lengthSq = dx * dx + dy * dy
    if (!lengthSq) continue
    const fraction = Math.max(
      0.01,
      Math.min(0.99, ((cursor[0] - x) * dx + (cursor[1] - y) * dy) / lengthSq),
    )
    const gap = Math.hypot(x + fraction * dx - cursor[0], y + fraction * dy - cursor[1])
    if (gap < distance) {
      distance = gap
      segment = i - 1
      t = fraction
    }
  }
  return { segment, t }
}
export type Side = 'incoming' | 'outgoing'

function parentAt(c: Cable, node: number) {
  return node === 0 ? c.from.device : node > c.anchors.length ? c.to.device : c.anchors[node - 1].parent
}

function withHandle(c: Cable, node: number, side: Side, value?: Vec): Cable {
  if (node === 0) return { ...c, startHandle: value }
  if (node > c.anchors.length) return { ...c, endHandle: value }
  return { ...c, anchors: c.anchors.map((a, i) => (i === node - 1 ? { ...a, [side]: value } : a)) }
}

function offset(p: Project, c: Cable, node: number, v: Vector3) {
  return rotateOffset(v.toArray(), -heading(p, parentAt(c, node))).toArray()
}

export function handles(p: Project, c: Cable, node: number) {
  const curves = cableCurves(p, c)
  const prev = curves[node - 1]?.at(-1),
    next = curves[node]?.[0]
  return { point: prev?.[3] ?? next?.[0], incoming: prev?.[2], outgoing: next?.[1] }
}

export function moveHandle(
  p: Project,
  c: Cable,
  node: number,
  side: Side,
  delta: Vec,
  independent = false,
) {
  const controls = handles(p, c, node)
  const tip = controls[side]
  if (!tip || !controls.point) return c
  const next = tip
    .clone()
    .sub(controls.point)
    .add(new Vector3(...delta))
  const other = side === 'incoming' ? 'outgoing' : 'incoming'
  const opposite = controls[other]
  let result = withHandle(c, node, side, offset(p, c, node, next))
  if (opposite) {
    // Rotate the opposite handle with this one, keeping its pull independent.
    const v = opposite.clone().sub(controls.point)
    if (!independent && next.lengthSq() > 0) v.copy(next.clone().setLength(-v.length()))
    result = withHandle(result, node, other, offset(p, c, node, v))
  }
  return result
}

export function resetHandles(c: Cable, node?: number): Cable {
  if (node === undefined)
    return {
      ...c,
      startHandle: undefined,
      endHandle: undefined,
      anchors: c.anchors.map(({ incoming, outgoing, split, ...a }) => a),
    }
  if (node === 0) return { ...c, startHandle: undefined }
  if (node === c.anchors.length + 1) return { ...c, endHandle: undefined }
  const next = releaseSplit(c, node - 1)
  return {
    ...next,
    anchors: next.anchors.map((a, i) =>
      i === node - 1 ? { ...a, incoming: undefined, outgoing: undefined, split: undefined } : a,
    ),
  }
}

// Release the shortened handles on either side of a split when rejoining.
function releaseSplit(c: Cable, index: number) {
  if (c.anchors[index]?.split == null) return c
  return withHandle(withHandle(c, index, 'outgoing'), index + 2, 'incoming')
}

export function removePoint(c: Cable, index: number) {
  if (!c.anchors[index]) return c
  const next = releaseSplit(c, index)
  return { ...next, anchors: next.anchors.filter((_, i) => i !== index) }
}

export function insertClip(
  p: Project,
  c: Cable,
  index: number,
  t = 0.5,
  support?: string,
  free = true,
): Cable {
  const span = cableCurves(p, c)[index]
  if (!span || c.anchors.length >= 128) return c
  // Split the actual cubic at the chosen parameter (de Casteljau).
  const part = Math.min(span.length - 1, Math.floor(t * span.length))
  const u = t * span.length - part
  const [[, ab, left, point], [, right, de]] = splitCurve(span[part], u)
  const prev = c.anchors[index - 1]?.parent,
    next = c.anchors[index]?.parent
  const parent = support ?? (prev === next && prev ? prev : 'desk')
  const clip: Anchor = {
    name: (free ? 'Point ' : 'Clip ') + (c.anchors.length + 1),
    id: nextId(c.anchors, 'clip'),
    parent,
    at: local(p, parent, point.toArray()),
  }
  const anchors = [...c.anchors]
  anchors.splice(index, 0, clip)
  let result = { ...c, anchors }
  if (!free) return result
  clip.free = true
  const lower = c.anchors[index - 1]?.split ?? 0
  const upper = c.anchors[index]?.split ?? Infinity
  const piece = Math.floor(lower) + part
  const lo = Math.max(piece, lower),
    hi = Math.min(piece + 1, upper)
  clip.split = lo + u * (hi - lo)
  const incoming = u === 0 && part > 0 ? span[part - 1][2].clone() : left
  clip.incoming = offset(p, result, index + 1, incoming.sub(point))
  clip.outgoing = offset(p, result, index + 1, right.sub(point))
  const start = part === 0 ? ab : span[0][1].clone()
  const end = part === span.length - 1 ? de : span.at(-1)![2].clone()
  result = withHandle(result, index, 'outgoing', offset(p, result, index, start.sub(span[0][0])))
  result = withHandle(
    result,
    index + 2,
    'incoming',
    offset(p, result, index + 2, end.sub(span.at(-1)![3])),
  )
  return result
}
export function mounts(p: Project): Omit<Anchor, 'id'>[] {
  const d = p.desk
  const choices: Omit<Anchor, 'id'>[] = [
    { name: 'Rear edge', parent: 'desk', at: [0, 0, -d.depth / 2 - 10] },
    { name: 'Grommet', parent: 'desk', at: [d.width * 0.29, 0, -d.depth / 2 + 75] },
    { name: 'Underside', parent: 'desk', at: [0, -d.thickness - 10, 0] },
    { name: 'Floor clip', parent: 'floor', at: [d.width / 2, 0, -d.depth / 2] },
  ]
  for (const device of p.devices) {
    const [w, h, z] = device.size
    const parent = device.id
    if (device.kind === 'tray')
      for (const [name, pos] of [
        ['Left', -0.46],
        ['Centre', 0],
        ['Right', 0.46],
      ] as const)
        choices.push({
          name: name + ' tray clip',
          parent,
          at: [Math.round(w * pos), Math.round(h * 0.45), 0],
        })
    if (device.kind === 'arm')
      choices.push(
        { name: 'Arm base', parent, at: [0, 40, -w / 2] },
        { name: 'Arm clip', parent, at: [0, Math.round(h * 0.85), Math.round(z / 2)] },
      )
  }
  return choices
}
