import type { Device, End, Port, Project } from './model'
import { traceHost, affectedByDisconnect, analyze } from './analysis'

export const SYMBOL_WIDTH = 218
export const HEADER_HEIGHT = 58
export const PORT_PITCH = 30
export const heightOf = (d: Device) => HEADER_HEIGHT + d.ports.length * PORT_PITCH + 6
export const portY = (index: number) => HEADER_HEIGHT + index * PORT_PITCH + PORT_PITCH / 2
export const onLeft = (d: Device, port: Port) =>
  port.role === 'in' || (port.role !== 'out' && !['tower', 'laptop', 'strip'].includes(d.kind))

export type SymbolNode = { device: Device; x: number; y: number; height: number }
export type SocketUse = { id: string; conflict: boolean; active: boolean }
export const socketKey = (end: End) => JSON.stringify([end.device, end.port])

export function layout(p: Project): SymbolNode[] {
  const devices = p.devices.filter((d) => d.ports.length)
  const fixed = devices.filter((d) => Object.hasOwn(p.diagram, d.id))
  const nextRow = Math.max(0, ...fixed.map((d) => p.diagram[d.id][1] + heightOf(d) + 80))
  const cols = [nextRow, nextRow, nextRow]
  return devices.map((device) => {
    const height = heightOf(device)
    if (Object.hasOwn(p.diagram, device.id)) {
      const [x, y] = p.diagram[device.id]
      return { device, x, y, height }
    }
    const col = cols.indexOf(Math.min(...cols))
    const y = cols[col]
    cols[col] += height + 80
    return { device, x: col * 340, y, height }
  })
}

export function moveSymbols(
  p: Project,
  moves: { id: string; position?: { x: number; y: number } }[],
): Project {
  // Materialize all fallback positions on first drag so other symbols stay still.
  const diagram = { ...p.diagram }
  for (const { device, x, y } of layout(p)) diagram[device.id] = [x, y]
  for (const { id, position } of moves) if (position) diagram[id] = [position.x, position.y]
  return { ...p, diagram }
}

export function socketUses(p: Project, active: Set<string>) {
  const map = new Map<string, SocketUse>()
  for (const cable of p.cables) {
    const conflict = analyze(p, cable).status === 'conflict'
    for (const end of [cable.from, cable.to]) {
      const key = socketKey(end),
        previous = map.get(key)
      map.set(key, {
        id: previous ? previous.id + ' / ' + cable.id : cable.id,
        active: active.has(cable.id) || !!previous?.active,
        conflict,
      })
    }
  }
  return map
}

export function emphasis(p: Project, selected: string) {
  const devices = new Set<string>()
  const cables = new Set<string>()
  const device = p.devices.find((d) => d.id === selected)
  const cable = p.cables.find((c) => c.id === selected)
  let message = ''
  if (cable) {
    devices.add(cable.from.device)
    devices.add(cable.to.device)
    cables.add(cable.id)
    const { issues } = analyze(p, cable)
    message =
      issues.map((i) => i.message).join(' ') || 'No port conflict found. Signal support is unverified.'
  } else if (device?.kind === 'hub' || device?.kind === 'dock') {
    const affected = affectedByDisconnect(p, selected)
    affected.devices.forEach((d) => devices.add(d))
    affected.cables.forEach((c) => cables.add(c))
    message = affected.devices.length
      ? 'Disconnect ' +
        selected +
        ' · Known host paths affected for ' +
        affected.devices.join(', ') +
        '.'
      : 'No downstream host path confirmed through ' + selected + '.'
  } else if (device && device.ports.length > 0) {
    const paths = device.ports.flatMap(
      (port) => traceHost(p, { device: device.id, port: port.id }).hosts,
    )
    for (const path of paths) {
      path.devices.forEach((d) => devices.add(d))
      path.cables.forEach((c) => cables.add(c))
    }
    if (paths.length) {
      message = paths
        .map((path) => {
          const stages = path.minHubs
          const usb = device.ports.some(
            (port) =>
              /usb/i.test(port.connector) &&
              p.cables.some(
                (c) =>
                  c.id === path.cables[0] &&
                  [c.from, c.to].some((e) => e.device === selected && e.port === port.id),
              ),
          )
          const count =
            usb && path.devices.length > 2
              ? ' · ' +
                (path.exact ? '' : '≥ ') +
                stages +
                ' hub ' +
                (stages === 1 ? 'stage' : 'stages') +
                (path.exact ? '' : ' (topology unverified)')
              : ''
          return path.devices.join(' → ') + count
        })
        .join('  /  ')
    } else {
      for (const c of p.cables) {
        if ([c.from, c.to].some((e) => e.device === selected)) {
          devices.add(c.from.device)
          devices.add(c.to.device)
          cables.add(c.id)
        }
      }
      if (cables.size)
        message = ['tower', 'laptop'].includes(device.kind)
          ? 'Direct connections · ' + [...cables].join(', ')
          : 'Host path unconfirmed. Highlighting direct links.'
    }
  }
  return { devices, cables, message }
}
