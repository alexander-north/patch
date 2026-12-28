import { Vector3 } from 'three'
import type { Project, Vec } from './model'
import type { Cubic } from './cablePath'

// Desktop equipment moves with the top. Work in millimetres relative to
// that surface so the same footprints can be used throughout the lift.
const clearance = 6
export function footprints(p: Project) {
  return p.devices
    .filter((d) => d.parent === 'desk' && d.at[1] >= 0 && !['arm', 'monitor', 'tray'].includes(d.kind))
    .map((d) => {
      const [x, y, z] = d.at,
        [w, h, l] = d.size
      const angle = ((d.yaw ?? 0) * Math.PI) / 180,
        c = Math.cos(angle),
        s = Math.sin(angle)
      const local = (u: number, v: number) => [c * (u - x) - s * (v - z), s * (u - x) + c * (v - z)]
      const world = (u: number, v: number) => new Vector3(x + c * u + s * v, 0, z - s * u + c * v)
      return { id: d.id, local, world, bottom: y, top: y + h, half: [w / 2, l / 2] }
    })
}
type Body = ReturnType<typeof footprints>[number]

export function clearPoint(p: Project, [x, y, z]: Vec): Vec {
  for (const box of footprints(p)) {
    if (y < box.bottom || y > box.top + clearance) continue
    const q = box.local(x, z)
    const gap = box.half.map((v, i) => v + clearance - Math.abs(q[i]))
    if (Math.min(...gap) <= 0) continue
    const side = gap[0] < gap[1] ? 0 : 1
    q[side] = (Math.sign(q[side]) || -1) * (box.half[side] + clearance)
    const v = box.world(q[0], q[1])
    x = v.x
    z = v.z
  }
  return [x, y, z]
}

// Intersect a chord with the padded rectangle in the device's own frame.
function crosses(box: Body, a: number[], b: number[], pad: number) {
  let lo = 0,
    hi = 1
  for (let i = 0; i < 2; i++) {
    const limit = box.half[i] + pad - 1e-6,
      delta = b[i] - a[i]
    if (Math.abs(delta) < 1e-9) {
      if (Math.abs(a[i]) >= limit) return false
      continue
    }
    const u = (-limit - a[i]) / delta,
      v = (limit - a[i]) / delta
    lo = Math.max(lo, Math.min(u, v))
    hi = Math.min(hi, Math.max(u, v))
    if (lo >= hi) return false
  }
  return true
}

export function obstructed(boxes: Body[], line: Vec[], height: number, start?: string, end?: string) {
  return boxes.some((box) => {
    const own = box.id === start || box.id === end
    const pad = own ? 0 : clearance
    let prev = box.local(line[0][0], line[0][2])
    for (let i = 1; i < line.length; i++) {
      const [x, y, z] = line[i],
        next = box.local(x, z)
      if (
        Math.min(y, line[i - 1][1]) < height + box.top + pad &&
        Math.max(y, line[i - 1][1]) >= height + box.bottom &&
        crosses(box, prev, next, pad)
      )
        return true
      prev = next
    }
    return false
  })
}

// Shortest visible path between socket leads. Only introduce corners of
// boxes that actually block a candidate edge, keeping ordinary runs cheap.
function around(boxes: Body[], from: Vector3, to: Vector3, margin: number) {
  const active = new Set<Body>()
  const nodes = [from, to]
  for (let pass = 0; pass < 16; pass++) {
    const distance = nodes.map(() => Infinity),
      previous = nodes.map(() => -1)
    const visited = new Set<number>()
    distance[0] = 0
    const before = nodes.length
    while (true) {
      let i = -1
      for (let j = 0; j < before; j++)
        if (!visited.has(j) && distance[j] < (distance[i] ?? Infinity)) i = j
      if (i < 0) break
      if (i === 1) {
        const path: Vector3[] = []
        for (let j = i; j >= 0; j = previous[j]) path.unshift(nodes[j])
        return path
      }
      visited.add(i)
      const a = nodes[i]
      for (let j = 0; j < before; j++) {
        if (visited.has(j)) continue
        const b = nodes[j],
          cost = distance[i] + a.distanceTo(b)
        if (cost >= distance[j]) continue
        const hit = boxes.find((box) =>
          crosses(box, box.local(a.x, a.z), box.local(b.x, b.z), clearance),
        )
        if (hit) {
          if (!active.has(hit)) {
            active.add(hit)
            for (const x of [-1, 1])
              for (const z of [-1, 1])
                nodes.push(hit.world(x * (hit.half[0] + margin), z * (hit.half[1] + margin)))
          }
          continue
        }
        previous[j] = i
        distance[j] = cost
      }
    }
    if (nodes.length === before) break
  }
}

// Round each turn tangentially. Short neighbouring legs share the space
// available for the two fillets. Keep the actual ports as exact endpoints.
export function skirt(
  boxes: Body[],
  a: Vector3,
  b: Vector3,
  radius: number,
  left?: Vector3,
  right?: Vector3,
) {
  const first = a.clone().setY(0),
    last = b.clone().setY(0)
  const turn = Math.min(radius, 40)
  const lead = (point: Vector3, axis?: Vector3) =>
    axis && !axis.y ? point.clone().addScaledVector(axis, turn * 1.8) : point
  const from = lead(first, left),
    to = lead(last, right)
  const path =
    around(boxes, from, to, clearance + turn * 0.55) ?? around(boxes, from, to, clearance + 0.1)
  if (!path) return
  if (from !== first) path.unshift(first)
  if (to !== last) path.push(last)
  const total = path.slice(1).reduce((n, p, i) => n + p.distanceTo(path[i]), 0)
  if (total < 1e-6) return
  let d = 0
  for (let i = 1; i < path.length; i++) {
    d += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z)
    path[i].y = a.y + ((b.y - a.y) * d) / total
  }
  path[0] = a
  path[path.length - 1] = b
  const curves: Cubic[] = []
  let cursor = a
  function straight(q: Vector3) {
    if (cursor.distanceTo(q) > 1e-7)
      curves.push([cursor, cursor.clone().lerp(q, 1 / 3), cursor.clone().lerp(q, 2 / 3), q])
    cursor = q
  }
  for (let i = 1; i < path.length - 1; i++) {
    const v = path[i],
      u = path[i - 1],
      w = path[i + 1]
    const incoming = v.clone().sub(u),
      outgoing = w.clone().sub(v)
    const angle = incoming.angleTo(outgoing)
    if (angle < 1e-5) continue
    const cut = Math.min(turn * Math.tan(angle / 2), incoming.length() * 0.48, outgoing.length() * 0.48)
    const q = v.clone().addScaledVector(incoming.normalize(), -cut)
    const r = v.clone().addScaledVector(outgoing.normalize(), cut)
    straight(q)
    const f = ((4 / 3) * Math.tan(angle / 4)) / Math.tan(angle / 2)
    curves.push([q, q.clone().lerp(v, f), r.clone().lerp(v, f), r])
    cursor = r
  }
  straight(b)
  return curves.length ? curves : undefined
}

// Lower the routed curve without moving it sideways into the equipment.
// Use distance along the control polygon so turns and long straight runs
// share one bow, independent of how many cubics each takes.
export function drape(curves: Cubic[], height: number, fraction: number) {
  const points = curves.flat()
  const lengths = points.map((v, i) => (i ? v.distanceTo(points[i - 1]) : 0))
  const total = lengths.reduce((sum, l) => sum + l, 0)
  const depth = Math.min(total * fraction, (points[0].y + points.at(-1)!.y) / 2 - height - 3)
  if (depth <= 0) return curves
  let distance = 0
  return curves.map(
    (curve, i) =>
      curve.map((v, j) => {
        const n = i * 4 + j
        distance += lengths[n]
        if (!n || n === points.length - 1) return v
        const t = distance / total
        return v.clone().setY(Math.max(Math.min(v.y, height + 3), v.y - 4 * depth * t * (1 - t)))
      }) as Cubic,
  )
}
