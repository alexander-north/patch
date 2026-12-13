import test from 'node:test'
import assert from 'node:assert/strict'
import { example, end, empty } from '../src/example'
import { defaultLabel, endpoints, firstPort, newPort, searchPorts, sameEnd } from '../src/ports'
import { resolveEnd } from '../src/analysis'

test('Connect starts with the first available socket on the selected device', () => {
  const p = example()
  assert.deepEqual(firstPort(p, 'P01'), end('P01', 'p2'))
  assert.deepEqual(firstPort(p, 'D01'), end('D01', 'p3'))
  assert.deepEqual(firstPort(p, 'C01'), end('M01', 'p2'))
  assert.equal(firstPort(empty()), undefined)
})

test('search matches a device name, port name, connector or qualified ID', () => {
  const p = example()
  resolveEnd(p, end('M01', 'p2')).port!.name = 'Video input'
  const options = endpoints(p)
  for (const query of ['display HDMI', 'video input', 'M01 / p2', 'm01/p2', 'hdmi m01']) {
    assert.deepEqual(
      searchPorts(options, query).map((o) => o.end),
      [end('M01', 'p2')],
    )
  }
  assert.equal(searchPorts(options, 'workstation usb-a').length, 1)
  assert.equal(searchPorts(options, 'unmatched').length, 0)
})

test('rewiring offers free ports and current endpoint but blocks other occupied sockets', () => {
  const p = example()
  const options = endpoints(p, 'C01', end('M01'))
  const disabled = (d: string, id: string) =>
    options.find((o) => sameEnd(o.end, end(d, id)))!.disabled
  assert.equal(disabled('P01', 'p1'), undefined)
  assert.equal(disabled('P01', 'p2'), undefined)
  assert.equal(disabled('M01', 'p2'), 'Same device')
  assert.equal(disabled('P01', 'p3'), 'Used by C02')
  assert.equal(disabled('M02', 'p1'), 'Both inputs')
})

test('new port is detached until confirmed, uniquely labelled and has no inferred ratings', () => {
  const p = example()
  const device = resolveEnd(p, end('M01')).device!
  const count = device.ports.length
  const draft = newPort(device)
  assert.equal(device.ports.length, count)
  assert.ok(!device.ports.some((s) => s.id === draft.id))
  assert.equal(draft.role, 'unknown')
  assert.equal(draft.ratings, undefined)
  assert.equal(defaultLabel(device, 'HDMI'), 'HDMI 2')
  assert.equal(defaultLabel(device, '  '), 'Port')
})
