import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Maximize2, Minimize2, Minus, Plus, Scan } from 'lucide-react'
import type { Project, Vec, View, WorkspaceProps } from './model'
import { measure, route, world } from './geometry'
import { initialCamera, path, projection, surfaces } from './drawing'
import type { CameraState, Point } from './drawing'
import { stock } from './stock'
import { closestSegment, insertClip } from './anchors'
import { moved } from './placement'
import './workspace.css'

const views: View[] = ['Front', 'Back', 'Side', 'Perspective']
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
  print?: boolean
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

function Drawing({ project, view, xray, selected, solids, camera, width, height, print }: DrawingProps) {
  const { width: w, depth: d, height: h } = project.desk
  const p = camera.point
  const colors = print ? graphite : orange
  const front = view === 'Front' || view === 'Back'
  const side = view === 'Side'
  const right = view === 'Back' ? -1 : 1
  const A = p([(-right * w) / 2, 0, d / 2]),
    B = p([(right * w) / 2, 0, d / 2]),
    C = p([w / 2, 0, -d / 2])
  const showSelection = selected && selected !== 'desk'
  const wires = [...project.cables].sort((a, b) => Number(a.id === selected) - Number(b.id === selected))
  const layers = useMemo(() => {
    const result = surfaces(solids, camera)
    if (xray) {
      const trays = new Set(project.devices.filter((d) => d.kind === 'tray').map((d) => d.id))
      result.sort((a, b) => Number(trays.has(a.id)) - Number(trays.has(b.id)))
    }
    return result
  }, [solids, camera, xray, project.devices])
  const heightBase: Vec = side ? [w / 2, 0, d / 2] : [(-right * w) / 2, 0, d / 2]
  const left: Point = side ? B : A,
    rightEnd: Point = side ? C : B
  return (
    <>
      <g pointerEvents="none">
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
        {[-1, 1].map((s) => (
          <path
            key={s}
            d={path([p([s * w * 0.42, 0, -d * 0.44]), p([s * w * 0.42, 0, d * 0.44])])}
            stroke="#585850"
            strokeWidth={Math.max(4, camera.scale * 115)}
            opacity={view === 'Perspective' ? 0.08 : 0}
            strokeLinecap="round"
          />
        ))}
      </g>
      <g strokeLinejoin="round" strokeLinecap="round">
        {layers.map(({ id, key, polygons }) => {
          const device = project.devices.find((item) => item.id === id)
          const active = showSelection && selected === id && !print
          const faded = xray && !active && device?.kind !== 'tray'
          return (
            <g
              key={key}
              data-id={id}
              opacity={faded ? 0.3 : 1}
              className="pw-solid"
              pointerEvents={xray && id === 'desk' ? 'none' : undefined}
              stroke={active ? colors : graphite}
              strokeWidth={active ? 1.65 : 1.02}
            >
              <title>
                {device ? device.id + ' · ' + device.name + ' · drag to move' : 'Standing desk'}
              </title>
              {polygons.map((face, i) => (
                <g key={i}>
                  <path d={face.shape} fill={active ? '#fff2df' : face.fill} />
                  {face.details.map((line, j) => (
                    <path key={j} d={line.shape} fill={line.fill || 'none'} strokeWidth={line.weight} />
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
      <g strokeLinejoin="round" strokeLinecap="round">
        {wires.map((cable) => {
          const points = route(project, cable).map(p)
          if (!points.length) return null
          const line = path(points)
          const active = selected === cable.id
          const color = active ? colors : graphite
          return (
            <g key={cable.id} data-id={cable.id} className="pw-cable" stroke={color} fill="none">
              <title>{cable.id + ' · ' + cable.name}</title>
              <path d={line} stroke="transparent" strokeWidth="9" />
              <path d={line} stroke={paper} strokeWidth={active ? 5 : 3} />
              <path
                d={line}
                strokeWidth={active ? 2.9 : 1.7}
                strokeDasharray={active ? undefined : '6 3'}
              />
              {points.map(([x, y], i) => {
                const end = i === 0 || i === points.length - 1
                const label = end ? (i === 0 ? cable.from : cable.to) : undefined
                const clip = cable.anchors[i - 1]
                return (
                  <g
                    key={i}
                    transform={`translate(${x},${y})`}
                    data-clip={end ? undefined : i - 1}
                    className={!end ? 'pw-clip' : undefined}
                  >
                    <title>
                      {cable.id +
                        ' · ' +
                        (label ? label.device + ' / ' + label.port : clip.name + ' · drag to move')}
                    </title>
                    <circle r="8" fill="transparent" stroke="none" />
                    {end ? (
                      <rect
                        x="-4"
                        y="-4"
                        width="8"
                        height="8"
                        rx="1.3"
                        fill={color}
                        stroke={paper}
                        strokeWidth="1.3"
                      />
                    ) : (
                      <circle r={active ? 4 : 3} fill={paper} strokeWidth={active ? 2 : 1.3} />
                    )}
                    {xray && active && !end && (
                      <text
                        style={{
                          paintOrder: 'stroke',
                          stroke: paper,
                          strokeWidth: 3,
                          pointerEvents: 'none',
                        }}
                        y="-8"
                        fontSize="11"
                        fill={graphite}
                        stroke="none"
                        textAnchor="middle"
                      >
                        {i}
                      </text>
                    )}
                  </g>
                )
              })}
            </g>
          )
        })}
      </g>
      {width > 200 && height > 160 && (
        <>
          <Dimension a={left} b={rightEnd} offset={19} text={String(Math.round(side ? d : w))} />
          <Dimension
            a={p(heightBase)}
            b={p([heightBase[0], h, heightBase[2]])}
            offset={-17}
            text={String(Math.round(h))}
          />
        </>
      )}
    </>
  )
}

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
    const points = route(project, cable).map(camera.point)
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
  const camera = projection(project, view, w - 156, h, { zoom: 1, pan: [78, 0] })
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
  const drag = useRef<Drag | null>(null)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setSize([Math.max(1, entry.contentRect.width), Math.max(1, entry.contentRect.height)])
    })
    observer.observe(wrap.current!)
    return () => observer.disconnect()
  }, [])
  // The camera includes the full travel envelope, so animation alone does not need a refit.
  const { width: span, depth, thickness, min, max } = fit.desk
  const camera = useMemo(
    () => projection(fit, view, width, height, state),
    [fit.devices, fit.cables, span, depth, thickness, min, max, view, width, height, state],
  )
  function zoom(factor: number, focus?: Point) {
    setState((old) => {
      const zoom = Math.max(0.4, Math.min(6, old.zoom * factor))
      const change = zoom / old.zoom,
        [x, y] = focus ?? [0, 0]
      return { zoom, pan: [x + (old.pan[0] - x) * change, y + (old.pan[1] - y) * change] }
    })
  }
  function down(e: ReactPointerEvent<SVGSVGElement>) {
    if (drag.current || e.button > 1) return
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
    if (!start || start.pointer !== e.pointerId) return
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y
    if (!start.result && Math.hypot(dx, dy) < 2) return
    if (!start.id || start.id === 'desk') {
      setState({ ...start.state, pan: [start.state.pan[0] + dx, start.state.pan[1] + dy] })
    } else {
      const delta = start.camera.delta(dx, dy, start.clip != null)
      start.result = moved(start.initial, start.id, start.clip, delta)
      if (start.result !== start.initial) onChange(start.result, true)
    }
  }
  function finish(e: ReactPointerEvent<SVGSVGElement>) {
    const start = drag.current
    if (!start || start.pointer !== e.pointerId) return
    drag.current = null
    if (start.result && start.result !== start.initial) onChange(start.result, false)
  }

  const Expand = layout === 'single' ? Minimize2 : Maximize2
  const expandTitle = layout === 'single' ? 'Restore panes' : 'Expand pane'
  const cable = project.cables.find((c) => c.id === selected)
  const reach = cable && measure(project, cable)
  const statuses = { short: 'Short', tight: 'Needs slack', fits: 'Fits', unknown: 'Unknown' }
  return (
    <div className="pw-pane" ref={wrap}>
      <svg
        className="pw-paper"
        width={width}
        height={height}
        aria-label={view + ' physical workspace'}
        onPointerDown={down}
        onDoubleClick={(e) => {
          // Pointer capture routes clicks to the SVG. Hit-test the release point
          // so a double-click still addresses the visible segment.
          const target = document.elementFromPoint(e.clientX, e.clientY)
          if (!target || !e.currentTarget.contains(target) || target.closest('[data-clip]')) return
          const id = target.closest('.pw-cable')?.getAttribute('data-id')
          const cable = project.cables.find((c) => c.id === id)
          if (!cable) return
          const rect = e.currentTarget.getBoundingClientRect()
          const { segment, t } = closestSegment(route(project, cable).map(camera.point), [
            e.clientX - rect.left,
            e.clientY - rect.top,
          ])
          const next = insertClip(project, cable, segment, t)
          if (next !== cable)
            onChange({ ...project, cables: project.cables.map((c) => (c === cable ? next : c)) })
        }}
        onPointerMove={move}
        onPointerUp={finish}
        onLostPointerCapture={finish}
        onPointerCancel={finish}
        onWheel={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          zoom(Math.exp(-e.deltaY * 0.0015), [
            e.clientX - rect.left - width / 2,
            e.clientY - rect.top - height / 2 + camera.offsetY,
          ])
        }}
      >
        <Drawing {...{ project, view, xray, selected, solids, camera, width, height }} />
      </svg>
      <select
        className="pw-view"
        aria-label={'View ' + (index + 1)}
        value={view}
        onChange={(e) => {
          setState(initialCamera)
          onView(index, e.target.value as View)
        }}
      >
        {views.map((value) => (
          <option key={value} value={value}>
            {value === 'Perspective' ? 'Three-quarter' : value}
          </option>
        ))}
      </select>
      <button
        className="pw-expand"
        aria-label={expandTitle}
        title={expandTitle}
        onClick={() => onExpand(index)}
      >
        <Expand size={15} />
      </button>
      {cable && reach && width > 210 && height > 180 && (
        <div
          className={'pw-reach pw-' + reach.currentStatus}
          aria-label="Selected cable at the current desk height and arm angle"
        >
          <b>{cable.id}</b>
          {Number.isFinite(reach.current) && width > 295 && (
            <span>{(reach.current / 1000).toFixed(2)} m</span>
          )}
          <span>{statuses[reach.currentStatus]}</span>
        </div>
      )}
      <div className="pw-zoom">
        <button aria-label="Zoom out" title="Zoom out" onClick={() => zoom(0.8)}>
          <Minus size={14} />
        </button>
        <button
          aria-label="Fit view"
          title="Fit view"
          onClick={() => {
            refit(project)
            setState(initialCamera)
          }}
        >
          <Scan size={14} />
        </button>
        <button aria-label="Zoom in" title="Zoom in" onClick={() => zoom(1.25)}>
          <Plus size={14} />
        </button>
      </div>
    </div>
  )
}

export default function Workspace(props: WorkspaceProps) {
  const solids = useMemo(() => stock(props.project), [props.project])
  const count = props.layout === 'grid' ? 4 : props.layout === 'single' ? 1 : 2
  // Retain the fitted bounds while dragging. Fitting every pointer update would
  // move the camera in the opposite direction when dragging an outer object.
  const [dragged, setDragged] = useState<{ fit: Project; document: Project }>()
  const fit = dragged?.document === props.project ? dragged.fit : props.project
  function onChange(project: Project, transient?: boolean) {
    setDragged({ fit, document: project })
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
