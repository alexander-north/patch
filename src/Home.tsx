import { motion } from './motion'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Clock3,
  Ellipsis,
  Files,
  History,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  UserRound,
} from 'lucide-react'
import { publicDesks, type DeskExample } from './publicDesks'
import { DeskPreview as Drawing } from './DeskPreview'
import { measure } from './geometry'
import { formatLength, formatRun, plain, unitName, setUnits, useUnits } from './units'
import type { Project } from './model'
import type { FileRow, Saved } from './projectApi'
import { OpenFile } from './OpenFile'
import { ThemeToggle } from './ThemeToggle'
import './home.css'

export type AccountProps = {
  userId: string | null
  ready: boolean
  busy: boolean
  login: () => void
  logout: () => void
  accountName?: string
}

type FileAction = (file: FileRow) => void
export type HomeProps = AccountProps & {
  files: FileRow[]
  refresh: () => void
  refreshing?: boolean
  create: () => void
  openLocal: (file: File) => void
  sample: (desk: DeskExample) => void
  openProject: FileAction
  history: FileAction
  duplicate: FileAction
  rename: FileAction
  remove: FileAction
  draftName?: string
  resume?: () => void
  blocked?: boolean
}

export function Account({ userId, ready, busy, login, logout, accountName }: AccountProps) {
  if (!ready) return null
  if (userId)
    return (
      <button
        className="outline patch-account"
        disabled={busy}
        title={accountName ? accountName + ' · Sign out' : 'Sign out'}
        aria-label="Sign out"
        onClick={logout}
      >
        <span>{accountName || 'Sign out'}</span>
        <LogOut />
      </button>
    )
  if (location.hostname.endsWith('.workers.dev'))
    return (
      <a
        className="patch-account"
        title="Open the account site in another tab. Your current setup stays here."
        href="https://patch.northstarsoftware.com/"
        target="_blank"
        rel="noreferrer"
      >
        <span>Account site</span>
        <ArrowUpRight size={16} />
      </a>
    )
  return (
    <button className="dark patch-account" aria-label="Sign in" disabled={busy} onClick={login}>
      <UserRound />
      <span>Sign in</span>
    </button>
  )
}

const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

// An account change unmounts the gallery, cancelling in-flight requests and
// dropping all cached thumbnails. Each mounted card retains one exact revision.
function previewQueue() {
  let active = 0
  const jobs = new Set<() => Promise<void>>()
  function next() {
    const job = jobs.values().next().value
    if (!job || active >= 2) return
    jobs.delete(job)
    active++
    void job().finally(() => {
      active--
      next()
    })
  }
  return (job: () => Promise<void>) => {
    jobs.add(job)
    next()
    return () => jobs.delete(job)
  }
}

function Thumbnail({
  file: { id, revision },
  enqueue,
}: {
  file: FileRow
  enqueue: ReturnType<typeof previewQueue>
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [project, setProject] = useState<Project | null>()
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let cancel: (() => boolean) | undefined
    async function load() {
      try {
        const response = await fetch(
          '/api/projects/' + encodeURIComponent(id) + '?revision=' + revision,
          { cache: 'no-store', signal },
        )
        if (!response.ok) throw new Error()
        const snapshot = (await response.json()) as Saved
        if (snapshot.id !== id || snapshot.revision !== revision || !snapshot.project) throw new Error()
        if (!signal.aborted) setProject(snapshot.project)
      } catch {
        if (!signal.aborted) setProject(null)
      }
    }
    let observer: IntersectionObserver | undefined
    if (typeof IntersectionObserver === 'undefined') cancel = enqueue(load)
    else {
      observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting) || signal.aborted || cancel) return
          observer?.disconnect()
          cancel = enqueue(load)
        },
        { rootMargin: '150px' },
      )
      observer.observe(ref.current!)
    }
    return () => {
      observer?.disconnect()
      cancel?.()
      controller.abort()
    }
  }, [id, revision, enqueue])
  return (
    <span className="desk-preview" ref={ref} aria-hidden="true">
      {project ? (
        <Drawing project={project} />
      ) : (
        <small>{project === null ? 'Preview unavailable' : 'Loading preview…'}</small>
      )}
    </span>
  )
}

function CardActions({ file, home }: { file: FileRow; home: HomeProps }) {
  const [expanded, setExpanded] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  function act(action: FileAction) {
    setExpanded(false)
    action(file)
  }
  return (
    <div
      className="desk-options"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setExpanded(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && expanded) {
          e.stopPropagation()
          setExpanded(false)
          button.current?.focus()
        }
      }}
    >
      <button
        ref={button}
        aria-label={'Options for ' + file.name}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <Ellipsis />
      </button>
      {expanded && (
        <div className="desk-menu">
          <button onClick={() => act(home.rename)}>
            <Pencil />
            Rename
          </button>
          <button onClick={() => act(home.duplicate)}>
            <Files />
            Duplicate
          </button>
          <button onClick={() => act(home.history)}>
            <History />
            Revision history
          </button>
          <button className="danger" onClick={() => act(home.remove)}>
            <Trash2 />
            Delete
          </button>
        </div>
      )}
    </div>
  )
}

function Demo({ home }: { home: HomeProps }) {
  const sample = publicDesks[0]
  const base = sample.project
  const [height, setHeight] = useState(base.desk.height)
  const project = { ...base, desk: { ...base.desk, height } }
  const m = measure(project, project.cables[0])
  const margin = m.currentMargin!
  const short = m.currentStatus === 'short'
  const gap = short ? m.current - project.cables[0].length! : Math.abs(margin)
  return (
    <section className="demo" aria-label="Studio desk preview">
      <a
        className="demo-art"
        href="#studio"
        aria-label="Open Studio desk"
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
          e.preventDefault()
          home.sample({ ...sample, project })
        }}
      >
        <Drawing project={project} travel />
      </a>
      <div className="demo-tools">
        <div className="demo-kicker">
          <span />
          Interactive example
        </div>
        <h2>Studio desk</h2>
        <p>
          Raise the desk to see when the {formatRun(project.cables[0].length!, 1)} DisplayPort cable runs
          short.
        </p>
        <label>
          <span>Desk height</span>
          <b>{formatLength(height)}</b>
          <input
            type="range"
            min={base.desk.min}
            max={base.desk.max}
            step="1"
            value={height}
            aria-label="Preview desk height"
            aria-valuetext={formatLength(height)}
            onChange={(e) => setHeight(+e.target.value)}
          />
        </label>
        <div className={'demo-result ' + m.currentStatus}>
          <span>C01 needs {formatRun(m.required ?? m.current)}</span>
          <b>
            {formatLength(gap)}{' '}
            {short ? 'short' : margin < 0 ? 'below slack target' : 'spare with slack'}
          </b>
        </div>
        <button className="dark" onClick={() => home.sample({ ...sample, project })}>
          Open Studio desk <ArrowUpRight />
        </button>
      </div>
    </section>
  )
}

function Gallery({ home }: { home: HomeProps }) {
  const [enqueue] = useState(previewQueue)
  const [limit, setLimit] = useState(12)
  const files = home.ready && home.userId ? home.files : []
  const demo = home.ready && !files.length && !home.draftName
  return (
    <>
      {files.length > 0 && (
        <div className="desk-gallery">
          {files.slice(0, limit).map((file) => (
            <article key={file.id}>
              <button className="desk-card" onClick={() => home.openProject(file)}>
                <Thumbnail file={file} enqueue={enqueue} />
                <span className="desk-caption">
                  <b title={file.name}>{file.name}</b>
                  <small>
                    {date.format(new Date(file.updatedAt))} · Rev {file.revision}
                  </small>
                </span>
              </button>
              <CardActions home={home} file={file} />
            </article>
          ))}
        </div>
      )}
      {files.length > limit && (
        <button className="outline desk-more" onClick={() => motion(() => setLimit(limit + 12))}>
          Load more projects
        </button>
      )}
      {demo && <Demo home={home} />}
      <section className={'public-desks' + (demo ? ' more-desks' : '')} aria-labelledby="examples">
        <div className="example-heading">
          <h2 id="examples">{demo ? 'More examples' : 'Public examples'}</h2>
          <small>Open a copy to edit. Your changes stay private.</small>
        </div>
        <div className="desk-gallery">
          {publicDesks.slice(demo ? 1 : 0).map((desk) => (
            <article key={desk.slug}>
              <a
                className="desk-card"
                href={'#' + desk.slug}
                onClick={(event) => {
                  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
                  event.preventDefault()
                  home.sample(desk)
                }}
              >
                <span className="desk-preview">
                  <Drawing project={desk.project} />
                </span>
                <span className="desk-caption">
                  <b>{desk.project.name}</b>
                  <small>{desk.detail}</small>
                  <span className="desk-size">
                    {plain(desk.project.desk.width)} × {plain(desk.project.desk.depth)} {unitName()}
                  </span>
                </span>
                <ArrowUpRight />
              </a>
            </article>
          ))}
        </div>
      </section>
    </>
  )
}

export function Home(props: HomeProps) {
  const units = useUnits()
  const { userId, ready, busy, create, refresh, blocked, draftName, resume } = props
  return (
    <div className="project-home" inert={blocked} aria-busy={busy}>
      <header className="header">
        <div className="brand">
          <img width="29" height="29" src="/patch.svg" alt="" />
          Patch
        </div>
        <div className="grow" />
        <button
          className="home-units"
          title="Switch measurement units"
          onClick={() => setUnits(units === 'mm' ? 'in' : 'mm')}
        >
          {unitName()} / {unitName('run')}
        </button>
        <ThemeToggle />
        <Account {...props} />
      </header>
      <main inert={busy}>
        <div className="gallery-heading">
          <div className="grow">
            <h1>{userId || draftName ? 'Projects' : 'Plan your desk'}</h1>
            <small role="status">
              {!ready
                ? 'Loading…'
                : userId
                  ? 'Your saved projects are private.'
                  : 'Start with your measurements or edit an example. Save as a file or sign in.'}
            </small>
          </div>
          {ready && userId && (
            <button
              title="Refresh projects"
              aria-label="Refresh projects"
              aria-busy={props.refreshing}
              disabled={props.refreshing}
              onClick={refresh}
            >
              <RefreshCw />
            </button>
          )}
          <OpenFile open={props.openLocal} disabled={props.busy} />
          <button className="primary" onClick={create}>
            <Plus />
            New project
          </button>
        </div>
        {draftName && resume && (
          <div className="desk-recovery">
            <Clock3 />
            <span>
              Unsaved changes to <b>{draftName}</b>
            </span>
            <div className="grow" />
            <button className="outline" onClick={resume}>
              Resume project
            </button>
          </div>
        )}
        <Gallery key={userId || 'guest'} home={props} />
      </main>
    </div>
  )
}
