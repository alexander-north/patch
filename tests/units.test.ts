import test from 'node:test'
import assert from 'node:assert/strict'
import { formatLength, formatRun, fromInput, plain, setUnits, toInput, unitName } from '../src/units'

test('metric text matches the stored value and existing labels', () => {
  assert.equal(toInput(1600), 1600)
  assert.equal(toInput(2500, 'run'), 2.5)
  assert.equal(fromInput(2.5, 'run'), 2500)
  assert.equal(formatLength(2238.4), '2,238 mm')
  assert.equal(formatLength(0.2), '<1 mm')
  assert.equal(formatRun(2238.4), '2.24 m')
  assert.equal(plain(1599.7), '1600')
})

test('typed inches and feet come back exactly as entered', () => {
  setUnits('in')
  try {
    assert.equal(unitName('run'), 'ft')
    for (let n = 0.125; n < 120; n += 0.125) assert.equal(toInput(fromInput(n)), n)
    for (let n = 0.25; n < 50; n += 0.25) assert.equal(toInput(fromInput(n, 'run'), 'run'), n)
    // Showing and re-reading any whole millimetre stays within a hundredth.
    for (let mm = 1; mm < 3000; mm++) assert.ok(Math.abs(fromInput(toInput(mm)) - mm) < 0.02)
    assert.equal(formatLength(720), '28.3 in')
    assert.equal(formatRun(3048), '10.00 ft')
  } finally {
    setUnits('mm')
  }
})
