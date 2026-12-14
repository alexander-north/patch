import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import app from '../worker/index'

const origin = 'https://patch.example'
function setup() {
  const env: Record<string, unknown> = { APP_ORIGIN: origin }
  let now = 0
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'))
  for (const { name, simple } of config.ratelimits) {
    const counts = new Map<string, number>()
    env[name] = {
      limit: async ({ key }: RateLimitOptions) => {
        const id = Math.floor(now / simple.period) + ':' + key
        const n = (counts.get(id) ?? 0) + 1
        counts.set(id, n)
        return { success: n <= simple.limit }
      },
    }
  }
  return {
    env,
    reset: () => {
      now += 60
    },
    request: (path: string, method = 'GET', ip = '192.0.2.1') =>
      app.request(origin + path, { method, headers: { Origin: origin, 'CF-Connecting-IP': ip } }, env),
  }
}

test('Patch limits bursts without blocking other clients, login callbacks or normal recovery', async () => {
  const { request, reset } = setup()
  for (let i = 0; i < 10; i++) assert.equal((await request('/api/lookup', 'POST')).status, 401)
  const denied = await request('/api/lookup', 'POST')
  assert.equal(denied.status, 429)
  assert.equal(denied.headers.get('Retry-After'), '60')
  assert.match(denied.headers.get('Cache-Control')!, /no-store/)
  assert.equal((await request('/api/lookup', 'POST', '192.0.2.2')).status, 401)
  for (let i = 0; i < 10; i++) assert.equal((await request('/auth/login?prompt=invalid')).status, 400)
  assert.equal((await request('/auth/login')).status, 429)
  assert.notEqual((await request('/auth/callback')).status, 429)
  reset()
  assert.equal((await request('/api/lookup', 'POST')).status, 401)
})

test('project paths share a write allowance and gallery reads use their own bucket', async () => {
  const { request } = setup()
  for (let i = 0; i < 30; i++) assert.equal((await request('/api/projects/' + i, 'PUT')).status, 401)
  assert.equal((await request('/api/projects', 'POST')).status, 429)
  for (let i = 0; i < 180; i++) assert.equal((await request('/api/me')).status, 200)
  assert.equal((await request('/api/projects')).status, 429)
  assert.equal((await request('/')).status, 404)
})

test('limiter failures stop sensitive work before any provider call', async (t) => {
  const { request, env } = setup()
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('unexpected fetch')
  })
  env.PATCH_SENSITIVE = {
    limit: async () => {
      throw Error('offline')
    },
  }
  for (const [path, method] of [
    ['/auth/login', 'GET'],
    ['/api/lookup', 'POST'],
  ]) {
    const response = await request(path, method)
    assert.equal(response.status, 503)
    assert.equal(response.headers.get('Retry-After'), '60')
  }
  assert.equal(fetchMock.mock.calls.length, 0)
})
