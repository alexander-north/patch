import test from 'node:test'
import assert from 'node:assert/strict'
import { example, empty, stock, cable, end } from '../src/example'
import { setAngle, angleFor, atWorst } from '../src/arms'
import { copyTree, pasteDevice, removeItem } from '../src/editing'
import { makeDevices, parseModels } from '../src/modelList'
import { measure, world } from '../src/geometry'
import { mounted, pivot, orient, slide, standLift, support, canMount } from '../src/mounts'
import { moved, placeDevice } from '../src/placement'
import { stock as shapes } from '../src/stock'
import { projectSchema } from '../worker/project'

test('clipboard remaps a whole tree, preserves pose and ports and leaves cables behind', () => {
  const p = setAngle(example(), 'A01', 37)
  p.devices.push(stock('hub', 'H01', [10, 12, 22], 'Hub', 'M01'))
  const tree = copyTree(p, p.devices[0])
  assert.equal(tree.length, 3)
  const pasted = pasteDevice(p, tree)
  const [arm, display, hub] = pasted.project.devices.slice(-3)
  assert.equal(arm.id, pasted.id)
  assert.equal(display.parent, arm.id)
  assert.equal(hub.parent, display.id)
  assert.deepEqual(display.at, p.devices[1].at)
  assert.notDeepEqual(arm.at, p.devices[0].at)
  assert.equal(angleFor(pasted.project, arm.id), 37)
  assert.equal(pasted.project.cables.length, p.cables.length)
  display.ports[0].at[0] = 700
  assert.equal(p.devices[1].ports[0].at[0], -70)
  assert.equal(tree[1].ports[0].at[0], -70)
  projectSchema.parse(pasted.project)
  assert.equal(angleFor(pasteDevice(empty(), tree).project, 'A01'), 37)
})

test('shaft motion keeps base and lower clip fixed, lifts display, ports and linkage clip, survives save', () => {
  const p = example(),
    arm = p.devices[0]
  assert.equal(pivot(p, arm), 340)
  const high = slide(p, arm, 2000)
  const low = slide(p, arm, -100)
  assert.ok(pivot(high, high.devices[0]) <= arm.size[1])
  assert.equal(low.devices[1].at[1], 6)
  assert.deepEqual(low.devices[0].at, arm.at)
  assert.equal(low.cables[0].anchors[3].at[1], 40)
  assert.equal(low.cables[0].anchors[4].at[1], 201)
  assert.equal(world(low, 'M01', low.devices[1].ports[0].at)[1], 720 + 6 + 144)
  assert.deepEqual(projectSchema.parse(JSON.parse(JSON.stringify(low))), low)
  assert.equal(Math.round(measure(p, p.cables[0]).current), 2238)
  assert.equal(Math.round(measure(p, p.cables[0]).worst), 2688)
})

test('portrait rotates sockets and display anchors, clears desk and round trips', () => {
  const base = example(),
    p = slide(base, base.devices[0], 190)
  p.cables[0].anchors.push({ id: 'attached', name: 'Attached', parent: 'M01', at: [40, 120, 15] })
  const q = orient(p, p.devices[1])
  assert.deepEqual(q.devices[1].size, [360, 620, 50])
  assert.deepEqual(q.devices[1].ports[0].at, [-36, 380, -25])
  assert.equal(q.devices[1].at[1], 6)
  assert.equal(pivot(q, q.devices[0]), 316)
  assert.deepEqual(q.cables[0].anchors.at(-1)!.at, [-60, 270, 15])
  const r = orient(q, q.devices[1])
  assert.deepEqual(r.devices[1].ports, p.devices[1].ports)
  assert.deepEqual(r.cables[0].anchors.at(-1), p.cables[0].anchors.at(-1))
})

test('stand swivels with ports, cannot float, snaps to an open arm and returns on removal', () => {
  const p = empty()
  p.devices = makeDevices(p, parseModels('Dell S2721QS', p))
  const [screen] = p.devices
  assert.equal(screen.at[1], standLift)
  assert.ok(shapes(p).filter((s) => s.id === screen.id).length >= 4)
  assert.equal(placeDevice(p, screen.id, [0, 950, 0]).devices[0].at[1], standLift)
  p.devices.push(stock('tower', 'P01', [1000, 0, 0]))
  const wire = cable('C01', 'Video', end('P01'), end(screen.id))
  p.cables = [wire]
  const angled = setAngle(p, screen.id, 40)
  assert.notDeepEqual(
    world(p, screen.id, screen.ports[0].at),
    world(angled, screen.id, screen.ports[0].at),
  )
  const m = measure(angled, wire)
  assert.ok(Math.abs(measure(atWorst(angled, m), wire).current - m.worst) < 1e-6)
  const arm = stock('arm', 'A01', [0, 0, -300])
  p.devices.push(arm)
  const q = moved(p, screen.id, undefined, [-screen.at[0], 0, -70 - screen.at[2]])
  assert.equal(mounted(q, arm)?.id, screen.id)
  assert.equal(canMount(q, arm, stock('monitor', 'another')), false)
  const detached = support(q, q.devices[0])
  assert.equal(detached.devices[0].parent, 'desk')
  assert.equal(detached.devices[0].at[1], standLift)
  const removed = removeItem(q, arm.id)
  assert.equal(removed.devices[0].at[1], standLift)
  assert.equal(removed.cables.length, 1)
})
