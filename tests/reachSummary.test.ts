import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { example } from '../src/example'
import { atWorst } from '../src/arms'
import { measure } from '../src/geometry'
import { ReachSummary } from '../src/ui'

test('Studio C01 separates current reach from sampled travel, including service slack', () => {
  const p = example()
  const [c] = p.cables
  const check = (now: string, travel: string) => {
    const m = measure(p, c)
    const text = renderToStaticMarkup(createElement(ReachSummary, { m })).replace(/<[^>]+>/g, '')
    assert.equal(text, 'Now ' + now + ' Full travel ' + travel)
    return m
  }
  assert.equal(Math.round(check('Fits', 'Short').currentMargin!), 112)
  p.desk.height = 1220
  const high = check('Short', 'Short')
  assert.equal(Math.round(high.current - c.length!), 172)
  assert.equal(Math.round(-high.currentMargin!), 322)
  const peak = measure(atWorst(p, high), c)
  assert.equal(Math.round(peak.current), 2688)
  assert.equal(Math.round(peak.current + c.slack), 2838)
  c.length = 3000
  assert.equal(Math.round(check('Fits', 'Fits').margin!), 162)
  p.desk.height = 720
  c.length = 2750
  check('Fits', 'Tight')
  c.length = null
  check('Unknown', 'Unknown')
})
