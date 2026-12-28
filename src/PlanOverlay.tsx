import { useId } from 'react'
import type { Project, Device, Vec } from './model'
import { path, type projection, type Point } from './drawing'
import { envelope, edgeGaps } from './footprint'
import { gridStep, type Guide } from './plan'
import { formatLength, plain } from './units'
type Props = { project: Project; camera: ReturnType<typeof projection> }
const ink = 'var(--teal, #106c69)'

export function PlanGrid({ camera, project }: Props) {
  const id = 'grid' + useId().replace(/[^a-z0-9]/gi, '')
  const step = gridStep(camera.scale) * camera.scale
  const [x, y] = camera.point([0, 0, 0])
  const w = project.desk.width * camera.scale,
    d = project.desk.depth * camera.scale
  return (
    <g pointerEvents="none">
      <defs>
        <pattern id={id} patternUnits="userSpaceOnUse" x={x} y={y} width={step} height={step}>
          <path
            d={'M0 ' + step + 'V0H' + step}
            stroke="var(--secondary, #536a62)"
            strokeOpacity=".18"
            fill="none"
          />
        </pattern>
      </defs>
      <rect x={x - w / 2} y={y - d / 2} width={w} height={d} fill={'url(#' + id + ')'} />
      <path
        d={'M' + (x - w / 2) + ' ' + y + 'h' + w + 'M' + x + ' ' + (y - d / 2) + 'v' + d}
        stroke={ink}
        strokeOpacity=".32"
        strokeDasharray="5 5"
      />
    </g>
  )
}

function badge([x, y]: Point, text: string, solid = false) {
  const w = text.length * 6.8 + 14
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect
        x={-w / 2}
        y="-10"
        width={w}
        height="20"
        rx="5"
        fill={solid ? ink : 'var(--teal-bg, #f6fffb)'}
        stroke={solid ? ink : 'var(--teal-border, #91b9b3)'}
      />
      <text
        fill={solid ? 'var(--field-bg, white)' : ink}
        fontFamily="IBM Plex Mono,monospace"
        fontSize="11"
        textAnchor="middle"
        y="4"
      >
        {text}
      </text>
    </g>
  )
}
export function PlanGaps({ project, camera, item }: Props & { item: Device }) {
  const gaps = edgeGaps(project.desk, item)
  const box = envelope(item)
  const w = box.width * camera.scale,
    d = box.depth * camera.scale
  const [x, y] = camera.point([item.at[0] + box.x, 0, item.at[2] + box.z])
  return (
    <g pointerEvents="none">
      <rect
        x={x - w / 2 - 3}
        y={y - d / 2 - 3}
        width={w + 6}
        height={d + 6}
        stroke={ink}
        strokeDasharray="3 4"
        fill="none"
        rx="3"
      />
      {[
        [-1, 0, gaps.Left],
        [1, 0, gaps.Right],
        [0, -1, gaps.Back],
        [0, 1, gaps.Front],
      ].map(([dx, dy, gap], i) => {
        const len = gap * camera.scale,
          a = x + (dx * w) / 2,
          b = y + (dy * d) / 2
        const text = plain(gap)
        if (len < 4) return null
        return (
          <g key={i}>
            <path
              d={path([
                [a, b],
                [a + dx * len, b + dy * len],
              ])}
              stroke={ink}
              strokeDasharray="4 3"
            />
            <circle cx={a + dx * len} cy={b + dy * len} r="2.5" fill={ink} />
            {len > (dx ? text.length * 7 + 24 : 32) &&
              badge([a + (dx * len) / 2, b + (dy * len) / 2], text)}
          </g>
        )
      })}
    </g>
  )
}
export function Guides({ camera, project, guides }: Props & { guides: Guide[] }) {
  const { width, depth, height } = project.desk
  return (
    <g pointerEvents="none">
      {guides.map(({ axis, position }) => (
        <path
          key={axis}
          stroke={ink}
          strokeWidth="1.4"
          strokeDasharray="6 3"
          d={path(
            [-1, 1].map((sign) =>
              camera.point(
                axis === 0
                  ? [position, height, (sign * depth) / 2]
                  : [(sign * width) / 2, height, position],
              ),
            ),
          )}
        />
      ))}
    </g>
  )
}

export type Mark = { at: Vec; name: string }
export function Ruler({ camera, marks }: { camera: Props['camera']; marks: Mark[] }) {
  const [a, b] = marks
  if (!a) return null
  const start = camera.point(a.at),
    end = b && camera.point(b.at)
  return (
    <g pointerEvents="none">
      {b && (
        <>
          <path
            d={path([start, [end[0], start[1]], end])}
            fill="none"
            stroke={ink}
            strokeDasharray="4 3"
          />
          <path d={path([start, end])} stroke="var(--field-bg, white)" strokeWidth="4" />
          <path d={path([start, end])} stroke={ink} strokeWidth="2" />
          {badge(
            [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2 - 15],
            formatLength(Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2])),
            true,
          )}
        </>
      )}
      {marks.map(({ at, name }, i) => {
        const [x, y] = camera.point(at)
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={name ? 5 : 4}
            stroke={ink}
            strokeWidth="2"
            fill="var(--field-bg, white)"
          />
        )
      })}
    </g>
  )
}
