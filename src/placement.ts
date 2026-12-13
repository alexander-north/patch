import type { Project, Vec } from './model'
import { world } from './geometry'
function localDelta(project: Project, parent: string, delta: Vec): Vec {
  const center = world(project, parent, [0, 0, 0])
  const forward = world(project, parent, [0, 0, 1])
  const c = forward[2] - center[2],
    s = forward[0] - center[0]
  return [delta[0] * c - delta[2] * s, delta[1], delta[0] * s + delta[2] * c]
}
function clamp(x: number, max: number) {
  const limit = Math.max(max, 0)
  return Math.max(-limit, Math.min(limit, x))
}
export function moved(p: Project, id: string, clip: number | undefined, delta: Vec): Project {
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
              anchors: c.anchors.map((a, i) => (i === clip ? { ...a, at: offset(a.parent, a.at) } : a)),
            }
          : c,
      ),
    }
  const device = p.devices.find((d) => d.id === id)
  if (!device) return p
  const mount = p.devices.find((d) => d.id === device.parent && d.kind === 'arm') ?? device
  const at = offset(mount.parent, mount.at)
  at[1] = mount.at[1]
  if (mount.parent === 'desk') {
    if (at[0] !== mount.at[0]) at[0] = clamp(at[0], (p.desk.width - mount.size[0]) / 2)
    if (at[2] !== mount.at[2])
      at[2] = clamp(at[2], (p.desk.depth - (mount.kind === 'arm' ? mount.size[0] : mount.size[2])) / 2)
  }
  return { ...p, devices: p.devices.map((d) => (d === mount ? { ...d, at } : d)) }
}
