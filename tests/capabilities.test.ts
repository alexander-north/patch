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
