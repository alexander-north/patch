import type { Device, Desk, Vec } from './model'
import { envelope } from './footprint'

export type Block = { left: number; right: number; back: number; front: number }

export function freeSpace(
  desk: Desk,
  item: Device,
  others: Device[],
  near: Vec,
  padding = 0,
): Vec | undefined {
  const box = envelope(item)
  const blocks = others
    .filter((peer) => peer.id !== item.id && peer.parent === 'desk' && peer.at[1] < 0 === near[1] < 0)
    .map((peer) => {
      const { width, depth, x, z } = envelope(peer)
      const cx = peer.at[0] + x - box.x,
        cz = peer.at[2] + z - box.z
      const dx = (box.width + width) / 2 + padding,
        dz = (box.depth + depth) / 2 + padding
      return { left: cx - dx, right: cx + dx, back: cz - dz, front: cz + dz }
    })
  return nearestPosition(desk, item, near, blocks)
}

/** Forbid centres in the interiors of these rectangles. At the closest free
 * position, Z is either unchanged, on a desk limit or on an obstacle edge.
 * Sweep those rows and merge the forbidden intervals in X. */
export function nearestPosition(
  desk: Desk,
  item: Device,
  near: Vec,
  forbidden: Block[],
): Vec | undefined {
  const { width, depth, x: shiftX, z: shiftZ } = envelope(item)
  const maxX = (desk.width - width) / 2,
    maxZ = (desk.depth - depth) / 2
  if (maxX < 0 || maxZ < 0 || item.parent !== 'desk') return
  const [x, y, z] = near
  const left = -maxX - shiftX,
    right = maxX - shiftX,
    back = -maxZ - shiftZ,
    front = maxZ - shiftZ
  const rows = new Set([Math.max(back, Math.min(front, z)), back, front])
  const blocks = forbidden
    .filter((b) => b.right > left && b.left < right && b.front > back && b.back < front)
    .sort((a, b) => a.left - b.left)
  for (const block of blocks) {
    if (block.back >= back) rows.add(block.back)
    if (block.front <= front) rows.add(block.front)
  }
  let best: Vec | undefined
  let distance = Infinity
  for (const row of [...rows].sort((a, b) => Math.abs(a - z) - Math.abs(b - z))) {
    if (Math.abs(row - z) >= distance) break
    let start = left
    const gap = (end: number) => {
      if (end < start - 1e-7) return
      const col = Math.min(end, Math.max(start, x))
      const delta = Math.hypot(x - col, z - row)
      if (delta < distance) {
        best = [col, y, row]
        distance = delta
      }
    }
    for (const block of blocks) {
      if (row <= block.back + 1e-7 || row >= block.front - 1e-7) continue
      gap(Math.min(right, block.left))
      start = Math.max(start, block.right)
      if (start > right) break
    }
    gap(right)
  }
  return best
}
