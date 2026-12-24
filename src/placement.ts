import type { Project, Vec, Desk, Device } from './model'
import { onStand, snapDisplay, support, slide } from './mounts'
import { world } from './geometry'

export function armBase(width: number): [number, number] {
  return [width * 1.35, width * 1.45]
}

/** Bottom-centre boxes shared by the renderer and the floor placement solver. */
export function deskParts({ width: w, depth: d, height: h, thickness: t, min }: Desk) {
  type Part = [
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    grey?: boolean,
  ]
  const parts: Part[] = [
    [0, h - t, 0, w, t, d],
    [0, h - t - 55, 0, w * 0.84, 55, 80, true],
  ]
  const foot = Math.min(24, (min - t) * 0.15)
  const fixedTop = (min - t) * 0.875
  for (const sign of [-1, 1]) {
    const x = sign * w * 0.42
    parts.push(
      [x, 0, 0, 86, foot, d * 0.88, true],
      [x, foot, 0, 72, fixedTop - foot, 84],
      [x, fixedTop, 0, 60, h - t - fixedTop, 70, true],
      [x, h - t - foot, 0, 93, foot, d * 0.74, true],
    )
  }
  return parts
}

type Rect = { left: number; right: number; back: number; front: number }
function obstacles(p: Project, device: Device, y: number): Rect[] {
  const [width, height, depth] = device.size
  const parts = deskParts({ ...p.desk, height: p.desk.min })
  const raised = deskParts({ ...p.desk, height: p.desk.max })
  // Reserve the desk's whole downward travel, including the moving rails.
  return parts
    .filter(([, base], i) => base < y + height && raised[i][1] + raised[i][4] > y)
    .map(([x, , , w, , d]) => ({
      left: x - (width + w) / 2,
      right: x + (width + w) / 2,
      back: -(depth + d) / 2,
      front: (depth + d) / 2,
    }))
}

// Compute entry and exit times on one axis of a swept footprint. Exact contact
// is allowed, so a workstation can slide along a leg without entering it.
function interval(a: number, b: number, lo: number, hi: number) {
  if (a === b) return a > lo && a < hi ? [-Infinity, Infinity] : [Infinity, -Infinity]
  const near = (lo - a) / (b - a),
    far = (hi - a) / (b - a)
  return a < b ? [near, far] : [far, near]
}

function towerPlacement(p: Project, device: Device, at: Vec, drag: boolean): Vec {
  const [sx, , sz] = device.at
  let [x, y, z] = at
  const boxes = obstacles(p, device, y)
  if (drag) {
    const snap = 24
    for (const r of boxes) {
      if (sx !== x && z > r.back && z < r.front) {
        if (sx >= r.right && Math.abs(x - r.right) < snap) x = r.right
        if (sx <= r.left && Math.abs(x - r.left) < snap) x = r.left
      }
      if (sz !== z && x > r.left && x < r.right) {
        if (sz >= r.front && Math.abs(z - r.front) < snap) z = r.front
        if (sz <= r.back && Math.abs(z - r.back) < snap) z = r.back
      }
    }
    // Advance to the first hit, then slide the remaining distance on the free axis.
    let a = sx,
      b = sz
    for (let pass = 0; pass < 2; pass++) {
      let first = 1
      let hit: { axis: 'x' | 'z'; edge: number } | undefined
      for (const r of boxes) {
        const [tx, ex] = interval(a, x, r.left, r.right)
        const [tz, ez] = interval(b, z, r.back, r.front)
        const entry = Math.max(tx, tz)
        if (entry >= 0 && entry < first && entry < Math.min(ex, ez)) {
          first = entry
          hit =
            tx >= tz
              ? { axis: 'x', edge: x > a ? r.left : r.right }
              : { axis: 'z', edge: z > b ? r.back : r.front }
        }
      }
      if (!hit) break
      a += (x - a) * first
      b += (z - b) * first
      if (hit.axis === 'x') a = x = hit.edge
      else b = z = hit.edge
    }
  }
  // An exact numeric move or an imported setup may start inside a solid.
  // Resolve it to the nearest clear face, considering overlapping parts.
  const clear = (a: number, b: number) =>
    boxes.every((r) => a <= r.left || a >= r.right || b <= r.back || b >= r.front)
  if (clear(x, z)) return [x, y, z]
  const candidates: Vec[] = []
  for (const r of boxes)
    candidates.push([r.left, y, z], [r.right, y, z], [x, y, r.back], [x, y, r.front])
  const distance = ([a, , b]: Vec) => Math.hypot(a - x, b - z)
  return (
    candidates.filter(([a, , b]) => clear(a, b)).sort((a, b) => distance(a) - distance(b))[0] ??
    device.at
  )
}
function localDelta(project: Project, parent: string, delta: Vec): Vec {
  const center = world(project, parent, [0, 0, 0])
  const forward = world(project, parent, [0, 0, 1])
  const c = forward[2] - center[2],
    s = forward[0] - center[0]
  return [delta[0] * c - delta[2] * s, delta[1], delta[0] * s + delta[2] * c]
}
function clamp(x: number, max: number) {
  const limit = Math.max(max, 0)
  return Math.max(-limit, Math.min(limit, x))
}

/** Numeric edits name a local position. Drags additionally snap and sweep. */
export function placeDevice(p: Project, id: string, position: Vec, snap = false): Project {
  const device = p.devices.find((d) => d.id === id)
  if (!device || !position.every(Number.isFinite)) return p
  if (device.kind === 'monitor') {
    const arm = p.devices.find((a) => a.id === device.parent && a.kind === 'arm')
    if (arm) return slide(p, arm, position[1] + device.size[1] / 2)
    const next = onStand(p, device, position)
    return { ...p, devices: p.devices.map((d) => (d === device ? next : d)) }
  }
  let at: Vec = [...position]
  if (device.kind === 'arm' && device.parent === 'desk') at[1] = 0
  if (device.parent === 'desk') {
    const [w, d] = device.kind === 'arm' ? armBase(device.size[0]) : [device.size[0], device.size[2]]
    at[0] = clamp(at[0], (p.desk.width - w) / 2)
    at[2] = clamp(at[2], (p.desk.depth - d) / 2)
  }
  if (device.parent === 'floor' && device.kind === 'tower') at = towerPlacement(p, device, at, snap)
  return { ...p, devices: p.devices.map((d) => (d === device ? { ...d, at } : d)) }
}
export function moved(
  p: Project,
  id: string,
  clip: number | undefined,
  delta: Vec,
  hidden: string[] = [],
): Project {
  function offset(parent: string, at: Vec): Vec {
    const d = localDelta(p, parent, delta)
    // Do not round an untouched offset, including fractional support heights.
    return [at[0] + Math.round(d[0]), at[1] + Math.round(d[1]), at[2] + Math.round(d[2])]
  }
  if (clip != null)
    return {
      ...p,
      cables: p.cables.map((c) =>
        c.id === id
          ? {
              ...c,
              anchors: c.anchors.map((a, i) => (i === clip ? { ...a, at: offset(a.parent, a.at) } : a)),
            }
          : c,
      ),
    }
  const device = p.devices.find((d) => d.id === id)
  if (!device) return p
  const mount = p.devices.find((d) => d.id === device.parent && d.kind === 'arm') ?? device
  const at = offset(mount.parent, mount.at)
  at[1] = mount.at[1]
  if (device.kind === 'monitor' && device.parent === 'desk') {
    const arm = snapDisplay(p, device, at, hidden)
    if (arm) return support(p, device, arm)
  }
  return placeDevice(p, mount.id, at, true)
}

/** One keyboard step across the support. Unlike a drag it never snaps. */
export function nudge(p: Project, id: string, dx: number, dz: number): Project {
  const device = p.devices.find((d) => d.id === id)
  if (!device) return p
  const mount = p.devices.find((d) => d.id === device.parent && d.kind === 'arm') ?? device
  const [x, , z] = localDelta(p, mount.parent, [dx, 0, dz])
  const next = placeDevice(p, mount.id, [mount.at[0] + x, mount.at[1], mount.at[2] + z])
  const at = next.devices.find((d) => d.id === mount.id)!.at
  return at.every((n, i) => Math.abs(n - mount.at[i]) < 1e-6) ? p : next
}
