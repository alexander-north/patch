import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Vector3 } from 'three'
import { example } from '../src/example'
import { projection } from '../src/drawing'
import { Handles, armDial, dialAngle, dialPoint, pullDesk } from '../src/Handles'
import { armBase, deskParts, moved, placeDevice } from '../src/placement'
import { stock } from '../src/stock'
import type { Project } from '../src/model'

const views = ['Front', 'Back', 'Left', 'Side', 'Top', 'Perspective'] as const
function close(x: number, y: number) {
  assert.ok(Math.abs(x - y) < 1e-7, `${x} differs from ${y}`)
}
function at(p: Project, id = 'P01') {
  return p.devices.find((d) => d.id === id)!.at
}

test('top-down screen axes are right and forward and left and right elevations mirror each other', () => {
  const p = example()
  const top = projection(p, 'Top', 540, 380, undefined, true)
  const delta = top.delta(150 * top.scale, 44 * top.scale, true)
  close(delta[0], 150)
  close(delta[1], 0)
  close(delta[2], 44)
  const left = projection(p, 'Left', 480, 580)
  const right = projection(p, 'Side', 480, 580)
  const point = left.point([33, 544, 232])
  const mirror = right.point([33, 544, 232])
  close(point[0] + mirror[0], 480)
  close(point[1], mirror[1])
  close(left.delta(100, 0, false)[2], -right.delta(100, 0, false)[2])
  assert.ok(
    projection(p, 'Front', 1200, 480, undefined, true).scale > projection(p, 'Front', 1200, 480).scale,
  )
})

test('height drag follows the projected desktop and clamps at both travel limits', () => {
  const p = example()
  for (const view of views) {
    const camera = projection(p, view, 520, 480, undefined, true)
    if (view === 'Top') {
      assert.equal(pullDesk(p, camera, 100), p)
      continue
    }
    const dy = camera.point([0, p.desk.height + 357, 0])[1] - camera.point([0, p.desk.height, 0])[1]
    const q = pullDesk(p, camera, dy)
    assert.equal(q.desk.height, p.desk.height + 357)
    assert.equal(pullDesk(p, camera, -5000).desk.height, p.desk.max)
    assert.equal(pullDesk(p, camera, 5000).desk.height, p.desk.min)
  }
})

test('every arm arc resolves dragged positions in its own projection and hides omitted items', () => {
  const p = example()
  const arm = p.devices.find((d) => d.kind === 'arm')!
  for (const view of views) {
    const camera = projection(p, view, 480, 420, undefined, true)
    const { dial } = armDial(p, arm, camera, view)
    for (const angle of [-60, -31, 0, 19, 60]) {
      const point = dialPoint(dial, angle)
      close(dialAngle(dial, point), angle)
      assert.ok(point[0] > 0 && point[0] < 480 && point[1] > 0 && point[1] < 420)
    }
    const handles = (hidden: string[], selected = 'M01') =>
      renderToStaticMarkup(
        createElement(Handles, {
          project: p,
          camera,
          hidden,
          view,
          selected,
          onChange: () => {},
        }),
      )
    assert.match(handles([]), /A01 rotation/)
    assert.doesNotMatch(handles([], 'C01'), /A01 rotation/)
    assert.doesNotMatch(handles([], 'A01'), /A01 rotation/)
    assert.match(handles([]), /Turn M01 to portrait/)
    assert.equal(handles([]).includes('A01 joint height'), view !== 'Top')
    assert.equal(handles([]).includes('Desk height'), view !== 'Top')
    assert.doesNotMatch(handles(['desk', 'A01']), /role="slider"/)
  }
})

test('the fixed arm clamp is axis aligned and inside every desktop corner at every angle', () => {
  const p = example()
  const arm = p.devices.find((d) => d.kind === 'arm')!
  const [width, depth] = armBase(arm.size[0])
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const corner = moved(p, arm.id, undefined, [5000 * x, 0, 5000 * z])
      const [cx, , cz] = at(corner, arm.id)
      close(cx, ((p.desk.width - width) * x) / 2)
      close(cz, ((p.desk.depth - depth) * z) / 2)
      for (const angle of [-60, -30, 0, 45, 60]) {
        corner.desk.angle = angle
        const base = stock(corner).find((s) => s.id === arm.id)!
        close(base.object.rotation.y, 0)
        for (const f of base.faces)
          for (const v of f.points) {
            const pt = new Vector3(...v).applyMatrix4(base.object.matrixWorld)
            assert.ok(Math.abs(pt.x) <= p.desk.width / 2 && Math.abs(pt.z) <= p.desk.depth / 2)
          }
      }
    }
})

test('fixed leg bases stay put while the upper sections extend by exactly the travel', () => {
  const { desk } = example()
  const low = deskParts({ ...desk, height: desk.min })
  const high = deskParts({ ...desk, height: desk.max })
  for (const i of [2, 6]) {
    assert.deepEqual(low[i], high[i])
    assert.deepEqual(low[i + 1], high[i + 1])
    close(high[i + 2][1], low[i + 2][1])
    close(high[i + 2][4] - low[i + 2][4], desk.max - desk.min)
    close(high[i + 2][1] + high[i + 2][4], desk.max - desk.thickness)
  }
})

test('floor tower snaps flush with the foot, slides along it and cannot tunnel through in a single drag', () => {
  const p = example()
  const contact = p.desk.width * 0.42 + 43 + 115
  const start = at(p)
  close(at(moved(p, 'P01', undefined, [contact + 11 - start[0], 0, 0]))[0], contact)
  close(at(moved(p, 'P01', undefined, [-4000, 0, 0]))[0], contact)
  const diagonal = moved(p, 'P01', undefined, [-2800, 0, 290])
  close(at(diagonal)[0], contact)
  close(at(diagonal)[2], start[2] + 290)
  const rear = placeDevice(p, 'P01', [p.desk.width * 0.42, 0, -900])
  close(at(moved(rear, 'P01', undefined, [0, 0, 2700]))[2], -(p.desk.depth * 0.44 + 225))
  const clear = placeDevice(p, 'P01', [1100, 0, -900])
  close(at(moved(clear, 'P01', undefined, [-1200, 0, 0]))[0], -100)
  close(at(placeDevice(p, 'P01', [contact - 2, 0, 0]))[0], contact)
  assert.equal(at(p)[0], 1030)
})
