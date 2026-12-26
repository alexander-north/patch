import type { Desk } from './model'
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
