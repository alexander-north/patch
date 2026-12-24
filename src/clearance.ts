import type { Cable, Project, Vec } from './model'
import { local } from './anchors'
import { atWorst } from './arms'
import { cableSpans, measure, route, type Measurement } from './geometry'
import { nextId } from './example'
import { edges, wrapEdge, type Edge } from './snapping'

// A clip beside the edge may graze the corner of the top. Only a run that cuts
// deeper than this under or over the desktop counts as passing through it.
const EDGE = 40
const grommet = /grommet/i

/** Depth from the nearest edge where a straight segment is inside the desktop. */
function cut(p: Project, a: Vec, b: Vec) {
  const { width, depth, height, thickness } = p.desk
  const lo = [-width / 2, height - thickness, -depth / 2],
    hi = [width / 2, height, depth / 2]
  let first = 0,
    last = 1
  for (let i = 0; i < 3; i++) {
    const d = b[i] - a[i]
    if (Math.abs(d) < 1e-9) {
      if (a[i] <= lo[i] || a[i] >= hi[i]) return 0
      continue
    }
    const u = (lo[i] - a[i]) / d,
      v = (hi[i] - a[i]) / d
    first = Math.max(first, Math.min(u, v))
    last = Math.min(last, Math.max(u, v))
  }
  if (last - first < 1e-9) return 0
  return Math.max(
    ...[first, (first + last) / 2, last].map((t) => {
      const x = a[0] + (b[0] - a[0]) * t,
        z = a[2] + (b[2] - a[2]) * t
      return Math.min(width / 2 - Math.abs(x), depth / 2 - Math.abs(z))
    }),
  )
}

/** Indices of the spans that cut through the top now, at either height limit or
 * at the longest checked pose. Advisory only. Lengths and reach stay as measured. */
export function desktopCrossings(p: Project, c: Cable, m: Measurement = measure(p, c)) {
  const at = (height: number): Project => ({ ...p, desk: { ...p.desk, height } })
  const poses = [p, at(p.desk.min), at(p.desk.max), atWorst(p, m)]
  const found = new Set<number>()
  // A clip named Grommet marks a real hole in the top.
  const hole = (i: number) => {
    const clip = c.anchors[i]
    return clip?.parent === 'desk' && grommet.test(clip.name)
  }
  for (const pose of poses)
    cableSpans(pose, c).forEach((span, i) => {
      if (found.has(i) || hole(i - 1) || hole(i)) return
      if (span.some((point, j) => j > 0 && cut(pose, span[j - 1], point) > EDGE)) found.add(i)
    })
  return [...found].sort((a, b) => a - b)
}

/** Wrap every crossing span around one desk edge, optionally dropping into a tray. */
function around(p: Project, c: Cable, edge: Edge, tray?: string): Cable | undefined {
  let next = c
  for (let pass = 0; pass < 4; pass++) {
    const [index] = desktopCrossings(p, next)
    if (index === undefined) return next
    const wrapped = wrapEdge(p, next, index, edge)
    if (wrapped === next) return
    next = wrapped
    const device = p.devices.find((d) => d.id === tray)
    if (!device) continue
    if (next.anchors.length >= 128) return
    // The two edge clips sit at index and index + 1. The tray goes below them.
    const nodes = route(p, next)
    const fromAbove = nodes[index + 1][1] > nodes[index + 2][1]
    const low = nodes[fromAbove ? index + 3 : index]
    const reach = device.size[0] * 0.46
    const x = Math.max(-reach, Math.min(reach, local(p, device.id, low)[0]))
    const anchors = [...next.anchors]
    anchors.splice(fromAbove ? index + 2 : index, 0, {
      id: nextId(anchors, 'clip'),
      name: 'Tray clip',
      parent: device.id,
      at: [Math.round(x), Math.round(device.size[1] * 0.45), 0],
    })
    next = { ...next, anchors }
  }
}

export type Detour = { label: string; cable: Cable; worst: number }
/** Clear routes to offer: the shortest edge wrap, and the tray when there is one. */
export function detours(p: Project, c: Cable): Detour[] {
  const tray = p.devices.find((d) => d.kind === 'tray' && d.parent === 'desk')
  function offer(label: string, edge: Edge, via?: string): Detour | undefined {
    const cable = around(p, c, edge, via)
    if (!cable || desktopCrossings(p, cable).length) return
    return { label, cable, worst: measure(p, cable).worst }
  }
  const wraps = edges
    .map((edge) => offer('Route around ' + edge.toLowerCase() + ' edge', edge))
    .filter((d) => d !== undefined)
    .sort((a, b) => a.worst - b.worst)
  const viaTray = tray && offer('Route through tray', 'Rear', tray.id)
  return [...wraps.slice(0, 1), ...(viaTray ? [viaTray] : [])]
}
