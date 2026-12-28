import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { useEffect, useMemo, useState, useRef } from 'react'
import { motion, reducedMotion } from './motion'
import Blueprint from './Blueprint'
import Schematic from './Schematic'
import {
  CircleHelp,
  Copy,
  ClipboardPaste,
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
  Check,
  Download,
  X,
  Route,
} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './app.css'
import type { End, Layout, Project, View } from './model'
import { recoverDraft, rememberGuest, prepareLogin } from './drafts'
import { example } from './example'
import { copyDesk, findDesk, publicDesks, type DeskExample } from './publicDesks'
import { Setup } from './Setup'
import { Home, Account } from './Home'
import { ThemeToggle } from './ThemeToggle'
import { Divider, Visibility } from './Panels'
import { constrained, copyTree, pasteDevice, removeItem } from './editing'
import type { Device } from './model'
import { measure } from './geometry'
import { Glyph, Field, Modal, ReachSummary } from './ui'
import { formatLength, setUnits, unitName, useUnits } from './units'
import { desktopCrossings } from './clearance'
import { nudge, turnDevice } from './placement'
import { downloadDesk, openDesk } from './deskFile'
import { OpenFile } from './OpenFile'
import { begin, draftHash, projectHash, readPlace, retreat, settle, showing, visit } from './navigation'
import { Add, Connect, Guide } from './dialogs'
import { Inspector } from './Inspector'
import Workspace from './Workspace'
import { stock } from './stock'
import { conflicts } from './fit'
import './motion.css'

import { type FileRow, type Saved, ExpiredSession, MissingProject, request } from './projectApi'
function defaultLayout(): NonNullable<Project['workspace']> {
  return {
    layout: 'columns',
    focus: 0,
    views: ['Perspective', 'Top', 'Front', 'Side'],
    xray: false,
    selected: 'C01',
  }
}
function selection(p: Project, id: string) {
  if (id === 'desk' || p.devices.some((d) => d.id === id) || p.cables.some((c) => c.id === id)) return id
  return ''
}
const auth = new URLSearchParams(location.search).get('auth')
const initialSample = findDesk(location.hash)
const linked = readPlace(location.hash)
let restoredDraft = false
function boot() {
  if (auth) history.replaceState({}, '', location.pathname)
  try {
    const doc = recoverDraft(!!auth)
    if (doc) {
      restoredDraft = true
      return doc
    }
  } catch {
    /* Blocked storage must not prevent opening the planner. */
  }
  return initialSample ? copyDesk(initialSample) : example()
}
const layouts = [
  ['single', Square, 'Single view'],
  ['columns', Columns2, 'Side by side'],
  ['rows', Rows2, 'Stacked'],
  ['grid', Grid2X2, 'Four views'],
] as const
function App() {
  const units = useUnits()
  const [p, set] = useState<Project>(boot)
  const [saved, setSaved] = useState<Saved>()
  const [userId, identify] = useState<string | null>(null)
  const user = !!userId
  const [ready, authenticated] = useState(import.meta.env.DEV)
  const [home, browse] = useState(
    linked.kind === 'project' || (restoredDraft ? !auth && !location.hash : !initialSample),
  )
  const [guest, setGuest] = useState(import.meta.env.DEV)
  const [action, choose] = useState<{
    file: FileRow
    kind: 'Duplicate' | 'Rename'
    name: string
  }>()
  const [doomed, condemn] = useState<FileRow>()
  const copied = useRef<Device[] | undefined>(undefined)
  const [busy, wait] = useState(false)
  const [files, list] = useState<FileRow[]>([])
  const [versions, historyRows] = useState<FileRow[]>([])
  const [note, tell] = useState(
    auth && auth !== 'ok'
      ? 'Sign-in did not complete. Your previous session is unchanged.'
      : restoredDraft && !auth
        ? 'Recovered the unsaved desk from this tab.'
        : '',
  )
  const initial = p.workspace ?? defaultLayout()
  const [selected, select] = useState(selection(p, initial.selected)),
    [dialog, open] = useState('')
  const [left, showLeft] = useState(innerWidth > 1110),
    [right, showRight] = useState(innerWidth > 780)
  // When crossing into an overlay layout, leave the canvas accessible.
  useEffect(() => {
    const library = matchMedia('(max-width: 980px)')
    const inspector = matchMedia('(max-width: 780px)')
    const collapse = () => {
      if (library.matches) showLeft(false)
      if (inspector.matches) showRight(false)
    }
    library.addEventListener('change', collapse)
    inspector.addEventListener('change', collapse)
    return () => {
      library.removeEventListener('change', collapse)
      inspector.removeEventListener('change', collapse)
    }
  }, [])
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
  const hidden = p.workspace?.hidden ?? []
  function visibility(id: string) {
    const changed = hidden.includes(id) ? hidden.filter((k) => k !== id) : [...hidden, id]
    edit({ ...p, workspace: { ...snapshot().workspace!, hidden: changed } })
    if (!hidden.includes(id) && selected === id) select('')
  }
  function snapshot(): Project {
    return { ...p, workspace: { layout, focus, views, xray, hidden, selected: selection(p, selected) } }
  }
  function restoreViews(doc: Project) {
    const view = doc.workspace ?? defaultLayout()
    split(view.layout)
    look(view.views)
    expand(view.focus)
    see(view.xray)
    select(!doc.devices.length ? 'desk' : selection(doc, view.selected))
  }
  const [start, connectFrom] = useState<End>(),
    [end, connectTo] = useState<End>()
  const [target, go] = useState<number | null>(null)
  const shortcut = useRef({ save: () => {}, print: () => {} })
  const past = useRef<Project[]>([]),
    future = useRef<Project[]>([]),
    origin = useRef(p),
    latest = useRef(p)
  latest.current = p
  // Distinguishes the open document from the one a slow request started with.
  const opened = useRef(0)
  const place = useRef(initialSample ? '#' + initialSample.slug : draftHash)
  const nudging = useRef(false)
  const [fresh, setFresh] = useState(!restoredDraft)
  const [returning, returned] = useState(restoredDraft)
  const dirty = saved ? saved.project !== p : !!past.current.length || returning
  const leaving = useRef(false)
  const live = useRef({ dirty, home })
  live.current = { dirty, home }
  function edit(q: Project, transient = false) {
    // Travel carries on over other edits, but a change to the desk itself takes over.
    if (target !== null && q.desk !== latest.current.desk) go(null)
    commit(q, transient)
  }
  function commit(q: Project, transient = false) {
    if (!transient && q !== origin.current) {
      // A drag ends on the object already shown. React would skip that update and
      // leave Undo, the unsaved label and guest recovery behind, so pass a copy.
      if (q === latest.current) q = { ...q }
      past.current = [...past.current.slice(-79), origin.current]
      origin.current = q
      future.current = []
    }
    latest.current = q
    set(q)
  }
  function stop() {
    go(null)
    nudging.current = false
    if (origin.current !== latest.current) commit(latest.current)
  }
  function undo(redo = false) {
    if (nudging.current) stop()
    const src = redo ? future : past,
      dst = redo ? past : future
    const last = src.current.pop()
    if (last) {
      go(null)
      dst.current.push(origin.current)
      origin.current = last
      latest.current = last
      motion(() => {
        set(last)
        select(selection(last, selected))
      })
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
  function load(project: Project, meta?: Saved, sample?: DeskExample, unsaved = false) {
    if (live.current.dirty && !confirm('Replace this setup? Unsaved edits will be lost.')) return false
    go(null)
    page('Workspace')
    browse(false)
    opened.current++
    place.current = sample
      ? '#' + sample.slug
      : meta
        ? projectHash(meta.id, meta.historical ? meta.revision : undefined)
        : draftHash
    visit(place.current)
    setFresh(!!sample)
    returned(unsaved)
    setSaved(meta)
    origin.current = project
    latest.current = project
    nudging.current = false
    past.current = []
    future.current = []
    set(project)
    restoreViews(project)
    open('')
    return true
  }
  function openSample(sample: DeskExample) {
    return load(copyDesk(sample), undefined, sample)
  }
  function openProject(id: string, revision?: number) {
    run(async () => {
      try {
        const result = await request(
          '/api/projects/' + encodeURIComponent(id) + (revision ? '?revision=' + revision : ''),
        )
        if (!load(result.project, { ...result, historical: !!revision })) retreat()
      } catch (e) {
        if (e instanceof MissingProject) {
          projects(true)
          refresh()
          tell('That project is not in your account. It may have been deleted.')
          return
        }
        if (live.current.home && location.hash === showing()) settle('')
        else retreat()
        throw e
      }
    })
  }
  // Back, Forward and edited links. Leaving for Projects keeps the draft there.
  function follow() {
    const { hash } = location
    if (hash === showing()) return
    if (busy || dialog || document.querySelector('dialog[open]')) {
      if (!busy) open('')
      retreat()
      return
    }
    const next = readPlace(hash)
    const sample = findDesk(hash)
    if (hash === place.current && (opened.current > 0 || dirty || sample)) {
      browse(false)
      settle(hash)
    } else if (sample) {
      if (!openSample(sample)) retreat()
    } else if (next.kind === 'project') {
      if (user) openProject(next.id, next.revision)
      else {
        projects(true)
        tell('Sign in to open this project.')
      }
    } else projects(true)
  }
  const visitor = useRef({ follow, openProject })
  visitor.current = { follow, openProject }
  useEffect(() => {
    const waiting = home && linked.kind === 'project'
    begin(waiting ? location.hash : home ? '' : initialSample && !auth ? place.current : draftHash)
    const listen = () => visitor.current.follow()
    window.addEventListener('hashchange', listen)
    return () => window.removeEventListener('hashchange', listen)
  }, [])
  useEffect(() => {
    if (import.meta.env.DEV) return
    request<{ user: { id: string } | null }>('/api/me')
      .then((d) => {
        identify(d.user?.id ?? null)
        setGuest(!d.user)
        if (linked.kind === 'project' && live.current.home && showing() === location.hash && showing()) {
          if (d.user) visitor.current.openProject(linked.id, linked.revision)
          else {
            settle('')
            tell('Sign in to open this project.')
          }
        }
        if (auth === 'ok')
          tell(
            d.user
              ? restoredDraft
                ? 'Signed in. Save to keep this setup.'
                : 'Signed in.'
              : 'Your session expired. Please sign in again.',
          )
      })
      .catch(() => {
        if (live.current.home && showing()) settle('')
        tell('Account service unavailable. You can still edit.')
      })
      .finally(() => authenticated(true))
  }, [])
  useEffect(() => {
    if (!note) return
    const id = setTimeout(() => tell(''), 6500)
    return () => clearTimeout(id)
  }, [note])
  // Keep guest edits only within this tab. Never put private saved projects
  // or the draft of an expired account session in guest recovery.
  const storageWarned = useRef(false)
  useEffect(() => {
    if (!ready || leaving.current) return
    try {
      if (!guest || user || saved || !dirty) rememberGuest(undefined)
      else if (origin.current === p) rememberGuest(snapshot())
    } catch {
      if (dirty && guest && !storageWarned.current) {
        storageWarned.current = true
        tell('This tab cannot keep a recovery copy. Save before leaving.')
      }
    }
  }, [ready, guest, user, saved, p, dirty, layout, views, xray, focus, selected])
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
      duration = reducedMotion() ? 1 : Math.max(150, Math.abs(initial - target) * 4)
    let id = 0
    function step(now: number) {
      const u = Math.min(1, Math.max(0, (now - t0) / duration))
      const doc = latest.current
      const { min, max } = doc.desk
      const height = u < 1 ? Math.round(initial + (target! - initial) * (u * u * (3 - 2 * u))) : target!
      // Render each step at once, so an edit in between starts from the same pose.
      flushSync(() =>
        commit({ ...doc, desk: { ...doc.desk, height: Math.min(max, Math.max(min, height)) } }, u < 1),
      )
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
        identify(null)
        copied.current = undefined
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
    try {
      prepareLogin(!home || dirty ? snapshot() : undefined)
    } catch {
      if (dirty) {
        open('')
        tell('Sign-in paused. Allow browser storage first to preserve your desk.')
        return
      }
    }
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
      const document = opened.current
      const data = await request<Pick<Saved, 'id' | 'revision'>>(
        '/api/projects' + (previous ? '/' + previous.id : ''),
        previous ? 'PUT' : 'POST',
        { project: snapshot(), revision: previous?.revision },
      )
      // Another desk may have opened meanwhile. It must not inherit this project.
      if (opened.current !== document) {
        refresh()
        tell('Saved ' + p.name + ' · revision ' + data.revision)
        return
      }
      setSaved({ ...data, project: p })
      returned(false)
      place.current = projectHash(data.id)
      if (showing()) settle(place.current)
      open('')
      tell('Saved revision ' + data.revision)
    })
  }
  const [requestId, reloadCards] = useState(0)
  const [refreshing, reading] = useState(false)
  function refresh() {
    reloadCards((n) => n + 1)
  }
  useEffect(() => {
    if (!home || !userId) {
      reading(false)
      return
    }
    // Background listing must not block New project or the example. Drop
    // late responses on navigation, sign-out or a newer refresh.
    let current = true
    reading(true)
    request<{ projects: FileRow[] }>('/api/projects')
      .then(({ projects }) => {
        if (current) motion(() => list(projects))
      })
      .catch((e) => {
        if (!current) return
        if (e instanceof ExpiredSession) {
          identify(null)
          list([])
          historyRows([])
          copied.current = undefined
          tell('Your session expired. Sign in to reopen saved projects.')
        } else tell('Could not refresh saved projects. Try Refresh projects.')
      })
      .finally(() => {
        if (current) reading(false)
      })
    return () => {
      current = false
    }
  }, [home, userId, requestId])
  function projects(arrived = false) {
    stop()
    open('')
    browse(true)
    if (arrived) settle('')
    else visit('')
  }
  function versionsFor(file: FileRow) {
    run(async () => {
      historyRows(
        (await request<{ revisions: FileRow[] }>('/api/projects/' + file.id + '/revisions')).revisions,
      )
      open('history')
    })
  }
  function openFile(file: FileRow) {
    openProject(file.id)
  }
  function nameProject(kind: 'Duplicate' | 'Rename', file: FileRow) {
    choose({
      kind,
      file,
      name: file.name.slice(0, 245) + (kind === 'Duplicate' ? ' (copy)' : ''),
    })
    open('name')
  }
  function applyName() {
    if (!action) return
    const { file, kind } = action
    const name = action.name.trim() || 'Untitled desk'
    run(async () => {
      const item = await request('/api/projects/' + file.id + '?revision=' + file.revision)
      const duplicate = kind === 'Duplicate'
      const data = await request<Pick<Saved, 'id' | 'revision'>>(
        '/api/projects' + (duplicate ? '' : '/' + file.id),
        duplicate ? 'POST' : 'PUT',
        {
          project: { ...item.project, name },
          revision: duplicate ? undefined : file.revision,
        },
      )
      // Keep the open desk on the renamed revision so its next save still matches.
      if (!duplicate && saved?.id === file.id && !saved.historical && saved.revision === file.revision) {
        // Undo steps take the name too, and the saved document keeps its identity among them.
        const titled = new Map<Project, Project>()
        const title = (q: Project) => {
          if (!titled.has(q)) titled.set(q, { ...q, name })
          return titled.get(q)!
        }
        past.current = past.current.map(title)
        future.current = future.current.map(title)
        origin.current = title(origin.current)
        setSaved({ ...data, project: title(saved.project) })
        set(title(latest.current))
      }
      refresh()
      open('')
      tell(duplicate ? 'Copy saved' : 'Project renamed')
    })
  }
  function deleteProject(file: FileRow) {
    run(async () => {
      await request('/api/projects/' + file.id, 'DELETE', { revision: file.revision })
      if (saved?.id === file.id) {
        // Unsaved edits outlive the project and save as a new one.
        opened.current++
        place.current = draftHash
        returned(dirty)
        if (!dirty) {
          past.current = []
          future.current = []
        }
        setSaved(undefined)
      }
      motion(() => list((rows) => rows.filter((row) => row.id !== file.id)))
      refresh()
      open('')
      tell('Project deleted')
    })
  }
  function logout() {
    if (dirty && !confirm('Sign out and discard unsaved edits?')) return
    run(async () => {
      await request('/auth/logout', 'POST')
      opened.current++
      place.current = draftHash
      setGuest(true)
      identify(null)
      copied.current = undefined
      returned(false)
      setFresh(true)
      setSaved(undefined)
      list([])
      historyRows([])
      choose(undefined)
      past.current = []
      future.current = []
      origin.current = example()
      set(origin.current)
      restoreViews(origin.current)
      page('Workspace')
      browse(true)
      open('')
      settle('')
      tell('Signed out')
    })
  }
  function openLocal(file: File) {
    run(async () => {
      const project = await openDesk(file)
      if (load(project, undefined, undefined, true)) tell('Opened ' + project.name + ' as a new desk.')
    })
  }
  function download() {
    downloadDesk(snapshot())
    if (dialog === 'signin' || dialog === 'files') close()
    tell('Download requested · ' + p.name)
  }
  const account = {
    userId,
    ready,
    busy,
    login: () => (import.meta.env.DEV ? open('signin') : login()),
    logout,
  }
  const currentDevice = p.devices.find((d) => d.id === selected)
  function copySelection() {
    if (!currentDevice) return
    copied.current = copyTree(p, currentDevice)
    const children = copied.current.length - 1
    tell(
      'Copied ' +
        currentDevice.name +
        (children ? ' + ' + children + ' attached' : '') +
        ' · Ctrl+V to paste',
    )
  }
  function pasteSelection() {
    if (!copied.current) return
    if (p.devices.length + copied.current.length > 256) {
      tell('This project can hold 256 devices.')
      return
    }
    stop()
    const copy = pasteDevice(p, copied.current)
    motion(() => {
      edit(copy.project)
      select(copy.id)
      tell('Pasted ' + copy.id + (copied.current!.length > 1 ? ' and attached equipment' : ''))
    })
  }
  function removeSelection() {
    const next = removeItem(p, selected)
    if (next === p) return
    const count = p.cables.length - next.cables.length
    if (
      count > 0 &&
      p.devices.some((d) => d.id === selected) &&
      !confirm(
        'Remove ' +
          selected +
          ' and disconnect ' +
          count +
          ' attached cable' +
          (count === 1 ? '' : 's') +
          '?',
      )
    )
      return
    motion(() => {
      edit(next)
      select('')
      tell('Removed ' + selected + ' · Ctrl+Z to undo')
    })
  }
  shortcut.current = {
    save: () => save(),
    print: () => {
      stop()
      page('Blueprint')
    },
  }
  useEffect(() => {
    const canTransfer = (e: Event) =>
      !dialog &&
      !home &&
      !document.querySelector('dialog[open]') &&
      mode !== 'Blueprint' &&
      !(
        e.target instanceof Element &&
        e.target.closest('input,textarea,select,[role="combobox"],[contenteditable]')
      ) &&
      !window.getSelection()?.toString().trim()
    // Some embedded browsers send clipboard events instead of a key chord.
    // Store only a plain identifier on the system clipboard, never the project.
    const onCopy = (e: ClipboardEvent) => {
      if (!currentDevice || !canTransfer(e)) return
      e.preventDefault()
      copySelection()
      e.clipboardData?.setData('text/plain', 'Patch · ' + currentDevice.id)
    }
    const onPaste = (e: ClipboardEvent) => {
      if (!copied.current || !canTransfer(e)) return
      e.preventDefault()
      pasteSelection()
    }
    const onKey = (e: KeyboardEvent) => {
      if (dialog || home || document.querySelector('dialog[open]')) return
      const writing =
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable || !!e.target.closest('input,textarea,select,[role="combobox"]'))
      const key = e.key.toLowerCase()
      const command = e.metaKey || e.ctrlKey
      if (
        !writing &&
        !command &&
        mode !== 'Blueprint' &&
        (key === 'delete' || key === 'backspace') &&
        !e.repeat
      ) {
        e.preventDefault()
        stop()
        removeSelection()
        return
      }
      if (
        key === 'r' &&
        !e.repeat &&
        !writing &&
        !command &&
        !e.altKey &&
        mode === 'Workspace' &&
        currentDevice
      ) {
        const next = turnDevice(p, currentDevice, (currentDevice.yaw ?? 0) + (e.shiftKey ? 90 : -90))
        if (next !== p) {
          e.preventDefault()
          stop()
          edit(next)
        }
        return
      }
      const step = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key]
      if (
        step &&
        currentDevice &&
        mode === 'Workspace' &&
        !writing &&
        !command &&
        !e.altKey &&
        !(e.target instanceof Element && e.target.closest('[role="slider"],[role="separator"]'))
      ) {
        e.preventDefault()
        if (target !== null) stop()
        const size = e.shiftKey ? 1 : 10
        const next = nudge(latest.current, selected, step[0] * size, step[1] * size)
        if (next === latest.current) return
        nudging.current = true
        commit(next, true)
        return
      }
      if (command) {
        if (canTransfer(e) && ((key === 'c' && currentDevice) || (key === 'v' && copied.current))) {
          e.preventDefault()
          if (key === 'c') copySelection()
          else pasteSelection()
          return
        }
        if (key === 's' || (key === 'p' && mode !== 'Blueprint')) {
          e.preventDefault()
          if (e.target instanceof HTMLElement && writing) e.target.blur()
          window.setTimeout(() => (key === 's' ? shortcut.current.save() : shortcut.current.print()), 0)
          return
        }
        const canUndo = !writing || (e.target instanceof HTMLInputElement && e.target.type === 'range')
        if (canUndo && key === 'z') {
          e.preventDefault()
          undo(e.shiftKey)
        }
        if (canUndo && key === 'y' && e.ctrlKey) {
          e.preventDefault()
          undo(true)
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
    // A held arrow key is one undo step, recorded when it is released.
    const release = () => {
      if (nudging.current) stop()
    }
    window.addEventListener('keyup', release)
    window.addEventListener('blur', release)
    window.addEventListener('keydown', onKey)
    window.addEventListener('copy', onCopy)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('keyup', release)
      window.removeEventListener('blur', release)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('copy', onCopy)
      window.removeEventListener('paste', onPaste)
    }
  })
  const desk = p.desk
  const deskName = desk.min === desk.max ? 'Fixed desk' : 'Standing desk'
  const cables = useMemo(
    () =>
      p.cables.map((c) => {
        const m = measure(p, c)
        return { ...c, m, crosses: desktopCrossings(p, c, m).length > 0 }
      }),
    [p],
  )
  const solids = useMemo(() => stock(p), [p])
  const clashes = useMemo(() => conflicts(p, solids), [p, solids])
  const affected = new Set(clashes.flatMap((c) => [c.a, c.b]))
  const issue =
    cables.find((c) => c.m.currentStatus === 'short') ??
    cables.find((c) => c.m.status === 'short') ??
    cables.find((c) => c.m.status === 'tight') ??
    cables.find((c) => c.crosses) ??
    cables.find((c) => c.m.status === 'unknown')
  const hiddenLast = (a: { id: string }, b: { id: string }) =>
    Number(hidden.includes(a.id)) - Number(hidden.includes(b.id))
  const close = () => open('')
  const props = { p, edit, selected, select: pick }
  return (
    <div
      className={home ? 'home-shell' : 'app'}
      onPointerDownCapture={(e) => {
        // Selecting on the drawing replaces the inspector. Commit its open field first.
        const field = document.activeElement
        if (
          field instanceof HTMLElement &&
          field.matches('.inspector input') &&
          (e.target as Element).closest('.stage')
        )
          flushSync(() => field.blur())
        if (target !== null && !(e.target as HTMLElement).closest('.travel .primary')) stop()
      }}
    >
      {home ? (
        <Home
          {...account}
          files={files}
          refresh={refresh}
          refreshing={refreshing}
          blocked={!!dialog}
          create={() => open('setup')}
          openLocal={openLocal}
          sample={openSample}
          openProject={openFile}
          history={versionsFor}
          duplicate={(f) => nameProject('Duplicate', f)}
          rename={(f) => nameProject('Rename', f)}
          remove={(f) => {
            condemn(f)
            open('delete')
          }}
          draftName={dirty ? p.name : undefined}
          resume={() => {
            browse(false)
            visit(place.current)
          }}
        />
      ) : (
        <>
          <header className="header">
            <button
              className="brand"
              title="All projects"
              aria-label="All projects"
              onClick={() => projects()}
            >
              <img width="29" height="29" src="/patch.svg" alt="" />
              Patch
            </button>
            <button
              title="Projects and revision history"
              className="filename"
              onClick={() => open('files')}
            >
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
            <ThemeToggle />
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
            {!user && (
              <button
                className="outline quick-file"
                title="Download desk file"
                aria-label="Download desk file"
                onClick={download}
              >
                <Download />
                <span>Download</span>
              </button>
            )}
            <button className="outline" disabled={busy} onClick={() => save()}>
              <Save />
              {saved?.historical ? 'Save a copy' : 'Save'}
            </button>
            <Account {...account} />
          </header>
          <div className="toolbar">
            <button
              className={'icon ' + (left ? 'active' : '')}
              disabled={mode === 'Blueprint'}
              title="Equipment panel"
              onClick={() =>
                motion(() => {
                  showLeft(!left)
                  if (innerWidth <= 780) showRight(false)
                })
              }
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
                <button
                  key={m}
                  title={m}
                  className={mode === m ? 'current' : ''}
                  onClick={() =>
                    motion(() => {
                      page(m)
                      if (innerWidth <= 980) showLeft(false)
                      if (innerWidth <= 780) showRight(false)
                    })
                  }
                >
                  <Icon />
                  {m}
                </button>
              ))}
            </div>
            <div className="grow" />
            {mode === 'Workspace' && (
              <>
                <div className="travel" aria-label="Desk travel">
                  <span className="mono">{formatLength(desk.height)}</span>
                  {desk.min === desk.max ? (
                    <button
                      title="Adjust fixed height"
                      onClick={() => {
                        pick('desk')
                        showRight(true)
                      }}
                    >
                      Fixed
                    </button>
                  ) : target !== null ? (
                    <button className="primary" onClick={stop}>
                      <Pause />
                      Stop
                    </button>
                  ) : (
                    <>
                      <button
                        title="Contract"
                        disabled={desk.height <= desk.min}
                        onClick={() => go(desk.min)}
                      >
                        <ArrowDown />
                        <span>Contract</span>
                      </button>
                      <button
                        className="primary"
                        title="Extend"
                        disabled={desk.height >= desk.max}
                        onClick={() => go(desk.max)}
                      >
                        <ArrowUp />
                        <span>Extend</span>
                      </button>
                    </>
                  )}
                </div>
                <span className="sep" />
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
                      onClick={() =>
                        motion(() => {
                          if (l === 'single') expand(focus ?? 0)
                          else {
                            split(l)
                            expand(null)
                          }
                        })
                      }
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
              onClick={() =>
                motion(() => {
                  showRight(!right)
                  if (innerWidth <= 980) showLeft(false)
                })
              }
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
                      <div className="edit-actions">
                        {currentDevice && (
                          <button title="Copy device (Ctrl+C)" onClick={copySelection}>
                            <Copy />
                          </button>
                        )}
                        {copied.current && (
                          <button title="Paste device (Ctrl+V)" onClick={pasteSelection}>
                            <ClipboardPaste />
                          </button>
                        )}
                        <button title="Add equipment" onClick={() => open('add')}>
                          <Plus />
                        </button>
                      </div>
                    </div>
                    <div className="panelbody devices">
                      <Visibility
                        name={deskName}
                        muted={hidden.includes('desk')}
                        toggle={() => motion(() => visibility('desk'))}
                      >
                        <button
                          onClick={() => pick('desk')}
                          className={'entry ' + (selected === 'desk' ? 'chosen' : '')}
                        >
                          <Glyph kind="desk" />
                          <span>{deskName}</span>
                        </button>
                      </Visibility>
                      {[...p.devices].sort(hiddenLast).map((d) => (
                        <Visibility
                          key={d.id}
                          name={d.name}
                          muted={hidden.includes(d.id)}
                          toggle={() => motion(() => visibility(d.id))}
                        >
                          <button
                            className={'entry ' + (selected === d.id ? 'chosen' : '')}
                            onClick={() => pick(d.id)}
                            title={d.id + ' · ' + d.name}
                          >
                            <Glyph kind={d.kind} />
                            <span>{d.name}</span>
                            {affected.has(d.id) && (
                              <TriangleAlert className="fit-mark" aria-label="Check clearance" />
                            )}
                            <i>{d.id}</i>
                          </button>
                        </Visibility>
                      ))}
                      <button className="wide outline" onClick={() => open('add')}>
                        <Plus />
                        Add equipment
                      </button>
                    </div>
                    <Divider label="equipment and cables" />
                    <div className="paneltitle">
                      Cables
                      <button title="Connect ports" onClick={() => connect()}>
                        <Plus />
                      </button>
                    </div>
                    <div className="panelbody wire-list">
                      {[...cables].sort(hiddenLast).map((c) => (
                        <Visibility
                          key={c.id}
                          name={c.id}
                          muted={hidden.includes(c.id)}
                          toggle={() => motion(() => visibility(c.id))}
                        >
                          <button
                            onClick={() => pick(c.id)}
                            className={'entry ' + (selected === c.id ? 'chosen' : '')}
                          >
                            <i>{c.id}</i>
                            <span>{c.name}</span>
                            <em
                              className={
                                'dot ' + (c.crosses && c.m.status === 'fits' ? 'tight' : c.m.status)
                              }
                              title="Full travel"
                            >
                              {c.m.status === 'fits' && !c.crosses ? <Check /> : <TriangleAlert />}
                            </em>
                            <ReachSummary m={c.m} crosses={c.crosses} />
                          </button>
                        </Visibility>
                      ))}
                      <button className="wide outline" onClick={() => connect()}>
                        <Route />
                        Connect ports
                      </button>
                    </div>
                    <Divider side="left" label="equipment panel" />
                  </aside>
                )}

                <main className="stage">
                  {mode === 'Schematic' ? (
                    <Schematic
                      {...props}
                      select={select}
                      connect={(a, b) => connect(a.device, a.port, b)}
                    />
                  ) : (
                    <>
                      <div className="canvas">
                        <Workspace
                          key={opened.current}
                          solids={solids}
                          project={p}
                          hidden={hidden}
                          animating={target !== null}
                          selected={selected}
                          onSelect={select}
                          onChange={edit}
                          xray={xray}
                          layout={focus === null ? layout : 'single'}
                          focus={focus}
                          views={views}
                          onExpand={(i) => motion(() => expand(focus === null ? i : null))}
                          onView={(i, v) => look(views.map((x, j) => (j === i ? v : x)))}
                        />
                      </div>
                    </>
                  )}
                </main>

                {right && (
                  <Inspector clashes={clashes} {...props} connect={connect} remove={removeSelection} />
                )}
              </>
            )}
          </div>

          <footer className="status">
            {clashes.length > 0 && (
              <button
                className="fit-alert"
                title="Check equipment through desk travel at these angles"
                onClick={() => {
                  pick(clashes[0].a)
                  showRight(true)
                  page('Workspace')
                }}
              >
                <TriangleAlert />
                {clashes.length} {clashes.length === 1 ? 'overlap' : 'overlaps'}
                {!clashes[0].now && ' during travel'}
              </button>
            )}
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
                  ? 'Short by ' + formatLength(issue.m.current - issue.length!)
                  : issue.m.status === 'short'
                    ? 'Too short at full travel'
                    : issue.m.status === 'tight'
                      ? 'Low slack at full travel'
                      : issue.crosses
                        ? 'Passes through the desktop'
                        : 'Length unknown'}
              </button>
            ) : (
              <span>{cables.length ? 'All checked routes fit' : 'No cables connected'}</span>
            )}
            <div className="grow" />
            <span className="hint">
              {mode === 'Blueprint' ? 'Print at actual size' : 'Drag to move　·　Scroll to zoom'}
            </span>
            <span className="count">
              {p.devices.length + 1} {p.devices.length ? 'items' : 'item'}　 {p.cables.length}{' '}
              {p.cables.length === 1 ? 'cable' : 'cables'}
            </span>
            <button
              className="units"
              title={'Switch to ' + (units === 'mm' ? 'inches' : 'millimetres')}
              onClick={() => setUnits(units === 'mm' ? 'in' : 'mm')}
            >
              {unitName()} / {unitName('run')}
            </button>
          </footer>
        </>
      )}
      {dialog === 'setup' && (
        <Setup close={close} create={(project) => load(project, undefined, undefined, true)} />
      )}
      {dialog === 'name' && action && (
        <Modal title={action.kind} close={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              applyName()
            }}
          >
            <label className="field">
              Project name
              <input
                data-autofocus
                maxLength={256}
                placeholder="Untitled desk"
                value={action.name}
                onChange={(e) => choose({ ...action, name: e.target.value })}
              />
            </label>
            <div className="row">
              <button type="button" onClick={close}>
                Cancel
              </button>
              <button className="primary" disabled={busy || !action.name.trim()}>
                {action.kind}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {dialog === 'delete' && doomed && (
        <Modal title="Delete project?" close={close}>
          <p className="delete-project">
            This permanently deletes <b>{doomed.name}</b> and all its revisions. This cannot be undone.
          </p>
          <div className="row">
            <button data-autofocus onClick={close}>
              Cancel
            </button>
            <button className="primary danger" disabled={busy} onClick={() => deleteProject(doomed)}>
              Delete
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'help' && <Guide close={close} />}
      {dialog === 'add' && (
        <Add
          p={p}
          close={close}
          signedIn={user}
          add={(devices) =>
            motion(() => {
              edit(constrained({ ...p, devices: [...p.devices, ...devices] }))
              pick(devices[0].id)
              close()
            })
          }
        />
      )}
      {dialog === 'connect' && (
        <Connect
          p={p}
          selected={selected}
          from={start}
          to={end}
          close={close}
          done={(c) =>
            motion(() => {
              edit({ ...p, cables: [...p.cables, c] })
              pick(c.id)
              close()
            })
          }
        />
      )}
      {dialog === 'files' && (
        <Modal title="Projects" close={close}>
          <Field label="Project name" value={p.name} commit={(name) => edit({ ...p, name })} />
          <div className="row">
            <button className="outline" disabled={busy} onClick={() => open('setup')}>
              <Plus />
              New desk
            </button>
            <button className="outline" disabled={busy} onClick={() => openSample(publicDesks[0])}>
              Load example
            </button>
            {user && (
              <button className="outline" disabled={busy} onClick={() => save(true)}>
                Save a copy
              </button>
            )}
          </div>
          <div className="row">
            <OpenFile open={openLocal} disabled={busy} />
            <button className="outline" onClick={download}>
              <Download />
              Download file
            </button>
          </div>
          {saved && (
            <button
              className="outline wide"
              onClick={() =>
                versionsFor({ id: saved.id, name: p.name, updatedAt: '', revision: saved.revision })
              }
            >
              <History />
              Revision history
            </button>
          )}
          <button className="wide" onClick={() => projects()}>
            <FolderOpen />
            All projects
          </button>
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
              onClick={() => openProject(v.id, i === 0 ? undefined : v.revision)}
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
          <button className="outline wide" onClick={() => projects()}>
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
          <button className="outline wide" onClick={download}>
            <Download />
            Download a file instead
          </button>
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
