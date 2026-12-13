import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { useEffect, useState, useRef } from 'react'
import Blueprint from './Blueprint'
import Schematic from './Schematic'
import {
  CircleHelp,
  History,
  ChevronLeft,
  Workflow,
  BookOpen,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  Columns2,
  Rows2,
  Grid2X2,
  Square,
  Plus,
  Undo2,
  Redo2,
  Save,
  PanelLeft,
  PanelRight,
  ScanLine,
  Pause,
  TriangleAlert,
  Box,
  FolderOpen,
  UserRound,
  Check,
  LogOut,
  RotateCcw,
  X,
  Route,
} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './app.css'
import type { End, Layout, Project, View } from './model'
import { example, empty } from './example'
import { armFor, angleFor, setAngle } from './arms'
import { measure } from './geometry'
import { Glyph, Field, Modal, mm, statuses } from './ui'
import { Add, Connect, Guide } from './dialogs'
import { Inspector } from './Inspector'
import Workspace from './Workspace'

type Saved = { id: string; revision: number; project: Project; historical?: boolean }
type FileRow = { id: string; revision: number; name: string; updatedAt: string }
function defaultLayout(): NonNullable<Project['workspace']> {
  return {
    layout: 'columns',
    focus: innerWidth > 1000 && innerWidth / innerHeight > 1.15 ? null : 0,
    views: ['Perspective', 'Side', 'Front', 'Back'],
    xray: false,
    selected: 'C01',
  }
}
function selection(p: Project, id: string) {
  if (id === 'desk' || p.devices.some((d) => d.id === id) || p.cables.some((c) => c.id === id)) return id
  return p.cables[0]?.id ?? 'desk'
}
const auth = new URLSearchParams(location.search).get('auth')
let restoredDraft = false
function boot() {
  if (auth) {
    history.replaceState({}, '', location.pathname)
    const s = sessionStorage.getItem('patch-return')
    sessionStorage.removeItem('patch-return')
    if (s)
      try {
        const doc = JSON.parse(s) as Project
        restoredDraft = true
        return doc
      } catch {}
  }
  return example()
}
class ExpiredSession extends Error {}
async function request<T = Saved>(path: string, method = 'GET', body?: unknown) {
  const res = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = (await res.json()) as T & { error?: string }
  if (res.status === 401) throw new ExpiredSession()
  if (!res.ok) throw Error(data.error || 'Could not complete the request.')
  return data
}
const layouts = [
  ['single', Square, 'Single view'],
  ['columns', Columns2, 'Side by side'],
  ['rows', Rows2, 'Stacked'],
  ['grid', Grid2X2, 'Four views'],
] as const
function App() {
  const [p, set] = useState<Project>(boot)
  const [saved, setSaved] = useState<Saved>()
  const [user, sign] = useState(false),
    [busy, wait] = useState(false)
  const [files, list] = useState<FileRow[]>([])
  const [versions, historyRows] = useState<FileRow[]>([])
  const [note, tell] = useState(
    auth && auth !== 'ok' ? 'Sign-in did not complete. Your previous session is unchanged.' : '',
  )
  const initial = p.workspace ?? defaultLayout()
  const [selected, select] = useState(selection(p, initial.selected)),
    [dialog, open] = useState('')
  const [left, showLeft] = useState(innerWidth > 1110),
    [right, showRight] = useState(innerWidth > 780)
  const [mode, page] = useState('Workspace')
  const [printing, printMode] = useState(false)
  useEffect(() => {
    const start = () => flushSync(() => printMode(true))
    const end = () => printMode(false)
    window.addEventListener('beforeprint', start)
    window.addEventListener('afterprint', end)
    return () => {
      window.removeEventListener('beforeprint', start)
      window.removeEventListener('afterprint', end)
    }
  }, [])
  const [xray, see] = useState(initial.xray)
  const [layout, split] = useState<Layout>(initial.layout)
  const [focus, expand] = useState<number | null>(initial.focus),
    [views, look] = useState<View[]>(initial.views)
  function snapshot(): Project {
    return { ...p, workspace: { layout, focus, views, xray, selected: selection(p, selected) } }
  }
  function restoreViews(doc: Project) {
    const view = doc.workspace ?? defaultLayout()
    split(view.layout)
    look(view.views)
    expand(view.focus)
    see(view.xray)
    select(selection(doc, view.selected))
  }
  const [start, connectFrom] = useState<End>(),
    [end, connectTo] = useState<End>()
  const [target, go] = useState<number | null>(null)
  const shortcut = useRef({ save: () => {}, print: () => {} })
  const past = useRef<Project[]>([]),
    future = useRef<Project[]>([]),
    origin = useRef(p)
  const [fresh, setFresh] = useState(!restoredDraft)
  const [returning, returned] = useState(restoredDraft)
  const dirty = saved ? saved.project !== p : !!past.current.length || returning
  const leaving = useRef(false)
  function edit(q: Project, transient = false) {
    if (!transient && q !== origin.current) {
      past.current = [...past.current.slice(-79), origin.current]
      origin.current = q
      future.current = []
    }
    set(q)
  }
  function stop() {
    go(null)
    if (origin.current !== p) edit(p)
  }
  function undo(redo = false) {
    const src = redo ? future : past,
      dst = redo ? past : future
    const last = src.current.pop()
    if (last) {
      go(null)
      dst.current.push(origin.current)
      origin.current = last
      set(last)
      select(selection(last, selected))
    }
  }
  function pick(id: string) {
    select(id)
    if (innerWidth <= 980) showLeft(false)
    if (innerWidth <= 780) {
      showLeft(false)
      showRight(true)
    }
  }
  function connect(device?: string, port?: string, to?: End) {
    connectFrom(device && port ? { device, port } : undefined)
    connectTo(to)
    open('connect')
  }
  function load(project: Project, meta?: Saved) {
    if (dirty && !confirm('Replace this setup? Unsaved edits will be lost.')) return
    go(null)
    page('Workspace')
    setFresh(project.name === 'Studio desk')
    returned(false)
    setSaved(meta)
    origin.current = project
    past.current = []
    future.current = []
    set(project)
    restoreViews(project)
    open('')
  }
  useEffect(() => {
    if (import.meta.env.DEV) return
    request<{ user: { id: string } | null }>('/api/me')
      .then((d) => {
        sign(!!d.user)
        if (auth === 'ok')
          tell(
            d.user
              ? restoredDraft
                ? 'Signed in. Save to keep this setup.'
                : 'Signed in. Open your projects from the desk name.'
              : 'Your session expired. Please sign in again.',
          )
      })
      .catch(() => tell('Account service unavailable. You can still edit.'))
  }, [])
  useEffect(() => {
    if (!note) return
    const id = setTimeout(() => tell(''), 6500)
    return () => clearTimeout(id)
  }, [note])
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      if (leaving.current) return
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  useEffect(() => {
    if (target === null) return
    const initial = p.desk.height,
      t0 = performance.now(),
      duration = Math.max(150, Math.abs(initial - target) * 4)
    let id = 0
    function step(now: number) {
      const u = Math.min(1, Math.max(0, (now - t0) / duration))
      const height = Math.round(initial + (target! - initial) * (u * u * (3 - 2 * u)))
      edit({ ...p, desk: { ...p.desk, height } }, u < 1)
      if (u < 1) id = requestAnimationFrame(step)
      else go(null)
    }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [target])
  async function run(task: () => Promise<void>) {
    if (busy) return
    wait(true)
    try {
      await task()
    } catch (e) {
      if (e instanceof ExpiredSession) {
        sign(false)
        list([])
        open('reauth')
      } else {
        tell((e as Error).message)
        open('')
      }
    } finally {
      wait(false)
    }
  }
  function login() {
    if (location.hostname.endsWith('.workers.dev')) {
      tell('Open patch.northstarsoftware.com to sign in.')
      return
    }
    if (saved || dirty || !fresh) sessionStorage.setItem('patch-return', JSON.stringify(snapshot()))
    else sessionStorage.removeItem('patch-return')
    leaving.current = true
    location.assign('/auth/login')
  }
  function save(copy = false) {
    if (saved?.historical) copy = true
    if (!user) {
      open('signin')
      return
    }
    run(async () => {
      const previous = copy ? undefined : saved
      const data = await request<Pick<Saved, 'id' | 'revision'>>(
        '/api/projects' + (previous ? '/' + previous.id : ''),
        previous ? 'PUT' : 'POST',
        { project: snapshot(), revision: previous?.revision },
      )
      setSaved({ ...data, project: p })
      open('')
      tell('Saved revision ' + data.revision)
    })
  }
  function projects() {
    if (user)
      run(async () => {
        list((await request<{ projects: FileRow[] }>('/api/projects')).projects)
        open('files')
      })
    else open('files')
  }
  shortcut.current = {
    save: () => save(),
    print: () => {
      stop()
      page('Blueprint')
    },
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialog) return
      const writing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
      const key = e.key.toLowerCase()
      if (e.metaKey || e.ctrlKey) {
        if (key === 's' || (key === 'p' && mode !== 'Blueprint')) {
          e.preventDefault()
          if (e.target instanceof HTMLElement && writing) e.target.blur()
          window.setTimeout(() => (key === 's' ? shortcut.current.save() : shortcut.current.print()), 0)
          return
        }
        if (!writing && key === 'z') {
          e.preventDefault()
          undo(e.shiftKey)
        }
      }
      if (key === '?' && !writing) open('help')
      if (e.key === 'Escape') {
        if (target !== null) stop()
        else if (focus !== null) expand(null)
        else if (innerWidth <= 980) {
          showLeft(false)
          if (innerWidth <= 780) showRight(false)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const desk = p.desk
  const cables = p.cables.map((c) => ({ ...c, m: measure(p, c) }))
  const issue =
    cables.find((c) => c.m.currentStatus === 'short') ??
    cables.find((c) => c.m.status === 'short') ??
    cables.find((c) => c.m.status === 'tight') ??
    cables.find((c) => c.m.status === 'unknown')
  const arm = armFor(p, selected)
  const arms = p.devices.filter((d) => d.kind === 'arm')
  const angle = arm ? angleFor(p, arm.id) : 0
  const close = () => open('')
  const props = { p, edit, selected, select: pick }
  function slide(k: 'height' | 'angle', value: number) {
    go(null)
    edit(
      k === 'angle' && arm ? setAngle(p, arm.id, value) : { ...p, desk: { ...desk, [k]: value } },
      true,
    )
  }
  return (
    <div
      className="app"
      onPointerDownCapture={(e) => {
        if (target !== null && !(e.target as HTMLElement).closest('.motionrow .primary')) stop()
      }}
    >
      <header className="header">
        <div className="brand">
          <img width="29" height="29" src="/patch.svg" alt="" />
          Patch
        </div>
        <button title="Projects and revision history" className="filename" onClick={projects}>
          <FolderOpen />
          <span>{p.name}</span>
          <ChevronDown />
        </button>
        <span className="muted rev">
          {dirty
            ? 'Unsaved changes'
            : saved
              ? (saved.historical ? 'History · ' : 'Revision ') + saved.revision
              : fresh
                ? 'Example'
                : 'New project'}
        </span>
        <div className="grow" />
        <button className="icon help" title="Quick guide" onClick={() => open('help')}>
          <CircleHelp />
        </button>
        <button
          className="icon"
          title="Undo (Ctrl+Z)"
          disabled={!past.current.length}
          onClick={() => undo()}
        >
          <Undo2 />
        </button>
        <button
          className="icon"
          title="Redo (Ctrl+Shift+Z)"
          disabled={!future.current.length}
          onClick={() => undo(true)}
        >
          <Redo2 />
        </button>
        <span className="sep" />
        <button className="outline" disabled={busy} onClick={() => save()}>
          <Save />
          {saved?.historical ? 'Save a copy' : 'Save'}
        </button>
        <button className="dark" onClick={() => open(user ? 'account' : 'signin')}>
          <UserRound />
          <span>{user ? 'Account' : 'Sign in'}</span>
        </button>
      </header>
      <div className="toolbar">
        <button
          className={'icon ' + (left ? 'active' : '')}
          disabled={mode === 'Blueprint'}
          title="Equipment panel"
          onClick={() => {
            showLeft(!left)
            if (innerWidth < 980) showRight(false)
          }}
        >
          <PanelLeft />
        </button>
        <div className="tabs">
          {(
            [
              ['Workspace', Box],
              ['Schematic', Workflow],
              ['Blueprint', BookOpen],
            ] as const
          ).map(([m, Icon]) => (
            <button key={m} title={m} className={mode === m ? 'current' : ''} onClick={() => page(m)}>
              <Icon />
              {m}
            </button>
          ))}
        </div>
        <div className="grow" />
        {mode === 'Workspace' && (
          <>
            <button className={xray ? 'active' : ''} onClick={() => see(!xray)}>
              <ScanLine />
              X-ray
            </button>
            <span className="sep" />
            <div className="group">
              {layouts.map(([l, I, t]) => (
                <button
                  key={l}
                  className={(focus !== null ? 'single' : layout) === l ? 'active' : ''}
                  title={t}
                  onClick={() => {
                    if (l === 'single') expand(focus ?? 0)
                    else {
                      split(l)
                      expand(null)
                    }
                  }}
                >
                  <I />
                </button>
              ))}
            </div>
          </>
        )}
        {mode === 'Schematic' && (
          <button onClick={() => connect()}>
            <Route />
            Connect ports
          </button>
        )}
        <span className="sep" />
        <button
          disabled={mode === 'Blueprint'}
          className={'icon ' + (right ? 'active' : '')}
          title="Inspector"
          onClick={() => {
            showRight(!right)
            if (innerWidth < 980) showLeft(false)
          }}
        >
          <PanelRight />
        </button>
      </div>
      <div className="body">
        {mode === 'Blueprint' || printing ? (
          <Blueprint
            p={p}
            selected={selected}
            select={select}
            revision={dirty ? undefined : saved?.revision}
            initial={
              focus !== null
                ? [views[focus]]
                : views.slice(0, layout === 'grid' ? 4 : layout === 'single' ? 1 : 2)
            }
          />
        ) : (
          <>
            {left && (
              <aside className="library panel">
                <div className="paneltitle">
                  Equipment
                  <button title="Add equipment" onClick={() => open('add')}>
                    <Plus />
                  </button>
                </div>
                <div className="panelbody">
                  <button
                    onClick={() => pick('desk')}
                    className={'entry ' + (selected === 'desk' ? 'chosen' : '')}
                  >
                    <Glyph kind="desk" />
                    Standing desk
                  </button>
                  {p.devices.map((d) => (
                    <button
                      key={d.id}
                      className={'entry ' + (selected === d.id ? 'chosen' : '')}
                      onClick={() => pick(d.id)}
                      title={d.id + ' · ' + d.name}
                    >
                      <Glyph kind={d.kind} />
                      <span>{d.name}</span>
                      <i>{d.id}</i>
                    </button>
                  ))}
                  <button className="wide outline" onClick={() => open('add')}>
                    <Plus />
                    Add equipment
                  </button>
                  <div className="paneltitle">
                    Cables
                    <button title="Connect ports" onClick={() => connect()}>
                      <Plus />
                    </button>
                  </div>
                  {cables.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => pick(c.id)}
                      className={'entry ' + (selected === c.id ? 'chosen' : '')}
                    >
                      <i>{c.id}</i>
                      <span>{c.name}</span>
                      <em className={'dot ' + c.m.currentStatus} title={statuses[c.m.currentStatus]}>
                        {c.m.currentStatus === 'fits' ? <Check /> : <TriangleAlert />}
                      </em>
                    </button>
                  ))}
                  <button className="wide outline" onClick={() => connect()}>
                    <Route />
                    Connect ports
                  </button>
                </div>
              </aside>
            )}
            <main className="stage">
              {mode === 'Schematic' ? (
                <Schematic {...props} select={select} connect={(a, b) => connect(a.device, a.port, b)} />
              ) : (
                <>
                  <div className="canvas">
                    <Workspace
                      project={p}
                      selected={selected}
                      onSelect={select}
                      onChange={edit}
                      xray={xray}
                      layout={focus === null ? layout : 'single'}
                      views={focus === null ? views : [views[focus]]}
                      onExpand={(i) => expand(focus === null ? i : null)}
                      onView={(i, v) => look(views.map((x, j) => (j === (focus ?? i) ? v : x)))}
                    />
                  </div>
                  <div className="motion">
                    <div className="motionrow">
                      <div className="read">
                        <span>Desk height</span>
                        <b>{mm(desk.height)}</b>
                      </div>
                      <input
                        type="range"
                        aria-label="Desk height"
                        min={desk.min}
                        max={desk.max}
                        value={desk.height}
                        onChange={(e) => slide('height', +e.target.value)}
                        onLostPointerCapture={stop}
                        onPointerUp={stop}
                        onKeyUp={stop}
                        onBlur={stop}
                      />
                      {target !== null ? (
                        <button className="primary" onClick={stop}>
                          <Pause />
                          Stop
                        </button>
                      ) : (
                        <>
                          <button
                            className="outline"
                            disabled={desk.height <= desk.min}
                            onClick={() => go(desk.min)}
                          >
                            <ArrowDown />
                            Contract
                          </button>
                          <button
                            className="primary"
                            disabled={desk.height >= desk.max}
                            onClick={() => go(desk.max)}
                          >
                            <ArrowUp />
                            Extend
                          </button>
                        </>
                      )}
                    </div>
                    {arm && (
                      <div className="motionrow arm">
                        <div className="read">
                          {arms.length > 1 ? (
                            <select
                              className="arm-select"
                              value={arm.id}
                              aria-label="Active arm"
                              onChange={(e) => select(e.target.value)}
                            >
                              {arms.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.id} · {item.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span>Arm angle</span>
                          )}
                          <b>{angle}°</b>
                        </div>
                        <input
                          type="range"
                          aria-label="Arm angle"
                          min="-60"
                          max="60"
                          value={angle}
                          onChange={(e) => slide('angle', +e.target.value)}
                          onPointerUp={stop}
                          onKeyUp={stop}
                          onBlur={stop}
                        />
                        <button title="Reset angle" onClick={() => edit(setAngle(p, arm.id, 0))}>
                          <RotateCcw />
                          Reset
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </main>
            {right && <Inspector {...props} connect={connect} />}
          </>
        )}
      </div>
      <footer className="status">
        {issue ? (
          <button
            onClick={() => {
              pick(issue.id)
              showRight(true)
              if (mode === 'Blueprint') page('Workspace')
            }}
          >
            <TriangleAlert />
            {issue.id} ·{' '}
            {issue.m.currentStatus === 'short'
              ? 'Short by ' + mm(issue.m.current - issue.length!)
              : issue.m.status === 'short'
                ? 'Too short at full travel'
                : issue.m.status === 'tight'
                  ? 'Low slack at full travel'
                  : 'Length unknown'}
          </button>
        ) : (
          <span>{cables.length ? 'All checked routes fit' : 'No cables connected'}</span>
        )}
        <div className="grow" />
        <span className="hint">
          {mode === 'Blueprint' ? 'Print at actual size' : 'Drag to move　·　Scroll to zoom'}
        </span>
        <span>
          {p.devices.length + 1} {p.devices.length ? 'items' : 'item'}　 {p.cables.length}{' '}
          {p.cables.length === 1 ? 'cable' : 'cables'}　 mm
        </span>
      </footer>
      {dialog === 'help' && <Guide close={close} />}
      {dialog === 'add' && (
        <Add
          p={p}
          close={close}
          signedIn={user}
          add={(devices) => {
            edit({ ...p, devices: [...p.devices, ...devices] })
            pick(devices[0].id)
            close()
          }}
        />
      )}
      {dialog === 'connect' && (
        <Connect
          p={p}
          from={start}
          to={end}
          close={close}
          done={(c) => {
            edit({ ...p, cables: [...p.cables, c] })
            pick(c.id)
            close()
          }}
        />
      )}
      {dialog === 'files' && (
        <Modal title="Projects" close={close}>
          <Field label="Project name" value={p.name} commit={(name) => edit({ ...p, name })} />
          <div className="row">
            <button className="outline" onClick={() => load(empty())}>
              <Plus />
              New desk
            </button>
            <button className="outline" onClick={() => load(example())}>
              Load example
            </button>
            {user && (
              <button className="outline" onClick={() => save(true)}>
                Save a copy
              </button>
            )}
          </div>
          <h3>Saved projects</h3>
          {user ? (
            files.length ? (
              files.map((f) => (
                <div className="row fileline" key={f.id}>
                  <button
                    className="entry"
                    onClick={() =>
                      run(async () => {
                        const item = await request('/api/projects/' + f.id)
                        load(item.project, item)
                      })
                    }
                  >
                    <FolderOpen />
                    <span>{f.name}</span>
                    <i>REV {f.revision}</i>
                  </button>
                  <button
                    className="icon"
                    title={'Revision history for ' + f.name}
                    onClick={() =>
                      run(async () => {
                        historyRows(
                          (
                            await request<{ revisions: FileRow[] }>(
                              '/api/projects/' + f.id + '/revisions',
                            )
                          ).revisions,
                        )
                        open('history')
                      })
                    }
                  >
                    <History />
                  </button>
                </div>
              ))
            ) : (
              <p>No saved projects yet.</p>
            )
          ) : (
            <button className="dark" onClick={() => open('signin')}>
              Sign in to open saved desks
            </button>
          )}
        </Modal>
      )}
      {dialog === 'history' && (
        <Modal title="Revision history" close={close}>
          <p>
            Open a previous version to inspect or print it. Saving an older version creates a separate
            project.
          </p>
          {versions.map((v, i) => (
            <button
              key={v.revision}
              className="entry version"
              onClick={() =>
                run(async () => {
                  const item = await request('/api/projects/' + v.id + '?revision=' + v.revision)
                  load(item.project, { ...item, historical: i !== 0 })
                })
              }
            >
              <i>R{v.revision}</i>
              <span>{v.name}</span>
              <small>
                {new Date(v.updatedAt).toLocaleString(undefined, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </small>
            </button>
          ))}
          {versions.length === 100 && <p>Showing the 100 most recent revisions.</p>}
          <button className="outline wide" onClick={projects}>
            <ChevronLeft />
            All projects
          </button>
        </Modal>
      )}
      {(dialog === 'signin' || dialog === 'reauth') && (
        <Modal title={dialog === 'reauth' ? 'Session expired' : 'Save your desk'} close={close}>
          {dialog === 'reauth' && (
            <p>
              Your edits are still here. After signing back in, save this draft as a new copy to avoid
              overwriting changes.
            </p>
          )}
          <p>
            Sign in through North Star Accounts to save and reopen private projects. Your current setup
            will follow you through sign-in.
          </p>
          {import.meta.env.DEV ? (
            <p>Local UI preview. Use the Worker with a registered origin for account features.</p>
          ) : location.hostname.endsWith('.workers.dev') ? (
            <a href="https://patch.northstarsoftware.com/">Open the sign-in site with a fresh sample</a>
          ) : (
            <button className="primary wide" onClick={login}>
              Continue to North Star Accounts
            </button>
          )}
        </Modal>
      )}
      {dialog === 'account' && (
        <Modal title="Your account" close={close}>
          <button className="outline wide" onClick={projects}>
            Open projects
          </button>
          <button
            className="wide"
            onClick={() => {
              if (dirty && !confirm('Sign out and discard unsaved edits?')) return
              run(async () => {
                await request('/auth/logout', 'POST')
                sign(false)
                returned(false)
                setFresh(true)
                setSaved(undefined)
                list([])
                historyRows([])
                past.current = []
                future.current = []
                origin.current = example()
                set(origin.current)
                restoreViews(origin.current)
                page('Workspace')
                close()
                tell('Signed out')
              })
            }}
          >
            <LogOut />
            Sign out
          </button>
        </Modal>
      )}
      {note && (
        <button className="toast" onClick={() => tell('')}>
          {note}
          <X />
        </button>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
