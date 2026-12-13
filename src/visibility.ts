import { Box3, Vector3 } from 'three'
import type { Vec } from './model'
import type { Solid } from './stock'

type Interval = [number, number]
// Work in each block's own coordinate system. At fraction t along a
// cable, the ray toward the camera must meet all three box slabs at the
// same nonnegative ray distance. The resulting linear inequalities in t
// give exact cut points, including when both endpoints are visible.
export function obstacles(solids: Solid[], eye: Vector3, hidden: string[] = []) {
  return solids
    .filter((s) => !hidden.includes(s.id))
    .map(({ object, faces, id }) => {
      const inverse = object.matrixWorld.clone().invert()
      const dir = eye.clone().transformDirection(inverse).toArray()
      const box = new Box3()
      for (const face of faces) for (const point of face.points) box.expandByPoint(new Vector3(...point))
      // A line that just touches a surface should remain visible on that face.
      box.expandByScalar(-0.01)
      return { inverse, dir, lo: box.min.toArray(), hi: box.max.toArray(), id }
    })
}
type Blocks = ReturnType<typeof obstacles>
type Line = [number, number]
function shadow(a: Vec, b: Vec, block: Blocks[number]): Interval | undefined {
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
export const between = (a: Vec, b: Vec, t: number): Vec => a.map((x, i) => x + (b[i] - x) * t) as Vec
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
