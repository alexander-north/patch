import test from 'node:test'
import assert from 'node:assert/strict'
import { empty, stock, kinds } from '../src/example'
import { publicDesks } from '../src/publicDesks'
import { makeDevices } from '../src/modelList'
import { conflicts } from '../src/fit'
import { stock as solids } from '../src/stock'
import { fitLegs } from '../src/placement'
import { attachment, facing } from '../src/anchors'
import { heading } from '../src/geometry'
import { serializeDesk, parseDesk } from '../src/deskFile'
import type { Kind, Project } from '../src/model'

test('new equipment avoids everything already on or beside each example desk', () => {
  for (const { project } of [...publicDesks, { project: empty() }])
    for (const kind of Object.keys(kinds) as Kind[]) {
      let p: Project = project
      // Trays span most of the desk, so only one more has to fit.
      for (let i = 0; i < (kind === 'tray' ? 1 : 2); i++) {
        const row = { name: kind, kind, count: 1, existing: stock(kind, 'preview') }
        const [added] = makeDevices(p, [{ ...row, measurements: ['', '', ''] }])
        p = { ...p, devices: [...p.devices, added] }
        const hits = conflicts(p, solids(p)).filter((c) => c.a === added.id || c.b === added.id)
        assert.deepEqual(hits, [], p.name + ' ' + kind + ' ' + i)
      }
    }
})

test('legs clamped to the centre survive a save at fractional desk sizes', async () => {
  const p = empty()
  p.desk = { ...p.desk, max: p.desk.min, width: 300, depth: 250.33 }
  p.desk.legs = fitLegs(p.desk, { size: 33.02, side: 5000, end: 5000 })
  assert.deepEqual((await parseDesk(serializeDesk(p))).desk, p.desk)
})

test('equipment keeps facing the same way when it changes support', () => {
  const p = empty()
  const dock = { ...stock('dock', 'D01'), yaw: 40 }
  const hub = { ...stock('hub', 'H01', [0, 36, 0], 'Hub', 'D01'), yaw: 15 }
  p.devices = [dock, hub]
  const move = (parent: string, from: Project) => {
    const d = from.devices[1]
    const next = { ...d, parent, at: attachment(from, d, parent), ...facing(from, d, parent) }
    return { ...from, devices: [from.devices[0], next] }
  }
  const down = move('desk', p)
  assert.equal(heading(down, 'H01'), 55)
  assert.equal(heading(move('D01', down), 'H01'), 55)
  assert.deepEqual(facing(p, dock, 'floor'), {})
})
