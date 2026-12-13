import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { getUser, type Bindings } from './api'

const lookup = new Hono<{ Bindings: Bindings }>()
const domains = [
  'dell.com',
  'apple.com',
  'samsung.com',
  'lg.com',
  'benq.com',
  'asus.com',
  'acer.com',
  'msi.com',
  'lenovo.com',
  'hp.com',
  'gigabyte.com',
  'philips.com',
  'aoc.com',
  'viewsonic.com',
  'eizo.com',
  'microsoft.com',
  'logitech.com',
  'logi.com',
  'corsair.com',
  'razer.com',
  'keychron.com',
  'steelseries.com',
  'caldigit.com',
  'anker.com',
  'plugable.com',
  'startech.com',
  'belkin.com',
  'sabrent.com',
  'kensington.com',
  'elgato.com',
  'ugreen.com',
  'sonnettech.com',
  'owc.com',
  'ergotron.com',
  'humanscale.com',
  'upliftdesk.com',
  'flexispot.com',
  'ikea.com',
  'bose.com',
  'creative.com',
  'edifier.com',
  'nzxt.com',
  'fractal-design.com',
]
const requestSchema = z.strictObject({
  model: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[\p{L}\p{N} _()+,.'"/#&™®‐‑–×-]+$/u),
})
const searchSchema = z.object({
  results: z
    .array(
      z.object({
        title: z.string(),
        url: z.string(),
        snippet: z.string().nullish(),
      }),
    )
    .max(20),
})
const urlSchema = z
  .url({ protocol: /^https$/ })
  .max(2048)
  .refine((raw) => {
    if (!URL.canParse(raw)) return false
    const { hostname, port, username, password } = new URL(raw)
    return (
      !port &&
      !username &&
      !password &&
      domains.some((d) => hostname === d || hostname.endsWith('.' + d))
    )
  })
const candidates = z
  .array(
    z.object({
      title: z.string().min(1).max(160),
      url: urlSchema,
      excerpt: z.string().max(220),
    }),
  )
  .max(4)
const unavailable = {
  error: 'Search is unavailable. You can enter specifications manually.',
}

function excerpt(raw: string) {
  const text = raw
    .replace(/[|*_#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const offset = text.search(
    /\bdimensions?\b|\bwidth\b|\bheight\b|\bconnectivity\b|\bports?\b/i,
  )
  return text
    .slice(Math.max(0, offset))
    .split(' ')
    .slice(0, 22)
    .join(' ')
    .slice(0, 220)
}

async function search(model: string, key: string) {
  const response = await fetch('https://api.perplexity.ai/search', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
    },
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({
      query: model + ' technical specifications dimensions ports',
      max_results: 6,
      search_domain_filter: domains,
    }),
  })
  if (!response.ok) throw new Error('Search unavailable')
  const { results } = searchSchema.parse(await response.json())
  const seen = new Set<string>()
  const trusted = []
  for (const item of results) {
    const parsed = urlSchema.safeParse(item.url)
    const title = item.title.replace(/\s+/g, ' ').trim().slice(0, 160)
    if (!parsed.success || !title) continue
    const url = new URL(parsed.data)
    url.hash = ''
    if (seen.has(url.href) || url.href.length > 2048) continue
    seen.add(url.href)
    trusted.push({ url: url.href, title, excerpt: excerpt(item.snippet ?? '') })
    if (trusted.length === 4) break
  }
  return candidates.parse(trusted)
}

lookup.post(
  '/api/lookup',
  bodyLimit({
    maxSize: 1024,
    onError: (c) => c.json({ error: 'Enter a single model name.' }, 413),
  }),
  async (c) => {
    if (c.req.header('Origin') !== c.env.APP_ORIGIN)
      return c.json({ error: 'Use the Patch app.' }, 403)
    const user = await getUser(c)
    if (!user) return c.json({ error: 'Sign in to search.' }, 401)
    const request = requestSchema.safeParse(
      await c.req.json().catch(() => null),
    )
    if (!request.success)
      return c.json(
        { error: 'Enter a single model name, 2–120 characters.' },
        400,
      )
    const model = request.data.model.replace(/ +/g, ' ')
    const hash = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(model.toLowerCase()),
    )
    const modelHash = btoa(String.fromCharCode(...new Uint8Array(hash)))
    const now = Date.now(),
      day = new Date(now).toISOString().slice(0, 10)
    const db = c.env.DB
    const cached = await db
      .prepare(
        `SELECT results FROM lookup_attempts
   WHERE model_hash=? AND results IS NOT NULL AND started_at>?
   ORDER BY started_at DESC LIMIT 1`,
      )
      .bind(modelHash, now - 30 * 86400000)
      .first<{ results: string }>()
    if (cached)
      return c.json({
        results: candidates.parse(JSON.parse(cached.results)),
        cached: true,
      })
    const key = c.env.PERPLEXITY_API_KEY
    if (!key) return c.json(unavailable, 503)
    const id = crypto.randomUUID()
    // Resolve concurrent callers with one atomic reservation. Never release a
    // failed attempt because the provider may have already processed the request.
    const slot = await db
      .prepare(
        `INSERT INTO lookup_attempts(id,user_id,day,model_hash,started_at)
  SELECT ?,?,?,?,?
  WHERE (SELECT COUNT(*) FROM lookup_attempts)<100
   AND (SELECT COUNT(*) FROM lookup_attempts WHERE user_id=? AND day=?)<5
   AND NOT EXISTS (SELECT 1 FROM lookup_attempts WHERE model_hash=? AND started_at>?)`,
      )
      .bind(
        id,
        user.id,
        day,
        modelHash,
        now,
        user.id,
        day,
        modelHash,
        now - 15000,
      )
      .run()
    if (slot.meta.changes !== 1)
      return c.json(
        {
          error:
            'Search limit reached or a search is in progress. Manual entry is still available.',
        },
        429,
      )
    try {
      const results = await search(model, key)
      await db
        .prepare('UPDATE lookup_attempts SET results=? WHERE id=?')
        .bind(JSON.stringify(results), id)
        .run()
      return c.json({ results, cached: false })
    } catch {
      return c.json(unavailable, 502)
    }
  },
)

export default lookup
