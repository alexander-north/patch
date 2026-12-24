import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../src/example'
import { measure } from '../src/geometry'
import { shoppingList, suggestLength, purchaseLabel } from '../src/purchase'
import { setUnits } from '../src/units'
import type { Project } from '../src/model'

const rows = (p: Project) => p.cables.map((c) => ({ c, m: measure(p, c) }))

test('a suggestion covers the longest route and slack without assigning a length', () => {
  const p = example()
  const [{ c, m }] = rows(p)
  assert.equal(suggestLength(c, m), 3000)
  const unknown = { ...c, length: null }
  const result = measure(p, unknown)
  assert.equal(result.status, 'unknown')
  assert.equal(suggestLength(unknown, result), 3000)
  assert.equal(suggestLength({ ...c, slack: 2000 - m.worst }, m), 2000)
  assert.equal(suggestLength({ ...c, slack: 20000 }, m), undefined)
  assert.equal(suggestLength(c, { ...m, worst: NaN }), undefined)
})

test('the list groups matching cables and leaves out those that already fit', () => {
  const p = example()
  assert.deepEqual(
    shoppingList(p, rows(p)).map((x) => [x.connectors, x.length, x.cables]),
    [['DisplayPort to DisplayPort', 3000, ['C01']]],
  )
  p.cables.push({ ...structuredClone(p.cables[0]), id: 'C09', length: null })
  p.cables[2].length = null
  const list = shoppingList(p, rows(p))
  assert.deepEqual(list[0].cables, ['C01', 'C09'])
  assert.equal(list[1].connectors, 'USB-A to USB-C')
})

test('inch users see usual foot lengths', () => {
  const p = example()
  const [{ c, m }] = rows(p)
  setUnits('in')
  try {
    assert.equal(purchaseLabel(suggestLength(c, m)!), '10 ft')
  } finally {
    setUnits('mm')
  }
})
