import { resolveEnd } from './analysis'
import type { Cable, Device, Kind, Port, Project, Ratings } from './model'

// These describe fictional stock components, never an inference about a real socket.
// Data rates are line rates. Power on a display lead excludes monitor consumption.
const display = {
  mode: '2560 × 1440',
  refreshHz: 60,
  depthBpc: 8,
  compression: 'No DSC',
  displayNote: 'RGB',
}
// Earlier samples packed every display condition into two text fields.
const packed = { mode: '2560 × 1440 at 60 Hz', displayNote: '8 bpc RGB, no DSC' }
const unpack = (values?: Ratings): Ratings | undefined =>
  values?.sample && values.mode === packed.mode && values.displayNote === packed.displayNote
    ? { ...values, ...display }
    : values
const sample = (values: Ratings): Ratings => ({ ...values, sample: true })
const peripheral = (kind: Kind) => kind === 'keyboard' || kind === 'mouse'

function socket(kind: Kind, connector: string): Ratings | undefined {
  switch (connector) {
    case 'DisplayPort':
      return sample({ ...display, dataGbps: 21.6, powerW: 0 })
    case 'HDMI':
      return sample({ ...display, dataGbps: 18, powerW: 0 })
    case 'USB-A':
      return sample({ dataGbps: 5, powerW: 4.5 })
    case 'USB-C':
      if (peripheral(kind)) return sample({ dataGbps: 0.012, powerW: kind === 'keyboard' ? 1 : 0.5 })
      if (kind === 'hub') return sample({ dataGbps: 5, powerW: 15 })
      return sample({ ...display, dataGbps: 10, powerW: kind === 'tower' ? 15 : 60 })
    case '3.5 mm':
      return sample({ powerW: 0 })
    case 'AC':
      return sample({ powerW: 500 })
  }
}

// Separate inputs let the monitor run on mains while its display cable carries video.
const supplies: Partial<Record<Kind, [string, number]>> = {
  monitor: ['IEC C14', 30],
  tower: ['IEC C14', 350],
  speaker: ['DC barrel', 5],
  dock: ['DC barrel', 90],
}

// Fixed ids keep these separate from the numbered sockets of older documents.
function extraPort(kind: Kind, [w, h, d]: Device['size']): Port | undefined {
  if (kind === 'tower' || kind === 'laptop')
    return {
      id: 'audio',
      name: '3.5 mm',
      connector: '3.5 mm',
      role: 'out',
      at: kind === 'tower' ? [-w * 0.43, h * 0.4, -d / 2] : [w * 0.4, h / 2, -d / 2],
    }
  if (kind === 'strip')
    return {
      id: 'mains',
      name: 'Mains input',
      connector: 'AC',
      role: 'in',
      at: [-w / 2, h / 2, 0],
      ratings: sample({ powerW: 1500 }),
    }
}

export function stockPorts(kind: Kind, size: Device['size'], ports: Port[]) {
  const supply = supplies[kind]
  const extra = extraPort(kind, size)
  if (extra && !ports.some((p) => p.id === extra.id)) ports.push(extra)
  if (kind === 'outlet') for (const port of ports) port.ratings ??= sample({ powerW: 1800 })
  for (const port of ports) port.ratings ??= socket(kind, port.connector)
  if (supply && !ports.some((p) => p.id === 'power' || p.connector === supply[0])) {
    const [connector, powerW] = supply
    ports.push({
      id: 'power',
      name: 'Power input',
      connector,
      role: 'in',
      at: [0, size[1] * 0.22, -size[2] / 2],
      ratings: sample({ powerW }),
    })
  }
  return ports
}

export function sampleCable(p: Project, c: Cable): Cable {
  if (c.needs || c.ratings) return c
  const a = resolveEnd(p, c.from),
    b = resolveEnd(p, c.to)
  if (!a.device || !b.device || !a.port?.ratings || !b.port?.ratings) return c
  const ends = [a.port.connector, b.port.connector]
  const kinds = [a.device.kind, b.device.kind]
  const pair = (x: string, y = x) => (ends[0] === x && ends[1] === y) || (ends[0] === y && ends[1] === x)
  const apply = (needs: Ratings, ratings: Ratings) => ({
    ...c,
    needs: sample(needs),
    ratings: sample(ratings),
  })
  if (pair('HDMI') || pair('DisplayPort')) {
    return apply(display, { ...display, dataGbps: pair('HDMI') ? 18 : 21.6, powerW: 0 })
  }
  if (pair('USB-A', 'USB-C') || pair('USB-C')) {
    const input = kinds.find(peripheral)
    if (input)
      return apply(
        { dataGbps: 0.012, powerW: input === 'keyboard' ? 1 : 0.5 },
        { dataGbps: 0.48, powerW: 2.5 },
      )
    const usbC = pair('USB-C')
    const capacity = usbC ? { dataGbps: 10, powerW: 60 } : { dataGbps: 5, powerW: 4.5 }
    if (usbC && kinds.includes('monitor')) return apply(display, { ...capacity, ...display })
    const laptopDock = usbC && kinds.includes('dock') && kinds.includes('laptop')
    if (laptopDock) return apply({ ...display, dataGbps: 5, powerW: 60 }, { ...display, ...capacity })
    return apply({ dataGbps: 5, powerW: usbC && kinds.includes('hub') ? 15 : 4.5 }, capacity)
  }
  if (pair('AC') || pair('AC', 'IEC C14') || pair('AC', 'DC barrel')) {
    const load = [a.port, b.port].find((port) => port.role === 'in')?.ratings?.powerW
    // A DC lead stands for the supplied adapter and its cable.
    const capacity = pair('AC') ? 1800 : pair('AC', 'DC barrel') ? 120 : 500
    if (load != null) return apply({ powerW: load }, { powerW: capacity })
  }
  return c
}

// Run once during template creation. Reopening a saved document must never refill cleared fields.
export function rateExample(p: Project) {
  for (const d of p.devices) stockPorts(d.kind, d.size, d.ports)
  p.cables = p.cables.map((c) => sampleCable(p, c))
  return p
}

// The first saved examples predate the sample field. Their labels kept estimates
// visible to older editors. Only convert labelled values, never infer from numbers.
export function readSampleLabels(project: Project) {
  const suffix = ' · Sample'
  for (const item of [...project.devices.flatMap((d) => d.ports), ...project.cables]) {
    if (!item.name.endsWith(suffix) || !item.ratings || item.ratings.sample) continue
    item.name = item.name.slice(0, -suffix.length)
    item.ratings = sample(item.ratings)
    if ('needs' in item && item.needs) item.needs = sample(item.needs)
  }
  for (const port of project.devices.flatMap((d) => d.ports))
    if (port.ratings) port.ratings = unpack(port.ratings)
  for (const c of project.cables) {
    if (c.ratings) c.ratings = unpack(c.ratings)
    if (c.needs) c.needs = unpack(c.needs)
  }
  return project
}
