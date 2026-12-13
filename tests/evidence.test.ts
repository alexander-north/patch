import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { example } from '../src/example'
import { traceHost, affectedByDisconnect, resolveEnd } from '../src/analysis'
import { compareRatings } from '../src/capabilities'
import Schedule from '../src/Schedule'
import { projectSchema } from '../worker/project'

test('display conditions round trip and a mismatched refresh rate is unconfirmed in the packet', () => {
  const p = example()
  const c = p.cables[0]
  const need = { mode: '3840 × 2160', refreshHz: 144, depthBpc: 10, compression: 'DSC' }
  c.needs = need
  c.ratings = need
  resolveEnd(p, c.from).port!.ratings = need
  resolveEnd(p, c.to).port!.ratings = need
  assert.equal(compareRatings(p, c)[0].verdict, 'matches')
  c.ratings = { ...need, refreshHz: 60 }
  const project = projectSchema.parse(JSON.parse(JSON.stringify(p)))
  const check = compareRatings(project, project.cables[0])[0]
  assert.equal(check.verdict, 'unknown')
  assert.match(check.evidence.join(' '), /C01 \(refresh rate\)/)
  const print = renderToStaticMarkup(createElement(Schedule, { project, sheets: ['schedule'] }))
  assert.match(print, /144 Hz · 10 bpc · DSC/)
  assert.match(print, /60 Hz/)
  assert.match(print, /Unconfirmed/)
})

test('a documented port path determines hub depth without inferring forwarding from adjacent sockets', () => {
  const p = example(),
    dock = p.devices.find((d) => d.id === 'D01')!
  const start = { device: 'K01', port: 'p1' }
  const path = () => traceHost(p, start).hosts[0]
  assert.equal(path().exact, false)
  dock.profile = 'User profile'
  assert.equal(path(), undefined)
  const port = dock.ports.find((s) => s.id === 'p2')!
  port.forwardsTo = { port: 'p1', hubStages: 2 }
  assert.equal(path().minHubs, 2)
  assert.equal(path().exact, true)
  assert.deepEqual(affectedByDisconnect(p, 'D01').devices, ['K01'])
  projectSchema.parse(p)
  port.forwardsTo = null
  assert.equal(path(), undefined)
  port.forwardsTo = { port: 'missing' }
  assert.equal(projectSchema.safeParse(p).success, false)
})
