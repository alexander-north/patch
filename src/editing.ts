import type { Device, Project } from './model'
import { angleFor } from './arms'
import { reparent } from './anchors'
import { world } from './geometry'
import { copyEquipment } from './modelList'
import { placeDevice } from './placement'

export function pasteDevice(p: Project, copy: Device) {
  const [item] = copyEquipment(p, [copy])
  item.name = item.name.slice(0, 245) + ' copy'
  const next = { ...p, devices: [...p.devices, item] }
  return { project: placeDevice(next, item.id, item.at), id: item.id }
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
    (result, d) => (d.kind === 'arm' || d.kind === 'tower' ? placeDevice(result, d.id, d.at) : result),
    p,
  )
}
