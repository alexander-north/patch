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
  Scan,
} from 'lucide-react'
import type { Project, Vec, View, WorkspaceProps } from './model'
import { measure, cableLine, world } from './geometry'
import { ReachSummary } from './ui'
import { useUnits, formatLength, formatRun, plain, toInput, unitName } from './units'
import { desktopCrossings } from './clearance'
import { CableTubes } from './CableTubes'
import { Handles, pullDesk } from './Handles'
import { addOnLine, snapClip } from './snapping'
import { frameSelection, initialCamera, path, projection, surfaces } from './drawing'
import type { CameraState, Point } from './drawing'
import { stock } from './stock'

import { finishes } from './finishes'
import { SurfaceLight } from './SurfaceLight'
import { PlanGrid, PlanGaps, Guides, Ruler, type Mark } from './PlanOverlay'
import { align, targets, measurePoint, gridStep, type Guide } from './plan'
import { moved } from './placement'
import './workspace.css'

const views: View[] = ['Front', 'Back', 'Side', 'Perspective', 'Left', 'Top']
const graphite = '#414341'
const orange = '#c84c23'
const paper = '#faf9f5'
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
      stroke="#838780"
      fill="none"
      strokeWidth=".72"
      pointerEvents="none"
    >
      <path d={`M0 0V${end} M${length} 0V${end} M0 ${offset}H${length}`} />
      {[0, length].map((x, i) => (
        <path key={i} transform={`translate(${x},${offset})`} d="M-3 3L3 -3" strokeWidth="1.1" />
      ))}
      <g transform={`translate(${length / 2},${offset})`}>
        <rect x="-24" y="-7" width="48" height="14" stroke="none" fill={paper} />
        <text
          y="3.5"
          fill="#646761"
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
  const uid = 'scene' + useId().replace(/[^a-z0-9]/gi, '')
  const [startColor, endColor] = finishes[project.desk.finish ?? 'Maple']
  const light = !print && !xray && (view === 'Perspective' || view === 'Top')
  const tabletop =
    path([p([-w / 2, h, -d / 2]), p([w / 2, h, -d / 2]), p([w / 2, h, d / 2]), p([-w / 2, h, d / 2])]) +
    'Z'
  const colors = print ? graphite : orange
  const front = view === 'Front' || view === 'Back'
  const side = view === 'Side' || view === 'Left'
  const right = view === 'Back' ? -1 : 1
  const A = p([(-right * w) / 2, 0, d / 2]),
    B = p([(right * w) / 2, 0, d / 2]),
    C = p([w / 2, 0, -d / 2])
  const showSelection = selected && !print && !preview
  const layers = useMemo(() => {
    const result = surfaces(solids, camera)
    if (xray) {
      const trays = new Set(project.devices.filter((d) => d.kind === 'tray').map((d) => d.id))
      result.sort((a, b) => Number(trays.has(a.id)) - Number(trays.has(b.id)))
    }
    return result
  }, [solids, camera, xray, project.devices])
  const heightBase: Vec = side
    ? [w / 2, 0, view === 'Left' ? -d / 2 : d / 2]
    : [(-right * w) / 2, 0, d / 2]
  const left: Point = view === 'Left' ? C : side ? B : A,
    rightEnd: Point = view === 'Left' ? B : side ? C : B
  return (
    <>
      <defs>
        <clipPath id={uid + 'top'}>
          <path d={tabletop} />
        </clipPath>
        <linearGradient id={uid + 'glass'} x2="0.8" y2="1">
          <stop stopColor="#edf4f0" />
          <stop offset=".6" stopColor="#c9dfdb" />
          <stop offset="1" stopColor="#a9c6c3" />
        </linearGradient>
        <linearGradient id={uid + 'finish'} x2=".95" y2=".3">
          <stop stopColor={startColor} />
          <stop offset="1" stopColor={endColor} />
        </linearGradient>
      </defs>
      <g pointerEvents="none" opacity={hidden.includes('desk') ? 0 : 1}>
        {front || side ? (
          <path
            d={`M${Math.min(left[0] - 25, 20)} ${left[1]}H${Math.max(rightEnd[0] + 25, width - 20)}`}
            stroke="#b6b7ae"
            strokeWidth=".84"
          />
        ) : (
          <path
            d={path([A, B, C, p([-w / 2, 0, -d / 2])]) + 'Z'}
            stroke="#b6b7ae"
            strokeWidth=".72"
            fill="#cecdc1"
            fillOpacity=".1"
            strokeDasharray="4 4"
          />
        )}
      </g>
      {light && view === 'Perspective' && <SurfaceLight {...{ solids, camera, hidden }} level={0} />}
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
                            ? '#fffefa'
                            : 'url(#' + uid + 'finish)'
                          : active && id !== 'desk'
                            ? '#fff2df'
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
              if (!pos.every(Number.isFinite)) return null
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
      <CableTubes {...{ project, selected, solids, camera, hidden, xray, print }} />
      {!preview && !hidden.includes('desk') && width > 200 && height > 160 && (
        <>
          <Dimension a={left} b={rightEnd} offset={19} text={plain(side ? d : w)} />
          {view === 'Top' ? (
            <Dimension a={C} b={B} offset={-16} text={plain(d)} />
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
    const points = cableLine(project, cable).map(camera.point)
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
              <path d={line} fill="none" stroke="white" strokeWidth="2.25" />
              <path d={line} fill="none" stroke={graphite} strokeWidth=".8" />
              <circle cx={x} cy={y} r="2.5" fill={graphite} stroke="white" />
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
    if (view !== 'Top') resetRule()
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
    const observer = new ResizeObserver(([entry]) => {
      setSize([Math.max(1, entry.contentRect.width), Math.max(1, entry.contentRect.height)])
    })
    observer.observe(wrap.current!)
    return () => observer.disconnect()
  }, [])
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
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      pointer: e.pointerId,
      id,
      clip: clip != null ? Number(clip) : undefined,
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
      setState({ ...start.state, pan: [start.state.pan[0] + dx, start.state.pan[1] + dy] })
      return
    }
    if (start.id === 'desk') {
      if (view === 'Top' || project.desk.min === project.desk.max) return
      start.result = pullDesk(start.initial, start.camera, dy)
    } else {
      const delta = start.camera.delta(dx, dy, start.clip != null)
      start.result = moved(start.initial, start.id, start.clip, delta, hidden, !e.altKey)
      const screen = start.result.devices.find((d) => d.id === start.id && d.kind === 'monitor')
      if (screen && start.initial.devices.find((d) => d.id === start.id)?.parent === 'desk')
        hint(screen.parent === 'desk' ? undefined : 'Snap to ' + screen.parent)
      if (
        start.clip == null &&
        start.result !== start.initial &&
        (view === 'Top' || view === 'Perspective')
      ) {
        const { project: aligned, guides: lines } = e.altKey
          ? { project: start.result, guides: [] }
          : align(start.result, start.id, start.camera.scale, hidden, delta)
        start.result = aligned
        setGuides(lines)
        if (screen?.parent === 'desk' || !screen)
          hint(lines.length ? [...new Set(lines.map((l) => l.label))].join(' · ') : undefined)
      }
      if (start.clip != null) {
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
          if (!target || !e.currentTarget.contains(target) || target.closest('[data-clip]')) return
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
          if (next !== cable)
            motion(() =>
              onChange({ ...project, cables: project.cables.map((c) => (c === cable ? next : c)) }),
            )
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
      </svg>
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
        {views.map((value) => (
          <option key={value} value={value}>
            {value === 'Perspective'
              ? 'Three-quarter'
              : value === 'Left'
                ? 'Left side'
                : value === 'Side'
                  ? 'Right side'
                  : value === 'Top'
                    ? 'Top-down'
                    : value}
          </option>
        ))}
      </select>
      {width > 285 && (
        <div className="plan-tools">
          <button
            title={view === 'Top' ? 'Three-quarter view' : 'Top-down view'}
            onClick={() => onView(index, view === 'Top' ? 'Perspective' : 'Top')}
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
  ...props
}: WorkspaceProps & { solids: ReturnType<typeof stock> }) {
  const count = props.layout === 'grid' ? 4 : props.layout === 'single' ? 1 : 2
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
      {Array.from({ length: count }, (_, i) => (
        <Pane
          key={i}
          {...props}
          fit={fit}
          refit={() => setDragged(undefined)}
          onChange={onChange}
          index={i}
          view={props.views[i] || views[i]}
          solids={solids}
        />
      ))}
    </div>
  )
}
