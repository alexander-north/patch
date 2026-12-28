import { test } from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../src/example'
import { measure, route, world } from '../src/geometry'
import { closestSegment, insertClip, reparent, attachment } from '../src/anchors'

test('projected insertion picks the closest point and preserves physical length at that pose', () => {
  const p = example(),
    c = p.cables[0]
  const { segment, t } = closestSegment(
    [
      [0, 0],
      [10, 0],
      [10, 10],
    ],
    [9, 7],
  )
  assert.equal(segment, 1)
  assert.equal(t, 0.7)
  const next = insertClip(p, c, segment, t)
  assert.equal(c.anchors.length, 5)
  assert.equal(next.anchors.length, 6)
  assert.equal(next.anchors[1].parent, 'T01')
  assert.ok(Math.abs(measure(p, next).current - measure(p, c).current) < 0.25)
  assert.equal(route(p, next).length, 8)
})
test('switching between two moving frames preserves world position, then follows the new frame', () => {
  const p = example()
  p.desk.angle = 57
  const a = p.cables[0].anchors[0]
  const b = reparent(p, a, 'A01')
  const before = world(p, a.parent, a.at)
  const after = world(p, b.parent, b.at)
  assert.ok(before.every((v, i) => Math.abs(after[i] - v) < 1e-6))
  p.desk.angle = -30
  assert.notDeepEqual(world(p, b.parent, b.at), before)
  const monitor = p.devices.find((d) => d.kind === 'monitor')!
  assert.deepEqual(attachment(p, monitor, 'A01'), [0, 177, 230])
})
test('sample desk presents a solvable reach problem', () => {
  const p = example(),
    c = p.cables[0]
  assert.equal(measure(p, c).currentStatus, 'fits')
  p.desk.height = p.desk.max
  assert.equal(Math.round(measure(p, c).current - c.length!), 179)
  c.anchors[1].at[0] = 500
  assert.equal(measure(p, c).status, 'fits')
})
