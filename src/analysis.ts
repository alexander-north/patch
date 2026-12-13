import type { Cable, End, Project, Device, Port } from './model'

export function resolveEnd(project: Project, end: End) {
  const device = project.devices.find((d) => d.id === end.device)
  return { device, port: device?.ports.find((p) => p.id === end.port) }
}

type Issue = { level: 'conflict' | 'check' | 'unknown'; message: string }
type Analysis = { status: Issue['level']; issues: Issue[] }

function same(a: End, b: End) {
  return a.device === b.device && a.port === b.port
}

function family(name: string) {
  const tag = name.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!tag || ['UNKNOWN', 'UNSPECIFIED', 'NA', 'TBD', 'OTHER'].includes(tag)) return ''
  if (tag === 'DP' || tag.startsWith('DISPLAYPORT')) return 'DP'
  if (tag === 'MINIDP' || tag.startsWith('MINIDISPLAYPORT')) return 'MINIDP'
  if (tag.startsWith('HDMI')) return 'HDMI'
  return tag.replace(/^USBTYPE/, 'USB')
}

/** 'check' means to verify a mixed connector pair. No physical check proves signal support. */
export function analyze(project: Project, cable: Cable): Analysis {
  const issues: Issue[] = []
  const { from, to } = cable
  const source = resolveEnd(project, from)
  const target = resolveEnd(project, to)
  if (same(from, to)) {
    issues.push({ level: 'conflict', message: 'Both ends use the same port.' })
  }
  for (const end of same(from, to) ? [from] : [from, to]) {
    const used = project.cables.filter(
      (c) => c.id !== cable.id && (same(c.from, end) || same(c.to, end)),
    )
    if (used.length) {
      const { device, port } = resolveEnd(project, end)
      issues.push({
        level: 'conflict',
        message:
          (device?.name ?? end.device) +
          ' · ' +
          (port?.name ?? end.port) +
          ' also used by ' +
          used.map((c) => c.id).join(', ') +
          '.',
      })
    }
  }
  const a = source.port,
    b = target.port
  if (!a || !b) {
    issues.push({ level: 'unknown', message: 'An endpoint is missing.' })
  } else {
    if (a.role === 'unknown' || b.role === 'unknown') {
      issues.push({ level: 'unknown', message: 'Port direction is unconfirmed.' })
    } else if (a.role === b.role && a.role !== 'both' && !same(from, to)) {
      issues.push({
        level: 'conflict',
        message: a.role === 'in' ? 'Both ports are inputs.' : 'Both ports are outputs.',
      })
    }
    if (!family(a.connector) || !family(b.connector)) {
      issues.push({ level: 'unknown', message: 'Connector type is unconfirmed.' })
    } else if (family(a.connector) !== family(b.connector)) {
      issues.push({
        level: 'check',
        message: 'Verify a matching cable or adapter for ' + a.connector + ' and ' + b.connector + '.',
      })
    }
  }
  const status = issues.some((i) => i.level === 'conflict')
    ? 'conflict'
    : issues.some((i) => i.level === 'check')
      ? 'check'
      : 'unknown'
  return { status, issues }
}

/** Explicit device-internal path in the direction of the host, independent of signal direction. */
export type InternalLink = { device: string; downstream: string; upstream: string; hubStages?: number }
export const usbSocket = (p: Port) => /USB/.test(family(p.connector) ?? '')
export const forwardingDevice = (d: Device) => d.kind === 'hub' || d.kind === 'dock'
export function internalPath(d: Device, port: Port): InternalLink | undefined {
  if (!forwardingDevice(d) || !usbSocket(port) || port.role === 'in') return
  const explicit = port.forwardsTo
  if (explicit === null) return
  if (explicit) {
    const host = d.ports.find((s) => s.id === explicit.port)
    if (!host || host === port || !usbSocket(host) || host.role === 'out') return
    return { device: d.id, downstream: port.id, upstream: host.id, hubStages: explicit.hubStages }
  }
  // Only the supplied v1 USB template defines a default upstream path.
  const template = d.kind === 'hub' ? 'Generic USB hub v1' : 'Generic Dock v1'
  if (
    d.profile === template &&
    ['p2', 'p3'].includes(port.id) &&
    family(port.connector) === 'USBA' &&
    port.role === 'out' &&
    d.ports.some((p) => p.id === 'p1' && family(p.connector) === 'USBC' && p.role === 'in')
  )
    return { device: d.id, downstream: port.id, upstream: 'p1' }
}
export function stockLinks(project: Project): InternalLink[] {
  const links: InternalLink[] = []
  for (const d of project.devices)
    for (const port of d.ports) {
      const route = internalPath(d, port)
      if (route) links.push(route)
    }
  return links
}

type HostPath = { device: string; cables: string[]; devices: string[]; minHubs: number; exact: boolean }
type Trace = { hosts: HostPath[]; incomplete: boolean }

/**
 * Start at a peripheral's socket. A physical link can be followed either way.
 * Internal links must be supplied for each forwarding device. Never infer
 * forwarding by looking at neighbouring sockets on a product.
 */
export function traceHost(
  project: Project,
  start: End,
  links: InternalLink[] = stockLinks(project),
): Trace {
  const hosts: HostPath[] = []
  let incomplete = false
  const pending = [
    { end: start, devices: [start.device], cables: [] as string[], minHubs: 0, exact: true },
  ]
  const visited = new Set<string>()
  while (pending.length) {
    const path = pending.shift()!
    const key = JSON.stringify([path.end.device, path.end.port])
    if (visited.has(key) || !resolveEnd(project, path.end).port) {
      incomplete = true
      continue
    }
    visited.add(key)
    const edges = project.cables.filter((c) => same(c.from, path.end) || same(c.to, path.end))
    if (edges.length !== 1 || analyze(project, edges[0]).status === 'conflict') {
      incomplete = true
      continue
    }
    const c = edges[0]
    const next = same(c.from, path.end) ? c.to : c.from
    const { device, port } = resolveEnd(project, next)
    if (!device || !port) {
      incomplete = true
      continue
    }
    const devices = [...path.devices, device.id]
    const cables = [...path.cables, c.id]
    if (device.kind === 'tower' || device.kind === 'laptop') {
      hosts.push({ device: device.id, cables, devices, minHubs: path.minHubs, exact: path.exact })
      continue
    }
    const internal = links.filter((link) => link.device === device.id && link.downstream === port.id)
    if (!internal.length) incomplete = true
    for (const link of internal) {
      const known = Number.isSafeInteger(link.hubStages) && link.hubStages! >= 0
      pending.push({
        end: { device: device.id, port: link.upstream },
        devices,
        cables,
        minHubs: path.minHubs + (known ? link.hubStages! : device.kind === 'hub' ? 1 : 0),
        exact: path.exact && known,
      })
    }
  }
  return { hosts, incomplete }
}

/** Known host paths that use this device. Unresolved paths are not included. */
export function affectedByDisconnect(
  project: Project,
  id: string,
  links: InternalLink[] = stockLinks(project),
) {
  const devices = new Set<string>()
  const cables = new Set<string>()
  for (const d of project.devices) {
    if (d.id === id) continue
    for (const port of d.ports) {
      const paths = traceHost(project, { device: d.id, port: port.id }, links)
      for (const path of paths.hosts) {
        if (!path.devices.includes(id)) continue
        devices.add(d.id)
        path.cables.forEach((c) => cables.add(c))
      }
    }
  }
  return { devices: [...devices], cables: [...cables] }
}
