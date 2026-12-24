import { Hono } from 'hono'
import api, { type Bindings } from './api'
import lookup from './lookup'
type Limits = Record<'PATCH_READS' | 'PATCH_WRITES' | 'PATCH_SENSITIVE', RateLimit>
const app = new Hono<{ Bindings: Bindings & Limits }>()

// Reject bursts before session reads, identity discovery and paid searches.
// Cloudflare sets this header. Never trust a client-provided forwarding chain.
app.use('*', async (c, next) => {
  const path = c.req.path
  if (!path.startsWith('/api/') && !path.startsWith('/auth/')) return next()
  c.header('Cache-Control', 'private, no-store')
  c.header('Referrer-Policy', 'no-referrer')
  const ip = c.req.header('CF-Connecting-IP') || 'local'
  const sensitive = path === '/auth/login' || path === '/api/lookup'
  const limiter = sensitive
    ? c.env.PATCH_SENSITIVE
    : path.startsWith('/auth/') || !['GET', 'HEAD'].includes(c.req.method)
      ? c.env.PATCH_WRITES
      : c.env.PATCH_READS
  // Separate login and lookup so searching cannot block a sign-in.
  const key = sensitive ? path + ':' + ip : ip
  const result = await limiter.limit({ key }).catch(() => null)
  if (!result?.success) {
    c.header('Retry-After', '60')
    if (!result) return c.json({ error: 'Service unavailable. Try again in a minute.' }, 503)
    return c.json({ error: 'Too many requests. Try again in a minute.' }, 429)
  }
  return next()
})
app.route('/', api)
app.route('/', lookup)
app.get('/api/health', (c) => c.json({ ok: true, app: 'Patch' }))
app.onError((_e, c) => c.json({ error: 'Service unavailable.' }, 503))
export default app
