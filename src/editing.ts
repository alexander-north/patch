import type { Device, Project } from './model'
import { angleFor } from './arms'
import { reparent } from './anchors'
import { world } from './geometry'
import { copyEquipment } from './modelList'
import { placeDevice } from './placement'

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
export function removeItem(p: Project, id: string): Project {
  const item = p.devices.find((d) => d.id === id)
  if (!item && !p.cables.some((c) => c.id === id)) return p
  const diagram = { ...p.diagram }
  delete diagram[id]
  // Disconnect only cables terminated on the removed device. Preserve
  // through-clips and child equipment in their present world positions.
  const cables = p.cables
    .filter((c) => c.id !== id && c.from.device !== id && c.to.device !== id)
    .map((c) => ({
      ...c,
      anchors: c.anchors.map((a) => (a.parent === id ? reparent(p, a, 'desk') : a)),
    }))
  const devices = p.devices
    .filter((d) => d !== item)
    .map((d) => {
      if (d.parent !== id) return d
      const [x, y, z] = world(p, d.parent, d.at)
      if (d.kind === 'monitor') return onStand(p, d, [x, 0, z])
      return { ...d, parent: 'desk', at: [x, y - p.desk.height, z] as Device['at'] }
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
