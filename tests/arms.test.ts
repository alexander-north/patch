import test from 'node:test'
import assert from 'node:assert/strict'
import { angleFor, armFor, atWorst, poseLabel, setAngle } from '../src/arms'
import { world, route, measure, cableLine } from '../src/geometry'
import { projection } from '../src/drawing'
import { cable, empty, end, stock } from '../src/example'
import { moved } from '../src/placement'
import type { Project } from '../src/model'

function close(a: number, b: number, tolerance = 1e-7) {
  assert.ok(Math.abs(a - b) < tolerance, `${a} differs from ${b}`)
}

function pair(): Project {
  const p = empty()
  for (const [n, x] of [
    [1, -310],
    [2, 310],
  ]) {
    const arm = stock('arm', 'A0' + n, [x, 0, -200])
    const display = stock('monitor', 'M0' + n, [0, 160, 230], 'Display', arm.id)
    display.ports[0].at = [0, 0, 0]
    p.devices.push(arm, display)
  }
  p.cables = [cable('C01', 'Display link', end('M01'), end('M02'), 1000)]
  return p
}

test('legacy secondary joints follow the old pose until an arm moves independently', () => {
  const p = pair()
  p.desk.angle = 17
  const before = world(p, 'M02', [40, 140, 70])
  assert.equal(angleFor(p, 'A02'), 17)
  const revised = setAngle(p, 'A01', -78)
  assert.equal(revised.desk.angle, -60)
  assert.equal(angleFor(revised, 'A02'), 17)
  assert.deepEqual(world(revised, 'M02', [40, 140, 70]), before)
  const secondary = setAngle(revised, 'A02', 31)
  assert.equal(secondary.desk.angle, -60)
  assert.deepEqual(world(secondary, 'M01', [0, 0, 0]), world(revised, 'M01', [0, 0, 0]))
  assert.notDeepEqual(world(secondary, 'M02', [40, 140, 70]), before)
  assert.equal(p.desk.angle, 17)
  assert.equal(p.devices[2].angle, undefined)
  assert.equal(setAngle(p, 'M01', 27), p)
})

test('selection finds the arm above a child and the arm reached through a cable or clip', () => {
  const p = pair()
  assert.equal(armFor(p, 'M02')?.id, 'A02')
  assert.equal(armFor(p, 'A02')?.id, 'A02')
  assert.equal(armFor(p, 'desk')?.id, 'A01')
  p.devices.push(stock('tower', 'P01'))
  p.cables[0].from = end('P01')
  assert.equal(armFor(p, 'C01')?.id, 'A02')
  p.cables[0].to = end('P01', 'p2')
  p.cables[0].anchors.push({ id: 'a', name: 'Clip', parent: 'A02', at: [0, 150, 100] })
  assert.equal(armFor(p, 'C01')?.id, 'A02')
  assert.equal(armFor(empty(), 'desk'), undefined)
})

test('opposite arm rotations uncover a shortfall impossible with synchronized angles', () => {
  const p = pair()
  const m = measure(p, p.cables[0])
  // Free spans bow below the two ports, so each exceeds its chord.
  assert.ok(m.current > 620)
  assert.ok(m.worst > 620 + 460 * Math.sin(Math.PI / 3))
  const taut = measure(p, { ...p.cables[0], bend: 'straight' })
  close(taut.current, 620)
  close(taut.worst, 620 + 460 * Math.sin(Math.PI / 3))
  assert.equal(m.currentStatus, 'fits')
  assert.equal(m.status, 'short')
  assert.equal(m.angle, -60)
  assert.deepEqual(m.angles, { A01: -60, A02: 60 })
  assert.equal(poseLabel(p, m), 'A01 −60° · A02 60°')
  close(measure(atWorst(p, m), p.cables[0]).current, m.worst)
  assert.equal(p.desk.angle, 0)
})

test('a route that moves on one secondary arm ignores other joints and replays both height and angle', () => {
  const p = setAngle(pair(), 'A01', 27)
  p.devices.push(stock('tower', 'P01', [-820, 0, 100]))
  const c = cable('C02', 'PC lead', end('P01'), end('M02'), 2500)
  const m = measure(p, c)
  assert.deepEqual(Object.keys(m.angles!), ['A02'])
  assert.equal(m.height, p.desk.max)
  assert.equal(m.angle, 27)
  const replay = atWorst(p, m)
  assert.equal(replay.desk.angle, 27)
  close(measure(replay, c).current, m.worst)
  assert.equal(poseLabel(p, m), 'A02 60°')
})

test('a clip drag on a rotated secondary arm updates only that attachment', () => {
  const p = setAngle(setAngle(pair(), 'A01', -15), 'A02', 48)
  p.cables[0].anchors = [{ id: 'C', name: 'Rotating clip', parent: 'A02', at: [0, 100, 160] }]
  const before = route(p, p.cables[0])
  const next = moved(p, 'C01', 0, [88, 15, -33])
  const after = route(next, next.cables[0])
  assert.deepEqual(after[0], before[0])
  assert.deepEqual(after[2], before[2])
  for (const [i, n] of [88, 15, -33].entries()) close(after[1][i] - before[1][i], n, 0.75)
})

test('the combined estimate for many independent arms is replayable, including a fixed floor leg', () => {
  const p = pair()
  p.devices.push(stock('tower', 'PC', [850, 0, 10]))
  const c = cable('C', 'Many clips', end('PC'), end('M01'), 5000)
  for (let i = 2; i < 12; i++) {
    const id = 'A0' + i
    if (i > 2) p.devices.push(stock('arm', id, [(i - 6) * 100, 0, -200]))
    c.anchors.push({ id: 'clip' + i, name: 'Clip', parent: id, at: [0, 180, 140] })
  }
  const m = measure(p, c)
  assert.equal(Object.keys(m.angles!).length, 11)
  assert.ok(m.worst > m.current)
  close(measure(atWorst(p, m), c).current, m.worst)
})

test('all cameras hold still and frame transformed corners and clips throughout independent sweeps', () => {
  const p = setAngle(pair(), 'A02', -24)
  const screen = p.devices[3]
  screen.size = [1250, 450, 130]
  const clip = {
    id: 'edge',
    name: 'Far clip',
    parent: 'A02',
    at: [-720, 395, 360] as [number, number, number],
  }
  p.cables[0].anchors.push(clip)
  const width = 330,
    height = 490
  for (const view of ['Front', 'Back', 'Side', 'Perspective'] as const) {
    const camera = projection(p, view, width, height)
    for (const angle of [-60, -43, -27, 0, 14, 37, 60]) {
      const pose = setAngle(setAngle(p, 'A02', angle), 'A01', -angle)
      pose.desk.height = angle > 0 ? p.desk.max : p.desk.min
      assert.deepEqual(projection(pose, view, width, height).matrix.elements, camera.matrix.elements)
      const points = [world(pose, clip.parent, clip.at)]
      for (const x of [-625, 625])
        for (const y of [0, 450])
          for (const z of [-65, 65]) points.push(world(pose, screen.id, [x, y, z]))
      for (const point of points) {
        const [x, y] = camera.point(point)
        assert.ok(x >= 0 && x <= width && y >= 0 && y <= height)
      }
    }
  }
})

test('the paired search matches a direct sweep including the current off-grid angles and both height limits', () => {
  const p = setAngle(setAngle(pair(), 'A01', -37), 'A02', 13)
  const c = p.cables[0]
  c.anchors = [
    { id: 'a', name: 'Near left', parent: 'A01', at: [230, 330, 115] },
    { id: 'b', name: 'Near right', parent: 'A02', at: [85, 220, 0] },
    { id: 'c', name: 'Wall', parent: 'floor', at: [0, 380, -200] },
  ]
  const m = measure(p, c)
  const grid = Array.from({ length: 25 }, (_, i) => i * 5 - 60)
  let expected = 0
  for (const a of [...grid, -37])
    for (const b of [...grid, 13])
      for (const h of [p.desk.min, p.desk.max]) {
        const pose = setAngle(setAngle(p, 'A01', a), 'A02', b)
        pose.desk.height = h
        const points = cableLine(pose, c)
        let sum = 0
        for (let i = 1; i < points.length; i++) {
          const [x, y, z] = points[i],
            prev = points[i - 1]
          sum += Math.hypot(x - prev[0], y - prev[1], z - prev[2])
        }
        expected = Math.max(expected, sum)
      }
  close(m.worst, expected)
  close(measure(atWorst(p, m), c).current, m.worst)
})

test('nested rotations compose and a common parent does not alter segment length', () => {
  const p = setAngle(setAngle(pair(), 'A01', -37), 'A02', 37)
  p.devices[2].parent = 'A01'
  p.devices[2].at = [0, 240, 230]
  const base = world(p, 'A02', [0, 0, 0])
  const child = world(p, 'M02', [0, 0, 0])
  close(child[0] - base[0], 0)
  close(child[2] - base[2], 230)
  const c = p.cables[0]
  assert.deepEqual(Object.keys(measure(p, c).angles!), ['A02'])
  close(measure(p, c).current, measure(setAngle(p, 'A01', 41), c).current)
  const cam = projection(p, 'Perspective', 470, 560)
  for (const a of [-60, 0, 60])
    for (const b of [-60, 0, 60]) {
      const pose = setAngle(setAngle(p, 'A01', a), 'A02', b)
      const [x, y] = cam.point(world(pose, 'M02', [310, 360, 25]))
      assert.ok(x >= 0 && x <= 470 && y >= 0 && y <= 560)
    }
})
