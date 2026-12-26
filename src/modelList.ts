import { freeSpace } from './space'
import { conflicts, separate } from './fit'
import { stock as solids } from './stock'
import { footprint } from './footprint'
import { attachment } from './anchors'
import { nextId, onFloor, stock } from './example'
import { canMount, onStand } from './mounts'
import type { Device, Kind, Project, Vec } from './model'

export type ModelRow = {
  name: string
  count: number
  kind?: Kind
  existing?: Device
  source?: string
  measurements: [string, string, string]
}

const hints: [Kind, RegExp][] = [
  ['arm', /\b(monitor arm|mount|arm|ergotron)\b/i],
  ['tray', /\btray\b/i],
  ['dock', /\b(dock(?:ing)?|wd(?:19|22)\w*|caldigit|thunderbolt station)\b/i],
  ['hub', /\bhub\b/i],
  ['laptop', /\b(laptop|macbook|thinkpad|notebook|xps 1[34567])\b/i],
  ['tower', /\b(tower|desktop|pc|workstation|mac mini|mac studio)\b/i],
  ['mouse', /\b(mouse|mice|mx master|mx anywhere|trackball|g502)\b/i],
  ['keyboard', /\b(keyboard|mx keys|keychron)\b/i],
  ['speaker', /\b(speakers?|soundbar)\b/i],
  ['strip', /\b(strip|surge protector)\b/i],
  ['outlet', /\b(wall (?:outlet|socket|plate)|receptacle)\b/i],
  ['monitor', /\b(monitor|display|screen|ultrasharp|[puseg]\d{4}[a-z]{1,4})\b/i],
]
export const inferKind = (s: string) => hints.find(([, test]) => test.test(s))?.[0]
const normalize = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()

export function parseModels(input: string, p: Project) {
  const rows = new Map<string, ModelRow>()
  let total = 0
  for (const line of input.split(/\r?\n/)) {
    const item = line.trim().replace(/^[-*•]\s+/, '')
    if (!item) continue
    const quantity = item.match(/^(\d+)\s*[x×*]\s*(.*)$/i)
    const name = (quantity ? quantity[2] : item).trim().replace(/\s+/g, ' ')
    const count = quantity ? Number(quantity[1]) : 1
    if (!name || !count || name.length > 120)
      throw new Error('Check each quantity and use names up to 120 characters.')
    total += count
    if (total > 32) throw new Error('Review up to 32 devices at a time.')
    if (p.devices.length + total > 256) throw new Error('This project can hold 256 devices.')
    const key = normalize(name)
    const existing = p.devices.find((d) => normalize(d.name) === key)
    const row = rows.get(key)
    if (row) row.count += count
    else
      rows.set(key, {
        name,
        count,
        existing,
        kind: existing?.kind ?? inferKind(name),
        measurements: ['', '', ''],
      })
  }
  return [...rows.values()]
}

export function prototypeFor(row: ModelRow) {
  if (!row.kind) return
  return row.existing?.kind === row.kind ? row.existing : stock(row.kind, 'preview')
}

export function validMeasurements(row: ModelRow) {
  return row.measurements.every((s) => !s || (Number(s) >= 0.01 && Number(s) <= 100000))
}

function place(p: Project, device: Device, all: Device[]): Vec {
  const { width, depth, thickness } = p.desk
  const [w, d] = footprint(device),
    h = device.size[1]
  const siblings = all.filter((v) => v.parent === device.parent)
  // Behind the desk and clear of its frame, at a usual socket height.
  if (device.kind === 'outlet')
    return [
      width / 4 - all.filter((v) => v.kind === 'outlet').length * (w + 40),
      300,
      -depth / 2 - 100 - d / 2,
    ]
  if (device.parent === 'floor') {
    // Start beside the desk and step past anything already standing there.
    let x = width / 2 + w / 2 + 80
    for (const s of [...siblings].sort((a, b) => a.at[0] - b.at[0])) {
      const [sw, sd] = footprint(s)
      if (Math.abs(s.at[2]) < (d + sd) / 2 && Math.abs(s.at[0] - x) < (w + sw) / 2 + 30)
        x = s.at[0] + (w + sw) / 2 + 30
    }
    return [x, 0, 0]
  }
  if (device.kind === 'tray') {
    const under: Vec = [0, -thickness - h - 20, -depth / 2 + d / 2 + 25]
    return freeSpace(p.desk, device, siblings, under, 16) ?? under
  }
  const far = Math.max(0, (depth - d) / 2)
  const keyboard = [...siblings].reverse().find((s) => s.kind === 'keyboard')
  const pointing = device.kind === 'mouse' && keyboard
  const x = pointing ? pointing.at[0] + (footprint(pointing)[0] + w) / 2 + 65 : 0
  const z = pointing
    ? pointing.at[2]
    : ['keyboard', 'mouse'].includes(device.kind)
      ? Math.max(0, far - 100)
      : device.kind === 'arm' || device.kind === 'monitor'
        ? -Math.min(far, Math.max(0, depth / 2 - 120))
        : -Math.max(0, far - 30)
  const near: Vec = [x, 0, z]
  return (
    freeSpace(p.desk, device, siblings, near, 16) ??
    freeSpace(p.desk, device, siblings, near) ?? [0, 0, z]
  )
}

const prefixes: Record<Kind, string> = {
  arm: 'A',
  monitor: 'M',
  tower: 'P',
  mouse: 'M',
  keyboard: 'K',
  dock: 'D',
  hub: 'H',
  speaker: 'S',
  laptop: 'L',
  strip: 'B',
  tray: 'T',
  outlet: 'W',
  box: 'X',
}
export function copyEquipment(p: Project, devices: Device[]) {
  if (devices.length + p.devices.length > 256) throw new Error('This project can hold 256 devices.')
  return makeDevices(
    p,
    devices.map((d) => ({
      name: d.name,
      kind: d.kind,
      existing: d,
      count: 1,
      measurements: ['', '', ''],
    })),
  )
}

export function makeDevices(p: Project, rows: ModelRow[]) {
  const batch: Device[] = []
  for (const row of rows) {
    const template = prototypeFor(row)
    if (!template || !validMeasurements(row)) throw new Error('Check the equipment type and dimensions.')
    for (let i = 0; i < row.count; i++) {
      const all = [...p.devices, ...batch]
      const device = structuredClone(template)
      device.id = nextId([...all, ...p.cables], prefixes[device.kind])
      device.name = row.name
      delete device.angle
      device.parent = onFloor(device.kind) ? 'floor' : 'desk'
      if (row.source) device.sources = [row.source]
      if (row.source || row.measurements.some(Boolean) || template !== row.existing)
        device.profile =
          row.name + ' · v1 · ' + (row.measurements.every(Boolean) ? 'manual size' : 'approximate size')
      row.measurements.forEach((s, axis) => {
        if (!s) return
        const factor = Number(s) / device.size[axis]
        device.size[axis] = Number(s)
        for (const port of device.ports) port.at[axis] *= factor
      })
      device.at = place(p, device, all)
      batch.push(device)
    }
  }
  // Pair only newly added displays with unoccupied arms, regardless of list order.
  const mounted = { ...p, devices: [...p.devices, ...batch] }
  const free = mounted.devices.filter(
    (d) =>
      d.kind === 'arm' &&
      !mounted.devices.some((other) => other.kind === 'monitor' && other.parent === d.id),
  )
  for (const device of batch) {
    if (device.kind !== 'monitor') continue
    const arm = free.find((a) => canMount(mounted, a, device))
    if (!arm) {
      Object.assign(device, onStand(mounted, device, device.at))
      continue
    }
    device.parent = arm.id
    device.at = attachment(mounted, device, device.parent)
  }
  // When the first display group is added, centre its bases by display
  // width. Never shift equipment that was in the setup before this import.
  const attached = batch.filter(
    (d) => d.kind === 'monitor' && batch.some((a) => a.kind === 'arm' && a.id === d.parent),
  )
  if (attached.length && !p.devices.some((d) => d.kind === 'arm' || d.kind === 'monitor')) {
    const gap = 22
    const span = attached.reduce((total, d) => total + d.size[0] + gap, -gap)
    let edge = -span / 2
    for (const display of attached) {
      const arm = batch.find((a) => a.id === display.parent)!
      const centre = edge + display.size[0] / 2
      const margin = Math.max(0, p.desk.width / 2 - arm.size[0])
      arm.at = [Math.min(margin, Math.max(-margin, centre)), 0, -Math.max(0, p.desk.depth / 2 - 100)]
      edge += display.size[0] + gap
    }
  }
  // Footprints ignore what hangs above the desktop, such as a mounted screen
  // and its arm. Check the actual parts and use a clear spot when there is one.
  for (const [i, device] of batch.entries()) {
    if (device.parent !== 'desk' || device.kind === 'tray') continue
    const setup = { ...p, devices: [...p.devices, ...batch] }
    if (!conflicts(setup, solids(setup)).some((c) => c.a === device.id || c.b === device.id)) continue
    const clear = separate(setup, device.id)?.devices.find((d) => d.id === device.id)
    if (clear) batch[i] = clear
  }
  return batch
}

// Offer a size only when the extract gives both axis labels and metric units.
// The operator chooses whether the variant and measurements match their item.
export function suggestedSize(text: string): Vec | undefined {
  if (/\b(packag\w*|shipping|carton|stand|minimum|maximum|adjustable)\b/i.test(text)) return
  const size: Vec = [0, 0, 0]
  const fields = [...text.matchAll(/\b(width|height|depth)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm)\b/gi)]
  if (fields.length === 3) {
    for (const [, axis, n, unit] of fields) {
      size[['width', 'height', 'depth'].indexOf(axis.toLowerCase())] =
        Number(n) * (unit.toLowerCase() === 'cm' ? 10 : 1)
    }
  } else {
    const ordered = text
      .toLowerCase()
      .match(
        /\b([whd])\s*[x×]\s*([whd])\s*[x×]\s*([whd])\b[)\] :–-]*(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(mm|cm)\b/,
      )
    if (!ordered) return
    for (let i = 1; i <= 3; i++)
      size['whd'.indexOf(ordered[i])] = Number(ordered[i + 3]) * (ordered[7] === 'cm' ? 10 : 1)
  }
  if (size.every((n) => n >= 1 && n <= 10000)) return size.map((n) => Math.round(n * 100) / 100) as Vec
}
