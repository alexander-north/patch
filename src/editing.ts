import type { Desk, Device, Project } from './model'
import { angleFor } from './arms'
import { reparent } from './anchors'
import { heading, world } from './geometry'
import { copyEquipment } from './modelList'
import { footprint } from './footprint'
import { fitLegs, placeDevice } from './placement'
import { resized } from './snapping'

import { onStand } from './mounts'

export function copyTree(p: Project, root: Device) {
  const tree = [root]
  const seen = new Set([root.id])
  for (const parent of tree)
    for (const child of p.devices) {
      if (child.parent !== parent.id || seen.has(child.id)) continue
      tree.push(child)
      seen.add(child.id)
    }
  return structuredClone(tree.map((d) => (d.kind === 'arm' ? { ...d, angle: angleFor(p, d.id) } : d)))
}

export function pasteDevice(p: Project, copy: Device | Device[]) {
  const tree = Array.isArray(copy) ? copy : copyTree(p, copy)
  if (!tree.length) throw new Error('Nothing to paste.')
  const batch = copyEquipment(p, tree)
  const ids = new Map(tree.map((d, i) => [d.id, batch[i].id]))
  for (const [i, d] of batch.entries()) {
    const source = tree[i]
    d.name = source.name.slice(0, 245) + ' copy'
    if (source.angle !== undefined) d.angle = source.angle
    if (i > 0) {
      d.parent = ids.get(source.parent)!
      d.at = [...source.at]
    }
  }
  const root = batch[0]
  const firstArm = batch.find((d) => d.kind === 'arm')
  const next = { ...p, devices: [...p.devices, ...batch] }
  if (firstArm && !p.devices.some((d) => d.kind === 'arm'))
    next.desk = { ...p.desk, angle: firstArm.angle ?? 0 }
  return { project: placeDevice(next, root.id, root.at), id: root.id }
}
/** Whatever finally carries an item: the travelling desk or the fixed floor. */
function carrier(p: Project, id: string) {
  const seen = new Set<string>()
  while (id !== 'desk' && id !== 'floor') {
    const parent = p.devices.find((d) => d.id === id)?.parent
    if (!parent || seen.has(id)) return 'desk'
    seen.add(id)
    id = parent
  }
  return id
}
export function removeItem(p: Project, id: string): Project {
  const item = p.devices.find((d) => d.id === id)
  if (!item && !p.cables.some((c) => c.id === id)) return p
  const diagram = { ...p.diagram }
  delete diagram[id]
  // Disconnect only cables terminated on the removed device. Preserve
  // through-clips and child equipment in their present world positions, still
  // rising with the desk or standing on the floor as before.
  const base = carrier(p, id)
  const cables = p.cables
    .filter((c) => c.id !== id && c.from.device !== id && c.to.device !== id)
    .map((c) => ({
      ...c,
      anchors: c.anchors.map((a) => (a.parent === id ? reparent(p, a, base) : a)),
    }))
  const devices = p.devices
    .filter((d) => d !== item)
    .map((d) => {
      if (d.parent !== id) return d
      const [x, y, z] = world(p, d.parent, d.at)
      if (d.kind === 'monitor') return onStand(p, d, [x, 0, z])
      const yaw = heading(p, d.id)
      return {
        ...d,
        ...(yaw || d.yaw !== undefined ? { yaw } : {}),
        parent: base,
        at: [x, base === 'desk' ? y - p.desk.height : y, z] as Device['at'],
      }
    })
  const primary = devices.find((d) => d.kind === 'arm')
  const q = {
    ...p,
    diagram,
    devices,
    cables,
    desk: { ...p.desk, angle: primary ? angleFor(p, primary.id) : 0 },
  }
  if (q.workspace)
    q.workspace = {
      ...q.workspace,
      selected: '',
      hidden: q.workspace.hidden?.filter(
        (key) => key === 'desk' || [...devices, ...cables].some((o) => o.id === key),
      ),
    }
  return q
}
export function constrained(p: Project) {
  return p.devices.reduce(
    (result, d) =>
      d.kind === 'arm' || d.kind === 'tower' || (d.kind === 'monitor' && d.parent === 'desk')
        ? placeDevice(result, d.id, d.at)
        : result,
    p,
  )
}

/** Keep everything carried by the desktop inside a new outline. */
export function resizeDesk(p: Project, desk: Desk): Project {
  if (desk.legs) desk = { ...desk, legs: desk.min === desk.max ? fitLegs(desk, desk.legs) : undefined }
  const old = p.desk
  const outlineChanged = desk.width !== old.width || desk.depth !== old.depth
  const baseChanged =
    desk.thickness !== old.thickness ||
    desk.min !== old.min ||
    desk.max !== old.max ||
    desk.legs !== old.legs
  const next = resized(p, desk)
  if (!outlineChanged && !baseChanged) return next
  return next.devices.reduce((result, d) => {
    if ((outlineChanged && d.parent === 'desk') || (d.parent === 'floor' && d.kind === 'tower'))
      return placeDevice(result, d.id, d.at)
    return result
  }, next)
}
/** Desk-mounted equipment that cannot fit inside the outline at all. */
export function oversize(p: Project) {
  return p.devices.filter((d) => {
    const [w, depth] = footprint(d)
    return d.parent === 'desk' && (w > p.desk.width || depth > p.desk.depth)
  })
}
