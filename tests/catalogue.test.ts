import assert from 'node:assert/strict'
import { test } from 'node:test'
import { empty, example } from '../src/example'
import {
  copyEquipment,
  parseModels,
  makeDevices,
  suggestedSize,
  validMeasurements,
} from '../src/modelList'
import { projectSchema } from '../worker/project'

test('review quantities, collapse repeats and place independent instances with stable ids', () => {
  const p = example()
  const original = structuredClone(p)
  const rows = parseModels(
    '2 × Dell S2721QS\r\n• dell   s2721qs\n2x Logitech MX Master 3S\nDell WD22TB4',
    p,
  )
  assert.deepEqual(
    rows.map((r) => [r.kind, r.count]),
    [
      ['monitor', 3],
      ['mouse', 2],
      ['dock', 1],
    ],
  )
  rows[0].source = 'https://www.dell.com/spec'
  rows[0].measurements = ['600', '350', '45']
  const devices = makeDevices(p, rows)
  assert.equal(devices.length, 6)
  assert.deepEqual(p, original)
  assert.notEqual(devices[0].id, devices[1].id)
  assert.notDeepEqual(devices[0].at, devices[1].at)
  assert.deepEqual(devices[0].size, [600, 350, 45])
  assert.equal(devices[0].ports[0].at[2], -22.5)
  assert.deepEqual(devices[1].sources, ['https://www.dell.com/spec'])
  devices[1].ports[0].at[2] = 0
  assert.equal(devices[0].ports[0].at[2], -22.5)
  assert.equal(projectSchema.safeParse({ ...p, devices: [...p.devices, ...devices] }).success, true)
})
test('prefer a project profile, preserve its dimensions and ports, allow manual replacement', () => {
  const p = example()
  const source = p.devices.find((d) => d.kind === 'monitor')!
  source.size = [550, 330, 20]
  source.sources = ['https://www.dell.com/spec']
  source.profile = 'Screen v2'
  const [row] = parseModels(source.name, p)
  assert.equal(row.existing, source)
  const [copy] = makeDevices(p, [row])
  assert.equal(copy.profile, source.profile)
  assert.deepEqual(copy.size, source.size)
  assert.deepEqual(copy.ports, source.ports)
  assert.equal(copy.parent, 'desk')
  assert.notEqual(copy.id, source.id)
  row.kind = 'laptop'
  const [replacement] = makeDevices(p, [row])
  assert.equal(replacement.kind, 'laptop')
  assert.equal(replacement.sources, undefined)
})
test('leave unknown models unassigned and reject invalid counts and dimensions', () => {
  const p = empty()
  const [row] = parseModels('Mystery item', p)
  assert.equal(row.kind, undefined)
  assert.throws(() => makeDevices(p, [row]))
  assert.throws(() => parseModels('0 x Speaker', p))
  assert.throws(() => parseModels('33 × Keyboard', p))
  row.kind = 'tower'
  row.measurements = ['0', '', '']
  assert.equal(validMeasurements(row), false)
  row.measurements = ['230', '', '']
  assert.equal(makeDevices(p, [row])[0].parent, 'floor')
})
test('offer optional metric suggestions only for clear labelled dimensions', () => {
  assert.deepEqual(suggestedSize('Dimensions (W × D × H): 12.3 × 5 × 3 cm'), [123, 30, 50])
  assert.deepEqual(suggestedSize('width: 24 cm height 81mm depth 55.5 mm'), [240, 81, 55.5])
  for (const s of [
    '500 × 200 × 40 mm',
    'W × D × H 20 × 10 × 18',
    'W x D x D 30 x 12 x 20 mm',
    'Packaging (W × D × H): 45 × 22 × 100 cm',
    'With stand (W × D × H): 50 × 40 × 20 cm',
  ])
    assert.equal(suggestedSize(s), undefined)
})
test('a pair of imported arms accepts two screens even in reverse list order', () => {
  const p = empty()
  const added = makeDevices(p, parseModels('2 x Dell S2721QS\n2 x Monitor arm', p))
  assert.equal(added[0].parent, added[2].id)
  assert.equal(added[1].parent, added[3].id)
  assert.equal(added[0].at[2], added[2].size[2])
  assert.ok(added[0].at[1] > 0)
})
test('reuse saved equipment with new placements and independent copies of confirmed data', () => {
  const source = example()
  const monitor = source.devices.find((d) => d.kind === 'monitor')!
  const arm = source.devices.find((d) => d.kind === 'arm')!
  arm.angle = 45
  monitor.sources = ['https://www.dell.com/spec']
  monitor.profile = 'Manual · v2'
  monitor.ports[0].ratings = { powerW: 90 }
  const original = structuredClone(source)
  const target = empty()
  const devices = copyEquipment(target, [monitor, arm, monitor])
  assert.equal(devices[0].parent, devices[1].id)
  assert.equal(devices[1].angle, undefined)
  assert.equal(devices[2].parent, 'desk')
  assert.notEqual(devices[0].id, devices[2].id)
  assert.equal(devices[0].profile, monitor.profile)
  assert.deepEqual(devices[0].sources, monitor.sources)
  assert.deepEqual(devices[0].ports, monitor.ports)
  assert.equal(projectSchema.safeParse({ ...target, devices }).success, true)
  devices[0].ports[0].ratings!.powerW = 0
  assert.equal(devices[2].ports[0].ratings!.powerW, 90)
  assert.deepEqual(source, original)
  assert.equal(target.cables.length, 0)
  assert.throws(() => copyEquipment(target, Array(257).fill(monitor)))
})
