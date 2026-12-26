import type { Device, Project, Vec } from './model'
import { displayStand, fitTop } from './footprint'
import { heading, world } from './geometry'

export { standLift } from './footprint'
export function mounted(p: Project, arm: Device) {
  return p.devices.find((d) => d.kind === 'monitor' && d.parent === arm.id)
}

export function limits(arm: Device, screen?: Device) {
  const h = arm.size[1]
  return { min: Math.max(h * 0.14, screen ? screen.size[1] / 2 + 6 : 0), max: h * 0.91 }
}

// Old documents store only the display's bottom centre. Preserve their pose.
export function pivot(p: Project, arm: Device) {
  const display = mounted(p, arm)
  const { min, max } = limits(arm, display)
  const value =
    arm.pivot ?? (display ? display.at[1] + display.size[1] / 2 : Math.round(arm.size[1] * 0.85))
  return Math.max(min, Math.min(max, value))
}
export function canMount(p: Project, arm: Device, screen: Device) {
  const { min, max } = limits(arm, screen)
  const attached = mounted(p, arm)
  // A legacy arm may itself be attached below this display.
  const seen = new Set<string>([screen.id])
  let ancestor: Device | undefined = arm
  while (ancestor) {
    if (seen.has(ancestor.id)) return false
    seen.add(ancestor.id)
    const parent: string = ancestor.parent
    ancestor = p.devices.find((d) => d.id === parent)
  }
  return (
    arm.kind === 'arm' &&
    screen.kind === 'monitor' &&
    min <= max &&
    (!attached || attached.id === screen.id)
  )
}

export function onStand(p: Project, screen: Device, [x, , z]: Vec): Device {
  const angle =
    screen.parent === 'desk' ? screen.angle : Math.max(-60, Math.min(60, heading(p, screen.id)))
  const device = { ...screen, ...(angle === undefined ? {} : { angle }), parent: 'desk' }
  return { ...device, at: fitTop(p.desk, device, [x, displayStand(device).lift, z]) }
}

export function slide(p: Project, arm: Device, height: number): Project {
  const screen = mounted(p, arm)
  const { min, max } = limits(arm, screen)
  if (min > max || !Number.isFinite(height)) return p
  const y = Math.min(max, Math.max(min, height))
  const old = pivot(p, arm)
  // The sliding linkage carries its clips. Leave the fixed shaft/base alone.
  return {
    ...p,
    devices: p.devices.map((d): Device =>
      d === arm
        ? { ...arm, pivot: y }
        : d === screen
          ? { ...d, at: [0, y - d.size[1] / 2, arm.size[2]] }
          : d,
    ),
    cables: p.cables.map((c) => ({
      ...c,
      anchors: c.anchors.map((a) => {
        if (
          a.parent !== arm.id ||
          a.at[2] <= arm.size[0] * 0.5 ||
          Math.abs(a.at[1] - old) > arm.size[1] * 0.15
        )
          return a
        return { ...a, at: [a.at[0], a.at[1] + y - old, a.at[2]] as Vec }
      }),
    })),
  }
}

export function support(p: Project, screen: Device, arm?: Device): Project {
  if (arm && !canMount(p, arm, screen)) return p
  const point = world(p, screen.id, [0, 0, 0])
  const next: Device = arm
    ? { ...screen, parent: arm.id, at: [0, 0, arm.size[2]] }
    : onStand(p, screen, point)
  const project = { ...p, devices: p.devices.map((d) => (d.id === screen.id ? next : d)) }
  if (!arm) return project
  const height = pivot(p, arm)
  const { min, max } = limits(arm, screen)
  const y = Math.max(min, Math.min(max, height))
  next.at[1] = y - screen.size[1] / 2
  return slide(project, arm, y)
}

export function orient(p: Project, screen: Device): Project {
  const [w, h, d] = screen.size
  const arm = p.devices.find((a) => a.id === screen.parent && a.kind === 'arm')
  const turn = ([x, y, z]: Vec): Vec => (w >= h ? [y - h / 2, w / 2 - x, z] : [h / 2 - y, x + w / 2, z])
  const rotated: Device = {
    ...screen,
    size: [h, w, d],
    ports: screen.ports.map((port) => ({ ...port, at: turn(port.at) })),
  }
  const q = support(p, rotated, arm)
  if (q === p) return p
  return {
    ...q,
    cables: q.cables.map((c) => ({
      ...c,
      anchors: c.anchors.map((a) => (a.parent === screen.id ? { ...a, at: turn(a.at) } : a)),
    })),
  }
}

// Snap on the desktop plane so a user never needs to match the socket height.
export function snapDisplay(p: Project, screen: Device, position: Vec, hidden: string[] = []) {
  let closest: Device | undefined
  let distance = 105
  for (const arm of p.devices) {
    if (arm.kind !== 'arm' || hidden.includes(arm.id) || !canMount(p, arm, screen)) continue
    const [x, , z] = world(p, arm.id, [0, pivot(p, arm), arm.size[2]])
    const gap = Math.hypot(position[0] - x, position[2] - z)
    if (gap < distance) {
      closest = arm
      distance = gap
    }
  }
  return closest
}
