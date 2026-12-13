import { Box3, Vector3 } from 'three'
import type { Project, Vec, Anchor, Cable } from './model'
import { local, closestSegment, insertClip } from './anchors'
import { cableSpans, route, world } from './geometry'
import { between } from './visibility'
import type { Point, projection } from './drawing'
import type { Solid } from './stock'
import { nextId } from './example'
type Camera = ReturnType<typeof projection>
export const edges = ['Rear', 'Front', 'Left', 'Right'] as const
export type Edge = (typeof edges)[number]
export function wrapEdge(p: Project, c: Cable, index: number, edge: Edge) {
  const nodes = route(p, c)
  const a = nodes[index],
    b = nodes[index + 1]
  if (!a || !b || c.anchors.length > 126) return c
  const { width, depth, thickness } = p.desk
  const middle = between(a, b, 0.5)
  const axis = edge === 'Rear' || edge === 'Front' ? 2 : 0
  const sign = edge === 'Rear' || edge === 'Left' ? -1 : 1
  const radius = 6
  const pos: Vec = [
    Math.min(width / 2, Math.max(-width / 2, middle[0])),
    radius,
    Math.min(depth / 2, Math.max(-depth / 2, middle[2])),
  ]
  pos[axis] = sign * ((axis === 2 ? depth : width) / 2 + radius)
  const bottom: Vec = [pos[0], -thickness - radius, pos[2]]
  const anchors = [...c.anchors]
  const fromAbove = a[1] >= b[1]
  for (const [i, at] of (fromAbove ? [pos, bottom] : [bottom, pos]).entries()) {
    anchors.splice(index + i, 0, {
      id: nextId(anchors, 'clip'),
      parent: 'desk',
      name: edge + (at === pos ? ' edge' : ' underside'),
      at,
    })
  }
  return { ...c, anchors }
}

export function addOnLine(p: Project, c: Cable, index: number, camera: Camera, cursor: Point) {
  const span = cableSpans(p, c)[index]
  if (!span) return c
  const { segment, t } = closestSegment(span.map(camera.point), cursor)
  const at = between(span[segment], span[segment + 1], t)
  const next = insertClip(p, c, index)
  if (next === c) return c
  const clip = next.anchors[index]
  clip.at = local(p, clip.parent, at)
  return next
}

export function snapClip(
  p: Project,
  clip: Anchor,
  camera: Camera,
  cursor: Point,
  solids: Solid[],
  hidden: string[],
) {
  const { width: w, depth: d, height: h, thickness: t } = p.desk
  const [cx, cy] = cursor
  const before = world(p, clip.parent, clip.at)
  let best = Infinity
  let candidate: { clip: Anchor; label: string } | undefined
  function offer(parent: string, point: Vec, label: string, score: number) {
    if (score >= best) return
    best = score
    candidate = {
      clip: { ...clip, parent, at: local(p, parent, point).map((v) => Math.round(v * 10) / 10) as Vec },
      label,
    }
  }
  // Work in screen pixels for a consistent magnet distance at every zoom.
  if (!hidden.includes('desk')) {
    for (const edge of edges) {
      const side = edge === 'Left' || edge === 'Right'
      const sign = edge === 'Left' || edge === 'Rear' ? -1 : 1
      const top = camera.position.y === 1
      for (const above of [true, false]) {
        if (top && !above) continue
        const y = above ? h + 6 : h - t - 6
        const get = (s: number): Vec =>
          side ? [sign * (w / 2 + 6), y, (s * d) / 2] : [(s * w) / 2, y, sign * (d / 2 + 6)]
        const a = get(-1),
          b = get(1),
          A = camera.point(a),
          B = camera.point(b)
        const dx = B[0] - A[0],
          dy = B[1] - A[1]
        if (Math.hypot(dx, dy) < 0.1) continue
        const v = Math.max(0, Math.min(1, ((cx - A[0]) * dx + (cy - A[1]) * dy) / (dx * dx + dy * dy)))
        const gap = Math.hypot(A[0] + v * dx - cx, A[1] + v * dy - cy)
        if (gap > 9) continue
        const pt = between(a, b, v)
        const dist = Math.hypot(pt[0] - before[0], pt[2] - before[2])
        offer('desk', pt, edge + (above ? ' edge' : ' underside'), gap + Math.min(1, dist / 2000))
      }
    }
  }
  if (candidate) return candidate
  // Cast a parallel ray through the pointer to the first visible box face.
  const src = new Vector3(cx, cy, 0).applyMatrix4(camera.matrix.clone().invert())
  const ray = camera.position.clone().negate()
  const deskTop = solids[0]
  for (const solid of solids) {
    if (hidden.includes(solid.id) || (solid.id === 'desk' && solid !== deskTop)) continue
    const inv = solid.object.matrixWorld.clone().invert()
    const origin = src.clone().applyMatrix4(inv)
    const dir = ray.clone().transformDirection(inv)
    const box = new Box3()
    for (const face of solid.faces) for (const pt of face.points) box.expandByPoint(new Vector3(...pt))
    const near = new Vector3()
    let min = -Infinity,
      max = Infinity,
      axis = 0
    for (let j = 0; j < 3; j++) {
      const v = dir.getComponent(j),
        l = box.min.getComponent(j) - origin.getComponent(j),
        r = box.max.getComponent(j) - origin.getComponent(j)
      if (Math.abs(v) < 1e-7) {
        if (l > 0 || r < 0) max = -Infinity
        continue
      }
      const a = Math.min(l / v, r / v)
      if (a > min) {
        min = a
        axis = j
      }
      max = Math.min(max, Math.max(l / v, r / v))
    }
    if (min > max || !Number.isFinite(min)) continue
    near.copy(origin).addScaledVector(dir, min)
    near.setComponent(axis, near.getComponent(axis) - Math.sign(dir.getComponent(axis)) * 6)
    const point = near.applyMatrix4(solid.object.matrixWorld).toArray() as Vec
    const name =
      solid.id === 'desk'
        ? axis === 1
          ? 'Desktop'
          : 'Desk edge'
        : (p.devices.find((d) => d.id === solid.id)?.name ?? solid.id)
    offer(solid.id, point, name, min)
  }
  return candidate
}

// Magnet points sit one jacket radius beyond an edge. Retain the edge
// contact when editing desktop dimensions without moving arbitrary clips.
export function resized(p: Project, desk: Project['desk']): Project {
  const old = p.desk
  if (old.depth === desk.depth && old.width === desk.width && old.thickness === desk.thickness)
    return { ...p, desk }
  const match = (a: number, b: number) => Math.abs(a - b) < 0.051
  function adjust(clip: Anchor): Anchor {
    if (clip.parent !== 'desk') return clip
    const [x, y, z] = clip.at
    const under = match(y, -old.thickness - 6)
    const top = match(y, 6)
    if (!under && !top) return clip
    function reset(pos: number, prev: number, span: number) {
      return match(Math.abs(pos), prev / 2 + 6)
        ? Math.sign(pos) * (span / 2 + 6)
        : Math.max(-span / 2, Math.min(span / 2, pos))
    }
    return {
      ...clip,
      at: [
        reset(x, old.width, desk.width),
        under ? -desk.thickness - 6 : y,
        reset(z, old.depth, desk.depth),
      ],
    }
  }
  return { ...p, desk, cables: p.cables.map((c) => ({ ...c, anchors: c.anchors.map(adjust) })) }
}
