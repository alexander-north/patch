import type { Anchor, Cable, Project, Vec } from './model'
import { local } from './anchors'
import { atWorst } from './arms'
import { cableSpans, measure, route, type Measurement } from './geometry'
import { nextId } from './example'
import { edges, wrapEdge, type Edge } from './snapping'
import { desktopDepth, edgeTolerance } from './deskParts'

const grommet = /grommet/i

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
      if (span.some((point, j) => j > 0 && desktopDepth(pose.desk, span[j - 1], point) > edgeTolerance))
        found.add(i)
    })
  return [...found].sort((a, b) => a - b)
}

// Take the longest free span through the tray, or repair the indicated
// crossing. Leave the rest of the route and all existing clips in place.
export function trayRoute(p: Project, c: Cable, index?: number): Detour | undefined {
  const tray = p.devices.find((d) => d.kind === 'tray' && d.parent === 'desk')
  if (!tray || c.anchors.some((a) => a.parent === tray.id)) return
  const nodes = route(p, c)
  if (!nodes.length) return
  if (index === undefined) {
    let longest = -1
    for (let i = 0; i < nodes.length - 1; i++) {
      const length = Math.hypot(...nodes[i].map((x, j) => x - nodes[i + 1][j]))
      if (length > longest) {
        longest = length
        index = i
      }
    }
  }
  if (index === undefined || !nodes[index + 1]) return
  const anchors = [...c.anchors]
  const {
    id,
    size: [w, h, d],
  } = tray
  const { height, width, depth, thickness } = p.desk
  const clamp = (x: number, limit: number) => Math.max(-limit, Math.min(limit, x))
  function approach(v: Vec, side: string) {
    const clips: Omit<Anchor, 'id'>[] = []
    const localX = local(p, id, v)[0]
    const x = clamp(localX, w * 0.48)
    if (v[1] >= height) {
      const rear = clamp(v[0], width / 2 - 6)
      clips.push(
        { name: 'Rear edge', parent: 'desk', at: [rear, 6, -depth / 2 - 6] },
        { name: 'Rear underside', parent: 'desk', at: [rear, -thickness - 6, -depth / 2 - 6] },
        { name: 'Tray rim', parent: id, at: [x, h * 0.72, -d * 0.46] },
      )
    } else if (Math.abs(localX) > w / 2) {
      clips.push({
        name: 'Tray end',
        parent: id,
        at: [Math.sign(x) * (w / 2 + 20), h * 0.45, -d * 0.28],
      })
    }
    // Run inside the rear rail, clear of the two suspension brackets.
    clips.push({ name: 'Tray ' + side, parent: id, at: [x, h * 0.45, -d * 0.28] })
    return clips
  }
  const entry = approach(nodes[index], 'entry'),
    exit = approach(nodes[index + 1], 'exit')
  if (Math.abs(entry.at(-1)!.at[0] - exit.at(-1)!.at[0]) < 6) exit.pop()
  const added = [...entry, ...exit.reverse()]
  if (anchors.length + added.length > 128) return
  for (const [i, clip] of added.entries())
    anchors.splice(index + i, 0, { ...clip, id: nextId(anchors, 'clip') })
  const result = { ...c, anchors }
  const m = measure(p, result)
  if (!desktopCrossings(p, result, m).length)
    return { tray: true, label: 'Route through tray', cable: result, worst: m.worst }
}

/** Wrap every crossing span around one desk edge. */
function around(p: Project, c: Cable, edge: Edge): Cable | undefined {
  let next = c
  for (let pass = 0; pass < 4; pass++) {
    const [index] = desktopCrossings(p, next)
    if (index === undefined) return next
    const wrapped = wrapEdge(p, next, index, edge)
    if (wrapped === next) return
    next = wrapped
  }
}

export type Detour = { tray?: boolean; label: string; cable: Cable; worst: number }
/** Clear routes to offer: the shortest edge wrap, and the tray when there is one. */
export function detours(p: Project, c: Cable): Detour[] {
  const tray = trayRoute(p, c, desktopCrossings(p, c)[0])
  function offer(label: string, edge: Edge): Detour | undefined {
    const cable = around(p, c, edge)
    if (!cable || desktopCrossings(p, cable).length) return
    return { label, cable, worst: measure(p, cable).worst }
  }
  const wraps = edges
    .map((edge) => offer('Route around ' + edge.toLowerCase() + ' edge', edge))
    .filter((d) => d !== undefined)
    .sort((a, b) => a.worst - b.worst)
  return [...wraps.slice(0, 1), ...(tray ? [tray] : [])]
}
