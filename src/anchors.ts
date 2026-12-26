import type { Anchor, Cable, Project, Vec, Device } from './model'
import { heading, normalizeAngle, route, world } from './geometry'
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
  return { ...a, parent, at: local(p, parent, world(p, a.parent, a.at)) }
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
export function insertClip(p: Project, c: Cable, index: number, t = 0.5, support?: string): Cable {
  const nodes = route(p, c)
  const a = nodes[index],
    b = nodes[index + 1]
  if (!a || !b || c.anchors.length >= 128) return c
  const point = a.map((value, i) => value + (b[i] - value) * t) as Vec
  const prev = c.anchors[index - 1]?.parent,
    next = c.anchors[index]?.parent
  const parent = support ?? (prev === next && prev ? prev : 'desk')
  const clip: Anchor = {
    name: 'Clip ' + (c.anchors.length + 1),
    id: nextId(c.anchors, 'clip'),
    parent,
    at: local(p, parent, point),
  }
  const anchors = [...c.anchors]
  anchors.splice(index, 0, clip)
  return { ...c, anchors }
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
