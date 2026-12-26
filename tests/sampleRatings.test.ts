import test from 'node:test'
import assert from 'node:assert/strict'
import { compareRatings, setRating } from '../src/capabilities'
import { cable, end, example, kinds, stock } from '../src/example'
import type { Kind } from '../src/model'
import { copyDesk, publicDesks } from '../src/publicDesks'
import { readSampleLabels, sampleCable } from '../src/sampleRatings'
import { projectSchema } from '../worker/project'

test('each stock part has its own relevant samples and mechanical parts stay passive', () => {
  for (const kind of Object.keys(kinds) as Kind[]) {
    const part = stock(kind, 'D')
    if (kind === 'tray' || kind === 'arm' || kind === 'box') assert.equal(part.ports.length, 0)
    else {
      assert.ok(part.ports.length)
      for (const port of part.ports) assert.ok(port.ratings?.sample && port.ratings.powerW != null)
    }
  }
  const screen = stock('monitor', 'M')
  assert.equal(screen.ports.find((port) => port.connector === 'DisplayPort')?.ratings?.powerW, 0)
  assert.equal(screen.ports.find((port) => port.id === 'power')?.ratings?.powerW, 30)
  screen.ports[0].ratings!.powerW = 17
  assert.equal(stock('monitor', 'N').ports[0].ratings?.powerW, 0)
})

test('every example connection has a checked sample requirement and independently editable capacity', () => {
  for (const desk of publicDesks) {
    const p = projectSchema.parse(copyDesk(desk))
    for (const c of p.cables) {
      assert.ok(c.needs?.sample && c.ratings?.sample)
      assert.notEqual(c.needs, c.ratings)
      const checks = compareRatings(p, c).filter((x) => x.requested)
      assert.ok(checks.length > 0)
      for (const row of checks) {
        assert.equal(row.verdict, 'matches')
        assert.match(row.evidence.join(' '), /sample values/)
      }
    }
  }
})

test('new connections work in either direction, retain custom values and respect cleared sockets', () => {
  const p = example()
  const c = cable('test', 'Keyboard', end('K01'), end('D01', 'p2'))
  const result = sampleCable(p, c)
  assert.equal(result.needs?.dataGbps, 0.012)
  assert.equal(result.ratings?.dataGbps, 0.48)
  assert.equal(result.ratings?.powerW, 2.5)
  assert.equal(setRating({ sample: true, powerW: 0 }, 'powerW', ''), undefined)
  const custom = { ...c, ratings: { powerW: 0 } }
  assert.equal(sampleCable(p, custom), custom)
  delete p.devices.find((d) => d.id === 'K01')!.ports[0].ratings
  assert.equal(sampleCable(p, c), c)
})

test('old sample labels stay identifiable after save, explicit edits and clears survive reopening', () => {
  const p = example()
  const c = p.cables[0]
  c.name += ' · Sample'
  delete c.needs!.sample
  delete c.ratings!.sample
  const port = p.devices.find((d) => d.id === 'M01')!.ports[0]
  port.name += ' · Sample'
  delete port.ratings!.sample
  readSampleLabels(p)
  assert.equal(c.name, 'DisplayPort')
  assert.ok(c.needs?.sample && c.ratings?.sample && port.ratings?.sample)
  c.ratings = { powerW: 0 }
  delete c.needs
  const saved = readSampleLabels(projectSchema.parse(p))
  assert.deepEqual(saved.cables[0].ratings, { powerW: 0 })
  assert.equal(saved.cables[0].needs, undefined)
})

test('packed display samples split into separate fields on reopening, edited values stay put', () => {
  const p = example()
  const c = p.cables[0]
  const old = { mode: '2560 × 1440 at 60 Hz', displayNote: '8 bpc RGB, no DSC', sample: true as const }
  c.needs = { ...old }
  c.ratings = { ...old, mode: '3840 × 2160 at 60 Hz' }
  readSampleLabels(p)
  assert.deepEqual(c.needs, {
    mode: '2560 × 1440',
    refreshHz: 60,
    depthBpc: 8,
    compression: 'No DSC',
    displayNote: 'RGB',
    sample: true,
  })
  assert.equal(c.ratings.mode, '3840 × 2160 at 60 Hz')
})
