import type { Desk, Vec } from './model'
export function fitLegs(desk: Desk, legs = { size: 50, side: 50, end: 40 }) {
  const size = Math.min(legs.size, desk.width / 2, desk.depth / 2)
  return {
    size,
    side: Math.min(legs.side, desk.width / 2 - size),
    end: Math.min(legs.end, desk.depth / 2 - size),
  }
}

/** Bottom-centre boxes shared by the renderer and the floor placement solver. */
export function deskParts({ width: w, depth: d, height: h, thickness: t, min, max, legs }: Desk) {
  type Part = [
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    grey?: boolean,
  ]
  const parts: Part[] = [[0, h - t, 0, w, t, d]]
  if (legs && min === max) {
    const { size, side, end } = legs
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        parts.push([sx * (w / 2 - side - size / 2), 0, sz * (d / 2 - end - size / 2), size, h - t, size])
    return parts
  }
  const rail = Math.min(55, min - t)
  parts.push([0, h - t - rail, 0, w * 0.84, rail, 80, true])
  const foot = Math.min(24, (min - t) * 0.15)
  const fixedTop = (min - t) * 0.875
  for (const sign of [-1, 1]) {
    const x = sign * w * 0.42
    parts.push(
      [x, 0, 0, 86, foot, d * 0.88, true],
      [x, foot, 0, 72, fixedTop - foot, 84],
      [x, fixedTop, 0, 60, h - t - fixedTop, 70, true],
      [x, h - t - foot, 0, 93, foot, d * 0.74, true],
    )
  }
  if (min !== max) {
    const controlHeight = Math.min(29, min - t)
    parts.push([
      w * 0.31,
      h - t - controlHeight,
      d * 0.45,
      Math.min(145, w * 0.36),
      controlHeight,
      d * 0.1,
      true,
    ])
  }
  return parts
}

// A clip beside the edge may graze the corner of the top. Only a run that cuts
// deeper than this under or over the desktop counts as passing through it.
export const edgeTolerance = 40

/** Depth from the nearest edge where a straight segment is inside the desktop. */
export function desktopDepth(desk: Desk, a: Vec, b: Vec) {
  const { width, depth, height, thickness } = desk
  const lo = [-width / 2, height - thickness, -depth / 2],
    hi = [width / 2, height, depth / 2]
  let first = 0,
    last = 1
  for (let i = 0; i < 3; i++) {
    const d = b[i] - a[i]
    if (Math.abs(d) < 1e-9) {
      if (a[i] <= lo[i] || a[i] >= hi[i]) return 0
      continue
    }
    const u = (lo[i] - a[i]) / d,
      v = (hi[i] - a[i]) / d
    first = Math.max(first, Math.min(u, v))
    last = Math.min(last, Math.max(u, v))
  }
  if (last - first < 1e-9) return 0
  return Math.max(
    ...[first, (first + last) / 2, last].map((t) => {
      const x = a[0] + (b[0] - a[0]) * t,
        z = a[2] + (b[2] - a[2]) * t
      return Math.min(width / 2 - Math.abs(x), depth / 2 - Math.abs(z))
    }),
  )
}
