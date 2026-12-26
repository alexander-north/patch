import type { Device, Desk, Vec } from './model'

export function armBase(width: number): [number, number] {
  return [width * 1.35, width * 1.45]
}
export const standLift = 80
export function displayStand(device: Device) {
  return device.stand ?? { width: Math.min(215, device.size[0] * 0.65), depth: 165, lift: standLift }
}
// Shared by the drawing, fit limits and plan measurements. The post is
// behind the display, so a deep enclosure can have unequal front/back extents.
export function standParts(device: Device) {
  const [, h, d] = device.size
  const { width, depth } = displayStand(device)
  const bottom = -device.at[1],
    thick = Math.min(12, -bottom / 2)
  const parts: [number, number, number, number, number, number, boolean][] = [
    [0, bottom, 0, width, thick, depth, true],
    [0, bottom + thick, -d / 2 - 16, 38, h / 2 - bottom - thick, 32, false],
    [0, h / 2 - 28, -d / 2 - 12, 78, 56, 28, true],
  ]
  if (d > depth)
    parts.push([
      0,
      bottom,
      -(d + 32 + depth) / 4,
      Math.min(width, 38),
      thick,
      (d + 32 - depth) / 2,
      true,
    ])
  return parts
}
export function envelope(device: Device) {
  const [w, , d] = device.size
  if (device.kind === 'arm') {
    const [width, depth] = armBase(w)
    return { width, depth, x: 0, z: 0 }
  }
  const stand = device.kind === 'monitor' && device.parent === 'desk'
  const degrees = device.kind === 'monitor' ? (stand ? device.angle : 0) : device.yaw
  const angle = ((degrees ?? 0) * Math.PI) / 180
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const extent = (a: number, b: number) => {
    const half = (Math.abs(a) * w + Math.abs(b) * d) / 2
    let low = -half,
      high = half
    if (stand)
      for (const [x, , z, width, , depth] of standParts(device)) {
        const offset = x * a + z * b
        const radius = (Math.abs(a) * width + Math.abs(b) * depth) / 2
        high = Math.max(high, offset + radius)
        low = Math.min(low, offset - radius)
      }
    return { size: high - low, center: (high + low) / 2 }
  }
  const x = extent(c, s),
    z = extent(-s, c)
  return { width: x.size, depth: z.size, x: x.center, z: z.center }
}
export function footprint(device: Device): [number, number] {
  const { width, depth } = envelope(device)
  return [width, depth]
}
export function fitTop(desk: Desk, device: Device, [x, y, z]: Vec): Vec {
  const box = envelope(device)
  const clamp = (n: number, span: number, offset: number) => {
    const end = Math.max(0, span / 2)
    return Math.min(end - offset, Math.max(-end - offset, n))
  }
  return [clamp(x, desk.width - box.width, box.x), y, clamp(z, desk.depth - box.depth, box.z)]
}
export function edgeGaps(desk: Desk, device: Device) {
  const box = envelope(device)
  const x = device.at[0] + box.x,
    z = device.at[2] + box.z
  const side = (desk.width - box.width) / 2,
    end = (desk.depth - box.depth) / 2
  return { Left: side + x, Right: side - x, Back: end + z, Front: end - z }
}
export type Edge = keyof ReturnType<typeof edgeGaps>
export function atGap(desk: Desk, device: Device, edge: Edge, gap: number): Vec {
  const next: Vec = [...device.at]
  const axis = edge === 'Left' || edge === 'Right' ? 0 : 2
  next[axis] += (edge === 'Left' || edge === 'Back' ? 1 : -1) * (gap - edgeGaps(desk, device)[edge])
  return next
}
