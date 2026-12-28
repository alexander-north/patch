import type { Device, Project, Vec } from './model'
import { onStand, snapDisplay, support, slide } from './mounts'
import { normalizeAngle, world } from './geometry'

import { clearPoint } from './desktopRouting'
import { towerPlacement } from './tower'
import { fitTop } from './footprint'
export { armBase } from './footprint'

export { deskParts, fitLegs } from './deskParts'

function localDelta(project: Project, parent: string, delta: Vec): Vec {
  const center = world(project, parent, [0, 0, 0])
  const forward = world(project, parent, [0, 0, 1])
  const c = forward[2] - center[2],
    s = forward[0] - center[0]
  return [delta[0] * c - delta[2] * s, delta[1], delta[0] * s + delta[2] * c]
}

/** Numeric edits name a local position. Drags additionally snap and sweep. */
export function placeDevice(p: Project, id: string, position: Vec, drag?: { snap: boolean }): Project {
  const device = p.devices.find((d) => d.id === id)
  if (!device || !position.every(Number.isFinite)) return p
  if (device.kind === 'monitor') {
    const arm = p.devices.find((a) => a.id === device.parent && a.kind === 'arm')
    if (arm) return slide(p, arm, position[1] + device.size[1] / 2)
    const next = onStand(p, device, position)
    return { ...p, devices: p.devices.map((d) => (d === device ? next : d)) }
  }
  let at: Vec = [...position]
  if (device.kind === 'arm' && device.parent === 'desk') at[1] = 0
  if (device.parent === 'desk') at = fitTop(p.desk, device, at)
  if (device.parent === 'floor' && device.kind === 'tower') at = towerPlacement(p, device, at, drag)
  return { ...p, devices: p.devices.map((d) => (d === device ? { ...d, at } : d)) }
}
export function moved(
  p: Project,
  id: string,
  clip: number | undefined,
  delta: Vec,
  hidden: string[] = [],
  snap = true,
): Project {
  function offset(parent: string, at: Vec): Vec {
    const d = localDelta(p, parent, delta)
    // Do not round an untouched offset, including fractional support heights.
    return [at[0] + Math.round(d[0]), at[1] + Math.round(d[1]), at[2] + Math.round(d[2])]
  }
  if (clip != null)
    return {
      ...p,
      cables: p.cables.map((c) =>
        c.id === id
          ? {
              ...c,
              anchors: c.anchors.map((a, i) => {
                if (i !== clip) return a
                const at = offset(a.parent, a.at)
                return { ...a, at: snap && a.parent === 'desk' && !c.bend ? clearPoint(p, at) : at }
              }),
            }
          : c,
      ),
    }
  const device = p.devices.find((d) => d.id === id)
  if (!device) return p
  const mount = p.devices.find((d) => d.id === device.parent && d.kind === 'arm') ?? device
  const at = offset(mount.parent, mount.at)
  at[1] = mount.at[1]
  if (snap && device.kind === 'monitor' && device.parent === 'desk') {
    const arm = snapDisplay(p, device, at, hidden)
    if (arm) return support(p, device, arm)
  }
  return placeDevice(p, mount.id, at, { snap })
}

/** One keyboard step across the support. Unlike a drag it never snaps. */
export function nudge(p: Project, id: string, dx: number, dz: number): Project {
  const device = p.devices.find((d) => d.id === id)
  if (!device) return p
  const mount = p.devices.find((d) => d.id === device.parent && d.kind === 'arm') ?? device
  const [x, , z] = localDelta(p, mount.parent, [dx, 0, dz])
  const next = placeDevice(p, mount.id, [mount.at[0] + x, mount.at[1], mount.at[2] + z])
  const at = next.devices.find((d) => d.id === mount.id)!.at
  return at.every((n, i) => Math.abs(n - mount.at[i]) < 1e-6) ? p : next
}

export function turnDevice(p: Project, d: Device, degrees: number): Project {
  if (!Number.isFinite(degrees) || d.kind === 'monitor' || d.kind === 'arm') return p
  const yaw = Math.round(normalizeAngle(degrees) * 1e6) / 1e6
  if (yaw === (d.yaw ?? 0)) return p
  return placeDevice(
    { ...p, devices: p.devices.map((item) => (item === d ? { ...d, yaw } : item)) },
    d.id,
    d.at,
  )
}
