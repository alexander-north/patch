import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, traceHost, affectedByDisconnect } from '../src/analysis'
import type { Cable, Device, Kind, Project } from '../src/model'

function device(id: string, kind: Kind, ports: string[]): Device {
  return {
    id,
    kind,
    name: id,
    size: [10, 10, 10],
    parent: 'desk',
    at: [0, 0, 0],
    ports: ports.map((id) => ({ id, name: id, at: [0, 0, 0], role: 'both', connector: 'USB-C' })),
  }
}

function lead(id: string, from: string, to: string): Cable {
  return {
    id,
    name: id,
    anchors: [],
    length: null,
    slack: 50,
    from: { device: from, port: 'up' },
    to: { device: to, port: 'down' },
  }
}

function setup(): Project {
  return {
    version: 1,
    name: 'Example',
    diagram: {},
    desk: { width: 2000, depth: 800, thickness: 35, min: 700, max: 1200, height: 700, angle: 0 },
    devices: [
      device('K', 'keyboard', ['up']),
      device('H', 'hub', ['down', 'up']),
      device('D', 'dock', ['down', 'up']),
      device('P', 'tower', ['down']),
    ],
    cables: [lead('C1', 'K', 'H'), lead('C2', 'H', 'D'), lead('C3', 'D', 'P')],
  }
}
const start = { device: 'K', port: 'up' }
const links = ['H', 'D'].map((device) => ({ device, downstream: 'down', upstream: 'up' }))

test('connector shape alone does not establish signal support', () => {
  const p = setup(),
    c = p.cables[0]
  assert.deepEqual(analyze(p, c), { status: 'unknown', issues: [] })
  p.devices[1].ports[0].connector = 'USB Type-C'
  assert.deepEqual(analyze(p, c).issues, [])
  p.devices[1].ports[0].connector = 'USB-A'
  assert.equal(analyze(p, c).status, 'check')
  p.devices[1].ports[0].role = 'in'
  p.devices[0].ports[0].role = 'in'
  assert.equal(analyze(p, c).status, 'conflict')
  p.devices[0].ports[0].role = 'out'
  assert.equal(analyze(p, c).status, 'check')
})

test('a socket can only be occupied once; IDs are device scoped', () => {
  const p = setup()
  assert.ok(p.cables.every((c) => analyze(p, c).status !== 'conflict'))
  p.cables.push(lead('C4', 'K', 'D'))
  assert.equal(analyze(p, p.cables[0]).status, 'conflict')
  assert.equal(analyze(p, p.cables[2]).status, 'unknown')
  assert.equal(analyze(p, p.cables[3]).issues.length, 2)
  assert.deepEqual(traceHost(p, start, links), { hosts: [], incomplete: true })
})

test('trace only crosses explicit internal links and counts known USB stages', () => {
  const p = setup()
  assert.deepEqual(traceHost(p, start), { hosts: [], incomplete: true })
  assert.deepEqual(traceHost(p, start, links), {
    hosts: [
      {
        device: 'P',
        devices: ['K', 'H', 'D', 'P'],
        cables: ['C1', 'C2', 'C3'],
        exact: false,
        minHubs: 1,
      },
    ],
    incomplete: false,
  })
  const verified = links.map((link) => ({ ...link, hubStages: 2 }))
  assert.equal(traceHost(p, start, verified).hosts[0].minHubs, 4)
  assert.equal(traceHost(p, start, verified).hosts[0].exact, true)
  assert.deepEqual(affectedByDisconnect(p, 'D', links), {
    devices: ['K', 'H'],
    cables: ['C1', 'C2', 'C3'],
  })
})

test('reversed cable direction is immaterial, disconnected ends are unknown', () => {
  const p = setup(),
    c = p.cables[0]
  const from = c.from
  c.from = c.to
  c.to = from
  assert.equal(traceHost(p, start, links).hosts[0].device, 'P')
  c.from.port = 'missing'
  assert.equal(traceHost(p, start, links).incomplete, true)
  assert.equal(analyze(p, c).issues[0].level, 'unknown')
})

test('stock p2/p3 reach p1 only on an unchanged generic USB path', () => {
  const p = setup()
  const dock = device('D', 'dock', ['p1', 'p2', 'p3', 'p4'])
  dock.profile = 'Generic Dock v1'
  dock.ports[0].role = 'in'
  dock.ports[1].connector = 'USB-A'
  dock.ports[1].role = 'out'
  p.devices[2] = dock
  p.cables = [
    { ...lead('C1', 'D', 'K'), from: { device: 'D', port: 'p2' }, to: start },
    { ...lead('C2', 'D', 'P'), from: { device: 'D', port: 'p1' } },
  ]
  assert.deepEqual(traceHost(p, start).hosts, [
    { device: 'P', devices: ['K', 'D', 'P'], cables: ['C1', 'C2'], minHubs: 0, exact: false },
  ])
  assert.deepEqual(affectedByDisconnect(p, 'D'), { devices: ['K'], cables: ['C1', 'C2'] })
  dock.ports[1].role = 'both'
  assert.deepEqual(traceHost(p, start).hosts, [])
  dock.ports[1].role = 'out'
  dock.profile = undefined
  assert.deepEqual(traceHost(p, start).hosts, [])
})
