import { rateExample, stockPorts } from './sampleRatings'
import type { Project, Device, Kind, Port, Vec, Cable, End } from './model'
export const kinds: Record<Kind, string> = {
  monitor: 'Monitor',
  arm: 'Monitor arm',
  tower: 'PC tower',
  keyboard: 'Keyboard',
  mouse: 'Mouse',
  dock: 'Dock',
  hub: 'USB hub',
  tray: 'Cable tray',
  speaker: 'Speaker',
  laptop: 'Laptop',
  strip: 'Power strip',
  outlet: 'Wall outlet',
  box: 'Custom device',
}
const sizes: Record<Kind, Vec> = {
  monitor: [620, 360, 50],
  arm: [60, 420, 230],
  tower: [230, 480, 450],
  keyboard: [420, 25, 146],
  mouse: [65, 38, 112],
  dock: [205, 36, 90],
  hub: [120, 24, 48],
  tray: [1220, 70, 140],
  speaker: [132, 220, 150],
  laptop: [325, 22, 225],
  strip: [300, 45, 60],
  outlet: [120, 80, 20],
  box: [180, 70, 130],
}
/** Equipment that stays put while the desk travels. */
export const onFloor = (kind: Kind) => kind === 'tower' || kind === 'outlet'
export function nextId(items: { id: string }[], prefix: string) {
  let i = 1
  while (items.some((d) => d.id === prefix + String(i).padStart(2, '0'))) i++
  return prefix + String(i).padStart(2, '0')
}
export function stock(
  kind: Kind,
  id: string,
  at: Vec = [0, 0, 0],
  name = kinds[kind],
  parent = onFloor(kind) ? 'floor' : 'desk',
): Device {
  const size = sizes[kind],
    [w, h, d] = size
  const ports: Port[] = []
  const add = (connector: string, role: Port['role'], x = 0, y = h / 2, label = connector) =>
    ports.push({ id: 'p' + (ports.length + 1), name: label, connector, role, at: [x, y, -d / 2] })
  if (kind === 'tower' || kind === 'monitor') {
    const role = kind === 'tower' ? 'out' : 'in'
    add('DisplayPort', role, -70, h * 0.4)
    add('HDMI', role, -30, h * 0.4)
    add('USB-C', role, 24, h * 0.4)
    if (kind === 'tower') add('USB-A', 'out', 60, h * 0.4)
  } else if (kind === 'dock' || kind === 'hub') {
    add('USB-C', 'in', -w * 0.36, h / 2, 'Host USB-C')
    add('USB-A', 'out', -w * 0.12)
    add('USB-A', 'out', w * 0.12, h / 2, 'USB-A 2')
    if (kind === 'dock') add('HDMI', 'out', w * 0.36)
  } else if (kind === 'keyboard' || kind === 'mouse') add('USB-C', 'in')
  else if (kind === 'laptop') {
    add('USB-C', 'both', -65)
    add('HDMI', 'out', 65)
  } else if (kind === 'speaker') {
    add('3.5 mm', 'in')
    add('3.5 mm', 'out', w * 0.25, h / 2, 'Speaker link out')
  } else if (kind === 'strip')
    for (let i = 0; i < 5; i++) add('AC', 'out', (i - 2) * 55, h / 2, 'Outlet ' + (i + 1))
  else if (kind === 'outlet')
    for (const x of [-30, 30])
      ports.push({
        id: 'p' + (ports.length + 1),
        name: 'Outlet ' + (ports.length + 1),
        connector: 'AC',
        role: 'out',
        at: [x, h / 2, d / 2],
      })
  return {
    kind,
    id,
    name,
    at,
    parent,
    size,
    ports: stockPorts(kind, size, ports),
    profile: 'Generic ' + kinds[kind] + ' v1',
  }
}
export const end = (device: string, port = 'p1'): End => ({ device, port })
export function cable(
  id: string,
  name: string,
  from: End,
  to: End,
  length: number | null = null,
): Cable {
  return { id, name, from, to, anchors: [], length, slack: 150 }
}
export function empty(): Project {
  return {
    version: 1,
    name: 'Untitled desk',
    desk: { width: 1600, depth: 800, thickness: 35, min: 720, max: 1220, height: 720, angle: 0 },
    devices: [],
    cables: [],
    diagram: {},
  }
}
export function example(): Project {
  const p = empty()
  p.name = 'Studio desk'
  p.devices = [
    stock('arm', 'A01', [0, 0, -300]),
    stock('monitor', 'M01', [0, 160, 230], '27″ display', 'A01'),
    stock('tower', 'P01', [1030, 0, -100], 'Workstation'),
    stock('keyboard', 'K01', [0, 0, 195]),
    stock('mouse', 'M02', [335, 0, 193]),
    stock('speaker', 'S01', [-540, 0, -185], 'Left speaker'),
    stock('speaker', 'S02', [540, 0, -185], 'Right speaker'),
    stock('dock', 'D01', [-379, 0, 30], 'USB-C dock'),
    stock('tray', 'T01', [0, -130, -300]),
  ]
  p.cables = [
    {
      ...cable('C01', 'DisplayPort', end('P01'), end('M01'), 2500),
      anchors: [
        { id: 'a1', name: 'Tray exit', parent: 'T01', at: [590, 32, 0] },
        { id: 'a2', name: 'Tray clip', parent: 'T01', at: [-180, 32, 0] },
        { id: 'a3', name: 'Rear edge', parent: 'desk', at: [0, 0, -415] },
        { id: 'a4', name: 'Arm base', parent: 'A01', at: [0, 40, -30] },
        { id: 'a5', name: 'Arm clip', parent: 'A01', at: [0, 355, 55] },
      ],
    },
    {
      ...cable('C02', 'USB-C', end('P01', 'p3'), end('D01'), 3000),
      anchors: [
        { id: 'b1', name: 'Tray exit', parent: 'T01', at: [590, 30, -20] },
        { id: 'b2', name: 'Tray left', parent: 'T01', at: [-450, 30, -20] },
        { id: 'b3', name: 'Rear edge', parent: 'desk', at: [-450, 0, -415] },
      ],
    },
    cable('C03', 'Keyboard link', end('D01', 'p2'), end('K01'), 1000),
  ]
  p.diagram = {
    P01: [0, 80],
    M01: [680, 0],
    D01: [340, 230],
    K01: [680, 320],
    S01: [0, 530],
    S02: [340, 530],
    M02: [680, 530],
  }
  return rateExample(p)
}
