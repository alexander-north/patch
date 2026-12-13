import test from 'node:test'
import assert from 'node:assert/strict'
import { compareRatings, hasValues, setRating, verdictText } from '../src/capabilities'
import { example } from '../src/example'
import { resolveEnd } from '../src/analysis'
import { measure } from '../src/geometry'
import { projectSchema } from '../worker/project'

function setup() {
  const p = example()
  const c = p.cables[0]
  const a = resolveEnd(p, c.from).port!
  const b = resolveEnd(p, c.to).port!
  // This fixture exercises manually entered values without the stock assumptions.
  delete c.ratings
  delete c.needs
  delete a.ratings
  delete b.ratings
  return { p, c, a, b }
}

test('unrated links retain unknowns regardless of matching connectors or adequate reach', () => {
  const { p, c, a, b } = setup()
  assert.equal(a.connector, b.connector)
  assert.equal(measure(p, c).currentStatus, 'fits')
  const missing = compareRatings(p, c)
  assert.ok(missing.every((check) => check.verdict === 'unknown' && !hasValues(check)))
  c.needs = { dataGbps: 5 }
  const check = compareRatings(p, c).find((row) => row.key === 'dataGbps')!
  assert.equal(check.requested, '5 Gbps')
  assert.equal(check.verdict, 'unknown')
  assert.match(check.evidence.join(' '), /P01\/p1, C01, M01\/p1/)
})

test('data and power limits remain independent, including when one value is missing', () => {
  const { p, c, a, b } = setup()
  c.needs = { dataGbps: 10, powerW: 60 }
  c.ratings = { dataGbps: 5, powerW: 100 }
  a.ratings = { powerW: 60 }
  b.ratings = { dataGbps: 10, powerW: 90 }
  const checks = compareRatings(p, c)
  const data = checks.find((row) => row.key === 'dataGbps')!
  const power = checks.find((row) => row.key === 'powerW')!
  assert.equal(power.verdict, 'matches')
  assert.equal(data.verdict, 'limited')
  assert.match(data.evidence.join(' '), /Below requirement at C01/)
  assert.match(data.evidence.join(' '), /Missing rating at P01\/p1/)
  assert.deepEqual(
    data.values.map((v) => v.value),
    [undefined, '5 Gbps', '10 Gbps'],
  )
  c.ratings.dataGbps = 10
  assert.equal(compareRatings(p, c).find((r) => r.key === 'dataGbps')!.verdict, 'unknown')
  a.ratings.dataGbps = 10
  b.ratings.powerW = 0
  const revised = compareRatings(p, c)
  assert.equal(revised.find((r) => r.key === 'dataGbps')!.verdict, 'matches')
  assert.match(revised.find((r) => r.key === 'powerW')!.evidence[0], /M01\/p1/)
})

test('mode matches include requested depth and compression, without assuming a different mode is unsupported', () => {
  const { p, c, a, b } = setup()
  c.needs = { mode: '3840 × 2160 at 144 Hz', displayNote: '10 bpc with DSC' }
  c.ratings = { ...c.needs }
  a.ratings = { mode: '3840 × 2160 at 240 Hz', displayNote: '10 bpc with DSC' }
  b.ratings = { mode: '3840 × 2160 at 144 Hz' }
  const display = () => compareRatings(p, c).find((row) => row.key === 'mode')!
  assert.equal(display().verdict, 'unknown')
  assert.match(display().evidence.join(' '), /Different entry at P01\/p1/)
  assert.match(display().evidence.join(' '), /Missing rating at M01\/p1/)
  a.ratings = { ...c.needs }
  b.ratings.displayNote = '8 bpc without DSC'
  assert.equal(display().verdict, 'unknown')
  b.ratings.displayNote = '  10 BPC   with DSC  '
  assert.equal(display().verdict, 'matches')
  c.needs = { displayNote: '10 bpc with DSC' }
  assert.equal(display().verdict, 'unknown')
  c.needs = { mode: c.ratings.mode }
  assert.ok(display().evidence.includes('Depth and compression unchecked.'))
  assert.equal(verdictText(display()), 'Mode only')
  b.ratings.displayNote = '8 bpc without DSC'
  assert.equal(display().verdict, 'unknown')
})

test('optional fields clear independently and keep a genuine zero value through a saved revision', () => {
  const { p, c, a } = setup()
  a.ratings = setRating(undefined, 'powerW', '0')
  c.ratings = setRating(undefined, 'powerW', '20')
  c.ratings = setRating(c.ratings, 'dataGbps', '2.5')
  c.needs = setRating(undefined, 'powerW', '10')
  const saved = projectSchema.parse(JSON.parse(JSON.stringify(p)))
  assert.deepEqual(saved.cables[0].ratings, { powerW: 20, dataGbps: 2.5 })
  assert.equal(
    compareRatings(saved, saved.cables[0]).find((r) => r.key === 'powerW')!.verdict,
    'limited',
  )
  assert.equal(verdictText(compareRatings(p, c).find((r) => r.key === 'dataGbps')!), 'No request')
  assert.deepEqual(setRating(c.ratings, 'dataGbps', ''), { powerW: 20 })
  assert.equal(setRating(a.ratings, 'powerW', ' '), undefined)
  assert.equal(setRating(a.ratings, 'powerW', '-1'), a.ratings)
  assert.equal(setRating(a.ratings, 'powerW', 'Infinity'), a.ratings)
})

test('a data request follows the explicit upstream path even with reversed drawing order', () => {
  const p = example()
  const [unused, upstream, keyboard] = p.cables
  keyboard.needs = { dataGbps: 5, powerW: 10 }
  for (const wire of [keyboard, upstream]) {
    wire.ratings = { dataGbps: 5, powerW: 10 }
    for (const end of [wire.from, wire.to]) resolveEnd(p, end).port!.ratings = { ...wire.ratings }
  }
  upstream.ratings = { dataGbps: 1, powerW: 0 }
  unused.ratings = { dataGbps: 0 }
  const data = () => compareRatings(p, keyboard).find((r) => r.key === 'dataGbps')!
  assert.equal(data().verdict, 'limited')
  assert.deepEqual(
    data().values.map((v) => v.label),
    ['K01/p1', 'C03', 'D01/p2', 'D01/p1', 'C02', 'P01/p3'],
  )
  assert.match(data().evidence.join(' '), /Below requirement at C02/)
  assert.equal(compareRatings(p, keyboard).find((r) => r.key === 'powerW')!.verdict, 'matches')
  ;[keyboard.from, keyboard.to] = [keyboard.to, keyboard.from]
  ;[upstream.from, upstream.to] = [upstream.to, upstream.from]
  assert.equal(data().verdict, 'limited')
  upstream.ratings = { dataGbps: 5 }
  assert.equal(data().verdict, 'matches')
  resolveEnd(p, upstream.to).port!.ratings = undefined
  assert.equal(data().verdict, 'unknown')
  assert.match(data().evidence.join(' '), /Missing rating at P01\/p3/)
})

test('do not infer USB forwarding from a model name, an unrelated socket or a missing uplink', () => {
  const p = example()
  const [, upstream, keyboard] = p.cables
  keyboard.needs = keyboard.ratings = { dataGbps: 5 }
  for (const end of [keyboard.from, keyboard.to]) resolveEnd(p, end).port!.ratings = { dataGbps: 5 }
  upstream.ratings = { dataGbps: 1 }
  function incomplete() {
    const row = compareRatings(p, keyboard).find((r) => r.key === 'dataGbps')!
    assert.equal(row.verdict, 'unknown')
    assert.equal(row.values.length, 3)
    assert.match(row.evidence.join(' '), /host path unconfirmed/)
  }
  const port = resolveEnd(p, upstream.from).port!
  port.connector = 'HDMI'
  incomplete()
  port.connector = 'USB-C'
  const dock = resolveEnd(p, keyboard.from).device!
  dock.profile = 'Other dock'
  incomplete()
  dock.profile = 'Generic Dock v1'
  p.cables.splice(1, 1)
  incomplete()
})
