import { useId, useMemo } from 'react'
import type { Cable, Project, Vec } from './model'
import { route, cableSpans } from './geometry'
import { handles } from './anchors'
import { covered, hiddenSocket, jacketSections, type obstacles, visibleSections } from './visibility'
import { path, type projection } from './drawing'

type Camera = ReturnType<typeof projection>
type Props = {
  project: Project
  selected: string
  blocks: ReturnType<typeof obstacles>
  camera: Camera
  hidden: string[]
  xray: boolean
  print?: boolean
}

type Section = { points: Vec[]; behind: boolean; mask: string; index: number; c: Cable; depth: number }

export function CableTubes({ project, selected, blocks, camera, hidden, xray, print }: Props) {
  const uid = 'tube' + useId().replace(/[^a-z0-9]/gi, '')
  const p = camera.point
  const paths = useMemo(
    () => project.cables.map((c) => ({ c, spans: cableSpans(project, c) })),
    [project],
  )
  const sections = useMemo(() => {
    const pieces: Section[] = []
    const { x, y, z } = camera.position
    const depth = (v: Vec) => x * v[0] + y * v[1] + z * v[2]
    for (const { c, spans } of paths) {
      if (hidden.includes(c.id)) continue
      spans.forEach((span, index) => {
        // One continuous stroke per visible run avoids seams between samples
        // and keeps the weave and hidden-line dashes continuous around curves.
        let run: Section | undefined
        for (let j = 1; j < span.length; j++) {
          for (const cut of visibleSections(span[j - 1], span[j], blocks)) {
            const { behind } = cut
            if (behind && c.id !== selected) {
              run = undefined
              continue
            }
            const parts = behind
              ? [{ ...cut, mask: '' }]
              : jacketSections(cut.a, cut.b, blocks, 6 + 6 / camera.scale)
            for (const { a, b, mask } of parts) {
              if (!run || run.behind !== behind || run.mask !== mask) {
                run = { points: [a], behind, mask, index, c, depth: 0 }
                pieces.push(run)
              }
              run.points.push(b)
              run.depth = depth(run.points[0]) + depth(b)
            }
          }
        }
      })
    }
    return pieces.sort(
      (a, b) =>
        Number(b.behind) - Number(a.behind) ||
        (xray || print ? Number(a.c.id === selected) - Number(b.c.id === selected) : 0) ||
        a.depth - b.depth,
    )
  }, [paths, camera, blocks, hidden, selected, xray, print])
  return (
    <g strokeLinecap="round" strokeLinejoin="round" fill="none">
      <defs>
        {blocks.map(({ mask }, i) => (
          <clipPath key={i} id={uid + 'block' + i}>
            <path
              clipRule="evenodd"
              d={'M0 0H' + camera.width + 'V' + camera.height + 'H0Z' + path(mask.outline.map(p)) + 'Z'}
            />
          </clipPath>
        ))}
        <pattern id={uid + 'weave'} patternUnits="userSpaceOnUse" width="4" height="4">
          <path d="M-1 1l4 4M1 -1l4 4" stroke="#18130f" opacity=".26" strokeWidth=".78" />
          <path d="M-1 3l4 -4M1 5l4 -4" stroke="white" opacity=".31" strokeWidth=".7" />
        </pattern>
      </defs>
      {paths
        .filter(({ c }) => hidden.includes(c.id))
        .map(({ c, spans }) => (
          <path
            key={c.id}
            d={path(spans.flat().map(p))}
            stroke="var(--drawing-ink, #4c5249)"
            strokeWidth="1.45"
            opacity=".26"
            strokeDasharray="1 4"
            pointerEvents="none"
          />
        ))}
      {sections.map(({ points, index, c, behind, mask }, i) => {
        const active = selected === c.id
        const d = path(points.map(p))
        const radius = Math.max(active ? 2.65 : 1.9, camera.scale * 5.5 + (active ? 0.65 : 0))
        const stroke = (
          <g
            key={i}
            data-id={c.id}
            data-span={index}
            data-behind={behind || undefined}
            className="pw-cable"
          >
            <title>{c.id + ' · ' + c.name + ' · Drag to reshape or double-click to add a point'}</title>
            <path d={d} stroke="transparent" strokeWidth={Math.max(10, 2 * radius + 4)} />
            {behind || print ? (
              <path
                d={d}
                stroke={print ? 'var(--drawing-ink, #353936)' : 'var(--highlight, #c04a1a)'}
                strokeWidth={behind ? 1.6 : active ? 2 : 1.25}
                strokeDasharray={behind ? '1 6' : undefined}
                opacity={behind ? 0.55 : 1}
                pointerEvents="none"
              />
            ) : (
              <g pointerEvents="none">
                <path d={d} stroke={active ? '#742507' : '#232821'} strokeWidth={radius * 2 + 0.55} />
                <path
                  d={d}
                  stroke={active ? '#df5922' : 'var(--cable, #565e56)'}
                  strokeWidth={radius * 1.7}
                />
                <path
                  d={d}
                  stroke={active ? '#ffb273' : 'var(--cable-sheen, #abb4ab)'}
                  strokeWidth={radius * 0.67}
                  transform={'translate(' + -radius * 0.18 + ' ' + -radius * 0.24 + ')'}
                />
                <path d={d} stroke={'url(#' + uid + 'weave)'} strokeWidth={radius * 1.85} />
              </g>
            )}
          </g>
        )
        // Nest clips so overlapping objects cannot cancel each other's holes.
        return mask
          ? mask
              .trim()
              .split(' ')
              .reduce(
                (child, id) => (
                  <g key={i} clipPath={'url(#' + uid + 'block' + id + ')'}>
                    {child}
                  </g>
                ),
                stroke,
              )
          : stroke
      })}
      {project.cables.map((c) => {
        const active = c.id === selected
        if (hidden.includes(c.id) || (!active && !xray && !print)) return null
        const color = print
          ? 'var(--drawing-ink, #383b35)'
          : active
            ? 'var(--highlight, #bd4518)'
            : 'var(--drawing-ink, #464941)'
        return (
          <g key={c.id} data-id={c.id} className="pw-cable" stroke={color}>
            {route(project, c).map((v, i) => {
              const [x, y] = p(v),
                clip = c.anchors[i - 1],
                end = i === 0 ? c.from : c.to
              const behind = clip ? covered(v, blocks) : hiddenSocket(v, end.device, blocks)
              if (behind && (!active || !clip)) return null
              return (
                <g
                  key={i}
                  transform={`translate(${x},${y})`}
                  data-clip={clip ? i - 1 : undefined}
                  data-node={i}
                  className={clip ? 'pw-clip' : undefined}
                >
                  <title>
                    {c.id +
                      ' · ' +
                      (clip
                        ? clip.name + ' · Click to shape · Double-click to remove'
                        : end.device + ' / ' + end.port + ' · Click to shape')}
                  </title>
                  <circle r="7" fill="transparent" stroke="none" />
                  {clip ? (
                    <circle
                      r={active ? 4.3 : 3}
                      fill={behind ? 'transparent' : 'var(--field-bg, #fffefa)'}
                      strokeDasharray={behind ? '1 3' : undefined}
                      strokeWidth={active ? 1.9 : 1.3}
                    />
                  ) : (
                    <rect
                      x="-4"
                      y="-4"
                      width="8"
                      height="8"
                      rx="1.5"
                      fill={color}
                      stroke="var(--field-bg, #fffefa)"
                      strokeWidth="1.2"
                    />
                  )}
                  {xray && active && clip && (
                    <text
                      y="-9"
                      fontSize="11"
                      textAnchor="middle"
                      fill="var(--drawing-ink, #363832)"
                      stroke="var(--field-bg, #fffefa)"
                      strokeWidth="3"
                      paintOrder="stroke"
                      pointerEvents="none"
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
  )
}

export function CurveHandles({
  project,
  cable,
  node,
  camera,
}: {
  project: Project
  cable: Cable
  node: number
  camera: Camera
}) {
  const controls = handles(project, cable, node)
  if (!controls.point) return null
  const [x, y] = camera.point(controls.point.toArray())
  return (
    <g
      className="pw-handles"
      data-id={cable.id}
      data-node={node}
      stroke="var(--teal, #106c69)"
      strokeWidth="1.6"
    >
      {(['incoming', 'outgoing'] as const).map((side) => {
        const tip = controls[side]
        if (!tip) return null
        const [u, v] = camera.point(tip.toArray())
        // Make short handles pickable even when viewed nearly end-on.
        const len = Math.hypot(u - x, v - y)
        const scale = len > 0.01 ? Math.max(1, 21 / len) : 1
        const tx = len > 0.01 ? x + (u - x) * scale : x + (side === 'incoming' ? -21 : 21)
        const ty = y + (v - y) * scale
        return (
          <g key={side}>
            <line
              x1={x}
              y1={y}
              x2={tx}
              y2={ty}
              stroke="var(--canvas)"
              strokeWidth="3.5"
              pointerEvents="none"
            />
            <line x1={x} y1={y} x2={tx} y2={ty} pointerEvents="none" />
            <g transform={`translate(${tx} ${ty})`} data-handle={side} style={{ cursor: 'grab' }}>
              <title>Drag to shape the cable · Alt to move one handle</title>
              <circle r="10" stroke="none" fill="transparent" />
              <circle r="5" fill="var(--field-bg, #fffefa)" />
            </g>
          </g>
        )
      })}
      <circle
        cx={x}
        cy={y}
        r="6"
        fill="var(--teal, #106c69)"
        stroke="var(--canvas)"
        strokeWidth="2"
        data-clip={cable.anchors[node - 1] ? node - 1 : undefined}
        style={{ cursor: cable.anchors[node - 1] ? 'move' : 'pointer' }}
      />
    </g>
  )
}
