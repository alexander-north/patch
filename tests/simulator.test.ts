import test from 'node:test'
import assert from 'node:assert/strict'
import { screenSize } from '../src/ScreenSize'
import { support, orient } from '../src/mounts'
import { stock, empty, example } from '../src/example'
import { stock as solids } from '../src/stock'
import { freeSpace } from '../src/space'
import { separate, conflicts } from '../src/fit'
import { publicDesks } from '../src/publicDesks'
import { frameSelection, projection } from '../src/drawing'
import { dialPoint, dialAngle, equipmentDial } from '../src/Handles'
import { resizeDesk, removeItem } from '../src/editing'
import { turnDevice, placeDevice, deskParts, moved } from '../src/placement'
import { edgeGaps, atGap, footprint } from '../src/footprint'
import { world, heading, travel, measure, route } from '../src/geometry'
import { local } from '../src/anchors'
import { projectSchema } from '../worker/project'
import { targets, measurePoint, align, gridStep } from '../src/plan'
import { setUnits } from '../src/units'
import { onFace, facePosition, faces } from '../src/portFace'
import { serializeDesk, parseDesk } from '../src/deskFile'
import type { Project, Vec } from '../src/model'

function close(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-6, a + ' differs from ' + b)
}
const hits = (p: Project) => conflicts(p, solids(p))
test('all four desks are clear at their initial angles, including height travel', () => {
  for (const { project } of publicDesks) assert.deepEqual(hits(project), [], project.name)
})
test('a fixed rotation moves ports, clips and children but adds no cable sweep', () => {
  const p = example()
  const d = p.devices.find((d) => d.id === 'D01')!
  p.devices.push(stock('hub', 'H01', [30, 36, 10], 'Receiver', d.id))
  const wire = p.cables[2]
  wire.anchors = [{ id: 'clip', name: 'Clip', parent: d.id, at: [20, 15, -30] }]
  const q = turnDevice(p, d, 90)
  assert.deepEqual(projectSchema.parse(JSON.parse(JSON.stringify(q))), q)
  const [x, y, z] = world(q, 'H01', [0, 0, 0])
  close(x, d.at[0] + 10)
  close(z, d.at[2] - 30)
  close(y, p.desk.height + 36)
  const clip = route(q, wire)[1]
  close(clip[0], d.at[0] - 30)
  close(clip[2], d.at[2] - 20)
  const at = local(q, d.id, clip)
  at.forEach((n, i) => close(n, wire.anchors[0].at[i]))
  const m = measure(q, wire)
  close(m.worst, m.required!)
  assert.notEqual(m.current, measure(p, wire).current)
  assert.equal(d.yaw, undefined)
  const motion = travel(q, 'H01', [0, 0, 0])!
  close(motion.x, x)
  close(motion.z, z)
})
test('angled equipment fits with exact edge offsets, and stands include the base', () => {
  const p = empty()
  const d = stock('keyboard', 'K01', [520, 0, 310])
  p.devices = [d]
  const q = turnDevice(p, d, 45)
  const k = q.devices[0]
  close(footprint(k)[1], 566 / Math.sqrt(2))
  close(edgeGaps(q.desk, k).Front, 0)
  const moved = placeDevice(q, k.id, atGap(q.desk, k, 'Right', 50.8))
  close(edgeGaps(q.desk, moved.devices[0]).Right, 50.8)
  const screen = stock('monitor', 'M01')
  close(footprint(screen)[1], 165)
  screen.angle = 45
  close(footprint(screen)[1], 670 / Math.sqrt(2))
})
test('separating axes distinguish diagonal neighbours, exact contact and overlap', () => {
  const p = empty()
  const a = stock('keyboard', 'K01'),
    b = stock('keyboard', 'K02')
  a.yaw = b.yaw = 45
  p.devices = [a, b]
  for (const distance of [170, 146, 145.9]) {
    b.at = [distance / Math.SQRT2, 0, distance / Math.SQRT2]
    assert.equal(hits(p).length, distance < 146 ? 1 : 0)
  }
  b.at[1] = 25
  assert.deepEqual(hits(p), [])
})
test('a mid-travel collision is reported even if both limit poses are clear', () => {
  const p = empty()
  p.devices = [stock('hub', 'H01', [100, 900, 250], 'Wall hub', 'floor')]
  for (const height of [p.desk.min, p.desk.max]) {
    p.desk.height = height
    const clashes = hits(p)
    assert.equal(clashes.length, 1)
    assert.equal(clashes[0].now, false)
    p.desk.height = clashes[0].height
    assert.equal(hits(p)[0].now, true)
  }
})
test('plan ruler inverts pan and zoom, snaps to visible corners and follows units', () => {
  const p = example()
  for (const zoom of [0.55, 1, 3.5]) {
    const camera = projection(p, 'Top', 900, 580, { pan: [-31, 60], zoom }, true)
    const corner: Vec = [800, 0, 400]
    const [x, y] = camera.point(corner)
    const hit = measurePoint(camera, [x + 4, y - 2], targets(p, []))
    assert.equal(hit.name, 'Desk edge')
    close(hit.at[0], 800)
    close(hit.at[2], 400)
    const free = measurePoint(camera, [x + 4, y - 2], targets(p, ['desk']))
    close(free.at[0], 800 + 4 / camera.scale)
    close(free.at[2], 400 - 2 / camera.scale)
  }
  try {
    setUnits('in')
    close(gridStep(1), 25.4)
  } finally {
    setUnits('mm')
  }
  close(gridStep(1), 50)
})
test('alignment snaps only moving axes, ignoring hidden neighbours', () => {
  const p = empty()
  p.devices = [stock('speaker', 'S1', [-400, 0, 110]), stock('speaker', 'S2', [5, 0, 107])]
  const { guides, project } = align(p, 'S2', 1, [], [0, 0, 1])
  assert.equal(guides.length, 1)
  assert.deepEqual(project.devices[1].at, [5, 0, 110])
  assert.deepEqual(p.devices[1].at, [5, 0, 107])
  assert.deepEqual(align(p, 'S2', 1, ['S1'], [0, 0, 1]).guides, [])
})

test('external socket views use the visible left edge and round trip in each plane', () => {
  const size: Vec = [200, 80, 120]
  const expected = {
    Back: [80, 30, -60],
    Front: [-80, 30, 60],
    Left: [-100, 30, -40],
    Right: [100, 30, 40],
    Top: [-80, 80, 30],
    Bottom: [80, 0, 30],
  }
  for (const face of faces) {
    const at = onFace(face, size, 20, 30)
    assert.deepEqual(at, expected[face])
    const { u, v, inside } = facePosition(face, size, at)
    assert.deepEqual([u, v, inside], [20, 30, true])
  }
})
test('custom hardware, face offsets, a fixed desk and rotation survive file exchange', async () => {
  const p = empty()
  p.desk.max = p.desk.min
  const item = stock('box', 'X01')
  assert.equal(item.ports.length, 0)
  item.ports.push({
    id: 'hdmi',
    name: 'Display',
    connector: 'HDMI',
    role: 'in',
    at: onFace('Right', item.size, 23.5, 12.7),
  })
  p.devices = [item]
  const turned = turnDevice(p, item, 32.5)
  const actual = await parseDesk(serializeDesk(turned))
  assert.deepEqual(actual, turned)
  const point = world(turned, item.id, item.ports[0].at)
  assert.deepEqual(world(actual, item.id, actual.devices[0].ports[0].at), point)
  actual.devices.push(stock('box', 'X02'))
  assert.equal(hits(actual)[0].now, true)
})

test('find open space fits exact gaps and never mutates adjacent devices', () => {
  const p = empty()
  p.desk.width = 600
  p.desk.depth = 200
  const a = stock('box', 'X1', [-200, 0, 0]),
    b = stock('box', 'X2', [200, 0, 0]),
    c = stock('box', 'X3', [200, 0, 0])
  p.devices = [a, b, c]
  for (const d of p.devices) d.size = [200, 70, 200]
  const original = structuredClone(p)
  const moved = separate(p, c.id)!
  assert.deepEqual(moved.devices[2].at, [0, 0, 0])
  assert.equal(hits(moved).length, 0)
  assert.deepEqual(moved.devices.slice(0, 2), original.devices.slice(0, 2))
  assert.deepEqual(p, original)
  c.size = [201, 70, 200]
  assert.equal(separate(p, c.id), undefined)
})
test('free space search agrees with exhaustive grid placement for integral rectangles', () => {
  const p = empty()
  p.desk.width = 24
  p.desk.depth = 16
  const item = stock('box', 'M')
  item.size = [4, 3, 4]
  for (let i = 0; i < 30; i++) {
    const other = stock('box', 'X' + i, [((i * 7) % 23) - 11, 0, ((i * 5) % 15) - 7])
    other.size = [4, 4, 4]
    p.devices.push(other)
    const target: Vec = [(i % 11) - 4, 0, 5 - (i % 8)]
    const trial = freeSpace(p.desk, item, p.devices, target)
    let closest = Infinity
    for (let x = -10; x <= 10; x++)
      for (let z = -6; z <= 6; z++) {
        if (!p.devices.some((d) => Math.abs(x - d.at[0]) < 4 && Math.abs(z - d.at[2]) < 4))
          closest = Math.min(closest, Math.hypot(x - target[0], z - target[2]))
      }
    if (!trial) assert.equal(closest, Infinity)
    else close(Math.hypot(trial[0] - target[0], trial[2] - target[2]), closest)
  }
})

test('selection focus centres a small rotated device in every camera', () => {
  const p = example()
  const item = p.devices.find((d) => d.kind === 'dock')!
  const q = turnDevice(p, item, 37)
  for (const view of [
    'Top',
    'Perspective',
    'RearPerspective',
    'Front',
    'Back',
    'Side',
    'Left',
  ] as const) {
    const state = frameSelection(q, solids(q), item.id, view, 830, 620)
    assert.ok(state.zoom > 1)
    const camera = projection(q, view, 830, 620, state, true)
    const [x, y] = camera.point(world(q, item.id, [0, item.size[1] / 2, 0]))
    close(x, 415)
    close(y, 310)
  }
})
test('front and rear gaps include the asymmetric post of a deep display', () => {
  const p = empty()
  const screen = stock('monitor', 'M1', [0, 80, 0])
  screen.size = [640, 360, 180]
  p.devices = [screen]
  const gaps = edgeGaps(p.desk, screen)
  close(gaps.Back, 278)
  close(gaps.Front, 310)
  const atBack = placeDevice(p, screen.id, [0, 80, -900]).devices[0]
  close(edgeGaps(p.desk, atBack).Back, 0)
})

function fourLegs() {
  const p = empty()
  p.desk.max = p.desk.min
  p.desk.legs = { size: 60, side: 75, end: 45 }
  p.desk.finish = 'Walnut'
  return p
}
test('a fixed desk saves the finish and leg offsets, which resize within the top', async () => {
  const p = fourLegs()
  assert.deepEqual(await parseDesk(serializeDesk(p)), p)
  const parts = deskParts(p.desk)
  assert.equal(parts.length, 5)
  assert.deepEqual(parts[4], [695, 0, 325, 60, 685, 60])
  const small = { ...p.desk, width: 240, depth: 190 }
  assert.equal(projectSchema.safeParse({ ...p, desk: small }).success, false)
  const q = resizeDesk(p, small)
  assert.deepEqual(q.desk.legs, { size: 60, side: 60, end: 35 })
  projectSchema.parse(q)
  const adjustable = resizeDesk(q, { ...q.desk, max: 1220 })
  assert.equal(adjustable.desk.legs, undefined)
  assert.equal(projectSchema.safeParse({ ...p, desk: { ...p.desk, finish: 'unknown' } }).success, false)
})
test('a tower fits between the fixed legs and Alt bypasses magnets without bypassing contact', () => {
  const p = fourLegs()
  p.devices = [stock('tower', 'P01', [695, 0, 0])]
  assert.deepEqual(hits(p), [])
  const at = (q: Project) => q.devices[0].at
  assert.deepEqual(at(placeDevice(p, 'P01', [695, 0, 150])), [695, 0, 70])
  assert.deepEqual(at(moved(p, 'P01', undefined, [0, 0, 60])), [695, 0, 70])
  assert.deepEqual(at(moved(p, 'P01', undefined, [0, 0, 60], [], false)), [695, 0, 60])
  assert.deepEqual(at(moved(p, 'P01', undefined, [0, 0, 3000], [], false)), [695, 0, 70])
  p.devices[0].at[2] = 71
  assert.equal(hits(p).length, 1)
})
test('a diagonal tower can approach a leg until its actual side touches, including on fast drags', () => {
  const p = fourLegs()
  const d = stock('tower', 'P01', [925, 0, 95])
  d.yaw = 45
  p.devices = [d]
  assert.deepEqual(hits(p), [])
  assert.deepEqual(placeDevice(p, d.id, d.at).devices[0].at, d.at)
  const contact = 30 + 115 / Math.sqrt(2)
  for (const q of [placeDevice(p, d.id, [795, 0, 225]), moved(p, d.id, undefined, [-380, 0, 380])]) {
    const at = q.devices[0].at
    close(at[0], 695 + contact)
    close(at[2], 325 - contact)
    assert.deepEqual(hits(q), [])
    at[0] -= 0.1
    assert.ok(hits(q).length > 0)
  }
})

test('turn grip follows the rear corner and recovers the local angle on a rotated support', () => {
  const p = empty()
  const a = stock('box', 'X01'),
    b = stock('hub', 'H01', [0, a.size[1], 0], 'Hub', a.id)
  a.yaw = 57.5
  p.devices = [a, b]
  for (const angle of [-179.9, -120, -15, 0, 30, 87.5, 179]) {
    b.yaw = angle
    const camera = projection(p, 'Top', 920, 580, { zoom: 2.5, pan: [-30, 76] }, true)
    const { dial, corner, knob } = equipmentDial(p, b, camera)
    const expected = camera.point(world(p, b.id, [b.size[0] / 2, 0, -b.size[2] / 2]))
    corner.forEach((n, i) => close(n, expected[i]))
    close(Math.hypot(knob[0] - corner[0], knob[1] - corner[1]), 28)
    close(dialAngle(dial, knob), angle)
    close(dialAngle(dial, dialPoint(dial, 40)), 40)
  }
})
test('removing turned equipment preserves the heading and sockets of everything it carried', () => {
  const p = empty()
  const a = stock('box', 'X01'),
    b = stock('hub', 'H01', [40, a.size[1], 10], 'Hub', a.id)
  const child = stock('mouse', 'M01', [30, b.size[1], 1], 'Mouse', b.id)
  a.yaw = 145
  b.yaw = 75
  p.devices = [a, b, child]
  const result = removeItem(p, a.id)
  close(heading(result, b.id), -140)
  for (const d of [b, child])
    for (const port of d.ports) {
      const before = world(p, d.id, port.at)
      world(result, d.id, port.at).forEach((n, i) => close(n, before[i]))
    }
  projectSchema.parse(result)
})
test('a change in height alone preserves the current monitor pose and cable attachment points', () => {
  const p = empty(),
    screen = stock('monitor', 'M01', [480, 80, -310])
  screen.angle = 60
  p.devices = [screen]
  const q = resizeDesk(p, { ...p.desk, height: 1020 })
  assert.deepEqual(q.devices, p.devices)
  const r = removeItem({ ...example(), desk: { ...example().desk, angle: -25 } }, 'A01')
  close(heading(r, 'M01'), -25)
})

test('diagonal sizing uses the active panel and adds two bezel widths on each axis', () => {
  assert.deepEqual(screenSize(10, 4, 3, 5, false), [213.2, 162.4])
  assert.deepEqual(screenSize(10, 4, 3, 5, true), [162.4, 213.2])
  const [w, h] = screenSize(34, 3440, 1440, 8, false)
  assert.ok(Math.abs(Math.hypot(w - 16, h - 16) - 34 * 25.4) < 0.1)
})
test('stand measurements control contact, survive a mount change and round trip with the display', async () => {
  const p = empty()
  const d = stock('monitor', 'M01', [0, 80, 0])
  const arm = stock('arm', 'A01', [-500, 0, -300])
  d.stand = { width: 430, depth: 260, lift: 156 }
  p.devices = [d, arm]
  assert.equal(projectSchema.safeParse(p).success, false)
  const placed = support(p, d)
  const portrait = orient(placed, placed.devices[0])
  const display = portrait.devices[0]
  assert.deepEqual(footprint(display), [430, 260])
  assert.equal(display.at[1], 156)
  const dragged = moved(portrait, d.id, undefined, [50, 0, 800])
  assert.deepEqual(dragged.devices[0].at, [50, 156, 270])
  assert.deepEqual(hits(dragged), [])
  const mounted = support(dragged, dragged.devices[0], arm)
  assert.equal(mounted.devices[0].parent, 'A01')
  const restored = await parseDesk(serializeDesk(mounted))
  const detached = support(restored, restored.devices[0])
  assert.equal(detached.devices[0].at[1], 156)
  assert.deepEqual(detached.devices[0].stand, d.stand)
  projectSchema.parse(detached)
})

test('a detached monitor clears the unused linkage without moving the arm or keyboard', () => {
  const p = example()
  const display = p.devices.find((d) => d.id === 'M01')!
  const detached = support(p, display)
  assert.ok(hits(detached).some((c) => [c.a, c.b].includes('A01')))
  const placed = separate(detached, display.id)!
  assert.ok(placed)
  assert.deepEqual(hits(placed), [])
  assert.deepEqual(
    placed.devices.filter((d) => d.id !== display.id),
    p.devices.filter((d) => d.id !== display.id),
  )
})
