import type { Cable, Project, Vec } from './model'
import { route, world, cableSpans } from './geometry'

type Point = [number, number]
type Plane = 'Front' | 'Side'

// Keep marker labels legible when several clips have the same projection.
// A short leader ties each number to the physical attachment point.
function placeLabels(points: Point[], width: number, height: number) {
  const labels: Point[] = []
  for (const [x, y] of points) {
    let best: Point = [x, y]
    let cost = Infinity
    for (let r = 16; r < Math.max(width, height); r += 12) {
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8
        const u = x + Math.sin(a) * r,
          v = y - Math.cos(a) * r
        if (u < 10 || v < 10 || u > width - 10 || v > height - 10) continue
        let score = r
        if (points.some(([px, py]) => (px - u) ** 2 + (py - v) ** 2 < 12 ** 2)) score += 200
        if (labels.some(([px, py]) => (px - u) ** 2 + (py - v) ** 2 < 19 ** 2)) score += 1000
        if (score < cost) {
          cost = score
          best = [u, v]
        }
      }
      if (cost <= r) break
    }
    labels.push(best)
  }
  return labels
}

export function RouteFigure({
  project: p,
  cable,
  plane,
}: {
  project: Project
  cable: Cable
  plane: Plane
}) {
  const points = route(p, cable)
  if (!points.length) return null
  const width = plane === 'Front' ? 356 : 226
  const height = 172
  const { height: h, width: w, depth: d, thickness: t } = p.desk
  const u = (point: Vec) => (plane === 'Front' ? point[0] : -point[2])
  function box(parent: string, size: Vec, origin: Vec = [0, 0, 0]) {
    const [x, y, z] = origin
    const [dx, dy, dz] = size
    const corners = [-1, 1].flatMap((i) =>
      [-1, 1].map((j) => world(p, parent, [x + (i * dx) / 2, y, z + (j * dz) / 2])),
    )
    const xs = corners.map(u)
    return {
      left: Math.min(...xs),
      right: Math.max(...xs),
      bottom: corners[0][1],
      top: corners[0][1] + dy,
    }
  }
  const boxes = [
    box('floor', [w, t, d], [0, h - t, 0]),
    ...[-1, 1].map((i) => box('floor', [60, h - t, 60], [w * 0.4 * i, 0, 0])),
    ...p.devices.map((device) => box(device.id, device.size)),
  ].filter((b) => Object.values(b).every(Number.isFinite))
  const line = cableSpans(p, cable).flat()
  const xs = [...boxes.flatMap((b) => [b.left, b.right]), ...line.map(u)]
  const ys = [...boxes.flatMap((b) => [b.bottom, b.top]), ...line.map((v) => v[1])]
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.max(...ys),
    bottom = Math.min(...ys)
  const scale = Math.min((width - 32) / (right - left || 1), (height - 28) / (top - bottom || 1))
  const X = (x: number) => width / 2 + (x - (left + right) / 2) * scale
  const Y = (y: number) => height / 2 - (y - (top + bottom) / 2) * scale
  const projected: Point[] = points.map((point) => [X(u(point)), Y(point[1])])
  const labels = placeLabels(projected, width, height)
  return (
    <svg
      viewBox={'0 0 ' + width + ' ' + height}
      role="img"
      aria-label={cable.id + ' · ' + plane + ' X-ray path'}
    >
      <g fill="none" stroke="#92918a" strokeWidth=".8">
        {boxes.map((b, i) => (
          <rect
            key={i}
            x={X(b.left)}
            y={Y(b.top)}
            width={(b.right - b.left) * scale}
            height={(b.top - b.bottom) * scale}
          />
        ))}
        <path strokeDasharray="4 3" d={'M 5 ' + Y(0) + ' H ' + (width - 5)} />
      </g>
      <polyline
        points={line.map((point) => [X(u(point)), Y(point[1])]).join(' ')}
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
        fill="none"
      />
      {projected.map(([x, y], i) => (
        <g key={i}>
          <line
            x1={x}
            y1={y}
            x2={labels[i][0]}
            y2={labels[i][1]}
            stroke="currentColor"
            strokeWidth=".8"
          />
          <circle
            cx={x}
            cy={y}
            r="2.6"
            fill="var(--field-bg, white)"
            stroke="currentColor"
            strokeWidth="1.4"
          />
        </g>
      ))}
      {labels.map(([x, y], i) => (
        <g key={i} transform={'translate(' + x + ' ' + y + ')'}>
          <circle r="8" stroke="currentColor" fill="var(--field-bg, white)" />
          <text
            textAnchor="middle"
            y="3.5"
            fill="currentColor"
            fontSize={i >= 99 ? 7 : 10}
            fontWeight="600"
          >
            {i + 1}
          </text>
        </g>
      ))}
    </svg>
  )
}
