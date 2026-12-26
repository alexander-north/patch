import type { Device, Project, Vec } from './model'
import { deskParts } from './deskParts'

type Face = { x: number; z: number; limit: number }
const epsilon = 1e-7
const gap = (f: Face, x: number, z: number) => f.x * x + f.z * z - f.limit

// Expand each desk part by the rotated tower footprint. A tower centre
// inside all the half-planes hits this part. At an oblique angle the
// forbidden region has eight sides, so the corners remain usable.
function obstacles(p: Project, device: Device, y: number) {
  const [width, height, depth] = device.size
  const angle = ((device.yaw ?? 0) * Math.PI) / 180
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const axes = [
    [1, 0],
    [0, 1],
  ]
  if (Math.min(Math.abs(c), Math.abs(s)) > 1e-10) axes.push([c, -s], [s, c])
  const low = deskParts({ ...p.desk, height: p.desk.min })
  const high = deskParts({ ...p.desk, height: p.desk.max })
  return low
    .filter(([, base], i) => base < y + height && high[i][1] + high[i][4] > y)
    .map(([cx, , cz, w, , d]) =>
      axes.flatMap(([x, z]) => {
        const radius =
          (Math.abs(x) * w +
            Math.abs(z) * d +
            Math.abs(x * c - z * s) * width +
            Math.abs(x * s + z * c) * depth) /
          2
        const centre = x * cx + z * cz
        return [
          { x, z, limit: centre + radius },
          { x: -x, z: -z, limit: radius - centre },
        ]
      }),
    )
}

// Clip the drag segment against every face. A grazing contact never
// crosses into the interior, including when sliding along an edge.
function firstHit(shapes: Face[][], a: number, b: number, x: number, z: number) {
  let time = 1,
    face: Face | undefined
  for (const shape of shapes) {
    let entry = -Infinity,
      exit = Infinity,
      normal: Face | undefined
    for (const f of shape) {
      const start = gap(f, a, b),
        end = gap(f, x, z)
      if (start >= -epsilon && end >= -epsilon) {
        exit = -Infinity
        break
      }
      const t = start / (start - end)
      if (start >= -epsilon && t > entry) {
        entry = Math.max(0, t)
        normal = f
      } else if (end >= -epsilon) exit = Math.min(exit, t)
    }
    if (normal && entry < exit && entry < time) {
      time = entry
      face = normal
    }
  }
  if (face) return { face, time }
}

export function towerPlacement(p: Project, device: Device, at: Vec, drag?: { snap: boolean }): Vec {
  let [x, y, z] = at
  const shapes = obstacles(p, device, y)
  const clear = (a: number, b: number) =>
    shapes.every((shape) => shape.some((f) => gap(f, a, b) >= -epsilon))
  if (drag) {
    let [a, , b] = device.at
    if (drag.snap) {
      for (const shape of shapes)
        for (const f of shape) {
          const distance = gap(f, x, z)
          if (distance <= epsilon || distance >= 24 || gap(f, a, b) <= distance) continue
          const u = x - distance * f.x,
            v = z - distance * f.z
          if (shape.every((edge) => gap(edge, u, v) <= epsilon)) {
            x = u
            z = v
          }
        }
    }
    // Stop at first contact, then project the remainder along its tangent.
    for (let pass = 0; pass < 4; pass++) {
      const hit = firstHit(shapes, a, b, x, z)
      if (!hit) break
      const { face, time } = hit
      a += (x - a) * time
      b += (z - b) * time
      const distance = gap(face, x, z)
      x -= distance * face.x
      z -= distance * face.z
      if (pass === 3) {
        x = a
        z = b
      }
    }
  }
  if (clear(x, z)) return [x, y, z]
  // Numeric placements can start inside several overlapping parts.
  // The closest clear point lies on a face or at a pair of face intersections.
  let best = Infinity,
    result = device.at
  const consider = (a: number, b: number) => {
    const distance = (a - x) ** 2 + (b - z) ** 2
    if (distance < best && clear(a, b)) {
      best = distance
      result = [a, y, b]
    }
  }
  const faces = shapes.flat()
  for (const [i, f] of faces.entries()) {
    const distance = gap(f, x, z)
    consider(x - distance * f.x, z - distance * f.z)
    for (let j = 0; j < i; j++) {
      const g = faces[j],
        det = f.x * g.z - f.z * g.x
      if (Math.abs(det) < 1e-10) continue
      consider((f.limit * g.z - g.limit * f.z) / det, (g.limit * f.x - f.limit * g.x) / det)
    }
  }
  return result
}
