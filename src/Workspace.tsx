import { motion } from './motion'
import { memo, useId, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import {
  Focus,
  Ruler as RulerIcon,
  Box,
  PanelsTopLeft,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Trash2,
  X,
  Scan,
} from 'lucide-react'
import {
  cameraViews,
  viewLabels,
  type Cable,
  type Project,
  type Vec,
  type View,
  type WorkspaceProps,
} from './model'
import { measure, world, cableSpans } from './geometry'
import { ReachSummary } from './ui'
import { useUnits, formatLength, formatRun, plain, toInput, unitName } from './units'
import { desktopCrossings } from './clearance'
import { CableTubes, CurveHandles } from './CableTubes'
import { moveHandle, removePoint, resetHandles, type Side } from './anchors'
import { Handles, pullDesk } from './Handles'
import { addOnLine, snapClip } from './snapping'
import { frameSelection, initialCamera, isOblique, path, projection, surfaces } from './drawing'
import type { CameraState, Point } from './drawing'
import { hiddenSocket, obstacles } from './visibility'
import { stock } from './stock'

import { finishes } from './finishes'
import { SurfaceLight } from './SurfaceLight'
import { PlanGrid, PlanGaps, Guides, Ruler, type Mark } from './PlanOverlay'
import { align, targets, measurePoint, gridStep, type Guide } from './plan'
import { moved } from './placement'
import './workspace.css'

const graphite = 'var(--drawing-ink, #414341)'
const orange = 'var(--highlight, #c84c23)'
const paper = 'var(--canvas)'
function finishColor(color: string) {
  return 'color-mix(in srgb, ' + color + ' var(--wood-strength, 100%), #141819)'
}
type DrawingProps = {
  project: Project
  view: View
  xray: boolean
  selected: string
  solids: ReturnType<typeof stock>
  camera: ReturnType<typeof projection>
  width: number
  height: number
  preview?: boolean
  print?: boolean
  hidden?: string[]
}
type SheetProps = { project: Project; view: View; xray?: boolean; selected?: string }

function Dimension({ a, b, offset, text }: { a: Point; b: Point; offset: number; text: string }) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    length = Math.hypot(dx, dy)
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI
  const end = offset + Math.sign(offset) * 4
  return (
    <g
      transform={`translate(${a}) rotate(${angle})`}
      stroke="var(--muted-border, #838780)"
      fill="none"
      strokeWidth=".72"
      pointerEvents="none"
    >
      <path d={`M0 0V${end} M${length} 0V${end} M0 ${offset}H${length}`} />
      {[0, length].map((x, i) => (
        <path key={i} transform={`translate(${x},${offset})`} d="M-3 3L3 -3" strokeWidth="1.1" />
      ))}
      <g transform={`translate(${length / 2},${offset}) rotate(${Math.abs(angle) > 90 ? 180 : 0})`}>
        <rect x="-24" y="-7" width="48" height="14" stroke="none" fill={paper} />
        <text
          y="3.5"
          fill="var(--secondary, #646761)"
          textAnchor="middle"
          fontFamily="IBM Plex Mono, monospace"
          fontSize="10"
          stroke="none"
        >
          {text}
        </text>
      </g>
    </g>
  )
}

export const Drawing = memo(function Drawing({
  project,
  view,
  xray,
  selected,
  solids,
  camera,
  width,
  height,
  print,
  preview,
  hidden = [],
}: DrawingProps) {
  useUnits()
  const { width: w, depth: d, height: h } = project.desk
  const p = camera.point
  const blocks = useMemo(
    () => (xray || print ? [] : obstacles(solids, camera.position, hidden)),
    [solids, camera, hidden, xray, print],
  )
  const uid = 'scene' + useId().replace(/[^a-z0-9]/gi, '')
  const [startColor, endColor] = finishes[project.desk.finish ?? 'Maple']
  const light = !print && !xray && (isOblique(view) || view === 'Top')
  const tabletop =
    path([p([-w / 2, h, -d / 2]), p([w / 2, h, -d / 2]), p([w / 2, h, d / 2]), p([-w / 2, h, d / 2])]) +
    'Z'
  const colors = print ? graphite : orange
  const elevation = !isOblique(view) && view !== 'Top'
  const corners: Vec[] = [
    [-w / 2, 0, d / 2],
    [w / 2, 0, d / 2],
    [w / 2, 0, -d / 2],
    [-w / 2, 0, -d / 2],
  ]
  const floor = corners.map(p)
  // Dimension the facing edge that occupies the most horizontal space.
  const spans = floor.map(([x], i) => floor[(i + 1) % 4][0] - x)
  const edge = view === 'Top' ? 0 : spans.indexOf(Math.max(...spans))
  const left = floor.reduce((best, pt, i) => (pt[0] < floor[best][0] ? i : best), 0)
  const right = Math.max(...floor.map(([x]) => x))
  const heightBase = corners[left]
  const showSelection = selected && !print && !preview
  const layers = useMemo(() => {
    const result = surfaces(solids, camera)
    if (xray) {
      const trays = new Set(project.devices.filter((d) => d.kind === 'tray').map((d) => d.id))
      result.sort((a, b) => Number(trays.has(a.id)) - Number(trays.has(b.id)))
    }
    return result
  }, [solids, camera, xray, project.devices])
  return (
    <>
      <defs>
        <clipPath id={uid + 'top'}>
          <path d={tabletop} />
        </clipPath>
        <linearGradient id={uid + 'glass'} x2="0.8" y2="1">
          <stop stopColor="var(--glass-top, #edf4f0)" />
          <stop offset=".6" stopColor="var(--glass-mid, #c9dfdb)" />
          <stop offset="1" stopColor="var(--glass-bottom, #a9c6c3)" />
        </linearGradient>
        <linearGradient id={uid + 'finish'} x2=".95" y2=".3">
          <stop stopColor={finishColor(startColor)} />
          <stop offset="1" stopColor={finishColor(endColor)} />
        </linearGradient>
      </defs>
      <g pointerEvents="none" opacity={hidden.includes('desk') ? 0 : 1}>
        {elevation ? (
          <path
            d={`M${Math.min(floor[left][0] - 25, 20)} ${floor[left][1]}H${Math.max(right + 25, width - 20)}`}
            stroke="var(--muted-border, #b6b7ae)"
            strokeWidth=".84"
          />
        ) : (
          <path
            d={path(floor) + 'Z'}
            stroke="var(--muted-border, #b6b7ae)"
            strokeWidth=".72"
            fill="#cecdc1"
            fillOpacity=".1"
            strokeDasharray="4 4"
          />
        )}
      </g>
      {light && isOblique(view) && <SurfaceLight {...{ solids, camera, hidden }} level={0} />}
      <g strokeLinejoin="round" strokeLinecap="round">
        {layers.map(({ id, key, polygons }) => {
          const device = project.devices.find((item) => item.id === id)
          const ghost = hidden.includes(id)
          const active = showSelection && selected === id && !ghost
          const faded = xray && !active && device?.kind !== 'tray'
          return (
            <g
              key={key}
              data-id={id}
              opacity={ghost ? 0.23 : faded ? 0.3 : 1}
              strokeDasharray={ghost ? '1 4' : undefined}
              className="pw-solid"
              pointerEvents={ghost ? 'none' : undefined}
              stroke={active ? colors : graphite}
              strokeWidth={active ? 1.65 : 1.02}
            >
              <title>
                {device
                  ? device.id + ' · ' + device.name + ' · drag to move'
                  : project.desk.min === project.desk.max
                    ? 'Fixed desk'
                    : 'Standing desk'}
              </title>
              {polygons.map((face, i) => (
                <g key={i}>
                  <path
                    d={face.shape}
                    fill={
                      ghost
                        ? 'none'
                        : id === 'desk' && key === 0 && face.top
                          ? print || view === 'Top'
                            ? 'var(--device-front, #fffefa)'
                            : 'url(#' + uid + 'finish)'
                          : active && id !== 'desk'
                            ? 'var(--device-active, #fff2df)'
                            : id === 'desk' && key === 0
                              ? finishColor(face.fill)
                              : face.fill
                    }
                  />
                  {light && !ghost && id === 'desk' && key === 0 && face.top && (
                    <g clipPath={'url(#' + uid + 'top)'}>
                      <SurfaceLight {...{ solids, camera, hidden }} level={h} />
                    </g>
                  )}
                  {view === 'Top' && !print && !ghost && key === 0 && face.top && (
                    <PlanGrid {...{ camera, project }} />
                  )}
                  {!ghost &&
                    face.details.map((line, j) => (
                      <path
                        key={j}
                        d={line.shape}
                        fill={
                          !print && line.fill === '#e1eeeb'
                            ? 'url(#' + uid + 'glass)'
                            : line.fill === '#e1eeeb'
                              ? 'var(--glass-mid, #e1eeeb)'
                              : line.fill || 'none'
                        }
                        strokeWidth={line.weight}
                      />
                    ))}
                </g>
              ))}
            </g>
          )
        })}
      </g>
      <g>
        {project.devices.map(
          (item) =>
            !hidden.includes(item.id) &&
            !preview &&
            (xray || selected === item.id) &&
            item.ports.map((port) => {
              const pos = world(project, item.id, port.at)
              if (!pos.every(Number.isFinite) || hiddenSocket(pos, item.id, blocks)) return null
              const [x, y] = p(pos)
              return (
                <rect
                  key={item.id + ':' + port.id}
                  data-id={item.id}
                  x={x - 3}
                  y={y - 3}
                  width="6"
                  height="6"
                  fill={paper}
                  stroke={graphite}
                  strokeWidth="1.2"
                >
                  <title>{item.name + ' • ' + port.name}</title>
                </rect>
              )
            }),
        )}
      </g>
      <CableTubes {...{ project, selected, blocks, camera, hidden, xray, print }} />
      {!preview && !hidden.includes('desk') && width > 200 && height > 160 && (
        <>
          <Dimension
            a={floor[edge]}
            b={floor[(edge + 1) % 4]}
            offset={19}
            text={plain(edge % 2 ? d : w)}
          />
          {view === 'Top' ? (
            <Dimension a={floor[2]} b={floor[1]} offset={-16} text={plain(d)} />
          ) : (
            <Dimension
              a={p(heightBase)}
              b={p([heightBase[0], h, heightBase[2]])}
              offset={-17}
              text={plain(h)}
            />
          )}
        </>
      )}
    </>
  )
})

// Arrange leader labels in two columns outside the drawing. Preserve their
// vertical order so that a group of nearby sockets remains distinguishable.
function Leaders({
  project,
  camera,
  width,
  height,
}: {
  project: Project
  camera: ReturnType<typeof projection>
  width: number
  height: number
}) {
  const labels = project.devices.map((device) => ({
    id: device.id,
    point: camera.point(world(project, device.id, [0, device.size[1] / 2, 0])),
  }))
  for (const cable of project.cables) {
    const points = cableSpans(project, cable).flat().map(camera.point)
    if (points.length < 2) continue
    let max = -1,
      point: Point = points[0]
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i],
        [a, b] = points[i - 1]
      const len = Math.hypot(x - a, y - b)
      if (len > max) {
        max = len
        point = [(x + a) / 2, (y + b) / 2]
      }
    }
    labels.push({ id: cable.id, point })
  }
  const valid = labels.filter((l) => l.point.every(Number.isFinite))
  return (
    <g fontFamily="IBM Plex Mono, monospace" fontSize="18" fontWeight="500" fill={graphite}>
      {[true, false].map((left) => {
        const side = valid
          .filter((l) => l.point[0] < width / 2 === left)
          .sort((a, b) => a.point[1] - b.point[1])
        const step = Math.min(23, (height - 32) / Math.max(1, side.length - 1))
        let last = 16 - step
        return side.map(({ id, point: [x, y] }, i) => {
          const labelY = Math.max(last + step, Math.min(height - 16 - (side.length - 1 - i) * step, y))
          const labelX = left ? 58 : width - 58
          last = labelY
          const line = path([
            [labelX, labelY],
            [labelX + (left ? 21 : -21), labelY],
            [x, y],
          ])
          return (
            <g key={id}>
              <path d={line} fill="none" stroke={paper} strokeWidth="2.25" />
              <path d={line} fill="none" stroke={graphite} strokeWidth=".8" />
              <circle cx={x} cy={y} r="2.5" fill={graphite} stroke={paper} />
              <text x={labelX + (left ? -5 : 5)} y={labelY + 5} textAnchor={left ? 'end' : 'start'}>
                {id}
              </text>
            </g>
          )
        })
      })}
    </g>
  )
}

export function WorkspaceSheet({ project, view, xray = false, selected = '' }: SheetProps) {
  const w = 700,
    h = 492
  // Print all items regardless of temporary editor visibility.
  const camera = projection(
    { ...project, workspace: undefined },
    view,
    w - 156,
    h,
    { zoom: 1, pan: [78, 0] },
    true,
  )
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${w} ${h}`}
      width="100%"
      role="img"
      aria-label={view + ' workspace'}
    >
      <Drawing
        project={project}
        view={view}
        xray={xray}
        selected={selected}
        camera={camera}
        width={w}
        height={h}
        solids={stock(project)}
        print
      />
      <Leaders project={project} camera={camera} width={w} height={h} />
    </svg>
  )
}

type Drag = {
  pointer: number
  x: number
  y: number
  id: string
  clip?: number
  span?: number
  inserted?: Project
  handle?: { node: number; side: Side }
  camera: ReturnType<typeof projection>
  initial: Project
  state: CameraState
  result?: Project
  panned?: boolean
}
type PaneProps = WorkspaceProps & {
  solids: ReturnType<typeof stock>
  index: number
  view: View
  fit: Project
  refit: (p: Project) => void
  node?: number
  pickNode: (cable?: Cable, node?: number) => void
  removeNode: () => void
}

function replaceCable(p: Project, c: Cable) {
  return { ...p, cables: p.cables.map((w) => (w.id === c.id ? c : w)) }
}

function Pane({
  project,
  view,
  layout,
  xray,
  index,
  solids,
  hidden = [],
  animating,
  fit,
  refit,
  node,
  pickNode,
  removeNode,
  selected,
  onChange,
  onSelect,
  onView,
  onExpand,
}: PaneProps) {
  const wrap = useRef<HTMLDivElement>(null)
  const [[width, height], setSize] = useState<Point>([420, 480])
  const [state, setState] = useState(initialCamera)
  const [snap, hint] = useState<string>()
  const drag = useRef<Drag | null>(null)
  const [guides, setGuides] = useState<Guide[]>([])
  const [returnView, setReturnView] = useState<View>('Perspective')
  const [ruling, setRuling] = useState(false)
  const [marks, setMarks] = useState<Mark[]>([])
  const [hover, setHover] = useState<Mark>()
  const measuring = ruling && view === 'Top'
  const points = useMemo(() => (measuring ? targets(project, hidden) : []), [project, hidden, measuring])
  const item = project.devices.find((d) => d.id === selected && !hidden.includes(d.id))
  function resetRule() {
    setRuling(false)
    setMarks([])
    setHover(undefined)
  }
  useEffect(() => {
    if (view !== 'Top') {
      resetRule()
      setReturnView(isOblique(view) ? view : 'Perspective')
    }
  }, [view])
  useEffect(() => {
    setMarks([])
    setHover(undefined)
  }, [project])
  useEffect(() => {
    if (!measuring) return
    function dismiss(e: KeyboardEvent) {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        e.stopImmediatePropagation()
        resetRule()
      }
    }
    window.addEventListener('keydown', dismiss, true)
    return () => window.removeEventListener('keydown', dismiss, true)
  }, [measuring])
  function locate(e: ReactPointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    return measurePoint(camera, [e.clientX - rect.left, e.clientY - rect.top], e.altKey ? [] : points)
  }
  useLayoutEffect(() => {
    const pane = wrap.current!
    const size = (w: number, h: number) => {
      const width = Math.max(1, w),
        height = Math.max(1, h)
      setSize((old) => (old[0] === width && old[1] === height ? old : [width, height]))
    }
    // Fit before the first paint of a new layout, including an expanded pane.
    const rect = pane.getBoundingClientRect()
    size(rect.width, rect.height)
    const observer = new ResizeObserver(([entry]) => {
      size(entry.contentRect.width, entry.contentRect.height)
    })
    observer.observe(pane)
    return () => observer.disconnect()
  }, [layout])
  const camera = useMemo(
    () => projection(fit, view, width, height, state, !animating),
    [fit, view, width, height, state, animating],
  )
  useLayoutEffect(() => setState(initialCamera), [layout, view, width, height])
  function zoom(factor: number, focus?: Point) {
    setState((old) => {
      const zoom = Math.max(0.4, Math.min(10, old.zoom * factor))
      const change = zoom / old.zoom,
        [x, y] = focus ?? [0, 0]
      return { zoom, pan: [x + (old.pan[0] - x) * change, y + (old.pan[1] - y) * change] }
    })
  }
  // React listens for wheel passively, which would let a pinch zoom the whole page.
  const wheel = useRef<(e: WheelEvent) => void>(undefined)
  wheel.current = (e) => {
    e.preventDefault()
    const rect = wrap.current!.getBoundingClientRect()
    const lines = e.deltaMode === 1 ? 16 : 1
    zoom(Math.exp(-e.deltaY * lines * (e.ctrlKey ? 0.01 : 0.0015)), [
      e.clientX - rect.left - width / 2,
      e.clientY - rect.top - height / 2 + camera.offsetY,
    ])
  }
  const sheet = useRef<SVGSVGElement>(null)
  useEffect(() => {
    const node = sheet.current!
    const turn = (e: WheelEvent) => wheel.current?.(e)
    node.addEventListener('wheel', turn, { passive: false })
    return () => node.removeEventListener('wheel', turn)
  }, [])
  function down(e: ReactPointerEvent<SVGSVGElement>) {
    if (drag.current || e.button > 1) return
    if (measuring && e.button === 0) {
      const mark = locate(e)
      setMarks(marks.length === 1 ? [marks[0], mark] : [mark])
      setHover(undefined)
      return
    }
    const target = e.target as Element
    const id = e.button === 1 ? '' : target.closest('[data-id]')?.getAttribute('data-id') || ''
    const clip = target.closest('[data-clip]')?.getAttribute('data-clip')
    const span = target.closest('[data-span]')?.getAttribute('data-span')
    const knot = target.closest('[data-node]')?.getAttribute('data-node')
    const side = target.closest('[data-handle]')?.getAttribute('data-handle') as Side | null
    if (e.button === 0)
      pickNode(
        project.cables.find((c) => c.id === id),
        knot == null ? undefined : Number(knot),
      )
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      pointer: e.pointerId,
      id,
      clip: clip != null ? Number(clip) : undefined,
      span: span != null ? Number(span) : undefined,
      handle: side ? { node: Number(knot), side } : undefined,
      initial: project,
      camera,
      state,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    if (id) onSelect(id)
  }
  function move(e: ReactPointerEvent<SVGSVGElement>) {
    const start = drag.current
    if (!start && measuring && marks.length < 2) setHover(locate(e))
    if (!start || start.pointer !== e.pointerId) return
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y
    if (!start.result && Math.hypot(dx, dy) < 2) return
    if (!start.id) {
      start.panned = true
      setState({ zoom: start.state.zoom, pan: [start.state.pan[0] + dx, start.state.pan[1] + dy] })
      return
    }
    if (start.handle) {
      const c = start.initial.cables.find((w) => w.id === start.id)!
      const { node, side } = start.handle
      start.result = replaceCable(
        start.initial,
        moveHandle(start.initial, c, node, side, start.camera.screenDelta(dx, dy), e.altKey),
      )
    } else if (start.id === 'desk') {
      if (view === 'Top' || project.desk.min === project.desk.max) return
      start.result = pullDesk(start.initial, start.camera, dy)
    } else {
      // A click still selects. Create the point only once a drag starts,
      // keeping insertion and movement in the same undo step.
      if (start.span != null && !start.inserted) {
        const cable = start.initial.cables.find((c) => c.id === start.id)
        if (!cable) return
        const rect = e.currentTarget.getBoundingClientRect()
        const next = addOnLine(start.initial, cable, start.span, start.camera, [
          start.x - rect.left,
          start.y - rect.top,
        ])
        if (next === cable) return
        start.clip = start.span
        start.inserted = replaceCable(start.initial, next)
        pickNode(next, start.clip + 1)
      }
      const initial = start.inserted ?? start.initial
      const anchor =
        start.clip == null
          ? undefined
          : initial.cables.find((w) => w.id === start.id)?.anchors[start.clip]
      const free = anchor?.free
      const surface = anchor?.parent === 'desk' && anchor.at[1] >= 0 && anchor.at[1] < 80
      const delta =
        free && !(surface && !e.altKey)
          ? start.camera.screenDelta(dx, dy)
          : start.camera.delta(dx, dy, start.clip != null)
      start.result = moved(initial, start.id, start.clip, delta, hidden, !e.altKey)
      const screen = start.result.devices.find((d) => d.id === start.id && d.kind === 'monitor')
      if (screen && start.initial.devices.find((d) => d.id === start.id)?.parent === 'desk')
        hint(screen.parent === 'desk' ? undefined : 'Snap to ' + screen.parent)
      if (start.clip == null && start.result !== start.initial && (view === 'Top' || isOblique(view))) {
        const { project: aligned, guides: lines } = e.altKey
          ? { project: start.result, guides: [] }
          : align(start.result, start.id, start.camera.scale, hidden, delta)
        start.result = aligned
        setGuides(lines)
        if (screen?.parent === 'desk' || !screen)
          hint(lines.length ? [...new Set(lines.map((l) => l.label))].join(' · ') : undefined)
      }
      if (start.clip != null && !free) {
        const wire = start.result.cables.find((c) => c.id === start.id)!
        const rect = e.currentTarget.getBoundingClientRect()
        const magnet = e.altKey
          ? undefined
          : snapClip(
              start.initial,
              wire.anchors[start.clip],
              start.camera,
              [e.clientX - rect.left, e.clientY - rect.top],
              solids,
              hidden,
            )
        if (magnet) wire.anchors[start.clip] = magnet.clip
        hint(magnet?.label)
      }
    }
    if (start.result !== start.initial) onChange(start.result, true)
  }
  function finish(e: ReactPointerEvent<SVGSVGElement>) {
    const start = drag.current
    if (!start || start.pointer !== e.pointerId) return
    drag.current = null
    setGuides([])
    hint(undefined)
    if (!start.id && !start.panned && e.type === 'pointerup' && e.button === 0) onSelect('')
    if (start.result && start.result !== start.initial)
      onChange(e.type === 'pointercancel' ? start.initial : start.result, false)
  }

  const Expand = layout === 'single' ? Minimize2 : Maximize2
  const expandTitle = layout === 'single' ? 'Restore panes' : 'Expand pane'
  const cable = project.cables.find((c) => c.id === selected)
  const reach = useMemo(() => cable && measure(project, cable), [project, cable])
  const crosses = useMemo(
    () => !!cable && !!reach && desktopCrossings(project, cable, reach).length > 0,
    [project, cable, reach],
  )
  return (
    <div
      className="pw-pane"
      data-plan={view === 'Top' || undefined}
      data-locked={project.desk.min === project.desk.max || undefined}
      ref={wrap}
    >
      <svg
        ref={sheet}
        className={measuring ? 'pw-paper measuring' : 'pw-paper'}
        onPointerLeave={() => setHover(undefined)}
        width={width}
        height={height}
        aria-label={view + ' physical workspace'}
        onPointerDown={down}
        onDoubleClick={(e) => {
          if (measuring) return
          // Pointer capture routes clicks to the SVG. Hit-test the release point
          // so a double-click still addresses the visible segment.
          const target = document.elementFromPoint(e.clientX, e.clientY)
          if (!target || !e.currentTarget.contains(target) || target.closest('[data-handle]')) return
          if (target.closest('[data-clip]')) {
            removeNode()
            return
          }
          const id = target.closest('.pw-cable')?.getAttribute('data-id')
          const cable = project.cables.find((c) => c.id === id)
          if (!cable) return
          const rect = e.currentTarget.getBoundingClientRect()
          const segment = target.closest('[data-span]')?.getAttribute('data-span')
          if (segment == null) return
          const next = addOnLine(project, cable, Number(segment), camera, [
            e.clientX - rect.left,
            e.clientY - rect.top,
          ])
          if (next !== cable) {
            pickNode(next, Number(segment) + 1)
            onSelect(next.id)
            onChange(replaceCable(project, next))
          }
        }}
        onPointerMove={move}
        onPointerUp={finish}
        onLostPointerCapture={finish}
        onPointerCancel={finish}
      >
        <Drawing {...{ project, view, xray, selected, solids, camera, width, height, hidden }} />
        {!measuring && view === 'Top' && item?.parent === 'desk' && !hidden.includes('desk') && (
          <PlanGaps {...{ project, camera, item }} />
        )}
        {guides.length > 0 && <Guides {...{ project, camera, guides }} />}
        {measuring ? (
          <Ruler camera={camera} marks={hover && marks.length < 2 ? [...marks, hover] : marks} />
        ) : (
          <Handles {...{ project, camera, view, selected, onChange, hidden }} />
        )}
        {!measuring && cable && node != null && <CurveHandles {...{ project, cable, camera, node }} />}
      </svg>
      {!measuring && cable && node != null && (
        <div className="curve-tools">
          <b>{node === 0 ? 'Start' : node > cable.anchors.length ? 'End' : 'Point ' + node}</b>
          <button
            title="Restore automatic handles"
            onClick={() => onChange(replaceCable(project, resetHandles(cable, node)))}
          >
            Auto
          </button>
          {cable.anchors[node - 1] && (
            <button title="Remove point (Delete)" aria-label="Remove point" onClick={removeNode}>
              <Trash2 /> {width > 400 && 'Remove'}
            </button>
          )}
          <button title="Finish shaping (Esc)" aria-label="Finish shaping" onClick={() => pickNode()}>
            <X />
          </button>
        </div>
      )}
      {snap && <div className="snap-hint">{snap}</div>}
      <select
        className="pw-view"
        aria-label={'View ' + (index + 1)}
        value={view}
        onChange={(e) => {
          const next = e.target.value as View
          motion(() => {
            setState(initialCamera)
            onView(index, next)
          })
        }}
      >
        {cameraViews.map((value) => (
          <option key={value} value={value}>
            {viewLabels[value]}
          </option>
        ))}
      </select>
      {width > 300 && (
        <div className="plan-tools">
          <button
            title={view === 'Top' ? viewLabels[returnView] + ' view' : 'Top-down view'}
            onClick={() => onView(index, view === 'Top' ? returnView : 'Top')}
          >
            {view === 'Top' ? <Box /> : <PanelsTopLeft />}
            {width > 405 && (view === 'Top' ? '3D' : 'Plan')}
          </button>
          <button
            title="Measure in plan"
            aria-pressed={measuring}
            onClick={() => {
              if (measuring) resetRule()
              else {
                onView(index, 'Top')
                setRuling(true)
                setMarks([])
              }
            }}
          >
            <RulerIcon />
            {width > 485 && 'Measure'}
          </button>
        </div>
      )}
      {measuring && (
        <div className="measure-tip" role="status">
          {marks.length === 2 ? (
            <>
              <b>
                {formatLength(
                  Math.hypot(marks[0].at[0] - marks[1].at[0], marks[0].at[2] - marks[1].at[2]),
                )}
              </b>{' '}
              in plan · Click to restart
            </>
          ) : (
            <>
              {marks.length ? 'Choose end' : 'Choose start'}
              {hover?.name ? (
                ' · ' + hover.name
              ) : (
                <span className="alt-hint"> · Alt for free placement</span>
              )}
            </>
          )}
          <button onClick={resetRule}>Done</button>
        </div>
      )}
      {view === 'Top' && !hidden.includes('desk') && !measuring && width > 370 && (
        <div className="plan-scale">
          <span style={{ width: gridStep(camera.scale) * camera.scale }} />
          {toInput(gridStep(camera.scale))} {unitName()} grid
        </div>
      )}
      <button
        className="pw-expand"
        aria-label={expandTitle}
        title={expandTitle}
        onClick={() => onExpand(index)}
      >
        <Expand size={15} />
      </button>
      {!measuring && cable && reach && width > 210 && height > 180 && (
        <div className="pw-reach">
          <b>{cable.id}</b>
          {Number.isFinite(reach.current) && width > 295 && <span>{formatRun(reach.current)}</span>}
          <ReachSummary m={reach} crosses={crosses} />
        </div>
      )}
      <div className="pw-zoom">
        {selected &&
          selected !== 'desk' &&
          !hidden.includes(selected) &&
          !animating &&
          !measuring &&
          width > 265 && (
            <button
              title={'Focus on ' + selected}
              aria-label={'Focus on ' + selected}
              onClick={() => setState(frameSelection(project, solids, selected, view, width, height))}
            >
              <Focus />
            </button>
          )}
        <button aria-label="Zoom out" title="Zoom out" onClick={() => motion(() => zoom(0.8))}>
          <Minus size={14} />
        </button>
        <button
          aria-label="Fit view"
          title="Fit view"
          onClick={() => {
            motion(() => {
              refit(project)
              setState(initialCamera)
            })
          }}
        >
          <Scan size={14} />
        </button>
        <button aria-label="Zoom in" title="Zoom in" onClick={() => motion(() => zoom(1.25))}>
          <Plus size={14} />
        </button>
      </div>
    </div>
  )
}

export default function Workspace({
  solids,
  focus,
  ...props
}: WorkspaceProps & { solids: ReturnType<typeof stock> }) {
  const count = props.layout === 'grid' ? 4 : props.layout === 'single' ? 1 : 2
  const [point, setPoint] = useState<{ id: string; clip?: string; end: boolean }>()
  function pickNode(c?: Cable, i?: number) {
    setPoint(
      c && i != null
        ? { id: c.id, clip: c.anchors[i - 1]?.id, end: i === c.anchors.length + 1 }
        : undefined,
    )
  }
  const wire =
    point &&
    props.project.cables.find(
      (c) => c.id === point.id && c.id === props.selected && !props.hidden?.includes(c.id),
    )
  const clip = wire?.anchors.findIndex((a) => a.id === point?.clip) ?? -1
  const node =
    wire && point
      ? point.clip
        ? clip < 0
          ? undefined
          : clip + 1
        : point.end
          ? wire.anchors.length + 1
          : 0
      : undefined
  function removeNode() {
    if (!wire || clip < 0) return
    pickNode()
    onChange(replaceCable(props.project, removePoint(wire, clip)))
  }
  useEffect(() => {
    if (node == null) {
      if (point) pickNode()
      return
    }
    function key(e: KeyboardEvent) {
      if (
        document.querySelector('dialog[open]') ||
        (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]'))
      )
        return
      if (!['Delete', 'Backspace', 'Escape'].includes(e.key)) return
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') pickNode()
      else if (!e.repeat) removeNode()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  // Retain the fitted bounds while dragging. Fitting every pointer update would
  // move the camera in the opposite direction when dragging an outer object.
  const [dragged, setDragged] = useState<{ fit: Project; document: Project }>()
  const fit = dragged?.document === props.project ? dragged.fit : props.project
  function onChange(project: Project, transient?: boolean) {
    setDragged(transient ? { fit, document: project } : undefined)
    props.onChange(project, transient)
  }
  return (
    <div className={'workspace pw-board pw-' + props.layout}>
      {Array.from({ length: count }, (_, n) => focus ?? n).map((i) => (
        <Pane
          key={i}
          {...props}
          {...{ node, pickNode, removeNode }}
          fit={fit}
          refit={() => setDragged(undefined)}
          onChange={onChange}
          index={i}
          view={props.views[i] || cameraViews[i]}
          solids={solids}
        />
      ))}
    </div>
  )
}
