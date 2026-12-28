import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { Hono } from 'hono'
import { generateKeyPair, exportJWK, SignJWT } from 'jose'
import api, { type Bindings } from '../worker/api'
import lookup from '../worker/lookup'
import { example } from '../src/example'
import { slide } from '../src/mounts'
import type { Project } from '../src/model'

// Execute the production migration and queries in SQLite, adapting only D1's result shape.
function database(sql: DatabaseSync) {
  sql.exec(readFileSync(new URL('../migrations/0001_patch.sql', import.meta.url), 'utf8'))
  sql.exec(readFileSync(new URL('../migrations/0002_lookup.sql', import.meta.url), 'utf8'))
  return {
    prepare(query: string) {
      const statement = sql.prepare(query)
      let values: SQLInputValue[] = []
      return {
        bind(...params: SQLInputValue[]) {
          values = params
          return this
        },
        async run() {
          return { meta: statement.run(...values) }
        },
        async first() {
          return statement.get(...values) ?? null
        },
        async all() {
          return { results: statement.all(...values) }
        },
      }
    },
    async batch(ops: { run: () => Promise<unknown> }[]) {
      sql.exec('BEGIN')
      try {
        const results = []
        for (const op of ops) results.push(await op.run())
        sql.exec('COMMIT')
        return results
      } catch (e) {
        sql.exec('ROLLBACK')
        throw e
      }
    },
  } as unknown as D1Database
}

const project: Project = {
  version: 1,
  name: 'Test desk',
  diagram: { pc: [21, 44] },
  desk: {
    width: 1800,
    height: 750,
    min: 600,
    max: 1200,
    thickness: 30,
    depth: 800,
    angle: 0,
  },
  devices: [
    {
      id: 'pc',
      name: 'PC',
      parent: 'floor',
      at: [0, 0, 0],
      kind: 'tower',
      size: [250, 400, 350],
      ports: [
        {
          id: 'dp',
          name: 'DisplayPort',
          connector: 'DP',
          role: 'out',
          at: [0, 345, -160],
        },
      ],
    },
    {
      id: 'lcd',
      name: 'Screen',
      parent: 'desk',
      at: [0, 0, 0],
      kind: 'monitor',
      size: [500, 350, 30],
      ports: [
        {
          id: 'dp',
          name: 'DisplayPort',
          connector: 'DP',
          role: 'in',
          at: [0, 15, -15],
        },
      ],
    },
  ],
  cables: [
    {
      id: 'C01',
      name: 'Display cable',
      from: { device: 'pc', port: 'dp' },
      to: { device: 'lcd', port: 'dp' },
      anchors: [{ id: 'A1', name: 'Clip', parent: 'desk', at: [15, -30, -80] }],
      length: null,
      slack: 150,
    },
  ],
}

const origin = 'https://planner.example'
const issuer = 'https://accounts.example/auth'
const app = new Hono<{ Bindings: Bindings }>()
app.route('/', api)
app.route('/', lookup)
async function setup(t: TestContext, search?: (init: RequestInit) => Response) {
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  const env: Bindings = {
    DB: database(sql),
    APP_ORIGIN: origin,
    ISSUER: issuer,
    CLIENT_ID: 'test',
    CLIENT_SECRET: 'sample',
    SESSION_SECRET: 'A'.repeat(43),
  }
  const { privateKey, publicKey } = await generateKeyPair('EdDSA')
  const jwk = await exportJWK(publicKey)
  let nonce = '',
    challenge = '',
    subject = 'owner'
  const fetchMock = t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    assert.equal(init.redirect, 'manual')
    if (input === 'https://api.perplexity.ai/search' && search) return search(init)
    if (input === issuer + '/.well-known/openid-configuration')
      return Response.json({
        issuer,
        authorization_endpoint: issuer + '/authorize',
        token_endpoint: issuer + '/token',
        jwks_uri: issuer + '/keys',
      })
    if (input === issuer + '/keys') return Response.json({ keys: [jwk] })
    assert.equal(input, issuer + '/token')
    assert.equal(init.method, 'POST')
    assert.equal(new Headers(init.headers).get('authorization'), 'Basic ' + btoa('test:sample'))
    const params = new URLSearchParams(String(init.body))
    assert.equal(params.get('redirect_uri'), origin + '/auth/callback')
    assert.equal(
      createHash('sha256').update(params.get('code_verifier')!).digest('base64url'),
      challenge,
    )
    const token = await new SignJWT({ nonce })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer(issuer)
      .setSubject(subject)
      .setAudience('test')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey)
    return Response.json({ id_token: token })
  })
  async function request(url: string, cookie = '', method = 'GET', data?: unknown, from = origin) {
    return app.request(
      origin + url,
      {
        method,
        headers: { cookie, origin: from, 'content-type': 'application/json' },
        body: JSON.stringify(data),
      },
      env,
    )
  }
  async function start(user = 'owner') {
    subject = user
    const response = await request('/auth/login?prompt=login')
    assert.equal(response.status, 302)
    assert.match(response.headers.get('cache-control')!, /no-store/)
    const url = new URL(response.headers.get('location')!)
    assert.equal(url.origin + url.pathname, issuer + '/authorize')
    assert.equal(url.searchParams.get('prompt'), 'login')
    assert.equal(url.searchParams.get('scope'), 'openid')
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
    challenge = url.searchParams.get('code_challenge')!
    nonce = url.searchParams.get('nonce')!
    const browser = response.headers.get('set-cookie')!.split(';')[0]
    return {
      browser,
      callback: '/auth/callback?code=sample&state=' + url.searchParams.get('state'),
    }
  }
  async function login(user = 'owner') {
    const { browser, callback } = await start(user)
    const response = await request(callback, browser)
    assert.equal(response.headers.get('location'), '/?auth=ok')
    const cookie = response.headers.getSetCookie().find((s) => s.startsWith('__Host-patch-session='))!
    for (const attr of ['HttpOnly', 'Secure', 'Path=/', 'SameSite=Lax']) assert.ok(cookie.includes(attr))
    return cookie.split(';')[0]
  }
  return {
    sql,
    env,
    request,
    start,
    login,
    fetchMock,
    wrongNonce: () => {
      nonce = 'different'
    },
  }
}

test('OIDC binds browser, state and nonce, rejects replay, expires and revokes sessions', async (t) => {
  const { request, sql, start, login, fetchMock, wrongNonce } = await setup(t)
  assert.deepEqual(await (await request('/api/me')).json(), { user: null })
  const { browser, callback } = await start()
  for (const [url, token] of [
    [callback, ''],
    [callback + 'x', browser],
    [callback + '&state=duplicate', browser],
  ]) {
    const denied = await request(url, token)
    assert.equal(denied.headers.get('location'), '/?auth=error')
  }
  assert.equal(fetchMock.mock.callCount(), 1)
  wrongNonce()
  const denied = await request(callback, browser)
  assert.equal(denied.headers.get('location'), '/?auth=error')
  assert.equal(
    denied.headers.getSetCookie().some((s) => s.startsWith('__Host-patch-session=')),
    false,
  )
  const count = fetchMock.mock.callCount()
  await request(callback, browser)
  assert.equal(fetchMock.mock.callCount(), count)
  const cookie = await login()
  const before = (await (await request('/api/me', cookie)).json()) as {
    user: { id: string }
  }
  assert.ok(before.user.id)
  assert.equal(
    (await request('/auth/logout', cookie, 'POST', undefined, 'https://elsewhere.example')).status,
    403,
  )
  assert.deepEqual(await (await request('/api/me', cookie)).json(), before)
  assert.equal((await request('/auth/logout', cookie, 'POST')).status, 200)
  assert.deepEqual(await (await request('/api/me', cookie)).json(), {
    user: null,
  })
  const fresh = await login()
  assert.deepEqual(await (await request('/api/me', fresh)).json(), before)
  sql.exec('UPDATE sessions SET expires=0')
  assert.deepEqual(await (await request('/api/me', fresh)).json(), {
    user: null,
  })
})

test('OIDC rejects the entire reviewer_ namespace before creating users or sessions', async (t) => {
  const { start, request, sql, login } = await setup(t)
  const existing = await login('reviewerX_normal')
  const before = await (await request('/api/me', existing)).json()
  for (const subject of ['reviewer_', 'reviewer_demo', 'reviewer_any.other-suffix']) {
    const { callback, browser } = await start(subject)
    const response = await request(callback, browser + '; ' + existing)
    assert.equal(response.headers.get('location'), '/?auth=error')
    assert.ok(!response.headers.getSetCookie().some((v) => v.startsWith('__Host-patch-session=')))
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM signins').get()!.n, 0)
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM users').get()!.n, 1)
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM sessions').get()!.n, 1)
    assert.deepEqual(await (await request('/api/me', existing)).json(), before)
  }
})

test('existing sessions check the stored XAuth subject and expose only the local owner ID', async (t) => {
  const { request, login, sql, fetchMock } = await setup(t)
  const normal = await login('user_reviewer_demo')
  const legacy = await login('legacy')
  const owner = sql.prepare('SELECT id FROM users WHERE subject=?').get('user_reviewer_demo')!
  sql.prepare('UPDATE users SET subject=? WHERE subject=?').run('reviewer_legacy', 'legacy')
  const calls = fetchMock.mock.callCount()
  assert.deepEqual(await (await request('/api/me', legacy)).json(), { user: null })
  assert.equal((await request('/api/projects', legacy)).status, 401)
  assert.equal((await request('/api/projects', legacy, 'POST', { project })).status, 401)
  assert.equal((await request('/api/lookup', legacy, 'POST', { model: 'Test' })).status, 401)
  assert.equal(fetchMock.mock.callCount(), calls)
  assert.deepEqual(await (await request('/api/me', normal)).json(), { user: { id: owner.id } })
  assert.equal((await request('/api/projects', normal)).status, 200)
  assert.equal((await request('/auth/logout', legacy, 'POST')).status, 200)
})

test('sessions require the exact configured issuer even when another issuer has the same subject', async (t) => {
  const { request, login, env, sql } = await setup(t)
  const cookie = await login('same-subject')
  const owner = sql.prepare('SELECT id FROM users WHERE issuer=?').get(issuer)!
  const me = async () => (await request('/api/me', cookie)).json()
  assert.deepEqual(await me(), { user: { id: owner.id } })
  sql
    .prepare('INSERT INTO users(id,issuer,subject) VALUES(?,?,?)')
    .run('different-owner', issuer + '/', 'same-subject')
  for (const other of [issuer + '/', issuer + '/other', issuer.toUpperCase()]) {
    env.ISSUER = other
    assert.deepEqual(await me(), { user: null })
    assert.equal((await request('/api/projects', cookie)).status, 401)
  }
  env.ISSUER = issuer
  assert.deepEqual(await me(), { user: { id: owner.id } })
  assert.equal((await request('/api/projects', cookie)).status, 200)
})

test('OIDC and existing sessions accept 255 characters and reject longer subjects', async (t) => {
  const { start, request, login, sql } = await setup(t)
  const subject = 's'.repeat(255)
  const cookie = await login(subject)
  assert.equal((await request('/api/projects', cookie)).status, 200)
  const longer = subject + 's'
  const { callback, browser } = await start(longer)
  const response = await request(callback, browser)
  assert.equal(response.headers.get('location'), '/?auth=error')
  assert.ok(!response.headers.getSetCookie().some((v) => v.startsWith('__Host-patch-session=')))
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM users').get()!.n, 1)
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM sessions').get()!.n, 1)
  sql.prepare('UPDATE users SET subject=? WHERE subject=?').run(longer, subject)
  assert.deepEqual(await (await request('/api/me', cookie)).json(), { user: null })
  assert.equal((await request('/api/projects', cookie)).status, 401)
})

test('project snapshots survive sign-in, writes require ownership and a matching revision', async (t) => {
  const { request, login, sql } = await setup(t)
  const list = '/api/projects'
  assert.equal((await request(list)).status, 401)
  const owner = await login()
  const other = await login('second')
  assert.equal(
    (await request(list, owner, 'POST', { project }, 'https://elsewhere.example')).status,
    403,
  )
  const create = await request(list, owner, 'POST', { project })
  assert.equal(create.status, 201)
  const { id, revision } = (await create.json()) as {
    id: string
    revision: number
  }
  assert.equal(revision, 1)
  const target = list + '/' + id
  assert.deepEqual(await (await request(list, other)).json(), { projects: [] })
  assert.equal((await request(target, other)).status, 404)
  assert.equal((await request(target, other, 'PUT', { revision, project })).status, 404)
  assert.deepEqual(await (await request(target, owner)).json(), {
    id,
    revision,
    project,
  })
  const update = {
    ...project,
    name: 'Second revision',
    workspace: {
      layout: 'grid',
      focus: 3,
      views: ['Perspective', 'RearPerspective', 'Front', 'Back'],
      xray: true,
      selected: 'desk',
    },
  }
  const saved = await request(target, owner, 'PUT', {
    revision,
    project: update,
  })
  assert.deepEqual(await saved.json(), { id, revision: 2 })
  const history = target + '/revisions'
  assert.equal((await request(history, other)).status, 404)
  assert.equal((await request(target + '?revision=1', other)).status, 404)
  assert.equal((await request(target + '?revision=1', owner)).status, 200)
  assert.equal((await request(target + '?revision=3', owner)).status, 404)
  assert.equal((await request(target + '?revision=bad', owner)).status, 404)
  const versions = (await (await request(history, owner)).json()) as {
    revisions: { revision: number }[]
  }
  assert.deepEqual(
    versions.revisions.map((v) => v.revision),
    [2, 1],
  )
  assert.deepEqual(await (await request(target + '?revision=1', owner)).json(), {
    id,
    revision: 1,
    project,
  })
  assert.equal((await request(target, owner, 'PUT', { revision, project })).status, 409)
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM revisions').get()?.n, 2)
  await request('/auth/logout', owner, 'POST')
  const returning = await login()
  const { projects } = (await (await request(list, returning)).json()) as {
    projects: Array<{ name: string; updatedAt: string }>
  }
  assert.equal(projects.length, 1)
  assert.equal(projects[0].name, update.name)
  assert.ok(Date.parse(projects[0].updatedAt))
  assert.deepEqual(await (await request(target, returning)).json(), {
    id,
    revision: 2,
    project: update,
  })
})

test('delete needs the owner, this site and the current revision, then removes only that project', async (t) => {
  const { request, login, sql } = await setup(t)
  const list = '/api/projects'
  const owner = await login()
  const other = await login('second')
  const add = async (cookie: string) =>
    list + '/' + ((await (await request(list, cookie, 'POST', { project })).json()) as { id: string }).id
  const target = await add(owner)
  const kept = await add(owner)
  const foreign = await add(other)
  assert.equal((await request(target, owner, 'PUT', { revision: 1, project })).status, 200)
  const current = { revision: 2 }
  assert.equal((await request(target, '', 'DELETE', current)).status, 401)
  assert.equal(
    (await request(target, owner, 'DELETE', current, 'https://elsewhere.example')).status,
    403,
  )
  assert.equal((await request(target, other, 'DELETE', current)).status, 404)
  assert.equal((await request(target, owner, 'DELETE', {})).status, 400)
  assert.equal((await request(target, owner, 'DELETE', { revision: 1 })).status, 409)
  assert.equal((await request(target + '?revision=1', owner)).status, 200)
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM revisions').get()?.n, 4)

  assert.equal((await request(target, owner, 'DELETE', current)).status, 200)
  for (const path of [target, target + '?revision=1', target + '/revisions'])
    assert.equal((await request(path, owner)).status, 404)
  assert.equal((await request(target, owner, 'DELETE', current)).status, 404)
  assert.equal((await request(target, owner, 'PUT', { revision: 2, project })).status, 404)
  assert.equal((await request(kept, owner)).status, 200)
  assert.equal((await request(foreign, other)).status, 200)
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM projects').get()?.n, 2)
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM revisions').get()?.n, 2)
})

test('historical save as a copy preserves display mounts, ratings, forwarding and private ownership', async (t) => {
  const { request, login } = await setup(t)
  const owner = await login()
  const other = await login('other')
  const list = '/api/projects'
  const p = example()
  const q = slide(p, p.devices[0], 318)
  q.cables[0].needs = { mode: '3840 × 2160', refreshHz: 144, depthBpc: 10, compression: 'DSC' }
  q.devices.find((d) => d.id === 'D01')!.ports[1].forwardsTo = { port: 'p1', hubStages: 2 }
  const saved = await request(list, owner, 'POST', { project: q })
  assert.equal(saved.status, 201)
  const { id } = (await saved.json()) as { id: string }
  const target = list + '/' + id
  assert.equal((await request(target, owner, 'PUT', { revision: 1, project: p })).status, 200)
  const old = (await (await request(target + '?revision=1', owner)).json()) as { project: Project }
  assert.deepEqual(old.project, q)
  const copy = (await (await request(list, owner, 'POST', { project: old.project })).json()) as {
    id: string
    revision: number
  }
  assert.notEqual(copy.id, id)
  assert.equal(copy.revision, 1)
  assert.equal((await request(list + '/' + copy.id, other)).status, 404)
  assert.deepEqual(await (await request(target, owner)).json(), { id, revision: 2, project: p })
  assert.deepEqual(await (await request(list + '/' + copy.id, owner)).json(), { ...copy, project: q })
})

test('server rejects broken geometry, unknown fields, bad links, dangling endpoints and oversize documents', async (t) => {
  const { request, login } = await setup(t)
  const cookie = await login()
  const [pc, lcd] = project.devices
  for (const patch of [
    { desk: { ...project.desk, height: 20 } },
    { owner: 'foreign' },
    {
      workspace: {
        layout: 'columns',
        focus: 3,
        views: ['Front', 'Back', 'Side', 'Perspective'],
        xray: false,
        selected: 'desk',
      },
    },
    {
      devices: [
        { ...pc, parent: lcd.id },
        { ...lcd, parent: pc.id },
      ],
    },
    { devices: [{ ...pc, sources: ['file:///example'] }, lcd] },
    { devices: [pc] },
    { devices: [pc, lcd, lcd] },
    { devices: [{ ...pc, ports: [] }, lcd] },
  ]) {
    const response = await request('/api/projects', cookie, 'POST', {
      project: { ...project, ...patch },
    })
    assert.equal(response.status, 400)
  }
  const huge = await request('/api/projects', cookie, 'POST', {
    project: { ...project, name: 'a'.repeat(512 * 1024) },
  })
  assert.equal(huge.status, 413)
  assert.deepEqual(await (await request('/api/projects', cookie)).json(), {
    projects: [],
  })
})

test('search sends just one model, filters manufacturer URLs and meters attempts atomically', async (t) => {
  const queries: string[] = []
  const { sql, env, request, login } = await setup(t, (init) => {
    const { query, max_results, search_domain_filter, ...extra } = JSON.parse(String(init.body))
    assert.deepEqual(extra, {})
    assert.ok(search_domain_filter.includes('dell.com'))
    assert.equal(max_results, 6)
    queries.push(query)
    if (query.startsWith('Failed')) return Response.json({ error: 'test' }, { status: 500 })
    return Response.json({
      results: [
        {
          url: 'https://www.dell.com/spec#page',
          title: 'Model',
          snippet: 'Sample dimensions',
        },
        { url: 'https://www.dell.com/spec', title: 'Duplicate' },
        { url: 'https://dell.com.example/spec', title: 'Wrong domain' },
        { url: 'http://dell.com/spec', title: 'Wrong protocol' },
        { url: 'https://user@dell.com/spec', title: 'User info' },
        { url: 'invalid', title: 'Malformed URL' },
      ],
    })
  })
  const lookupModel = (cookie: string, model = 'Dell G3223Q') =>
    request('/api/lookup', cookie, 'POST', { model })
  const a = await login('a'),
    b = await login('b')
  assert.equal((await lookupModel('')).status, 401)
  assert.equal((await lookupModel(a)).status, 503)
  env.PERPLEXITY_API_KEY = 'test-fixture'
  assert.equal((await lookupModel(a, 'too\nmany')).status, 400)
  assert.equal((await request('/api/lookup', a, 'POST', { model: 'Hardware', project })).status, 400)
  assert.equal(
    (await request('/api/lookup', a, 'POST', { model: 'Hardware' }, 'https://another.example')).status,
    403,
  )
  const results = [{ url: 'https://www.dell.com/spec', title: 'Model', excerpt: 'dimensions' }]
  assert.deepEqual(await (await lookupModel(a)).json(), {
    results,
    cached: false,
  })
  assert.deepEqual(await (await lookupModel(b, 'dell  g3223q')).json(), {
    results,
    cached: true,
  })
  assert.deepEqual(queries, ['Dell G3223Q technical specifications dimensions ports'])
  assert.equal((await lookupModel(a, 'Failed search')).status, 502)
  for (const n of [1, 2, 3]) assert.equal((await lookupModel(a, 'Model ' + n)).status, 200)
  assert.equal((await lookupModel(a, 'Model 4')).status, 429)
  assert.equal((await lookupModel(b, 'Model 4')).status, 200)
  assert.equal(queries.length, 6)
  // Simulate the last free slot. Only one request may reserve it.
  for (let i = 0; i < 93; i++)
    sql
      .prepare(
        `INSERT INTO lookup_attempts(id,user_id,day,model_hash,started_at)
   SELECT ?,id,'2000-01-01','fixture',0 FROM users LIMIT 1`,
      )
      .run(String(i))
  const pair = await Promise.all([lookupModel(b, 'Model 5'), lookupModel(b, 'Model 6')])
  assert.deepEqual(pair.map((r) => r.status).sort(), [200, 429])
  assert.equal(queries.length, 7)
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM lookup_attempts').get()?.n, 100)
  assert.equal((await lookupModel(b)).status, 200)
})
