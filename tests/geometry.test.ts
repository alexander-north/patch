import test from 'node:test'
import assert from 'node:assert/strict'
import { cableLine, measure, route, world } from '../src/geometry'
import type { Project, Device, Vec } from '../src/model'

function box(id: string, parent: string, at: Vec): Device {
  return {
    id,
    kind: 'tower',
    name: id,
    parent,
    at,
    size: [10, 10, 10],
    ports: [{ id: 'p', name: 'Port', connector: 'USB-C', role: 'both', at: [0, 0, 0] }],
  }
}

// A two-metre horizontal section and a drop of 0.2 to 0.7 m.
function example(): Project {
  return {
    version: 1,
    name: 'Example',
    diagram: {},
    desk: { width: 2000, depth: 800, thickness: 35, min: 700, max: 1200, height: 700, angle: 0 },
    devices: [box('A', 'desk', [-1000, 0, 0]), box('B', 'floor', [1000, 500, 0])],
    cables: [
      {
        id: 'C07',
        bend: 'straight',
        name: 'Example lead',
        length: 2500,
        slack: 150,
        from: { device: 'A', port: 'p' },
        to: { device: 'B', port: 'p' },
        anchors: [{ id: 'clip', name: 'Clip', parent: 'desk', at: [1000, 0, 0] }],
      },
    ],
  }
}

test('spec example separates physical shortfall from missing slack', () => {
  const p = example()
  const c = p.cables[0]
  const m = measure(p, c)
  assert.deepEqual(m, {
    current: 2200,
    currentStatus: 'fits',
    currentMargin: 150,
    worst: 2700,
    height: 1200,
    angle: 0,
    margin: -350,
    status: 'short',
  })
  assert.equal(m.worst - c.length!, 200)
  assert.equal(measure(p, { ...c, length: 3000 }).margin, 150)
  assert.equal(measure(p, { ...c, length: 3000 }).status, 'fits')
  assert.equal(measure(p, { ...c, length: 2850 }).status, 'fits')
  assert.equal(measure(p, { ...c, length: 2700 }).status, 'tight')
  assert.equal(measure(p, { ...c, length: 2699.99 }).status, 'short')
  assert.equal(measure(p, { ...c, length: null }).status, 'unknown')
  assert.equal(measure(p, { ...c, length: null }).margin, null)
  p.desk.height = 920
  assert.equal(measure(p, c).currentStatus, 'tight')
  p.desk.height = 1200
  assert.equal(measure(p, c).currentStatus, 'short')
})

test('lowest height can be longest with a high fixed point', () => {
  const p = example()
  p.devices[1].at[1] = 1400
  const m = measure(p, p.cables[0])
  assert.equal(m.worst, 2700)
  assert.equal(m.height, 700)
})

test('movement propagates through arms to ports and clips, diagram edits are inert', () => {
  const p = example()
  const c = p.cables[0]
  p.devices.push({ ...box('arm', 'desk', [50, 0, -100]), kind: 'arm' })
  p.devices[0].parent = 'arm'
  p.devices[0].at = [0, 100, 200]
  p.devices[0].ports[0].at = [0, 50, 10]
  c.anchors.unshift({ id: 'ring', name: 'Ring', parent: 'arm', at: [0, 100, 100] })
  assert.deepEqual(route(p, c), [
    [50, 850, 110],
    [50, 800, 0],
    [1000, 700, 0],
    [1000, 500, 0],
  ])
  const before = measure(p, c)
  p.diagram.A = [520, -100]
  assert.deepEqual(measure(p, c), before)
  p.desk.angle = 60
  p.desk.height = 1200
  const [port, ring, clip, pc] = route(p, c)
  assert.ok(Math.abs(port[0] - (50 + 105 * Math.sqrt(3))) < 1e-8)
  assert.ok(Math.abs(port[2] - 5) < 1e-8)
  assert.equal(ring[1], 1300)
  assert.equal(port[1], 1350)
  assert.deepEqual(clip, [1000, 1200, 0])
  assert.deepEqual(pc, [1000, 500, 0])
  assert.deepEqual(world(p, 'arm', [0, 0, 0]), [50, 1200, -100])
})

test('same support cancels desk travel and rigid rotation', () => {
  const p = example()
  const c = p.cables[0]
  p.devices.push({ ...box('arm', 'desk', [10, 0, -100]), kind: 'arm' })
  p.devices.forEach((d) => {
    if (d.kind !== 'arm') d.parent = 'arm'
  })
  c.anchors[0].parent = 'arm'
  const before = measure(p, c)
  p.desk.angle = -18.6
  p.desk.height = 1170
  const after = measure(p, c)
  assert.ok(Math.abs(before.current - after.current) < 1e-8)
  assert.ok(Math.abs(before.worst - after.worst) < 1e-8)
  assert.equal(after.status, 'tight')
})

test('intermediate arm pose can be longer than both angular limits', () => {
  const p = example()
  const c = p.cables[0]
  c.anchors = []
  p.devices.push({ ...box('arm', 'desk', [0, 0, 0]), kind: 'arm' })
  p.devices[0].parent = 'arm'
  p.devices[1].at[1] = 700
  p.desk.angle = -60
  const m = measure(p, c)
  assert.ok(m.worst > m.current)
  assert.equal(m.angle, 0)
  assert.equal(m.height, 1200)
  assert.equal(m.worst, Math.hypot(2000, 500))
})

test('broken paths never silently skip a point or classify as fitting', () => {
  const p = example()
  const c = p.cables[0]
  c.to.port = 'missing'
  assert.deepEqual(route(p, c), [])
  assert.deepEqual(cableLine(p, c), [])
  assert.equal(measure(p, c).status, 'unknown')
  c.to.port = 'p'
  p.devices[0].parent = 'A'
  assert.deepEqual(route(p, c), [])
  assert.equal(measure(p, c).margin, null)
})
