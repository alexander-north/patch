import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { base64url, createLocalJWKSet, jwtVerify } from 'jose'
import { z } from 'zod'

export type Bindings = {
  DB: D1Database
  ISSUER: string
  APP_ORIGIN: string
  CLIENT_ID: string
  CLIENT_SECRET: string
  SESSION_SECRET: string
  PERPLEXITY_API_KEY?: string
}
export type AppEnv = { Bindings: Bindings }
type RequestContext<T extends AppEnv> = Context<T>

const loginCookie = '__Host-patch-login'
const sessionCookie = '__Host-patch-session'
const cookieOptions = {
  secure: true,
  httpOnly: true,
  sameSite: 'Lax',
  path: '/',
} as const
const loginSeconds = 600
const sessionSeconds = 8 * 3600
const utf8 = new TextEncoder()
const random = () => base64url.encode(crypto.getRandomValues(new Uint8Array(32)))

async function digest(env: Bindings, value: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new Uint8Array(base64url.decode(env.SESSION_SECRET)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return base64url.encode(new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8.encode(value))))
}

async function sessionDigest<T extends AppEnv>(c: RequestContext<T>) {
  const token = getCookie(c, sessionCookie)
  return token && /^[\w-]{43}$/.test(token) ? digest(c.env, 'session:' + token) : null
}

// XAuth reserves this entire subject prefix for managed demo accounts.
// Patch owner IDs are local UUIDs, so check the provider subject on every read.
function isWebsiteSubject(subject: unknown): subject is string {
  return (
    typeof subject === 'string' &&
    subject.length <= 255 &&
    subject.trim().length > 0 &&
    !subject.startsWith('reviewer_')
  )
}

export async function getUser<T extends AppEnv>(c: RequestContext<T>): Promise<{ id: string } | null> {
  if (new URL(c.req.url).origin !== c.env.APP_ORIGIN) return null
  const hash = await sessionDigest(c)
  if (!hash) return null
  const user = await c.env.DB.prepare(
    `SELECT u.id, u.subject FROM sessions s JOIN users u ON u.id=s.user_id
     WHERE s.digest=? AND s.expires>? AND u.issuer=?`,
  )
    .bind(hash, Date.now(), c.env.ISSUER)
    .first<{ id: string; subject: string }>()
  return user && isWebsiteSubject(user.subject) ? { id: user.id } : null
}

// Only trusted, same-issuer discovery endpoints may receive credentials.
// Never follow a redirect from the token endpoint or log an upstream body.
async function readJson(url: string, options?: RequestInit): Promise<unknown> {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(10000),
    redirect: 'manual',
  })
  if (!response.ok) throw new Error('Identity service unavailable')
  return response.json()
}

async function discover(env: Bindings) {
  const issuer = new URL(env.ISSUER)
  if (issuer.protocol !== 'https:') throw new Error('Invalid issuer')
  const endpoint = z.url().refine((value) => new URL(value).origin === issuer.origin)
  return z
    .object({
      issuer: z.literal(env.ISSUER),
      authorization_endpoint: endpoint,
      token_endpoint: endpoint,
      jwks_uri: endpoint,
    })
    .parse(await readJson(env.ISSUER + '/.well-known/openid-configuration'))
}

type Signin = { nonce: string; verifier: string }
async function verify(env: Bindings, code: string, signin: Signin) {
  const metadata = await discover(env)
  const encode = (s: string) => new URLSearchParams({ v: s }).toString().slice(2)
  const credentials = btoa(encode(env.CLIENT_ID) + ':' + encode(env.CLIENT_SECRET))
  const token = z.object({ id_token: z.string().min(1) }).parse(
    await readJson(metadata.token_endpoint, {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + credentials,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        redirect_uri: env.APP_ORIGIN + '/auth/callback',
        code,
        code_verifier: signin.verifier,
      }),
    }),
  )
  const jwks = z
    .object({ keys: z.array(z.looseObject({ kty: z.string() })).min(1) })
    .parse(await readJson(metadata.jwks_uri))
  const { payload } = await jwtVerify(token.id_token, createLocalJWKSet(jwks), {
    issuer: env.ISSUER,
    audience: env.CLIENT_ID,
    algorithms: ['EdDSA'],
    requiredClaims: ['exp', 'iat', 'sub', 'nonce'],
    clockTolerance: 10,
    maxTokenAge: '5m',
  })
  const multiple = Array.isArray(payload.aud) && payload.aud.length > 1
  if (
    payload.nonce !== signin.nonce ||
    !isWebsiteSubject(payload.sub) ||
    ((multiple || payload.azp !== undefined) && payload.azp !== env.CLIENT_ID)
  ) {
    throw new Error('Inconsistent identity claims')
  }
  return payload.sub
}

const auth = new Hono<AppEnv>()

auth.get('/login', async (c) => {
  const env = c.env
  if (new URL(c.req.url).origin !== env.APP_ORIGIN) return c.redirect(env.APP_ORIGIN + '/auth/login')
  const prompt = c.req.queries('prompt') ?? []
  if (prompt.length > 1 || (prompt.length === 1 && !['login', 'consent'].includes(prompt[0])))
    return c.json({ error: 'Invalid sign-in option.' }, 400)
  try {
    const metadata = await discover(env)
    const state = random(),
      browser = random(),
      nonce = random(),
      verifier = random()
    const challenge = base64url.encode(
      new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(verifier))),
    )
    const hash = await digest(env, 'login:' + browser + ':' + state)
    const now = Date.now()
    await env.DB.batch([
      env.DB.prepare('DELETE FROM signins WHERE expires<=?').bind(now),
      env.DB.prepare('DELETE FROM sessions WHERE expires<=?').bind(now),
      env.DB.prepare('INSERT INTO signins(digest,nonce,verifier,expires) VALUES(?,?,?,?)').bind(
        hash,
        nonce,
        verifier,
        now + loginSeconds * 1000,
      ),
    ])
    const url = new URL(metadata.authorization_endpoint)
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: env.CLIENT_ID,
      redirect_uri: env.APP_ORIGIN + '/auth/callback',
      scope: 'openid',
      nonce,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      ...(prompt.length ? { prompt: prompt[0] } : {}),
    }).toString()
    setCookie(c, loginCookie, browser, {
      ...cookieOptions,
      maxAge: loginSeconds,
    })
    return c.redirect(url.toString())
  } catch {
    return c.redirect('/?auth=error')
  }
})

auth.get('/callback', async (c) => {
  const env = c.env
  const browser = getCookie(c, loginCookie)
  const q = new URL(c.req.url)
  const failure = () => c.redirect('/?auth=error')
  const [state] = q.searchParams.getAll('state')
  if (q.origin !== env.APP_ORIGIN || !browser || !state || q.searchParams.getAll('state').length !== 1)
    return failure()
  try {
    // Consume once, atomically, only for the browser that initiated this attempt.
    const hash = await digest(env, 'login:' + browser + ':' + state)
    const attempt = await env.DB.prepare(
      'DELETE FROM signins WHERE digest=? AND expires>? RETURNING nonce,verifier',
    )
      .bind(hash, Date.now())
      .first<Signin>()
    if (!attempt) return failure()
    deleteCookie(c, loginCookie, cookieOptions)
    const codes = q.searchParams.getAll('code')
    if (
      q.searchParams.has('error') ||
      codes.length !== 1 ||
      !codes[0] ||
      (q.searchParams.has('iss') && q.searchParams.get('iss') !== env.ISSUER)
    )
      return failure()
    const subject = await verify(env, codes[0], attempt)
    const token = random()
    const key = await digest(env, 'session:' + token)
    const previous = await sessionDigest(c)
    await env.DB.batch([
      env.DB.prepare(
        'INSERT INTO users(id,issuer,subject) VALUES(?,?,?) ON CONFLICT(issuer,subject) DO NOTHING',
      ).bind(crypto.randomUUID(), env.ISSUER, subject),
      env.DB.prepare('DELETE FROM sessions WHERE digest=?').bind(previous),
      env.DB.prepare(
        `INSERT INTO sessions(digest,user_id,expires)
      VALUES (?,(SELECT id FROM users WHERE issuer=? AND subject=?),?)`,
      ).bind(key, env.ISSUER, subject, Date.now() + sessionSeconds * 1000),
    ])
    setCookie(c, sessionCookie, token, {
      ...cookieOptions,
      maxAge: sessionSeconds,
    })
    return c.redirect('/?auth=ok')
  } catch {
    return failure()
  }
})

auth.post('/logout', async (c) => {
  const key = await sessionDigest(c)
  if (key) await c.env.DB.prepare('DELETE FROM sessions WHERE digest=?').bind(key).run()
  deleteCookie(c, sessionCookie, cookieOptions)
  deleteCookie(c, loginCookie, cookieOptions)
  return c.json({ ok: true })
})

export default auth
