import test from 'node:test'
import assert from 'node:assert/strict'
import { layout, moveSymbols, emphasis, socketKey, socketUses } from '../src/diagram'
import { measure } from '../src/geometry'
import { example } from '../src/example'

test('dragging a symbol leaves the shared physical model and reach unchanged', () => {
  const p = example()
  const metrics = p.cables.map((c) => measure(p, c))
  const next = moveSymbols(p, [{ id: 'P01', position: { x: 160, y: -120 } }])
  assert.notEqual(next.diagram, p.diagram)
  assert.deepEqual(next.diagram.P01, [160, -120])
  assert.equal(next.devices, p.devices)
  assert.equal(next.cables, p.cables)
  assert.equal(next.desk, p.desk)
  assert.deepEqual(
    next.cables.map((c) => measure(next, c)),
    metrics,
  )
})

test('devices with no saved coordinates keep their fallback positions after dragging a neighbour', () => {
  const p = example()
  p.diagram = {}
  const before = layout(p)
  const after = layout(moveSymbols(p, [{ id: before[0].device.id, position: { x: 5, y: 5 } }]))
  assert.ok(before.every((s) => s.device.ports.length))
  assert.deepEqual(after.slice(1), before.slice(1))
})

test('studio desk traces keyboard host via the dock without inventing a USB stage count', () => {
  const p = example()
  const keyboard = emphasis(p, 'K01')
  assert.deepEqual(keyboard.cables, new Set(['C02', 'C03']))
  assert.deepEqual(keyboard.devices, new Set(['K01', 'D01', 'P01']))
  assert.match(keyboard.message, /topology unverified/)
  const dock = emphasis(p, 'D01')
  assert.deepEqual(dock.devices, new Set(['K01']))
  assert.deepEqual(dock.cables, new Set(['C02', 'C03']))
  const sockets = socketUses(p, dock.cables)
  assert.equal(sockets.get(socketKey({ device: 'K01', port: 'p1' }))?.active, true)
  assert.equal(sockets.get(socketKey({ device: 'P01', port: 'p1' }))?.active, false)
  assert.equal(sockets.get(socketKey({ device: 'D01', port: 'p2' }))?.id, 'C03')
  assert.equal(sockets.has(socketKey({ device: 'D01', port: 'p3' })), false)
})
