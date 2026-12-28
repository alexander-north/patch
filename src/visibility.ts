import { Box3, Matrix4, Vector3 } from 'three'
import type { Desk, Vec } from './model'
import type { Solid } from './stock'

type Interval = [number, number]
// Work in each block's own coordinate system. At fraction t along a
// cable, the ray toward the camera must meet all three box slabs at the
// same nonnegative ray distance. The resulting linear inequalities in t
// give exact cut points, including when both endpoints are visible.
export function obstacles(solids: Solid[], eye: Vector3, hidden: string[] = []) {
  // Cull most curve samples before the more expensive ray/box calculation.
  // Any two axes perpendicular to the eye work, including in a rotated plan.
  const u = Math.abs(eye.y) > 0.99 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)
  u.cross(eye).normalize()
  const v = eye.clone().cross(u)
  return solids
    .filter((s) => !hidden.includes(s.id))
    .map(({ object, faces, id }) => {
      const inverse = object.matrixWorld.clone().invert()
      const dir = eye.clone().transformDirection(inverse).toArray()
      const box = new Box3()
      for (const face of faces) for (const point of face.points) box.expandByPoint(new Vector3(...point))
      const bounds = box.clone().applyMatrix4(object.matrixWorld)
      const center = bounds.getCenter(new Vector3()),
        size = bounds.getSize(new Vector3())
      const interval = (axis: Vector3) => {
        const mid = axis.dot(center)
        const half =
          (Math.abs(axis.x) * size.x + Math.abs(axis.y) * size.y + Math.abs(axis.z) * size.z) / 2
        return { axis, low: mid - half, high: mid + half }
      }
      const mask = boxMask(box, dir, object.matrixWorld, inverse)
      // A line that just touches a surface should remain visible on that face.
      box.expandByScalar(-0.01)
      return {
        mask,
        inverse,
        dir,
        lo: box.min.toArray(),
        hi: box.max.toArray(),
        id,
        u: interval(u),
        v: interval(v),
      }
    })
}
type Blocks = ReturnType<typeof obstacles>
type Line = [number, number]
function outside(a: Vec, b: Vec, { axis, low, high }: Blocks[number]['u'], pad = 0) {
  const x = axis.x * a[0] + axis.y * a[1] + axis.z * a[2]
  const y = axis.x * b[0] + axis.y * b[1] + axis.z * b[2]
  return (x < low - pad && y < low - pad) || (x > high + pad && y > high + pad)
}
function shadow(a: Vec, b: Vec, block: Blocks[number]): Interval | undefined {
  if (outside(a, b, block.u) || outside(a, b, block.v)) return
  const { inverse, dir, lo, hi } = block
  const start = new Vector3(...a).applyMatrix4(inverse).toArray()
  const end = new Vector3(...b).applyMatrix4(inverse).toArray()
  let first = 0,
    last = 1
  function positive(c: number, m: number) {
    if (Math.abs(m) < 1e-9) return c >= 0
    if (m > 0) first = Math.max(first, -c / m)
    else last = Math.min(last, -c / m)
    return first < last
  }
  const lower: Line[] = [[0, 0]],
    upper: Line[] = []
  for (let i = 0; i < 3; i++) {
    const v = dir[i],
      s = start[i],
      d = end[i] - s
    if (Math.abs(v) < 1e-9) {
      if (!positive(s - lo[i], d) || !positive(hi[i] - s, -d)) return
    } else {
      const l = (lo[i] - s) / v,
        r = (hi[i] - s) / v
      lower.push([Math.min(l, r), -d / v])
      upper.push([Math.max(l, r), -d / v])
    }
  }
  for (const [l, m] of lower) for (const [r, n] of upper) if (!positive(r - l, n - m)) return
  return [first, last]
}
export function covered(p: Vec, blocks: Blocks) {
  return blocks.some((block) => shadow(p, p, block))
}
// At a grazing angle a ray on the exact boundary misses the shrunken
// box. Don't paint an edge-on socket marker across its adjacent face.
export function hiddenSocket(p: Vec, id: string, blocks: Blocks) {
  if (covered(p, blocks)) return true
  return blocks.some((block) => {
    if (block.id !== id) return false
    const q = new Vector3(...p).applyMatrix4(block.inverse).toArray()
    if (q.some((v, i) => v < block.lo[i] - 0.02 || v > block.hi[i] + 0.02)) return false
    return q.some(
      (v, i) =>
        (v <= block.lo[i] && block.dir[i] >= -1e-8) || (v >= block.hi[i] && block.dir[i] <= 1e-8),
    )
  })
}

export const between = (a: Vec, b: Vec, t: number): Vec => a.map((x, i) => x + (b[i] - x) * t) as Vec

// Clip the whole jacket (including round caps) to a solid's silhouette
// only when the cable is behind every camera-facing plane in local space.
function boxMask(box: Box3, dir: Vec, world: Matrix4, inverse: Matrix4) {
  const lo = box.min.toArray(),
    hi = box.max.toArray()
  const near = dir.map((v, i) => (v < 0 ? lo[i] : hi[i]))
  const far = dir.map((v, i) => (v < 0 ? hi[i] : lo[i]))
  const [x, y, z] = near,
    [X, Y, Z] = far
  const corners: Vec[] = [
    [X, y, Z],
    [x, y, Z],
    [x, Y, Z],
    [x, Y, z],
    [X, Y, z],
    [X, y, z],
  ]
  const outline = corners.map((v) => new Vector3(...v).applyMatrix4(world).toArray())
  const signs = dir.map((v) => (Math.abs(v) < 1e-8 ? 0 : Math.sign(v)))
  function split(a: Vec, b: Vec) {
    const localA = new Vector3(...a).applyMatrix4(inverse).toArray()
    const localB = new Vector3(...b).applyMatrix4(inverse).toArray()
    let start = 0,
      end = 1
    for (let i = 0; i < 3; i++) {
      if (!signs[i]) continue
      const u = (localA[i] - near[i]) * signs[i] + 0.01
      const v = (localB[i] - near[i]) * signs[i] + 0.01
      if (u >= 0 && v >= 0) return [{ a, b, mask: false }]
      if (u >= 0) start = Math.max(start, u / (u - v))
      if (v >= 0) end = Math.min(end, u / (u - v))
    }
    if (start >= end) return [{ a, b, mask: false }]
    const left = start ? between(a, b, start) : a,
      right = end < 1 ? between(a, b, end) : b
    const pieces = [{ a: left, b: right, mask: true }]
    if (start) pieces.unshift({ a, b: left, mask: false })
    if (end < 1) pieces.push({ a: right, b, mask: false })
    return pieces
  }
  return { outline, split }
}

export function desktopMask(desk: Desk, eye: Vector3) {
  const box = new Box3(
    new Vector3(-desk.width / 2, desk.height - desk.thickness, -desk.depth / 2),
    new Vector3(desk.width / 2, desk.height, desk.depth / 2),
  )
  return boxMask(box, eye.toArray(), new Matrix4(), new Matrix4())
}

export function jacketSections(a: Vec, b: Vec, blocks: Blocks, pad: number) {
  let parts = [{ a, b, mask: '' }]
  for (const [i, block] of blocks.entries()) {
    if (outside(a, b, block.u, pad) || outside(a, b, block.v, pad)) continue
    parts = parts.flatMap((part) =>
      block.mask.split(part.a, part.b).map(({ a, b, mask }) => ({
        a,
        b,
        mask: mask ? part.mask + ' ' + i : part.mask,
      })),
    )
  }
  return parts
}

export function visibleSections(a: Vec, b: Vec, blocks: Blocks) {
  const spans: Interval[] = []
  for (const block of blocks) {
    const interval = shadow(a, b, block)
    if (interval) spans.push(interval)
  }
  spans.sort((x, y) => x[0] - y[0])
  const cuts: { a: Vec; b: Vec; behind: boolean }[] = []
  function part(start: number, end: number, behind: boolean) {
    if (end - start > 1e-7) cuts.push({ a: between(a, b, start), b: between(a, b, end), behind })
  }
  // Close sub-millimetre seams introduced by the contact tolerance.
  const tolerance = 0.03 / Math.max(0.03, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]))
  let cursor = 0
  for (let i = 0; i < spans.length; i++) {
    let [start, end] = spans[i]
    while (i + 1 < spans.length && spans[i + 1][0] <= end + tolerance) end = Math.max(end, spans[++i][1])
    part(cursor, start, false)
    part(start, end, true)
    cursor = end
  }
  part(cursor, 1, false)
  return cuts
}
