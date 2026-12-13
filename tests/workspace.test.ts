import { test } from 'node:test'
import assert from 'node:assert/strict'
import { projection, surfaces } from '../src/drawing'
import { stock } from '../src/stock'
import { moved } from '../src/placement'
import { example } from '../src/example'
import { world, route } from '../src/geometry'
import type { Vec } from '../src/model'

function close(a: number, b: number, eps = 1e-6) {
  assert.ok(Math.abs(a - b) < eps, `${a} differs from ${b} by more than ${eps}`)
}

test('every fixed camera leaves floor objects fixed when the desk and arm move', () => {
  const seated = example()
  const standing = { ...seated, desk: { ...seated.desk, height: seated.desk.max, angle: 60 } }
  for (const view of ['Front', 'Back', 'Side', 'Perspective'] as const) {
    const home = projection(seated, view, 420, 480)
    const raised = projection(standing, view, 420, 480)
    const fixed = world(seated, 'P01', [0, 0, 0])
    assert.deepEqual(home.point(fixed), raised.point(fixed))
    assert.ok(
      raised.point(world(standing, 'K01', [0, 0, 0]))[1] <
        home.point(world(seated, 'K01', [0, 0, 0]))[1],
    )
  }
})

test('a pointer delta in a zoomed pane maps to the same projected travel on the support', () => {
  const p = example()
  const start = world(p, 'K01', [0, 0, 0])
  for (const view of ['Front', 'Back', 'Side', 'Perspective'] as const) {
    const camera = projection(p, view, 607, 481, { zoom: 1.73, pan: [-46, 14] })
    const delta = camera.delta(23, -6, false)
    const [x, y] = camera.point(start.map((n, i) => n + delta[i]) as Vec)
    close(delta[1], 0)
    close(x - camera.point(start)[0], 23)
    close(y - camera.point(start)[1], view === 'Perspective' ? -6 : 0)
    if (view === 'Side') close(delta[0], 0)
    if (view === 'Back' || view === 'Front') close(delta[2], 0)
  }
})

test('dragging one arm clip at an angle leaves all other anchors fixed', () => {
  const p = example()
  p.desk.angle = 43
  const c = p.cables[0],
    before = route(p, c)
  const afterProject = moved(p, c.id, c.anchors.length - 1, [120, 13, -42])
  const after = route(afterProject, afterProject.cables[0])
  assert.deepEqual(route(p, c), before)
  for (let i = 0; i < before.length; i++) {
    if (i === c.anchors.length) {
      const delta = before[i].map((n, j) => after[i][j] - n)
      close(delta[0], 120, 0.75)
      close(delta[1], 13)
      close(delta[2], -42, 0.75)
    } else assert.deepEqual(before[i], after[i])
  }
})

test('dragging the monitor moves its mount and the keyboard stays inside the desktop edge', () => {
  const p = example()
  const shifted = moved(p, 'M01', undefined, [125, 0, 0])
  for (const id of ['A01', 'M01']) close(world(shifted, id, [0, 0, 0])[0], 125)
  const [x, y, z] = world(moved(p, 'K01', undefined, [5000, 0, 5000]), 'K01', [0, 0, 0])
  const [w, , d] = p.devices.find((item) => item.id === 'K01')!.size
  close(x + w / 2, p.desk.width / 2)
  close(z + d / 2, p.desk.depth / 2)
  close(y, p.desk.height)
})

test('oblique rendering keeps the complete desk surface below the dock and speakers', () => {
  for (const angle of [-60, 0, 60]) {
    const p = example()
    p.desk.angle = angle
    const layers = surfaces(stock(p), projection(p, 'Perspective', 480, 520))
    const top = layers.findIndex((layer) => layer.id === 'desk' && layer.key === 0)
    assert.ok(top >= 0)
    for (const id of ['S01', 'S02', 'K01', 'M02', 'D01'])
      assert.ok(layers.findIndex((layer) => layer.id === id) > top)
    for (const layer of layers)
      for (const poly of layer.polygons) assert.doesNotMatch(poly.shape, /NaN|Infinity/)
  }
})
test('fit includes the rotated corners of a wide screen throughout the sweep', () => {
  const p = example()
  const screen = p.devices.find((x) => x.kind === 'monitor')!
  screen.size[0] = 1000
  const camera = projection(p, 'Side', 320, 650)
  for (let angle = -60; angle <= 60; angle++) {
    p.desk.angle = angle
    for (const x of [-500, 500])
      for (const z of [-25, 25]) {
        const [cx] = camera.point(world(p, screen.id, [x, 0, z]))
        assert.ok(cx >= 0 && cx <= 320)
      }
  }
})
