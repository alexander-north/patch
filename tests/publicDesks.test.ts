import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../src/analysis'
import { measure } from '../src/geometry'
import { copyDesk, findDesk, publicDesks } from '../src/publicDesks'
import { projectSchema } from '../worker/project'

test('each public link opens its own editable, saveable setup', () => {
  const expected = { studio: [1, 1], dual: [2, 1], triple: [3, 1], shared: [2, 2] }
  assert.deepEqual(
    publicDesks.map((d) => d.slug),
    Object.keys(expected),
  )
  for (const [slug, counts] of Object.entries(expected)) {
    const sample = findDesk('#' + slug)!
    const p = copyDesk(sample)
    assert.deepEqual(projectSchema.parse(p), p)
    assert.deepEqual(
      ['monitor', 'keyboard'].map((k) => p.devices.filter((d) => d.kind === k).length),
      counts,
    )
    for (const d of p.devices) {
      if (d.kind === 'monitor') assert.equal(p.devices.find((a) => a.id === d.parent)?.kind, 'arm')
      if (d.ports.length) assert.ok(p.diagram[d.id])
    }
    p.devices[0].size[0] = -1
    p.cables[0].from.port = ''
    const fresh = copyDesk(sample)
    assert.ok(fresh.devices[0].size[0] > 0)
    assert.ok(fresh.cables[0].from.port)
  }
  assert.equal(findDesk('#editor'), undefined)
})

test('public cables have distinct endpoints and only the studio demo runs short at full travel', () => {
  const short = []
  for (const { slug, project } of publicDesks) {
    for (const wire of project.cables) {
      assert.notEqual(analyze(project, wire).status, 'conflict', wire.name)
      const m = measure(project, wire)
      assert.equal(m.currentStatus, 'fits', wire.name)
      if (m.status !== 'fits') short.push([slug, wire.id, m.status])
    }
  }
  assert.deepEqual(short, [['studio', 'C01', 'short']])
})
