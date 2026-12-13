import type { Device, End, Port, Project } from './model'
import { nextId } from './example'

export function sameEnd(a?: End, b?: End) {
  return !!a && !!b && a.device === b.device && a.port === b.port
}

export type EndpointOption = {
  end: End
  name: string
  label: string
  connector: string
  role: Port['role']
  usedBy?: string
  disabled?: string
}

export function endpoints(p: Project, cableId?: string, other?: End): EndpointOption[] {
  const used = new Map<string, string>()
  const key = (e: End) => JSON.stringify([e.device, e.port])
  for (const c of p.cables) {
    if (c.id === cableId) continue
    for (const e of [c.from, c.to]) used.set(key(e), c.id)
  }
  const opposite = p.devices.find((d) => d.id === other?.device)?.ports.find((s) => s.id === other?.port)
  return p.devices.flatMap((device) =>
    device.ports.map((port) => {
      const end = { device: device.id, port: port.id }
      const usedBy = used.get(key(end))
      const disabled = usedBy
        ? 'Used by ' + usedBy
        : device.id === other?.device
          ? 'Same device'
          : cableId && opposite?.role === port.role && ['in', 'out'].includes(port.role)
            ? port.role === 'in'
              ? 'Both inputs'
              : 'Both outputs'
            : undefined
      return {
        end,
        name: device.name,
        label: port.name,
        connector: port.connector,
        role: port.role,
        usedBy,
        disabled,
      }
    }),
  )
}

function normalize(value: string) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

export function searchPorts(options: EndpointOption[], query: string) {
  const tokens = query.split(/\s+/).map(normalize).filter(Boolean)
  const matches = options.filter(({ end, name, label, connector, role, usedBy }) => {
    const text = normalize([end.device, end.port, name, label, connector, role, usedBy].join(' '))
    return tokens.every((t) => text.includes(t))
  })
  return matches.sort((a, b) => Number(!!a.disabled) - Number(!!b.disabled))
}

export function firstPort(p: Project, selected?: string) {
  const options = endpoints(p)
  const device = options.filter((o) => o.end.device === selected)
  return (device.find((o) => !o.disabled) ?? device[0] ?? options.find((o) => !o.disabled))?.end
}

export const connectorGroups = {
  Display: ['DisplayPort', 'Mini DisplayPort', 'HDMI', 'Mini HDMI', 'Micro HDMI', 'DVI', 'VGA'],
  'USB & data': ['USB-C', 'USB-A', 'USB-B', 'Micro USB-B', 'Mini USB-B', 'RJ45', 'Lightning'],
  Audio: ['3.5 mm', '6.35 mm', 'RCA', 'XLR', 'TOSLINK'],
  Power: ['AC', 'IEC C13', 'IEC C14', 'DC barrel'],
}

export function newPort(d: Device): Port {
  const id = nextId(d.ports, 'p')
  return { id, name: '', connector: '', role: 'unknown', at: [0, d.size[1] / 2, -d.size[2] / 2] }
}

export function defaultLabel(d: Device, connector: string) {
  const base = connector.trim() || 'Port'
  let name = base
  let number = 2
  while (d.ports.some((p) => p.name.toLowerCase() === name.toLowerCase())) name = base + ' ' + number++
  return name
}
