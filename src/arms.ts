import type { Device, Project } from './model'
import type { Measurement } from './geometry'

/** Prefer the selected arm, a device's nearest arm, or a connected arm for a cable. */
export function armFor(p: Project, selected: string): Device | undefined {
  const devices = new Map(p.devices.map((d) => [d.id, d]))
  function ancestor(id: string) {
    const seen = new Set<string>()
    let d = devices.get(id)
    while (d && !seen.has(d.id)) {
      if (d.kind === 'arm') return d
      seen.add(d.id)
      d = devices.get(d.parent)
    }
  }
  const cable = p.cables.find((c) => c.id === selected)
  if (cable) {
    for (const id of [cable.from.device, cable.to.device, ...cable.anchors.map((a) => a.parent)]) {
      const arm = ancestor(id)
      if (arm) return arm
    }
  }
  return ancestor(selected) ?? p.devices.find((d) => d.kind === 'arm')
}

/** Version 1 originally stored one angle shared by every arm. */
export function angleFor(p: Project, armId: string): number {
  const primary = p.devices.find((d) => d.kind === 'arm')
  if (armId === primary?.id) return p.desk.angle
  return p.devices.find((d) => d.id === armId && d.kind === 'arm')?.angle ?? p.desk.angle
}

export function setAngle(p: Project, armId: string, degrees: number): Project {
  const primary = p.devices.find((d) => d.kind === 'arm')
  if (
    !primary ||
    !Number.isFinite(degrees) ||
    !p.devices.some((d) => d.id === armId && d.kind === 'arm')
  )
    return p
  const angle = Math.max(-60, Math.min(60, degrees))
  if (armId !== primary.id) {
    return { ...p, devices: p.devices.map((d) => (d.id === armId ? { ...d, angle } : d)) }
  }
  // Preserve the old pose of all secondary arms when editing a legacy document.
  const devices = p.devices.map((d) =>
    d.kind === 'arm' && d.id !== primary.id && d.angle === undefined ? { ...d, angle: p.desk.angle } : d,
  )
  return { ...p, devices, desk: { ...p.desk, angle } }
}

export function atWorst(p: Project, m: Measurement): Project {
  let result = { ...p, desk: { ...p.desk, height: m.height } }
  if (m.angles) {
    for (const [id, degrees] of Object.entries(m.angles)) result = setAngle(result, id, degrees)
  } else {
    const primary = p.devices.find((d) => d.kind === 'arm')
    if (primary) result = setAngle(result, primary.id, m.angle)
  }
  return result
}

export function poseLabel(p: Project, m: Measurement): string {
  const arms = p.devices.filter((d) => d.kind === 'arm')
  const format = (degrees: number) => String(degrees).replace('-', '−') + '°'
  if (arms.length === 0) return 'No arm'
  if (arms.length === 1) return format(m.angle)
  const poses = m.angles
  if (!poses || Object.keys(poses).length === 0) return 'No arm effect'
  return arms
    .filter((d) => Object.hasOwn(poses, d.id))
    .map((d) => d.id + ' ' + format(poses[d.id]))
    .join(' · ')
}
