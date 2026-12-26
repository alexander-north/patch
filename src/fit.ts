import { Box3, Vector3 } from 'three'
import { nearestPosition, type Block } from './space'
import { placeDevice } from './placement'
import { stock } from './stock'
import { travel } from './geometry'
import { deskParts } from './deskParts'
import type { Solid } from './stock'
import type { Project } from './model'

export type Conflict = { a: string; b: string; now: boolean; height: number }
type Axis = [number, number]
const tolerance = 1e-5

// Each box has two horizontal separating axes. Its upper and lower faces
// can move independently (the telescoping leg is fixed at just one end).
function boxes(p: Project, solids: Solid[]) {
  const parts = deskParts(p.desk)
  const raised = deskParts({ ...p.desk, height: p.desk.height + 1 })
  const lifts = new Map(p.devices.map((d) => [d.id, Number(travel(p, d.id, [0, 0, 0])?.lifts)]))
  return solids.map(({ faces, id, object }, index) => {
    const bounds = new Box3()
    for (const face of faces)
      for (const point of face.points) bounds.expandByPoint(new Vector3(...point))
    const center = bounds.getCenter(new Vector3()).applyMatrix4(object.matrixWorld)
    const half = bounds.getSize(new Vector3()).multiplyScalar(0.5)
    const m = object.matrixWorld.elements
    const axes: Axis[] = [
      [m[0], m[2]],
      [m[8], m[10]],
    ]
    let bottomRate = lifts.get(id) ?? 1,
      topRate = bottomRate
    if (id === 'desk' && parts[index]) {
      bottomRate = Math.round(raised[index][1] - parts[index][1])
      topRate = bottomRate + Math.round(raised[index][4] - parts[index][4])
    }
    return {
      id,
      center,
      half,
      axes,
      bottomRate,
      topRate,
      bottom: center.y - half.y,
      top: center.y + half.y,
    }
  })
}
type Body = ReturnType<typeof boxes>[number]
function radius(box: Body, x: number, z: number) {
  const [a, b] = box.axes
  return box.half.x * Math.abs(a[0] * x + a[1] * z) + box.half.z * Math.abs(b[0] * x + b[1] * z)
}
function overlap(a: Body, b: Body, p: Project) {
  const dx = a.center.x - b.center.x,
    dz = a.center.z - b.center.z
  for (const axes of [a.axes, b.axes])
    for (const [x, z] of axes)
      if (Math.abs(dx * x + dz * z) >= radius(a, x, z) + radius(b, x, z) - tolerance) return
  return verticalOverlap(a, b, p)
}
function verticalOverlap(a: Body, b: Body, p: Project) {
  const { height, min, max } = p.desk
  const now = a.top > b.bottom + tolerance && b.top > a.bottom + tolerance
  if (now) return { now, height }
  if (min === max) return
  let low = min - height,
    high = max - height
  // Solve the strict inequalities for the vertical overlap at every height.
  function positive(gap: number, rate: number) {
    if (!rate) return gap > tolerance
    const bound = (tolerance - gap) / rate
    if (rate > 0) low = Math.max(low, bound)
    else high = Math.min(high, bound)
    return high > low
  }
  if (
    !positive(a.top - b.bottom, a.topRate - b.bottomRate) ||
    !positive(b.top - a.bottom, b.topRate - a.bottomRate)
  )
    return
  const midpoint = height + (low + high) / 2
  const rounded = Math.round(midpoint * 100) / 100
  return { now, height: rounded > height + low && rounded < height + high ? rounded : midpoint }
}

/** All equipment counts, including hidden pieces. Hold swivel angles fixed. */
export function conflicts(p: Project, solids: Solid[]): Conflict[] {
  const bodies = boxes(p, solids)
  const pairs = new Map<string, Conflict>()
  for (let i = 0; i < bodies.length; i++)
    for (let j = 0; j < i; j++) {
      const a = bodies[i],
        b = bodies[j]
      if (a.id === b.id) continue
      const hit = overlap(a, b, p)
      if (!hit) continue
      const key = JSON.stringify([a.id, b.id])
      if (!pairs.get(key)?.now) pairs.set(key, { a: a.id, b: b.id, ...hit })
    }
  return [...pairs.values()].sort((a, b) => Number(b.now) - Number(a.now))
}

/** Verify the proposed move against the actual parts and the full height range.
 * Only offer simple, independent placements, never move a whole assembly. */
export function separate(p: Project, id: string) {
  const d = p.devices.find((item) => item.id === id)
  if (!d || d.parent !== 'desk' || d.at[1] < 0 || p.devices.some((item) => item.parent === id)) return
  const bodies = boxes(p, stock(p))
  const moving = bodies.filter((b) => b.id === id)
  // Test each component separately. A stand can slide beneath a raised arm,
  // but its panel still has to clear the linkage and the post.
  const forbidden: Block[] = []
  for (const part of moving)
    for (const other of bodies) {
      if (other.id === id || !verticalOverlap(part, other, p)) continue
      const x = other.center.x - part.center.x + d.at[0],
        z = other.center.z - part.center.z + d.at[2]
      const dx = radius(part, 1, 0) + radius(other, 1, 0),
        dz = radius(part, 0, 1) + radius(other, 0, 1)
      forbidden.push({ left: x - dx, right: x + dx, back: z - dz, front: z + dz })
    }
  for (const gap of [10, 0]) {
    const at = nearestPosition(
      p.desk,
      d,
      d.at,
      forbidden.map((b) => ({
        left: b.left - gap,
        right: b.right + gap,
        back: b.back - gap,
        front: b.front + gap,
      })),
    )
    if (!at || at.every((n, i) => n === d.at[i])) continue
    const next = placeDevice(p, id, at)
    if (!conflicts(next, stock(next)).some((c) => c.a === id || c.b === id)) return next
  }
}
