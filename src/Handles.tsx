import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react'
import type { Device, Project, View, WorkspaceProps } from './model'
import type { Point, projection } from './drawing'
import { path } from './drawing'
import { angleFor, setAngle } from './arms'
import { limits, mounted, slide, pivot as joint, orient, canMount } from './mounts'
import { world } from './geometry'
import { formatLength } from './units'

type Camera = ReturnType<typeof projection>
type Props = {
  project: Project
  camera: Camera
  view: View | 'Top' | 'Left'
  selected: string
  onChange: WorkspaceProps['onChange']
  hidden?: string[]
}
type Dial = { origin: Point; u: Point; v: Point }
const ink = '#246769'
const paper = '#fffefa'
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

function atHeight(p: Project, height: number): Project {
  return { ...p, desk: { ...p.desk, height: clamp(Math.round(height), p.desk.min, p.desk.max) } }
}

/** Orthographic foreshortening matters when dragging in the three-quarter view. */
export function pullDesk(p: Project, camera: Camera, dy: number): Project {
  const perMillimetre = camera.matrix.elements[5]
  return Math.abs(perMillimetre) < 1e-8 ? p : atHeight(p, p.desk.height + dy / perMillimetre)
}

export function dialPoint(dial: Dial, angle: number): Point {
  const radians = (angle * Math.PI) / 180
  const sin = Math.sin(radians),
    cos = Math.cos(radians)
  return [
    dial.origin[0] + dial.u[0] * sin + dial.v[0] * cos,
    dial.origin[1] + dial.u[1] * sin + dial.v[1] * cos,
  ]
}

export function dialAngle({ origin, u, v }: Dial, point: Point): number {
  const x = point[0] - origin[0],
    y = point[1] - origin[1]
  const determinant = u[0] * v[1] - u[1] * v[0]
  return (
    (Math.atan2((x * v[1] - y * v[0]) / determinant, (u[0] * y - u[1] * x) / determinant) * 180) /
    Math.PI
  )
}

const ticks = Array.from({ length: 25 }, (_, i) => i * 5 - 60)
export function armDial(project: Project, arm: Device, camera: Camera, view: Props['view']) {
  const pivot = arm.kind === 'arm' ? joint(project, arm) : arm.size[1] / 2
  const origin = camera.point(world(project, arm.id, [0, pivot, 0]))
  // Keep the grip beyond the rear display ports so it cannot swallow clicks
  // intended for the selected connection in the common starting views.
  const clearance = view === 'Perspective' ? 44 : view === 'Top' ? 21 : 0
  const radius = clamp(
    arm.size[2] * camera.scale + clearance,
    45,
    Math.max(46, Math.min(camera.width, camera.height) * 0.36),
  )
  let dial: Dial
  if (view === 'Perspective' || view === 'Top') {
    // Top and oblique views can show an arc parallel to the arm tip's travel.
    const straight = setAngle(project, arm.id, 0)
    const basis = (x: number, z: number): Point => {
      const [a, b] = camera.point(world(straight, arm.id, [x, pivot, z]))
      return [a - origin[0], b - origin[1]]
    }
    dial = { origin, u: basis(radius / camera.scale, 0), v: basis(0, radius / camera.scale) }
  } else {
    // The horizontal arc collapses to one line in elevations. An upright dial
    // preserves both signs, including the otherwise ambiguous side views.
    const r = clamp(radius, 36, 61)
    const above = origin[1] > 84
    dial = { origin, u: [view === 'Back' ? -r : r, 0], v: [0, above ? -r : r] }
  }
  const points = ticks.map((a) => dialPoint(dial, a))
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1])
  const dx = Math.max(0, 18 - Math.min(...xs)) + Math.min(0, camera.width - 18 - Math.max(...xs))
  const dy = Math.max(0, 51 - Math.min(...ys)) + Math.min(0, camera.height - 51 - Math.max(...ys))
  return { pivot: origin, dial: { ...dial, origin: [origin[0] + dx, origin[1] + dy] as Point } }
}

type Drag = {
  id: number
  start: Point
  initial: Project
  dial?: Dial
  camera: Camera
  last?: Project
  knob?: Point
}
type ControlProps = {
  project: Project
  camera: Camera
  onChange: Props['onChange']
  lift?: Device
  arm?: Device
  dial?: Dial
  children: (active: boolean) => ReactNode
}
function Control({ project, camera, onChange, arm, lift, dial, children }: ControlProps) {
  const drag = useRef<Drag | null>(null)
  const [active, setActive] = useState(false)
  const name = arm ? arm.id + ' rotation' : lift ? lift.id + ' joint height' : 'Desk height'
  const value = arm ? angleFor(project, arm.id) : lift ? joint(project, lift) : project.desk.height
  const { min, max } = arm
    ? { min: -60, max: 60 }
    : lift
      ? limits(lift, mounted(project, lift))
      : project.desk
  function key(e: KeyboardEvent<SVGGElement>) {
    const step = e.shiftKey ? (arm ? 5 : 50) : arm ? 1 : 10
    const values: Record<string, number> = {
      ArrowLeft: value - step,
      ArrowDown: value - step,
      ArrowRight: value + step,
      ArrowUp: value + step,
      Home: min,
      End: max,
      PageUp: value + (arm ? 15 : 100),
      PageDown: value - (arm ? 15 : 100),
    }
    if (!Object.hasOwn(values, e.key)) return
    e.preventDefault()
    e.stopPropagation()
    const n = values[e.key]
    onChange(
      arm ? setAngle(project, arm.id, n) : lift ? slide(project, lift, n) : atHeight(project, n),
      false,
    )
  }
  function down(e: PointerEvent<SVGGElement>) {
    e.stopPropagation()
    if (drag.current || e.button !== 0) return
    e.preventDefault()
    const bounds = e.currentTarget.ownerSVGElement!.getBoundingClientRect()
    const local: Point = [e.clientX - bounds.left, e.clientY - bounds.top]
    drag.current = { id: e.pointerId, initial: project, start: [e.clientX, e.clientY], camera, dial }
    e.currentTarget.setPointerCapture(e.pointerId)
    setActive(true)
    if (dial && arm) {
      const target = Math.round(dialAngle(dial, local))
      const knob = dialPoint(dial, value)
      drag.current.knob = knob
      // A click on the track jumps to that angle. A press on the knob
      // preserves the grab offset, including on a small touch target.
      if (Math.hypot(local[0] - knob[0], local[1] - knob[1]) > 14) {
        drag.current.knob = local
        drag.current.last = setAngle(project, arm.id, target)
        onChange(drag.current.last, true)
      }
    }
  }
  function move(e: PointerEvent<SVGGElement>) {
    e.stopPropagation()
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.start[0],
      dy = e.clientY - d.start[1]
    if (!d.last && Math.hypot(dx, dy) < 1) return
    if (d.dial && d.knob && arm) {
      const [x, y] = d.knob
      const degrees = dialAngle(d.dial, [x + dx, y + dy])
      d.last = setAngle(d.initial, arm.id, Math.round(degrees))
    } else if (lift) {
      const fixed = d.initial.devices.find((a) => a.id === lift.id)!
      const scale = d.camera.matrix.elements[5]
      if (Math.abs(scale) < 1e-8) return
      d.last = slide(d.initial, fixed, Math.round(joint(d.initial, fixed) + dy / scale))
    } else d.last = pullDesk(d.initial, d.camera, dy)
    onChange(d.last, true)
  }
  function finish(e: PointerEvent<SVGGElement>) {
    e.stopPropagation()
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    setActive(false)
    if (d.last) onChange(e.type === 'pointercancel' ? d.initial : d.last, false)
  }
  return (
    <g
      role="slider"
      tabIndex={0}
      aria-label={name}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={arm ? value + '°' : formatLength(value)}
      aria-orientation={arm ? 'horizontal' : 'vertical'}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={key}
      onPointerEnter={() => setActive(true)}
      onPointerLeave={() => {
        if (!drag.current) setActive(false)
      }}
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
      style={{ cursor: arm ? 'grab' : 'ns-resize', touchAction: 'none' }}
    >
      <title>{name + ' · Drag or use arrow keys'}</title>
      {children(active)}
    </g>
  )
}

function tag(x: number, y: number, text: string) {
  const w = text.length * 6.7 + 12
  return (
    <g pointerEvents="none" transform={`translate(${x} ${y})`}>
      <rect x={-w / 2} y={-9} width={w} height="18" rx="4" fill={ink} />
      <text
        y="3.5"
        textAnchor="middle"
        fill="white"
        fontSize="10.5"
        fontFamily="IBM Plex Mono,monospace"
      >
        {text}
      </text>
    </g>
  )
}

export function Handles({ project, camera, view, selected, onChange, hidden }: Props) {
  const omitted = new Set(hidden ?? (project.workspace as { hidden?: string[] } | undefined)?.hidden)
  const { width, depth, height } = project.desk
  const corners = [-width / 2, width / 2].flatMap((x) =>
    [-depth / 2, depth / 2].map((z) => camera.point([x, height, z])),
  )
  const [right, level] = corners.sort((a, b) => b[0] - a[0])[0]
  const gripX = clamp(right + 26, 16, camera.width - 16),
    gripY = clamp(level, 60, camera.height - 60)
  const screen = project.devices.find(
    (d) => d.id === selected && d.kind === 'monitor' && !omitted.has(d.id),
  )
  const lift = project.devices.find(
    (d) => d.kind === 'arm' && d.id === (screen?.parent ?? selected) && !omitted.has(d.id),
  )
  const swivel = screen?.parent === 'desk' ? screen : lift
  const arms = screen && swivel ? [swivel] : []
  if (camera.width < 118 || camera.height < 125) return null
  return (
    <g strokeLinecap="round" strokeLinejoin="round" className="pw-handles">
      {view !== 'Top' && !omitted.has('desk') && (
        <Control {...{ project, camera, onChange }}>
          {(active) => (
            <>
              <path
                d={path([
                  [right, level],
                  [gripX, gripY],
                ])}
                fill="none"
                stroke={ink}
                pointerEvents="none"
              />
              <g transform={`translate(${gripX} ${gripY})`}>
                <rect x="-15" y="-23" width="30" height="46" fill="transparent" />
                <rect
                  x="-10"
                  y="-17"
                  width="20"
                  height="34"
                  rx="10"
                  fill={active ? ink : paper}
                  stroke={ink}
                  strokeWidth="1.4"
                />
                <path
                  d="M0 -9V9M-4 -5L0 -9L4 -5M-4 5L0 9L4 5"
                  fill="none"
                  stroke={active ? paper : ink}
                  strokeWidth="1.6"
                />
              </g>
              {active && tag(clamp(gripX - 49, 37, camera.width - 37), gripY, formatLength(height))}
            </>
          )}
        </Control>
      )}
      {arms.map((arm) => {
        const { dial, pivot } = armDial(project, arm, camera, view)
        if (!pivot.every(Number.isFinite)) return null
        const value = angleFor(project, arm.id)
        const knob = dialPoint(dial, value)
        const arc = path(ticks.map((a) => dialPoint(dial, a)))
        return (
          <Control key={arm.id} {...{ project, camera, onChange, dial, arm }}>
            {(active) => (
              <>
                <g pointerEvents="none" opacity={active ? 1 : 0.86}>
                  <path
                    d={path([pivot, dial.origin, knob])}
                    fill="none"
                    stroke={ink}
                    strokeWidth="1.1"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={pivot[0]}
                    cy={pivot[1]}
                    r="3"
                    fill={paper}
                    stroke={ink}
                    strokeWidth="1.5"
                  />
                  <path d={arc} stroke={paper} strokeWidth="3.5" fill="none" />
                  <path d={arc} stroke={ink} strokeWidth="1.3" fill="none" />
                  {[-60, 0, 60].map((a) => (
                    <circle
                      key={a}
                      cx={dialPoint(dial, a)[0]}
                      cy={dialPoint(dial, a)[1]}
                      r="2"
                      fill={ink}
                    />
                  ))}
                </g>
                <path d={arc} fill="none" stroke="transparent" strokeWidth="9" />
                <g transform={`translate(${knob})`}>
                  <circle r="14" fill="transparent" />
                  <circle r="10" fill={active ? ink : paper} stroke={ink} strokeWidth="1.4" />
                  <path
                    d="M5 -1 A5 5 0 1 0 4 3 M5 -5V-1H1"
                    stroke={active ? paper : ink}
                    fill="none"
                    strokeWidth="1.5"
                  />
                </g>
                {active &&
                  tag(
                    clamp(knob[0], 44, camera.width - 44),
                    knob[1] + (knob[1] > 85 ? -24 : 24),
                    arm.id + ' ' + Math.round(value) + '°',
                  )}
              </>
            )}
          </Control>
        )
      })}
      {lift && view !== 'Top' && (
        <Control {...{ project, camera, onChange, lift }}>
          {(active) => {
            const y = joint(project, lift)
            const [xPos, yPos] = camera.point(world(project, lift.id, [0, y, 0]))
            return (
              <g transform={`translate(${xPos},${yPos})`}>
                <rect
                  x="-13"
                  y="-16"
                  width="26"
                  height="32"
                  rx="10"
                  fill={active ? ink : paper}
                  stroke={ink}
                  strokeWidth="1.4"
                />
                <path
                  d="M0 -9V9M-4 -5L0 -9L4 -5M-4 5L0 9L4 5"
                  fill="none"
                  stroke={active ? paper : ink}
                  strokeWidth="1.7"
                />
                {active && tag(-48, 0, formatLength(y))}
              </g>
            )
          }}
        </Control>
      )}
      {screen && <Orientation {...{ project, camera, onChange, screen }} />}
    </g>
  )
}

function Orientation({
  project,
  camera,
  onChange,
  screen,
}: Pick<Props, 'project' | 'camera' | 'onChange'> & { screen: Device }) {
  const [w, h, d] = screen.size
  const arm = project.devices.find((a) => a.id === screen.parent && a.kind === 'arm')
  if (arm && !canMount(project, arm, { ...screen, size: [h, w, d] })) return null
  const [x, y] = camera.point(world(project, screen.id, [w / 2, h, d / 2]))
  const label = 'Turn ' + screen.id + ' to ' + (w >= h ? 'portrait' : 'landscape')
  const toggle = () => onChange(orient(project, screen))
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={label}
      transform={`translate(${clamp(x, 16, camera.width - 16)},${clamp(y, 55, camera.height - 16)})`}
      style={{ cursor: 'pointer' }}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={toggle}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          e.stopPropagation()
          toggle()
        }
      }}
    >
      <title>{label}</title>
      <rect x="-14" y="-14" width="28" height="28" rx="7" fill={paper} stroke={ink} strokeWidth="1.5" />
      <g stroke={ink} fill="none" strokeWidth="1.5">
        <rect
          x="-7"
          y="-4"
          width="9"
          height="12"
          rx="1.5"
          transform={w >= h ? undefined : 'rotate(-90)'}
        />
        <path d="M-3 -8 A10 10 0 0 1 8 3M4 0L8 4 11 0" />
      </g>
    </g>
  )
}

export default Handles
