import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { empty, example } from '../src/example'
import type { Cable, Vec } from '../src/model'
import { projection } from '../src/drawing'
import { stock } from '../src/stock'
import { measure, cableLine, cableSpans, route, world } from '../src/geometry'
import { atWorst } from '../src/arms'
import { obstacles, visibleSections, covered, between } from '../src/visibility'
import { addOnLine, resized, snapClip, wrapEdge, edges } from '../src/snapping'
import { pasteDevice, removeItem } from '../src/editing'
import { projectSchema } from '../worker/project'
import { firstPort } from '../src/ports'
import { placeDevice } from '../src/placement'

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.0001, a + ' differs from ' + b)
function sum(points: Vec[]) {
  return points
    .slice(1)
    .reduce((s, v, i) => s + new Vector3(...v).distanceTo(new Vector3(...points[i])), 0)
}
test('a segment passing behind the top is cut at both faces while a segment in front is continuous', () => {
  const p = empty(),
    solids = stock(p)
  const eye = new Vector3(0, 0, 1)
  const boxes = obstacles(solids, eye)
  const spans = visibleSections([250, 600, -500], [250, 800, -500], boxes)
  assert.deepEqual(
    spans.map((s) => s.behind),
    [false, true, false],
  )
  // The crossbar touches the desktop and occludes the run from 630 mm up.
  close(spans[1].a[1], 630.01)
  close(spans[1].b[1], 719.99)
  assert.equal(covered([250, 700, -500], boxes), true)
  assert.equal(covered([250, 700, 500], boxes), false)
  assert.equal(covered([250, 700, -500], obstacles(solids, eye, ['desk'])), false)
  assert.deepEqual(
    visibleSections([250, 600, 500], [250, 800, 500], boxes).map((s) => s.behind),
    [false],
  )
})
test('visibility follows a rotated display and changes with eye direction', () => {
  const p = example()
  p.desk.angle = 47
  const solids = stock(p).filter((s) => s.id === 'M01')
  const behind = world(p, 'M01', [0, 180, -55])
  const front = world(p, 'M01', [0, 180, 55])
  const eye = new Vector3(...front).sub(new Vector3(...behind)).normalize()
  assert.ok(covered(behind, obstacles(solids, eye)))
  assert.ok(!covered(front, obstacles(solids, eye)))
  assert.ok(covered(front, obstacles(solids, eye.negate())))
})
test('routed line, inspector and sampled worst pose agree across bend types', () => {
  const p = example()
  const [wire] = p.cables
  const lengths = []
  for (const bend of [undefined, 'ellipse', 'elbow'] as const) {
    const c = { ...wire, bend }
    const m = measure(p, c)
    close(sum(cableLine(p, c)), m.current)
    close(sum(cableLine(atWorst(p, m), c)), m.worst)
    lengths.push(m.current)
    assert.equal(cableSpans(p, c).length, c.anchors.length + 1)
    for (const span of cableSpans(p, c))
      if (bend === 'elbow' && span.length === 3) {
        const [a, b, d] = span.map((v) => new Vector3(...v))
        close(a.sub(b).dot(d.sub(b)), 0)
      }
  }
  assert.ok(lengths[0] < lengths[1] && lengths[1] < lengths[2])
  assert.equal(Math.round(lengths[0]), 2238)
})
test('inserting a clip on the curved sleeve uses the clicked span and actual 3D location', () => {
  const p = example()
  const c: Cable = { ...p.cables[0], bend: 'ellipse' }
  const camera = projection(p, 'Perspective', 900, 700)
  const points = cableSpans(p, c)[0]
  const clicked = between(points[4], points[5], 0.5)
  const result = addOnLine(p, c, 0, camera, camera.point(clicked))
  assert.equal(c.anchors.length, 5)
  assert.equal(result.anchors.length, 6)
  const point = route(p, result)[1]
  point.forEach((v, i) => close(v, clicked[i]))
})
test('all four edge wraps create two ordered surface points that follow desk travel', () => {
  const p = example()
  for (const edge of edges) {
    const wire = wrapEdge(p, p.cables[0], 0, edge)
    const clips = wire.anchors.slice(0, 2)
    assert.deepEqual(
      clips.map((a) => a.parent),
      ['desk', 'desk'],
    )
    assert.deepEqual(
      clips.map((a) => a.at[1]),
      [-41, 6],
    )
    const axis = edge === 'Left' || edge === 'Right' ? 0 : 2
    assert.equal(Math.abs(clips[0].at[axis]), axis === 0 ? 806 : 406)
    const high = route({ ...p, desk: { ...p.desk, height: 1220 } }, wire)
    close(high[1][1] - route(p, wire)[1][1], 500)
    assert.ok(projectSchema.safeParse({ ...p, cables: [wire] }).success)
  }
})
test('snap to desktop, equipment, underside and floor-side faces using the picked camera', () => {
  const p = example(),
    solids = stock(p),
    clip = p.cables[0].anchors[1]
  function locate(point: Vec, eye: 'Perspective' | 'Top' | 'Side') {
    const camera = projection(p, eye, 1200, 900)
    return snapClip(p, clip, camera, camera.point(point), solids, [])!.clip
  }
  assert.deepEqual(locate([180, 720, 60], 'Top').at, [180, 6, 60])
  assert.equal(locate([335, 758, 193], 'Top').parent, 'M02')
  assert.equal(locate([1145, 200, -100], 'Side').parent, 'P01')
  assert.deepEqual(locate([160, 679, 406], 'Perspective').at, [160, -41, 406])
})
test('independent equipment copy, cascading disconnect and undo-safe immutable data', () => {
  const p = example(),
    before = structuredClone(p)
  const mouse = p.devices.find((d) => d.id === 'M02')!
  const result = pasteDevice(p, mouse)
  const copy = result.project.devices.at(-1)!
  assert.notEqual(copy.id, mouse.id)
  assert.notDeepEqual(copy.at, mouse.at)
  copy.ports[0].name = 'Changed'
  assert.deepEqual(p, before)
  const clean = removeItem(result.project, copy.id)
  assert.deepEqual(clean.devices, p.devices)
  const withoutArm = removeItem(clean, 'A01')
  assert.ok(projectSchema.safeParse(withoutArm).success)
  assert.equal(withoutArm.cables.length, 3)
  const unplugged = removeItem(p, 'P01')
  assert.deepEqual(
    unplugged.cables.map((c) => c.id),
    ['C03'],
  )
  assert.equal(firstPort(p, 'K01')?.device, 'K01')
  assert.ok(projectSchema.safeParse(unplugged).success)
})
test('a tall tower cannot pass under a raised desk that will descend onto it', () => {
  const p = example()
  p.desk.height = p.desk.max
  const tower = p.devices.find((d) => d.kind === 'tower')!
  tower.size = [230, 800, 450]
  const pos = placeDevice(p, tower.id, [0, 0, 0]).devices.find((d) => d.id === tower.id)!.at
  assert.ok(Math.abs(pos[0]) >= 915 || Math.abs(pos[2]) >= 625)
})
test('snapshots preserve camera and ghost choices, empty selection and independent bends', () => {
  const p = example()
  p.workspace = {
    views: ['Top', 'Left', 'Side', 'Back'],
    layout: 'grid',
    focus: null,
    selected: '',
    hidden: ['desk', 'C03'],
    xray: false,
  }
  p.cables[1].bend = 'ellipse'
  assert.deepEqual(projectSchema.parse(p), p)
  assert.ok(
    !projectSchema.safeParse({ ...p, cables: [{ ...p.cables[1], bend: 'unsupported' }] }).success,
  )
})
test('snapped corners follow changed desk size and maintain their clearance', () => {
  const p = example()
  p.cables[0] = wrapEdge(p, p.cables[0], 0, 'Rear')
  const next = resized(p, { ...p.desk, depth: 900, thickness: 42 })
  const [bottom, top] = next.cables[0].anchors
  assert.deepEqual(bottom.at.slice(1), [-48, -456])
  assert.deepEqual(top.at.slice(1), [6, -456])
  assert.equal(p.cables[0].anchors[0].at[2], -406)
})
