import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { example, empty, cable, stock, end } from '../src/example'
import { cableLine, cableSpans, measure, route } from '../src/geometry'
import { insertClip, handles, moveHandle, removePoint, resetHandles } from '../src/anchors'
import { projection } from '../src/drawing'
import { atWorst } from '../src/arms'
import { parseDesk, serializeDesk } from '../src/deskFile'
import { projectSchema } from '../worker/project'
import { desktopCrossings } from '../src/clearance'
import type { Project, Cable } from '../src/model'

function drawn(p: Project, c: Cable) {
  const line = cableLine(p, c).map((v) => new Vector3(...v))
  return line.slice(1).reduce((total, pt, i) => total + pt.distanceTo(line[i]), 0)
}

test('an unsupported run hangs in a single smooth bow, with service slack counted separately', () => {
  const p = empty()
  p.devices = [stock('hub', 'H1', [-400, 450, 0]), stock('hub', 'H2', [400, 450, 0])]
  const c = cable('C1', 'USB', end('H1'), end('H2'), 1000)
  const line = cableLine(p, c)
  const heights = line.map((v) => v[1])
  const middle = heights.indexOf(Math.min(...heights))
  assert.ok(heights[0] - heights[middle] > 100)
  for (let i = 1; i < heights.length; i++)
    assert.ok(i <= middle ? heights[i] < heights[i - 1] : heights[i] > heights[i - 1])
  const m = measure(p, c)
  assert.ok(Math.abs(m.current - 1000) < 0.01)
  assert.ok(m.required! >= 800 && m.required! < 810)
  assert.ok(measure(p, { ...c, sag: 16 }).current < measure(p, { ...c, sag: 32 }).current)
  assert.ok(Math.abs(drawn(p, c) - m.current) < 1e-7)
  assert.equal(m.currentMargin, 1000 - m.required! - c.slack)
  assert.equal(measure(p, { ...c, slack: 400 }).current, m.current)
  assert.equal(measure(p, { ...c, bend: 'straight' }).current, 800)
})

test('manual sag turns back up to the lower port and stays supported in the tray', () => {
  const p = example()
  const c = { ...p.cables[0], sag: 16 }
  for (const h of [p.desk.min, p.desk.max]) {
    p.desk.height = h
    const [lead, tray] = cableSpans(p, c)
    const ys = lead.map((v) => v[1])
    const low = Math.min(...ys)
    assert.ok(low < ys[0] - 20 && low >= 0)
    for (let i = 1; i < ys.length; i++)
      assert.ok(i <= ys.indexOf(low) ? ys[i] < ys[i - 1] : ys[i] > ys[i - 1])
    assert.ok(tray.every((v) => Math.abs(v[1] - tray[0][1]) < 1e-6))
    const loose = { ...c, sag: 60 }
    assert.ok(Math.min(...cableSpans(p, loose)[0].map((v) => v[1])) < low)
    assert.ok(Math.abs(drawn(p, loose) - measure(p, loose).current) < 1e-7)
  }
})

test('desk travel takes up installed length, then reports the physical gap', () => {
  const p = example()
  const c = p.cables[0]
  const start = cableLine(p, c)
  let previous = -Infinity
  for (let height = 720; height <= 1220; height += 10) {
    p.desk.height = height
    const m = measure(p, c)
    const [lead, tray] = cableSpans(p, c)
    const bottom = Math.min(...lead.map((v) => v[1]))
    assert.ok(bottom >= previous - 0.01 && bottom >= 0)
    previous = bottom
    assert.ok(tray.every((v) => Math.abs(v[1] - tray[0][1]) < 1e-6))
    assert.ok(Math.abs(drawn(p, c) - m.current) < 1e-6)
    assert.ok(Math.abs(m.current - Math.max(m.required!, c.length!)) < 0.01)
    if (height === 720) assert.ok(bottom < 90 && m.currentStatus === 'fits')
    if (height === 960) assert.equal(m.currentStatus, 'tight')
    if (height === 1220) assert.ok(bottom === lead[0][1] && m.currentStatus === 'short')
  }
  p.desk.height = 720
  assert.deepEqual(cableLine(p, c), start)
  assert.equal(c.sag, undefined)
})

test('more installed cable hangs lower until it reaches a support, without changing reach', () => {
  const p = example()
  const c = p.cables[0]
  const bottom = (length: number) => Math.min(...cableSpans(p, { ...c, length })[0].map((v) => v[1]))
  assert.ok(bottom(2300) > bottom(2400) && bottom(2400) > bottom(2500))
  const long = { ...c, length: 6000 }
  const m = measure(p, long)
  assert.ok(bottom(6000) >= 0)
  assert.ok(m.current < long.length)
  assert.equal(m.worst, measure(p, c).worst)
  assert.equal(m.required, measure(p, c).required)
  assert.equal(m.margin, long.length - m.worst - long.slack)
  assert.deepEqual(cableLine(p, { ...c, length: null }), cableLine(p, { ...c, sag: 16 }))
  assert.deepEqual(cableLine(p, { ...c, sag: 24 }), cableLine(p, { ...long, sag: 24 }))
})

test('gravity survives smooth joins between level clips under a desk', () => {
  const p = empty()
  p.devices = [stock('hub', 'H1', [-600, -160, 0]), stock('hub', 'H2', [600, -160, 0])]
  const c = cable('C1', 'USB', end('H1'), end('H2'))
  c.anchors = [-250, 250].map((x) => ({
    id: String(x),
    name: 'Clip',
    parent: 'desk',
    at: [x, -148, -24],
  }))
  const middle = cableSpans(p, c)[1]
  assert.ok(Math.abs(middle[0][1] - middle[middle.length >> 1][1] - 80) < 1e-6)
  const taut = cableSpans(p, { ...c, sag: 0 })[1]
  assert.ok(taut.every((v) => Math.abs(v[1] - taut[0][1]) < 1e-6))
})

test('the tabletop only supports cables above its footprint', () => {
  const p = empty()
  p.devices = [stock('hub', 'H1', [-400, 5, 0]), stock('hub', 'H2', [400, 5, 0])]
  const c = cable('C1', 'USB', end('H1'), end('H2'))
  const bottom = () => Math.min(...cableLine(p, c).map((v) => v[1]))
  assert.ok(bottom() >= p.desk.height)
  for (const d of p.devices) d.at[2] = -p.desk.depth / 2 - 100
  assert.ok(bottom() < p.desk.height - 100)
  assert.deepEqual(desktopCrossings(p, c), [])
})

test('aligned sockets on the desktop turn without doubling back into a kink', () => {
  const p = empty()
  p.devices = [stock('hub', 'H1', [0, 0, -160]), stock('hub', 'H2', [0, 0, 160])]
  const c = cable('C1', 'USB', end('H1'), end('H2'))
  const line = cableLine(p, c).map((v) => new Vector3(...v))
  const path = line.slice(1).map((v, i) => v.clone().sub(line[i]).normalize())
  for (let i = 1; i < path.length; i++) assert.ok(path[i].dot(path[i - 1]) > 0)
})

test('splitting and removing a point preserves the original shape, including internal bends', () => {
  const p = example()
  for (const bend of [undefined, 'straight', 'ellipse', 'elbow'] as const) {
    const c = { ...p.cables[0], bend }
    const before = drawn(p, c)
    for (let i = 0; i <= c.anchors.length; i++)
      for (const t of [0.1, 0.5, 0.75]) {
        const split = insertClip(p, c, i, t)
        assert.ok(Math.abs(drawn(p, split) - before) < 0.25, bend + ' ' + i + ' ' + t)
        const restored = removePoint(split, i)
        assert.deepEqual(cableLine(p, restored), cableLine(p, c))
      }
  }
})

test('dragging a handle rotates its partner unless detached and saves the measured 3D shape', async () => {
  const p = example()
  const split = insertClip(p, p.cables[0], 0, 0.55)
  const c = moveHandle(p, split, 1, 'incoming', [80, -140, 40])
  const { point, incoming, outgoing } = handles(p, c, 1)
  assert.ok(point && incoming && outgoing)
  const a = incoming.clone().sub(point),
    b = outgoing.clone().sub(point)
  assert.ok(Math.abs(a.normalize().dot(b.normalize()) + 1) < 1e-9)
  const detached = moveHandle(p, c, 1, 'incoming', [10, 0, -55], true)
  assert.deepEqual(handles(p, detached, 1).outgoing, outgoing)
  assert.deepEqual(route(p, c), route(p, split))
  const m = measure(p, c)
  assert.notEqual(m.current, measure(p, split).current)
  assert.ok(Math.abs(m.current - drawn(p, c)) < 1e-7)
  assert.ok(Math.abs(m.worst - drawn(atWorst(p, m), c)) < 1e-7)
  const reopened = await parseDesk(serializeDesk({ ...p, cables: [c] }))
  assert.deepEqual(measure(reopened, reopened.cables[0]), m)
  assert.deepEqual(cableSpans(reopened, reopened.cables[0]), cableSpans(p, c))
  assert.equal(resetHandles(c).anchors[0].incoming, undefined)
  assert.equal(projectSchema.safeParse({ ...p, cables: [{ ...c, startHandle: [1, 2] }] }).success, false)
  assert.equal(projectSchema.safeParse({ ...p, cables: [{ ...c, sag: -1 }] }).success, false)
})

test('port handles change both clearance and length without an intermediate point', () => {
  const p = example(),
    c = p.cables[2]
  const sagged = moveHandle(p, c, 0, 'outgoing', [0, -180, 0])
  assert.deepEqual(desktopCrossings(p, c), [])
  assert.deepEqual(desktopCrossings(p, sagged), [0])
  assert.notEqual(measure(p, c).current, measure(p, sagged).current)
  assert.deepEqual(cableLine(p, c), cableLine(p, resetHandles(sagged, 0)))
})

test('free handle movement follows the pointer in fixed views regardless of zoom', () => {
  const p = example()
  for (const view of ['Perspective', 'Top', 'Front', 'Side'] as const) {
    const cam = projection(p, view, 760, 570, { zoom: 1.8, pan: [22, -15] }, true)
    const [x, y] = cam.point([0, 0, 0])
    const [u, v] = cam.point(cam.screenDelta(66, -32))
    assert.ok(Math.abs(u - x - 66) < 1e-7 && Math.abs(v - y + 32) < 1e-7)
  }
})
