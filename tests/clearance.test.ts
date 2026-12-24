import test from 'node:test'
import assert from 'node:assert/strict'
import { desktopCrossings, detours } from '../src/clearance'
import { cable, empty, end, example, stock } from '../src/example'
import { measure } from '../src/geometry'
import { mounts } from '../src/anchors'
import { publicDesks } from '../src/publicDesks'

function direct() {
  const p = example()
  p.cables = [{ ...p.cables[0], anchors: [] }]
  return p
}

test('public samples route clear of the desktop and keep their documented lengths', () => {
  for (const { project, slug } of publicDesks)
    for (const c of project.cables) assert.deepEqual(desktopCrossings(project, c), [], slug + c.id)
  const m = measure(example(), example().cables[0])
  assert.equal(Math.round(m.current), 2238)
  assert.equal(Math.round(m.worst), 2688)
  const raised = example()
  raised.desk.height = raised.desk.max
  assert.equal(Math.round(measure(raised, raised.cables[0]).current), 2672)
})

test('a straight run through the top is flagged without changing its length or status', () => {
  const p = direct(),
    [c] = p.cables
  const before = measure(p, c)
  assert.deepEqual(desktopCrossings(p, c), [0])
  assert.deepEqual(measure(p, c), before)
  assert.equal(before.status, 'fits')
  for (const bend of ['elbow', 'ellipse'] as const)
    assert.ok(desktopCrossings(p, { ...c, bend }).length < 2)
})

test('every offered detour is clear, longer and keeps the original cable intact', () => {
  const p = direct(),
    [c] = p.cables
  const offers = detours(p, c)
  assert.equal(offers.length, 2)
  assert.match(offers[1].label, /tray/)
  assert.ok(offers[1].cable.anchors.some((a) => a.parent === 'T01'))
  for (const { cable: next, worst } of offers) {
    assert.deepEqual(desktopCrossings(p, next), [])
    assert.ok(worst > measure(p, c).worst)
    assert.equal(next.length, c.length)
    assert.equal(new Set(next.anchors.map((a) => a.id)).size, next.anchors.length)
  }
  assert.equal(c.anchors.length, 0)
  // Drawing the cable from the desk to the floor finds the same kind of route.
  const reversed = { ...c, from: c.to, to: c.from }
  for (const offer of detours(p, reversed)) assert.deepEqual(desktopCrossings(p, offer.cable), [])
})

test('a grommet clip explains a hole, a run on the surface is clear', () => {
  const p = direct(),
    [c] = p.cables
  const hole = mounts(p).find((m) => m.name === 'Grommet')!
  assert.deepEqual(desktopCrossings(p, { ...c, anchors: [{ ...hole, id: 'g' }] }), [])
  const q = empty()
  q.devices = [stock('dock', 'D01', [-300, 0, 0]), stock('keyboard', 'K01', [300, 0, 100])]
  assert.deepEqual(desktopCrossings(q, cable('C01', 'USB', end('D01', 'p2'), end('K01'))), [])
})

test('a crossing that appears only at another desk height is still reported', () => {
  const p = empty()
  p.desk.height = p.desk.max
  p.devices = [stock('tower', 'P01', [0, 0, 0]), stock('hub', 'H01', [0, 0, 0], 'Hub', 'floor')]
  p.devices[1].at = [0, 900, 0]
  assert.deepEqual(desktopCrossings(p, cable('C01', 'USB', end('P01', 'p4'), end('H01'))), [0])
})
