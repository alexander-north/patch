import { rateExample } from './sampleRatings'
import { cable, empty, end, example, stock } from './example'
import type { Cable, Project } from './model'

function desk(name: string, width: number, depth: number, height: number) {
  const p = empty()
  p.name = name
  Object.assign(p.desk, { width, depth, height })
  p.workspace = {
    layout: 'columns',
    focus: 0,
    views: ['Perspective', 'Front', 'Side', 'Top'],
    xray: false,
    selected: 'C01',
  }
  return p
}

function screen(p: Project, n: number, name: string, x: number, angle = 0, portrait = false) {
  const arm = stock('arm', 'A0' + n, [x, 0, 100 - p.desk.depth / 2], 'Arm ' + n)
  if (n === 1) p.desk.angle = angle
  else arm.angle = angle
  const display = stock('monitor', 'M0' + n, [0, portrait ? 30 : 160, 230], name, arm.id)
  if (portrait) {
    display.size = [360, 620, 50]
    for (const port of display.ports) port.at[1] = 248
  }
  p.devices.push(arm, display)
}

function inputs(p: Project, n: number, x: number, keyboard: Cable, mouse: Cable) {
  p.devices.push(
    stock('keyboard', keyboard.to.device, [x, 0, 185], 'Keyboard ' + n),
    stock('mouse', mouse.to.device, [x + 310, 0, 185], 'Mouse ' + n),
  )
  p.cables.push({ ...keyboard, bend: 'ellipse' }, { ...mouse, bend: 'ellipse' })
}

function laptop() {
  const p = desk('Laptop dock', 1600, 800, 1060)
  screen(p, 1, 'Main display', -100)
  screen(p, 2, 'Portrait display', 480, -14, true)
  const dock = stock('dock', 'D01', [-270, 0, -40], 'USB-C dock')
  dock.ports.push({
    id: 'p5',
    name: 'DisplayPort',
    connector: 'DisplayPort',
    role: 'out',
    at: [48, 18, -45],
  })
  p.devices.push(stock('laptop', 'L01', [-585, 0, 35]), dock)
  p.cables.push(
    {
      ...cable('C01', 'USB-C uplink', end('L01'), end('D01'), 600),
      bend: 'ellipse',
      anchors: [{ id: 'a1', name: 'Cable guide', parent: 'desk', at: [-515, 10, -145] }],
    },
    cable('C02', 'Main · DisplayPort', end('D01', 'p5'), end('M01'), 1000),
    cable('C03', 'Portrait · HDMI', end('D01', 'p4'), end('M02', 'p2'), 1500),
  )
  inputs(
    p,
    1,
    -60,
    {
      ...cable('C04', 'Keyboard', end('D01', 'p2'), end('K01'), 1000),
      anchors: [{ id: 'a1', name: 'Dock guide', parent: 'desk', at: [-135, 12, -100] }],
    },
    {
      ...cable('C05', 'Mouse', end('D01', 'p3'), end('U01'), 1000),
      anchors: [{ id: 'a1', name: 'Mouse guide', parent: 'desk', at: [245, 10, -100] }],
    },
  )
  p.diagram = {
    L01: [0, 260],
    D01: [330, 235],
    M01: [660, 0],
    M02: [660, 200],
    K01: [660, 400],
    U01: [660, 550],
  }
  return p
}

// Follow the tray underneath the desktop, then turn up around the back edge.
function viaTray(p: Project, wire: Cable, side: number, x: number, lane = 0) {
  const rear = -p.desk.depth / 2 - 15
  const exit = side * (p.desk.width / 2 - 120)
  wire.anchors = [
    { id: 'a1', name: 'Tray entry', parent: 'T01', at: [exit, 32, lane] },
    { id: 'a2', name: 'Tray clip', parent: 'T01', at: [x, 32, lane] },
    { id: 'a3', name: 'Under edge', parent: 'desk', at: [x, -98, rear] },
    { id: 'a4', name: 'Rear edge', parent: 'desk', at: [x, 15, rear] },
  ]
  const monitor = p.devices.find((d) => d.id === wire.to.device)
  if (monitor?.kind === 'monitor') {
    wire.anchors.push(
      { id: 'a5', name: 'Arm base', parent: monitor.parent, at: [0, 40, -30] },
      { id: 'a6', name: 'Arm clip', parent: monitor.parent, at: [0, 355, 55] },
    )
  }
  return wire
}

function workstation(shared: boolean) {
  const p = desk(shared ? 'Shared desk' : 'Panoramic desk', shared ? 2400 : 2160, 880, 760)
  const tray = stock('tray', 'T01', [0, -130, -340])
  tray.size = [p.desk.width - 180, 70, 140]
  p.devices.push(tray)
  const positions = shared ? [-560, 560] : [-740, 0, 740]
  positions.forEach((x, i) => {
    const name = x < 0 ? 'Left' : x > 0 ? 'Right' : 'Centre'
    screen(p, i + 1, name + ' display', x, shared ? 0 : (1 - i) * 18)
    const source = shared ? end('P0' + (i + 1)) : end('P01', 'p' + (i + 1))
    const connector = shared ? 'DisplayPort' : ['DisplayPort', 'HDMI', 'USB-C'][i]
    const wire = cable(
      'C0' + (i + 1),
      name + ' · ' + connector,
      source,
      end('M0' + (i + 1), source.port),
      shared ? 3000 : [4000, 3500, 2500][i],
    )
    p.cables.push(viaTray(p, wire, shared && i === 0 ? -1 : 1, x, (i - 1) * 16))
  })
  for (const n of shared ? [1, 2] : [1]) {
    const side = shared && n === 1 ? -1 : 1
    const x = shared ? side * 560 : 0
    const pc = stock(
      'tower',
      'P0' + n,
      [side * (p.desk.width / 2 + 180), 0, -110],
      shared ? (n === 1 ? 'Left PC' : 'Right PC') : 'Workstation',
    )
    pc.ports.push({ ...structuredClone(pc.ports[3]), id: 'p5', name: 'USB-A 2', at: [92, 192, -225] })
    p.devices.push(pc)
    const first = p.cables.length + 1
    const key = cable('C0' + first, 'Keyboard ' + n, end(pc.id, 'p4'), end('K0' + n), 3500)
    const mouse = cable('C0' + (first + 1), 'Mouse ' + n, end(pc.id, 'p5'), end('U0' + n), 3500)
    inputs(p, n, x, viaTray(p, key, side, x - 125, 32), viaTray(p, mouse, side, x + 310, 48))
  }
  p.diagram = shared
    ? {
        P01: [0, 100],
        M01: [320, 0],
        K01: [320, 200],
        U01: [320, 350],
        P02: [660, 100],
        M02: [980, 0],
        K02: [980, 200],
        U02: [980, 350],
      }
    : {
        P01: [0, 250],
        M01: [360, 0],
        M02: [360, 200],
        M03: [360, 400],
        K01: [360, 600],
        U01: [360, 750],
      }
  return p
}

export const publicDesks = [
  { slug: 'studio', detail: '1 monitor · Stereo speakers', project: example() },
  { slug: 'dual', detail: '2 monitors · One portrait', project: rateExample(laptop()) },
  { slug: 'triple', detail: '3 monitors · Angled arms', project: rateExample(workstation(false)) },
  { slug: 'shared', detail: '2 PCs · 2 keyboards', project: rateExample(workstation(true)) },
]
export type DeskExample = (typeof publicDesks)[number]
export function findDesk(hash: string) {
  return publicDesks.find((d) => '#' + d.slug === hash)
}
export function copyDesk(desk: DeskExample) {
  return structuredClone(desk.project)
}
