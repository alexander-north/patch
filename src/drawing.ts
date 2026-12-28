import { Box3, Matrix4, OrthographicCamera, Vector3 } from 'three'
import type { Project, Vec, View } from './model'
import { standParts } from './footprint'
import type { Solid } from './stock'
import { travel, world, cableSpans } from './geometry'

export type Point = [number, number]
export type CameraState = { zoom: number; pan: Point }
export const initialCamera: CameraState = { zoom: 1, pan: [0, 0] }
export function isOblique(view: View) {
  return view === 'Perspective' || view === 'RearPerspective'
}

export function projection(
  project: Project,
  view: View,
  w: number,
  h: number,
  state = initialCamera,
  currentFit = false,
) {
  const { width, depth, max } = project.desk
  const facing: Record<View, Vec> = {
    Front: [0, 0, 1],
    Back: [0, 0, -1],
    Side: [1, 0, 0],
    Left: [-1, 0, 0],
    Top: [0, 1, 0],
    Perspective: [0.67, 0.49, 1],
    RearPerspective: [0.67, 0.49, -1],
  }
  const position = new Vector3(...facing[view]).normalize()
  const camera = new OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 1, 100000)
  camera.position.copy(position).multiplyScalar(50000)
  if (view === 'Top') camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const transform = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  const px = new Matrix4().makeScale(w / 2, -h / 2, 1).multiply(transform)
  const bounds = new Box3()
  const include = (v: Vec) => {
    if (v.every(Number.isFinite)) bounds.expandByPoint(new Vector3(...v).applyMatrix4(px))
  }
  const hidden = new Set((project.workspace as { hidden?: string[] } | undefined)?.hidden)
  if (!hidden.has('desk'))
    for (const x of [-width / 2, width / 2])
      for (const z of [-depth / 2, depth / 2]) {
        include([x, 0, z])
        include([x, currentFit ? project.desk.height : max, z])
      }
  // Bound each point independently rather than enumerating combinations of
  // arms. The fitted camera stays fixed even while a secondary arm is moving.
  function includeTravel(parent: string, at: Vec) {
    if (currentFit) return include(world(project, parent, at))
    const motion = travel(project, parent, at)
    if (!motion) return
    const { x, y, z, lifts, offsets } = motion
    for (let axis = 0; axis < 2; axis++) {
      const m = px.elements,
        u = m[axis],
        v = m[4 + axis],
        w = m[8 + axis]
      const origin = m[12 + axis] + u * x + v * y + w * z
      let low = origin,
        high = origin
      if (lifts) {
        low += Math.min(v * project.desk.min, v * max)
        high += Math.max(v * project.desk.min, v * max)
      }
      // A rotated offset projects to a*cos(t)+b*sin(t). Extrema lie at the
      // endpoints or at the positive and negative peaks. For nested arms,
      // summing separate envelopes gives a conservative bound.
      for (const [i, [dx, dz]] of offsets.entries()) {
        const a = u * dx + w * dz,
          b = u * dz - w * dx
        const amplitude = Math.hypot(a, b)
        const span = ((offsets.length - i) * Math.PI) / 3
        const peak = Math.abs(Math.atan2(b, a))
        low += Math.PI - peak <= span ? -amplitude : a * Math.cos(span) - Math.abs(b) * Math.sin(span)
        high += peak <= span ? amplitude : a * Math.cos(span) + Math.abs(b) * Math.sin(span)
      }
      bounds.min.setComponent(axis, Math.min(bounds.min.getComponent(axis), low))
      bounds.max.setComponent(axis, Math.max(bounds.max.getComponent(axis), high))
    }
  }
  for (const device of project.devices) {
    if (hidden.has(device.id)) continue
    const [dx, dy, dz] = device.size
    const halfWidth = device.kind === 'arm' ? 0.75 * dx : dx / 2
    const depths = device.kind === 'arm' ? [-Math.max(0.75 * dx, dz / 2), dz] : [-dz / 2, dz / 2]
    for (const x of [-halfWidth, halfWidth])
      for (const z of depths) for (const y of [0, dy]) includeTravel(device.id, [x, y, z])
    if (device.kind === 'monitor' && device.parent === 'desk' && device.at[1] > 0) {
      for (const [x, y, z, w, h, d] of standParts(device))
        for (const a of [-1, 1])
          for (const b of [-1, 1])
            for (const sy of [y, y + h]) includeTravel(device.id, [x + (a * w) / 2, sy, z + (b * d) / 2])
    }
    for (const port of device.ports) includeTravel(device.id, port.at)
  }
  for (const cable of project.cables) {
    if (hidden.has(cable.id)) continue
    if (currentFit)
      for (const span of cableSpans(project, cable)) for (const point of span) include(point)
    for (const anchor of cable.anchors) includeTravel(anchor.parent, anchor.at)
    for (const end of [cable.from, cable.to])
      if (hidden.has(end.device)) {
        const port = project.devices
          .find((d) => d.id === end.device)
          ?.ports.find((q) => q.id === end.port)
        if (port) includeTravel(end.device, port.at)
      }
  }
  if (bounds.isEmpty()) {
    include([-width / 2, 0, -depth / 2])
    include([width / 2, project.desk.height, depth / 2])
  }
  const centre = bounds.getCenter(new Vector3())
  const extents = bounds.getSize(new Vector3())
  const fitted = Math.max(
    0.005,
    Math.min((w - 58) / Math.max(1, extents.x), (h - 88) / Math.max(1, extents.y)),
  )
  const scale = fitted * state.zoom
  const offsetY =
    currentFit || view === 'Top'
      ? 0
      : Math.max(0, Math.min(((max - project.desk.min) * fitted) / 4, (h - fitted * extents.y) / 2 - 34))
  const matrix = new Matrix4()
    .makeTranslation(
      w / 2 + state.pan[0] - centre.x * scale,
      h / 2 - offsetY + state.pan[1] - centre.y * scale,
      0,
    )
    .multiply(new Matrix4().makeScale(scale, scale, 1))
    .multiply(px)
  return {
    width: w,
    height: h,
    matrix,
    position,
    offsetY,
    scale,
    point: (v: Vec) => projectPoint(v, matrix),
    // A free control point moves in the plane parallel to the screen.
    // Unlike a device on the desktop it can change height in a 3D view.
    screenDelta(dx: number, dy: number): Vec {
      const m = matrix.elements
      return [0, 4, 8].map((i) => (m[i] * dx + m[i + 1] * dy) / (scale * scale)) as Vec
    },
    delta(dx: number, dy: number, clip: boolean): Vec {
      if (isOblique(view) || view === 'Top') {
        const m = matrix.elements
        const det = m[0] * m[9] - m[8] * m[1]
        return [(dx * m[9] - dy * m[8]) / det, 0, (dy * m[0] - dx * m[1]) / det]
      }
      const vertical = clip ? -dy / scale : 0
      if (view === 'Side') return [0, vertical, -dx / scale]
      if (view === 'Left') return [0, vertical, dx / scale]
      return [(view === 'Back' ? -dx : dx) / scale, vertical, 0]
    },
  }
}

/** Frame the visible geometry of a selection in the same fitted coordinates
 * used for zoom and pan. Keep room for the controls above and below. */
export function frameSelection(
  p: Project,
  solids: Solid[],
  id: string,
  view: View,
  w: number,
  h: number,
): CameraState {
  const camera = projection(p, view, w, h, initialCamera, true)
  const bounds = new Box3()
  for (const s of solids) {
    if (s.id !== id) continue
    const matrix = new Matrix4().multiplyMatrices(camera.matrix, s.object.matrixWorld)
    for (const f of s.faces)
      for (const point of f.points) bounds.expandByPoint(new Vector3(...point).applyMatrix4(matrix))
  }
  const cable = p.cables.find((c) => c.id === id)
  if (cable)
    for (const point of cableSpans(p, cable).flat())
      bounds.expandByPoint(new Vector3(...point).applyMatrix4(camera.matrix))
  if (bounds.isEmpty()) return initialCamera
  const center = bounds.getCenter(new Vector3()),
    extent = bounds.getSize(new Vector3())
  const zoom = Math.max(
    0.4,
    Math.min(10, (w * 0.78) / Math.max(1, extent.x), (h * 0.7) / Math.max(1, extent.y)),
  )
  return { zoom, pan: [(w / 2 - center.x) * zoom, (h / 2 - center.y) * zoom] }
}

export function projectPoint(v: Vec, matrix: Matrix4): Point {
  const pt = new Vector3(...v).applyMatrix4(matrix)
  return [pt.x, pt.y]
}

export function path(points: Point[]) {
  return points.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2)).join('')
}

// Orthographic painter order. Use separating planes before centre distance to
// keep long pieces such as a desktop or rail from hiding items on top of them.
export function surfaces(solids: Solid[], camera: ReturnType<typeof projection>) {
  const entries = solids
    .map((solid, i) => {
      const { object, centre, faces } = solid
      const depth = new Vector3(...centre).applyMatrix4(object.matrixWorld).dot(camera.position)
      const bounds = new Box3()
      for (const face of faces)
        for (const v of face.points) {
          const point = new Vector3(...v).applyMatrix4(object.matrixWorld)
          bounds.expandByPoint(point)
        }
      return { solid, i, depth, bounds, prerequisites: new Set<number>() }
    })
    .filter((x) => Number.isFinite(x.depth))
    .sort((a, b) => a.depth - b.depth)
  const axes = ['y', 'z', 'x'] as const
  for (let i = 0; i < entries.length; i++)
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i],
        b = entries[j]
      // Find the interval of distances along the view ray for which translating
      // A would overlap B on all three axes. Screen rectangles alone introduce
      // false ordering cycles at oblique angles, hiding objects on the desk.
      let near = -Infinity,
        far = Infinity
      for (const k of axes) {
        const dir = camera.position[k]
        const lo = b.bounds.min[k] - a.bounds.max[k]
        const hi = b.bounds.max[k] - a.bounds.min[k]
        if (!dir) {
          if (lo <= 0 && hi >= 0) continue
          near = Infinity
          break
        }
        near = Math.max(near, (dir > 0 ? lo : hi) / dir)
        far = Math.min(far, (dir > 0 ? hi : lo) / dir)
      }
      if (near >= far) continue
      if (near >= -0.01) b.prerequisites.add(a.i)
      else if (far <= 0.01) a.prerequisites.add(b.i)
    }
  const ordered: typeof entries = []
  while (entries.length) {
    let index = entries.findIndex((e) => !e.prerequisites.size)
    if (index < 0) index = 0
    const [next] = entries.splice(index, 1)
    ordered.push(next)
    for (const e of entries) e.prerequisites.delete(next.i)
  }
  return ordered.map(({ solid, i }) => {
    const matrix = new Matrix4().multiplyMatrices(camera.matrix, solid.object.matrixWorld)
    const draw = (list: Vec[]) => path(list.map((p) => projectPoint(p, matrix)))
    const faces = solid.faces.filter(
      (f) =>
        new Vector3(...f.normal).transformDirection(solid.object.matrixWorld).dot(camera.position) >
        1e-6,
    )
    return {
      id: solid.id,
      key: i,
      polygons: faces.map((f) => ({
        top: f.normal[1] === 1,
        shape: draw(f.points) + 'Z',
        fill: f.fill,
        details: f.detail.map((line) => ({
          shape: draw(line.points),
          fill: line.fill,
          weight: line.weight,
        })),
      })),
    }
  })
}
