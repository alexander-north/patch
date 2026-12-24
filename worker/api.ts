import { Hono, type MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import auth, { getUser, type AppEnv } from './auth'
import { createSchema, deleteSchema, updateSchema } from './project'

export { getUser, type Bindings } from './auth'

const api = new Hono<AppEnv>()

const privateResponse: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.header('Cache-Control', 'private, no-store')
  c.header('Referrer-Policy', 'no-referrer')
  c.header('X-Content-Type-Options', 'nosniff')
  if (
    !['GET', 'HEAD'].includes(c.req.method) &&
    (!c.env.APP_ORIGIN ||
      new URL(c.req.url).origin !== c.env.APP_ORIGIN ||
      c.req.header('Origin') !== c.env.APP_ORIGIN)
  ) {
    return c.json({ error: 'A request from this app is required.' }, 403)
  }
  await next()
}

api.use('/auth/*', privateResponse)
api.use('/api/*', privateResponse)
api.route('/auth', auth)
api.get('/api/me', async (c) => c.json({ user: await getUser(c) }))

const projects = new Hono<AppEnv & { Variables: { owner: string } }>()
projects.use('*', async (c, next) => {
  const user = await getUser(c)
  if (!user) return c.json({ error: 'Sign in to access your projects.' }, 401)
  c.set('owner', user.id)
  if (
    ['POST', 'PUT', 'DELETE'].includes(c.req.method) &&
    c.req.header('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
  ) {
    return c.json({ error: 'Expected JSON.' }, 415)
  }
  await next()
})
projects.use(
  '*',
  bodyLimit({
    maxSize: 512 * 1024,
    onError: (c) => c.json({ error: 'This project exceeds 512 KiB.' }, 413),
  }),
)
const missing = { error: 'Project not found.' }
const invalid = {
  error: 'Check the project name, measurements and connections.',
}

projects.get('/', async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT p.id, r.name, r.revision, r.updated_at AS updatedAt
   FROM projects p JOIN revisions r ON r.project_id=p.id
   WHERE p.user_id=? AND r.revision=(SELECT MAX(revision) FROM revisions WHERE project_id=p.id)
   ORDER BY r.updated_at DESC, p.id`,
  )
    .bind(c.get('owner'))
    .all()
  return c.json({ projects: rows.results })
})

projects.get('/:id/revisions', async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT p.id,r.name,r.revision,r.updated_at AS updatedAt FROM projects p
    JOIN revisions r ON r.project_id=p.id WHERE p.id=? AND p.user_id=?
    ORDER BY r.revision DESC LIMIT 100`,
  )
    .bind(c.req.param('id'), c.get('owner'))
    .all()
  if (!rows.results.length) return c.json(missing, 404)
  return c.json({ revisions: rows.results })
})

projects.get('/:id', async (c) => {
  const id = c.req.param('id')
  const revision = c.req.query('revision')
  if (revision !== undefined && !/^[1-9][0-9]{0,9}$/.test(revision)) return c.json(missing, 404)
  const row = await c.env.DB.prepare(
    `SELECT r.revision,r.document FROM projects p
   JOIN revisions r ON r.project_id=p.id WHERE p.id=? AND p.user_id=? AND (? IS NULL OR r.revision=?)
   ORDER BY r.revision DESC LIMIT 1`,
  )
    .bind(id, c.get('owner'), revision ?? null, revision ?? null)
    .first<{ revision: number; document: string }>()
  if (!row) return c.json(missing, 404)
  return c.json({
    id,
    revision: row.revision,
    project: JSON.parse(row.document),
  })
})

projects.post('/', async (c) => {
  const parsed = createSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json(invalid, 400)
  const { project } = parsed.data
  const id = crypto.randomUUID()
  const db = c.env.DB
  await db.batch([
    db.prepare('INSERT INTO projects(id,user_id) VALUES(?,?)').bind(id, c.get('owner')),
    db
      .prepare('INSERT INTO revisions(project_id,revision,name,document,updated_at) VALUES(?,1,?,?,?)')
      .bind(id, project.name, JSON.stringify(project), new Date().toISOString()),
  ])
  return c.json({ id, revision: 1 }, 201)
})

projects.put('/:id', async (c) => {
  const parsed = updateSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json(invalid, 400)
  const { project, revision } = parsed.data
  const id = c.req.param('id')
  const owner = c.get('owner')
  const db = c.env.DB
  // The owner check, revision comparison and append share one SQL statement.
  const result = await db
    .prepare(
      `INSERT INTO revisions(project_id,revision,name,document,updated_at)
    SELECT id,?,?,?,? FROM projects
    WHERE id=? AND user_id=? AND ?=(SELECT MAX(revision) FROM revisions WHERE project_id=projects.id)`,
    )
    .bind(
      revision + 1,
      project.name,
      JSON.stringify(project),
      new Date().toISOString(),
      id,
      owner,
      revision,
    )
    .run()
  if (result.meta.changes === 1) return c.json({ id, revision: revision + 1 })
  const owned = await db
    .prepare('SELECT id FROM projects WHERE id=? AND user_id=?')
    .bind(id, owner)
    .first()
  if (!owned) return c.json(missing, 404)
  return c.json({ error: 'A newer revision exists. Reopen it or save a separate copy.' }, 409)
})

projects.delete('/:id', async (c) => {
  const parsed = deleteSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Select a project revision to delete.' }, 400)
  const id = c.req.param('id')
  const owner = c.get('owner')
  const db = c.env.DB
  // The confirmation is valid only while the displayed revision is current. The
  // project row goes in the same transaction, once none of its revisions remain.
  const [, removed] = await db.batch([
    db
      .prepare(
        `DELETE FROM revisions WHERE project_id=(SELECT id FROM projects WHERE id=? AND user_id=?)
        AND ?=(SELECT MAX(revision) FROM revisions WHERE project_id=?)`,
      )
      .bind(id, owner, parsed.data.revision, id),
    db
      .prepare(
        `DELETE FROM projects WHERE id=? AND user_id=?
        AND NOT EXISTS (SELECT 1 FROM revisions WHERE project_id=projects.id)`,
      )
      .bind(id, owner),
  ])
  if (removed.meta.changes) return c.json({ ok: true })
  const owned = await db
    .prepare('SELECT id FROM projects WHERE id=? AND user_id=?')
    .bind(id, owner)
    .first()
  if (!owned) return c.json(missing, 404)
  return c.json({ error: 'This project changed. Refresh your projects before deleting it.' }, 409)
})

api.route('/api/projects', projects)
api.onError((_error, c) => c.json({ error: 'The service is temporarily unavailable.' }, 503))
export default api
