import { motion } from './motion'
import { memo, useEffect, useRef, useState } from 'react'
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
import { path, projection, surfaces } from './drawing'
import { cableLine } from './geometry'
import { stock } from './stock'
import type { Project } from './model'
import type { FileRow, Saved } from './projectApi'
import { OpenFile } from './OpenFile'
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

// Use the same solids, cable positions and linework as the editor. Restrict the
// fit to the saved pose, so a low desk never leaves half its thumbnail blank.
const Drawing = memo(function Drawing({ project }: { project: Project }) {
  const camera = projection(
    { ...project, desk: { ...project.desk, min: project.desk.height, max: project.desk.height } },
    'Perspective',
    520,
    320,
  )
  const layers = surfaces(stock(project), camera)
  const wires = project.cables.map((cable) => path(cableLine(project, cable).map(camera.point)))
  return (
    <svg
      viewBox="0 0 520 320"
      fill="none"
      stroke="#46493f"
      strokeWidth="1.65"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {layers.map(({ key, polygons }) => (
        <g key={key}>
          {polygons.map((face, i) => (
            <g key={i}>
              <path d={face.shape} fill={face.fill} />
              {face.details.map((line, j) => (
                <path
                  key={j}
                  d={line.shape}
                  fill={line.fill || 'none'}
                  strokeWidth={line.weight * 1.3}
                />
              ))}
            </g>
          ))}
        </g>
      ))}
      {wires.map((d, i) => (
        <path
          key={i}
          d={d}
          stroke={i === 0 ? '#c44b23' : '#585950'}

          strokeWidth={i ? 2 : 3.4}
        />
      ))}
    </svg>
  )
})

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

function Gallery({ home }: { home: HomeProps }) {
  const [enqueue] = useState(previewQueue)
  const [limit, setLimit] = useState(12)
  const files = home.ready && home.userId ? home.files : []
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
      <section className="public-desks" aria-labelledby="examples">
        <div className="example-heading">
          <h2 id="examples">Public examples</h2>
          <small>Open a copy to edit. Your changes stay private.</small>
        </div>
        <div className="desk-gallery">
          {publicDesks.map((desk) => (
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
  const { userId, ready, busy, create, refresh, blocked, draftName, resume } = props
  return (
    <div className="project-home" inert={blocked} aria-busy={busy}>
      <header className="header">
        <div className="brand">
          <img width="29" height="29" src="/patch.svg" alt="" />
          Patch
        </div>
        <div className="grow" />
        <Account {...props} />
      </header>
      <main inert={busy}>
        <div className="gallery-heading">
          <div className="grow">
            <h1>Projects</h1>
            <small role="status">
              {!ready
                ? 'Loading…'
                : userId
                  ? 'Your saved projects are private.'
                  : 'Sign in to save desks here, or keep them as files.'}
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
