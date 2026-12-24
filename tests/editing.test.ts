import test from 'node:test'
import assert from 'node:assert/strict'
import { oversize, removeItem, resizeDesk } from '../src/editing'
import { cable, empty, end, example, kinds, stock } from '../src/example'
import { measure, world } from '../src/geometry'
import { makeDevices } from '../src/modelList'
import { nudge } from '../src/placement'
import type { Kind } from '../src/model'
import { sampleCable } from '../src/sampleRatings'
import { analyze } from '../src/analysis'
import { projectSchema } from '../worker/project'

test('a smaller desktop keeps its equipment inside and names what cannot fit', () => {
  const p = example()
  const q = resizeDesk(p, { ...p.desk, width: 1000, depth: 600 })
  for (const d of q.devices.filter((d) => d.parent === 'desk' && d.kind !== 'tray')) {
    assert.ok(Math.abs(d.at[0]) + d.size[0] / 2 <= 500, d.id)
    assert.ok(Math.abs(d.at[2]) + d.size[2] / 2 <= 300 || d.kind === 'arm', d.id)
  }
  assert.deepEqual(
    oversize(q).map((d) => d.id),
    ['T01'],
  )
  assert.deepEqual(oversize(p), [])
  projectSchema.parse(q)
  // Height changes alone leave every placement as it was.
  const taller = resizeDesk(p, { ...p.desk, max: 1300 })
  assert.deepEqual(
    taller.devices.map((d) => d.at),
    p.devices.map((d) => d.at),
  )
})

test('removing a floor support leaves its equipment and clips on the floor', () => {
  const p = empty()
  p.devices = [
    stock('tower', 'P01', [1030, 0, -100]),
    stock('hub', 'H01', [0, 480, 0], 'Hub', 'P01'),
    stock('laptop', 'L01'),
  ]
  p.cables = [cable('C01', 'USB', end('L01'), end('H01'), 2000)]
  p.cables[0].anchors = [{ id: 'a', name: 'Clip', parent: 'P01', at: [0, 480, 50] }]
  const q = removeItem(p, 'P01')
  assert.equal(q.devices[0].parent, 'floor')
  assert.equal(q.cables[0].anchors[0].parent, 'floor')
  assert.deepEqual(world(q, 'H01', [0, 0, 0]), world(p, 'H01', [0, 0, 0]))
  assert.equal(measure(q, q.cables[0]).worst, measure(p, p.cables[0]).worst)
  const onDesk = removeItem(example(), 'T01')
  assert.ok(onDesk.cables[0].anchors.slice(0, 2).every((a) => a.parent === 'desk'))
})

test('a keyboard step moves along world axes, stops at the edge and never sticks to a snap', () => {
  const p = example()
  const x = (q: typeof p, id: string) => q.devices.find((d) => d.id === id)!.at[0]
  assert.equal(x(nudge(p, 'K01', 10, 0), 'K01'), 10)
  // The display moves its arm.
  assert.equal(x(nudge(p, 'M01', -10, 0), 'A01'), -10)
  let q = p
  for (let i = 0; i < 200; i++) q = nudge(q, 'K01', 10, 0)
  assert.equal(x(q, 'K01'), 590)
  assert.equal(nudge(q, 'K01', 10, 0), q)
  // Walk the tower into the frame, then straight back out again.
  for (let i = 0; i < 40; i++) q = nudge(q, 'P01', -10, 0)
  const stopped = x(q, 'P01')
  assert.ok(stopped > 600)
  assert.equal(x(nudge(q, 'P01', 10, 0), 'P01'), stopped + 10)
})

test('a wall outlet stays on the floor and supplies a strip, its loads and adapters', () => {
  const p = empty()
  const add = (kind: Kind) => {
    const [d] = makeDevices(p, [{ name: kinds[kind], kind, count: 1, measurements: ['', '', ''] }])
    p.devices.push(d)
    return d
  }
  const [wall, strip, speaker, tower] = (['outlet', 'strip', 'speaker', 'tower'] as const).map(add)
  assert.equal(wall.parent, 'floor')
  assert.equal(strip.parent, 'desk')
  p.cables = [
    cable('C01', 'Mains', end(wall.id), end(strip.id, 'mains')),
    cable('C02', 'Adapter', end(strip.id), end(speaker.id, 'power')),
    cable('C03', 'Audio', end(tower.id, 'audio'), end(speaker.id)),
  ]
  for (const c of p.cables) assert.notEqual(analyze(p, c).status, 'conflict')
  assert.ok(p.cables.slice(0, 2).every((c) => sampleCable(p, c).needs?.sample))
  const m = measure(p, p.cables[0])
  assert.equal(m.height, p.desk.max)
  assert.equal(m.status, 'unknown')
  projectSchema.parse(p)
})

test('documents saved before new parts and ports validate and stay as they were', () => {
  const old = example()
  for (const d of old.devices) d.ports = d.ports.filter((port) => !['audio', 'mains'].includes(port.id))
  old.devices.push({
    ...stock('strip', 'B01'),
    ports: stock('strip', 'B01').ports.filter((port) => port.id !== 'mains'),
  })
  const saved = JSON.parse(JSON.stringify(old))
  assert.deepEqual(projectSchema.parse(saved), saved)
  assert.deepEqual(removeItem(old, 'nothing'), old)
  assert.equal(Math.round(measure(old, old.cables[0]).worst), 2688)
})
