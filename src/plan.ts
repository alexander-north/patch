import { world } from './geometry'
import { envelope, footprint } from './footprint'
import type { Point, projection } from './drawing'
import type { Project, Vec } from './model'
import { factor, units } from './units'

export function gridStep(scale: number) {
  const base = factor()
  const target = 24 / (scale * base)
  if (units() === 'in') return base * 2 ** Math.ceil(Math.log2(target))
  const magnitude = 10 ** Math.floor(Math.log10(target))
  return magnitude * ([1, 2, 5, 10].find((k) => k * magnitude >= target) ?? 10)
}

export function targets(p: Project, hidden: string[]) {
  const points: { at: Vec; name: string }[] = []
  function rect(id: string, label: string, w: number, d: number) {
    for (const x of [-w / 2, 0, w / 2])
      for (const z of [-d / 2, 0, d / 2])
        points.push({ at: world(p, id, [x, 0, z]), name: label + (x || z ? ' edge' : ' centre') })
  }
  if (!hidden.includes('desk')) rect('desk', 'Desk', p.desk.width, p.desk.depth)
  for (const item of p.devices) {
    if (hidden.includes(item.id)) continue
    if (item.kind === 'arm') {
      const [w, d] = footprint(item)
      for (const x of [-w / 2, 0, w / 2])
        for (const z of [-d / 2, 0, d / 2])
          points.push({
            at: world(p, item.parent, [item.at[0] + x, item.at[1], item.at[2] + z]),
            name: item.id + ' clamp',
          })
    } else rect(item.id, item.id, item.size[0], item.size[2])
    for (const port of item.ports)
      points.push({ at: world(p, item.id, port.at), name: item.id + ' · ' + port.name })
  }
  return points
}

export function measurePoint(
  camera: ReturnType<typeof projection>,
  [x, y]: Point,
  points: ReturnType<typeof targets>,
) {
  const [cx, cy] = camera.point([0, 0, 0])
  const at = camera.delta(x - cx, y - cy, false)
  let result = { at, name: '' }
  let best = 11
  for (const pt of points) {
    const dist = Math.hypot(pt.at[0] - at[0], pt.at[2] - at[2]) * camera.scale
    if (dist < best) {
      result = pt
      best = dist
    }
  }
  return result
}

export type Guide = { axis: 0 | 2; position: number; label: string }
/** Snap to the nearest parallel edge or centre line, within a screen-space tolerance. */
export function align(p: Project, id: string, scale: number, hidden: string[], delta: Vec) {
  const item = p.devices.find((d) => d.id === id)
  const guides: Guide[] = []
  if (!item || item.parent !== 'desk') return { project: p, guides }
  const at: Vec = [...item.at]
  const box = envelope(item)
  const center = [item.at[0] + box.x, 0, item.at[2] + box.z]
  for (const axis of [0, 2] as const) {
    if (!delta[axis]) continue
    const half = (axis === 0 ? box.width : box.depth) / 2,
      limit = (axis === 0 ? p.desk.width : p.desk.depth) / 2
    let best = Math.min(20, 6 / scale)
    let guide: Guide | undefined
    function offer(position: number, offset: number, label: string) {
      const gap = Math.abs(position - offset - center[axis])
      if (gap < best && Math.abs(position - offset) <= limit - half + 1e-6) {
        best = gap
        guide = { axis, position, label }
        change = position - offset
      }
    }
    let change = center[axis]
    offer(0, 0, 'Desk centre')
    for (const sign of [-1, 1]) offer(sign * limit, sign * half, 'Desk edge')
    for (const peer of p.devices) {
      if (
        peer === item ||
        peer.parent !== 'desk' ||
        hidden.includes(peer.id) ||
        peer.at[1] < 0 !== item.at[1] < 0
      )
        continue
      const bounds = envelope(peer)
      const line = peer.at[axis] + (axis === 0 ? bounds.x : bounds.z)
      offer(line, 0, peer.id + ' centre')
      const peerHalf = (axis === 0 ? bounds.width : bounds.depth) / 2
      for (const sign of [-1, 1]) offer(line + sign * peerHalf, sign * half, peer.id + ' edge')
    }
    if (guide) {
      at[axis] = change - (axis === 0 ? box.x : box.z)
      guides.push(guide)
    }
  }
  const project = guides.length
    ? { ...p, devices: p.devices.map((d) => (d === item ? { ...d, at } : d)) }
    : p
  return { project, guides }
}
