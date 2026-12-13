import { useId, useMemo } from 'react'
import type { Cable, Project, Vec } from './model'
import { cableSpans, route } from './geometry'
import { covered, obstacles, visibleSections } from './visibility'
import { path, type projection } from './drawing'
import type { Solid } from './stock'

type Camera = ReturnType<typeof projection>
type Props = {
  project: Project
  selected: string
  solids: Solid[]
  camera: Camera
  hidden: string[]
  xray: boolean
  print?: boolean
}

// Parallel projection of a round sleeve. Light across its section stays in
// screen space, with a woven jacket pattern oriented along each 3D segment.
function Jacket({ id, active }: { id: string; active: boolean }) {
  const shades = active
    ? ['#79351d', '#cf5221', '#ffb273', '#ec6e2b', '#ac3b12', '#732709']
    : ['#232820', '#525952', '#b4b9af', '#70786f', '#383f3d', '#191f1d']
  return (
    <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
      {shades.map((color, i) => (
        <stop key={color} offset={[0, 0.17, 0.35, 0.52, 0.83, 1][i]} stopColor={color} />
      ))}
    </linearGradient>
  )
}

type Section = { a: Vec; b: Vec; behind: boolean; index: number; c: Cable; depth: number }
export function CableTubes({ project, selected, solids, camera, hidden, xray, print }: Props) {
  const uid = 'tube' + useId().replace(/[^a-z0-9]/gi, '')
  const p = camera.point
  const blocks = useMemo(
    () => (xray || print ? [] : obstacles(solids, camera.position, hidden)),
    [solids, camera, hidden, xray, print],
  )
  const sections = useMemo(() => {
    const pieces: Section[] = []
    for (const c of project.cables) {
      if (hidden.includes(c.id)) continue
      cableSpans(project, c).forEach((span, index) => {
        for (let j = 1; j < span.length; j++) {
          const a = span[j - 1],
            b = span[j]
          for (const cut of visibleSections(a, b, blocks)) {
            const { x, y, z } = camera.position
            const depth =
              (cut.a[0] + cut.b[0]) * x + (cut.a[1] + cut.b[1]) * y + (cut.a[2] + cut.b[2]) * z
            pieces.push({ ...cut, index, c, depth })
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
  }, [project, camera, blocks, hidden, selected, xray, print])
  return (
    <g strokeLinecap="round" strokeLinejoin="round" fill="none">
      <defs>
        <Jacket id={uid + 'live'} active />
        <Jacket id={uid + 'plain'} active={false} />
        <pattern id={uid + 'weave'} patternUnits="userSpaceOnUse" width="4" height="4">
          <path d="M-1 1l4 4M1 -1l4 4" stroke="#18130f" opacity=".26" strokeWidth=".78" />
          <path d="M-1 3l4 -4M1 5l4 -4" stroke="white" opacity=".31" strokeWidth=".7" />
        </pattern>
      </defs>
      {project.cables
        .filter((c) => hidden.includes(c.id))
        .map((c) => (
          <path
            key={c.id}
            d={path(cableSpans(project, c).flat().map(p))}
            stroke="#4c5249"
            strokeWidth="1.45"
            opacity=".26"
            strokeDasharray="1 4"
            pointerEvents="none"
          />
        ))}
      {sections.map(({ a, b, index, c, behind }, i) => {
        const active = selected === c.id
        if (behind && !active) return null
        const [x, y] = p(a),
          [u, v] = p(b)
        const length = Math.hypot(u - x, v - y)
        if (length < 0.01) return null
        const angle = (Math.atan2(v - y, u - x) * 180) / Math.PI
        const radius = Math.max(active ? 2.65 : 1.9, camera.scale * 5.5 + (active ? 0.65 : 0))
        const color = active ? '#c04a1a' : '#40443f'
        return (
          <g
            key={i}
            data-id={c.id}
            data-span={index}
            data-behind={behind || undefined}
            className="pw-cable"
            transform={`translate(${x} ${y}) rotate(${angle})`}
          >
            <title>
              {c.id} · {c.name} · Double-click to add a point
            </title>
            <path d={'M0 0H' + length} stroke="transparent" strokeWidth={Math.max(10, 2 * radius + 4)} />
            {behind || print ? (
              <path
                d={'M0 0H' + length}
                stroke={print ? '#353936' : color}
                strokeWidth={active ? 2 : 1.25}
                strokeDasharray={behind ? '1 5' : undefined}
                opacity={behind ? 0.82 : 1}
                pointerEvents="none"
              />
            ) : (
              <g pointerEvents="none">
                <path
                  d={'M0 0H' + length}
                  stroke={active ? '#742507' : '#232821'}
                  strokeWidth={radius * 2 + 0.55}
                />
                <rect
                  x={-radius}
                  y={-radius}
                  width={length + radius * 2}
                  height={radius * 2}
                  rx={radius}
                  fill={'url(#' + uid + (active ? 'live' : 'plain') + ')'}
                />
                <rect
                  x={0}
                  y={-radius}
                  width={length}
                  height={radius * 2}
                  fill={'url(#' + uid + 'weave)'}
                />
              </g>
            )}
          </g>
        )
      })}
      {project.cables.map((c) => {
        const active = c.id === selected
        if (hidden.includes(c.id) || (!active && !xray && !print)) return null
        const color = print ? '#383b35' : active ? '#bd4518' : '#464941'
        return (
          <g key={c.id} data-id={c.id} className="pw-cable" stroke={color}>
            {route(project, c).map((v, i) => {
              const [x, y] = p(v),
                clip = c.anchors[i - 1],
                end = i === 0 ? c.from : c.to
              const behind = covered(v, blocks)
              if (behind && (!active || !clip)) return null
              return (
                <g
                  key={i}
                  transform={`translate(${x},${y})`}
                  data-clip={clip ? i - 1 : undefined}
                  className={clip ? 'pw-clip' : undefined}
                >
                  <title>
                    {c.id +
                      ' · ' +
                      (clip
                        ? clip.name + ' · Drag to snap · Alt for free movement'
                        : end.device + ' / ' + end.port)}
                  </title>
                  <circle r="7" fill="transparent" stroke="none" />
                  {clip ? (
                    <circle
                      r={active ? 4.3 : 3}
                      fill={behind ? 'transparent' : '#fffefa'}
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
                      stroke="#fffefa"
                      strokeWidth="1.2"
                    />
                  )}
                  {xray && active && clip && (
                    <text
                      y="-9"
                      fontSize="11"
                      textAnchor="middle"
                      fill="#363832"
                      stroke="#fffefa"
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
