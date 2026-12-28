import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { example, cable, end, stock as device } from '../src/example'
import { cableSpans, measure, route, world } from '../src/geometry'
import { insertClip, local, removePoint } from '../src/anchors'
import { moved } from '../src/placement'
import { stock } from '../src/stock'
import { covered, hiddenSocket, jacketSections, obstacles } from '../src/visibility'
import { desktopCrossings, trayRoute } from '../src/clearance'
import { projectSchema } from '../worker/project'
import { analyze } from '../src/analysis'
import type { Project, Cable } from '../src/model'

function checkRun(p: Project, c: Cable) {
  let length = 0
  for (const span of cableSpans(p, c)) {
    for (const [i, v] of span.entries()) {
      const [x, y, z] = local(p, 'S01', v)
      assert.ok(
        y < 0 || y > 226 || Math.abs(x) >= 72 - 1e-6 || Math.abs(z) >= 81 - 1e-6,
        'speaker clearance',
      )
      if (i) length += new Vector3(...v).distanceTo(new Vector3(...span[i - 1]))
    }
  }
  assert.ok(Math.abs(length - measure(p, c).current) < 1e-6)
}

test('moving a rear clip or dragging the desktop USB cable skirts the rotated speaker', () => {
  const p = example()
  const speaker = p.devices.find((d) => d.id === 'S01')!
  const c = p.cables[1]
  const split = insertClip(p, c, 3, 0.54)
  for (const yaw of [0, 30, 60, 90]) {
    speaker.yaw = yaw
    const rear = moved(p, c.id, 2, [-95, 0, 0])
    checkRun(rear, rear.cables[1])
    for (const dx of [-90, -210]) {
      const dragged = moved({ ...p, cables: [split] }, c.id, 3, [dx, 0, 65])
      checkRun(dragged, dragged.cables[0])
    }
  }
})

test('a point on a late turn in an automatic detour can be saved and removed', () => {
  const p = example(),
    c = p.cables[1]
  c.anchors[2].at[0] = -550
  const next = insertClip(p, c, 3, 0.92)
  assert.ok(next.anchors[3].split! > 3)
  projectSchema.parse({ ...p, cables: [next] })
  assert.ok(Math.abs(measure(p, c).current - measure(p, next).current) < 0.1)
  assert.deepEqual(cableSpans(p, removePoint(next, 3)), cableSpans(p, c))
})

test('a grazing cable jacket clips at the keyboard even with a visible centreline', () => {
  const p = example()
  const keyboard = p.devices.find((d) => d.id === 'K01')!
  keyboard.yaw = 35
  const solids = stock(p).filter((s) => s.id === keyboard.id)
  const blocks = obstacles(solids, new Vector3(0, 1, 0))
  const z = -keyboard.size[2] / 2 - 2
  const a = world(p, keyboard.id, [-80, 5, z]),
    b = world(p, keyboard.id, [80, 5, z])
  assert.equal(covered(a, blocks), false)
  assert.ok(jacketSections(a, b, blocks, 6)[0].mask)
  const top = world(p, keyboard.id, [0, keyboard.size[1] + 1, 0])
  assert.equal(jacketSections(top, top, blocks, 6)[0].mask, '')
  const port = route(p, p.cables[2])[0]
  const dock = stock(p).filter((s) => s.id === 'D01')
  for (const [dir, hidden] of [
    [new Vector3(0, 0, 1), true],
    [new Vector3(0, 1, 0), true],
    [new Vector3(0, 0, -1), false],
  ] as const) {
    assert.equal(hiddenSocket(port, 'D01', obstacles(dock, dir)), hidden)
  }
})

test('both speaker cables fit the tray without slack falling through the tray floor', () => {
  const p = example()
  const feed = cable('C04', 'Audio', end('P01', 'audio'), end('S01'), 3000)
  const link = cable('C05', 'Link', end('S01', 'p2'), end('S02'), 3000)
  p.cables.push(feed, link)
  assert.deepEqual(desktopCrossings(p, link), [])
  for (const c of [feed, link]) {
    assert.ok(!analyze(p, c).issues.some((i) => i.level === 'conflict'))
    const offer = trayRoute(p, c)
    assert.ok(offer)
    const next = offer.cable
    assert.equal(c.anchors.length, 0)
    assert.equal(next.length, c.length)
    assert.equal(trayRoute(p, next), undefined)
    assert.deepEqual(desktopCrossings(p, next), [])
    assert.equal(new Set(next.anchors.map((a) => a.id)).size, next.anchors.length)
    const entry = next.anchors.findIndex((a) => a.name === 'Tray entry')
    assert.ok(entry >= 0 && next.anchors[entry + 1].name === 'Tray exit')
    for (const height of [p.desk.min, p.desk.max]) {
      p.desk.height = height
      const spans = cableSpans(p, next)
      for (const v of spans[entry + 1]) {
        const [, y, z] = local(p, 'T01', v)
        assert.ok(y > 15 && y < 40 && z < -30 && z > -52)
      }
      if (c === link) assert.ok(spans.flat().every((v) => v[1] > height - 115))
      assert.ok(Math.abs(offer.worst - measure(p, next).worst) < 0.01)
    }
  }
})

test('a detour around a third speaker still pays out only the installed slack', () => {
  const p = example()
  p.devices.push(device('speaker', 'S03', [0, 0, -260]))
  const c = cable('C05', 'Link', end('S01', 'p2'), end('S02'), 1000)
  const required = measure(p, c).required!
  assert.ok(required > 1080)
  const loose = { ...c, length: required + 10 }
  const span = cableSpans(p, loose)[0]
  assert.ok(Math.abs(measure(p, loose).current - loose.length) < 0.01)
  assert.ok(Math.min(...span.map((v) => v[1])) < p.desk.height + 100)
  for (const v of span) {
    const [x, , z] = local(p, 'S03', v)
    assert.ok(Math.abs(x) >= 72 - 1e-6 || Math.abs(z) >= 81 - 1e-6)
    assert.ok(v[1] >= p.desk.height)
  }
})
