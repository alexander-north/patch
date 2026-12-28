import { finishes } from './finishes'
import { Group, Scene } from 'three'
import type { Device, Project, Vec } from './model'
import { standParts } from './footprint'
import { pivot, mounted } from './mounts'
import { heading, world } from './geometry'
import { armBase, deskParts } from './placement'

// A stock solid consists of low-poly faces and detail strokes. Both go through the
// same object transform, so every camera and the printed sheet share the geometry.
type Detail = { points: Vec[]; fill?: string; weight: number }
export type Face = {
  points: Vec[]
  normal: Vec
  fill: string
  detail: Detail[]
}
export type Solid = { object: Group; centre: Vec; faces: Face[]; id: string }
const light = 'var(--device-top, #fffefa)',
  shade = 'var(--device-side, #d9ddd6)',
  dark = 'var(--device-shadow, #bcc6be)'

function block(
  solids: Solid[],
  object: Group,
  id: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  grey = false,
) {
  const L = x - w / 2,
    R = x + w / 2,
    T = y + h,
    B = y,
    F = z + d / 2,
    K = z - d / 2
  const faces: Face[] = []
  function face(normal: Vec, fill: string, ...points: Vec[]) {
    const f: Face = { normal, fill, points, detail: [] }
    faces.push(f)
    return f
  }
  const front = face(
    [0, 0, 1],
    grey ? shade : 'var(--device-front, #f5f4ee)',
    [L, T, F],
    [R, T, F],
    [R, B, F],
    [L, B, F],
  )
  const back = face(
    [0, 0, -1],
    grey ? dark : 'var(--device-front, #f3f2ed)',
    [L, T, K],
    [R, T, K],
    [R, B, K],
    [L, B, K],
  )
  const top = face(
    [0, 1, 0],
    grey ? 'var(--device-top, #ecebe5)' : light,
    [L, T, K],
    [R, T, K],
    [R, T, F],
    [L, T, F],
  )
  const sides = [L, R].map((edge, i) =>
    face(
      [i ? 1 : -1, 0, 0],
      grey ? dark : shade,
      [edge, T, K],
      [edge, T, F],
      [edge, B, F],
      [edge, B, K],
    ),
  )
  solids.push({ object, centre: [x, y + h / 2, z], faces, id })
  return { front, back, top, sides }
}

function stroke(face: Face, points: Vec[], fill?: string, weight = 0.68) {
  face.detail.push({ points, fill, weight })
}

function equipment(solids: Solid[], group: Group, device: Device, p: Project) {
  const [w, h, d] = device.size
  const box = (
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    g = false,
  ) => block(solids, group, device.id, x, y, z, width, height, depth, g)
  if (device.kind === 'arm') {
    const a = Math.min(0.7 * w, 45)
    // The clamp and upright are fixed. Only the linkage above the pivot swings.
    const mount = new Group()
    mount.position.copy(group.position)
    group.parent?.add(mount)
    const [baseWidth, baseDepth] = armBase(w)
    block(solids, mount, device.id, 0, 0, 0, baseWidth, h * 0.042, baseDepth, true)
    block(solids, mount, device.id, 0, h * 0.042, 0, a, h * 0.958, a)
    const y = pivot(p, device)
    // Reach is measured to the display centre. Stop the metal at its rear face.
    const reach = Math.max(1, d - (mounted(p, device)?.size[2] ?? 0) / 2)
    box(0, y - h * 0.09, 0, a * 1.4, h * 0.18, a * 1.35, true)
    box(0, y - h * 0.0575, reach * 0.48, a * 0.85, h * 0.115, reach * 0.96)
    box(0, y - h * 0.0825, reach * 0.49, a * 1.12, h * 0.165, a * 1.1, true)
    box(0, y - h * 0.115, reach * 0.9, w * 1.45, h * 0.23, reach * 0.2, true)
    return
  }
  if (device.kind === 'tray') {
    box(0, 0, 0, w, 0.13 * h, d)
    for (const side of [-1, 1]) {
      box(0.42 * w * side, h * 0.13, 0, w * 0.03, h * 0.87, d * 0.35, true)
      const rail = box(0, h * 0.13, d * 0.46 * side, w, h * 0.43, d * 0.08)
      for (let i = -5; i <= 5; i++)
        stroke(side > 0 ? rail.front : rail.back, [
          [w * i * 0.078, h * 0.22, d * 0.5 * side],
          [w * i * 0.078, h * 0.48, d * 0.5 * side],
        ])
    }
    return
  }
  if (device.kind === 'monitor' && device.parent === 'desk' && device.at[1] > 0) {
    for (const part of standParts(device)) box(...part)
  }
  const F = d / 2
  const { front, back, top, sides } = box(0, 0, 0, w, h, d)
  const panel = (x: number, y: number, width: number, height: number, fill?: string, rear = false) => {
    const z = rear ? -F : F
    stroke(
      rear ? back : front,
      [
        [x, y, z],
        [x + width, y, z],
        [x + width, y + height, z],
        [x, y + height, z],
        [x, y, z],
      ],
      fill,
    )
  }
  const ring = (x: number, y: number, r: number, fill?: string) => {
    stroke(
      front,
      Array.from({ length: 25 }, (_, i): Vec => [
        x + r * Math.cos((i * Math.PI) / 12),
        y + r * Math.sin((i * Math.PI) / 12),
        F,
      ]),
      fill,
    )
  }
  switch (device.kind) {
    case 'monitor': {
      const bezel = Math.min(w, h) * 0.026
      panel(-w / 2 + bezel, bezel * 2, w - 2 * bezel, h - 3 * bezel, '#e1eeeb')
      // Reflections stay within the bezel for portrait and ultrawide panels.
      const glint = Math.min(w, h)
      for (const u of [0.15, 0.22]) {
        stroke(
          front,
          [
            [-w / 2 + u * glint, h - 0.09 * glint, F],
            [-w / 2 + (u + 0.032) * glint, h - 0.09 * glint, F],
            [-w / 2 + 0.08 * glint, h - (u + 0.042) * glint, F],
            [-w / 2 + 0.08 * glint, h - (u + 0.01) * glint, F],
          ],
          'var(--reflection, #ffffff94)',
          0,
        )
      }
      stroke(
        front,
        [
          [-0.033 * w, h * 0.028, F],
          [0.033 * w, h * 0.028, F],
        ],
        undefined,
        1.5,
      )
      panel(-w * 0.24, h * 0.21, w * 0.48, h * 0.56, shade, true)
      panel(-w * 0.2, h * 0.23, w * 0.4, h * 0.065, dark, true)
      for (let i = -8; i <= 8; i++)
        stroke(back, [
          [i * w * 0.021, h * 0.68, -F],
          [i * w * 0.021, h * 0.74, -F],
        ])
      break
    }
    case 'tower':
      panel(-0.44 * w, 0.14 * h, 0.88 * w, 0.82 * h)
      stroke(top, [
        [-0.5 * w, h, 0.36 * d],
        [0.5 * w, h, 0.36 * d],
      ])
      for (let i = 0; i < 6; i++) {
        const z = (i * 0.056 - 0.25) * d
        stroke(top, [
          [-0.29 * w, h, z],
          [0.29 * w, h, z],
        ])
      }
      for (let j = 0; j < 8; j++)
        stroke(front, [
          [-0.32 * w, (0.22 + j * 0.035) * h, F],
          [0.32 * w, (0.22 + j * 0.035) * h, F],
        ])
      ring(0.24 * w, 0.865 * h, w * 0.058, shade)
      panel(-0.32 * w, 0.845 * h, 0.2 * w, 0.045 * h, dark)
      panel(-0.44 * w, 0.52 * h, 0.38 * w, 0.4 * h, dark, true)
      for (let i = 0; i < 6; i++)
        panel(-0.4 * w, (0.19 + i * 0.046) * h, 0.8 * w, 0.023 * h, shade, true)
      for (const [i, side] of sides.entries()) {
        const x = i ? w / 2 : -w / 2
        stroke(side, [
          [x, 0.94 * h, -0.44 * d],
          [x, 0.94 * h, 0.44 * d],
          [x, 0.09 * h, 0.44 * d],
          [x, 0.09 * h, -0.44 * d],
          [x, 0.94 * h, -0.44 * d],
        ])
        for (let j = 0; j < 5; j++)
          stroke(side, [
            [x, 0.18 * h + j * h * 0.046, -0.33 * d],
            [x, 0.18 * h + j * h * 0.046, 0.04 * d],
          ])
      }
      break
    case 'keyboard': {
      const rows = [
        [1, ...Array(12).fill(1), 2],
        [1.5, ...Array(12).fill(1), 1.5],
        [1.75, ...Array(11).fill(1), 2.25],
        [2.25, ...Array(10).fill(1), 2.75],
        [1.25, 1.25, 1.25, 6.25, 1, 1, 1, 1, 1],
      ]
      for (const [j, row] of rows.entries()) {
        let unit = 0
        for (const length of row) {
          const z = ((j - 2) * d) / 5.5,
            a = ((unit - 7.42) * w) / 15.7,
            b = ((unit + length - 7.58) * w) / 15.7
          unit += length
          stroke(
            top,
            [
              [a, h, z - d * 0.068],
              [b, h, z - d * 0.068],
              [b, h, z + d * 0.068],
              [a, h, z + d * 0.068],
              [a, h, z - d * 0.068],
            ],
            j === 0 && unit === 1
              ? 'var(--keycap, #edab87)'
              : length > 1 && length < 5
                ? 'var(--device-side, #e1e5de)'
                : 'var(--device-top, #fffefa)',
            0.48,
          )
        }
      }
      break
    }
    case 'mouse':
      top.points = [
        [-0.3 * w, h, -0.46 * d],
        [0.3 * w, h, -0.46 * d],
        [0.4 * w, h, -d * 0.2],
        [0.4 * w, h, d * 0.2],
        [0.24 * w, h, d * 0.36],
        [-0.24 * w, h, d * 0.36],
        [-0.4 * w, h, d * 0.2],
        [-0.4 * w, h, -d * 0.2],
      ]
      for (const [i, side] of sides.entries()) {
        const s = i === 1 ? 1 : -1
        side.points = [
          [s * 0.3 * w, h, -0.46 * d],
          [s * 0.4 * w, h, -d * 0.2],
          [s * 0.4 * w, h, d * 0.2],
          [s * 0.24 * w, h, d * 0.36],
          [s * 0.4 * w, 0, F],
          [s * 0.5 * w, 0, d * 0.15],
          [s * 0.4 * w, 0, -F],
        ]
      }
      front.points = [
        [-w * 0.24, h, d * 0.36],
        [w * 0.24, h, d * 0.36],
        [w * 0.4, 0, F],
        [-w * 0.4, 0, F],
      ]
      back.points = [
        [-w * 0.3, h, -d * 0.46],
        [w * 0.3, h, -d * 0.46],
        [w * 0.4, 0, -F],
        [-w * 0.4, 0, -F],
      ]
      // The shell slopes outward, so the lower edge is visible from above.
      front.normal = [0, 0.14 * d, h]
      back.normal = [0, 0.04 * d, -h]
      sides.forEach((side, i) => (side.normal = [i ? h : -h, 0.1 * w, 0]))
      stroke(top, [
        [0, h, -d * 0.46],
        [0, h, 0],
      ])
      stroke(
        top,
        [
          [-w * 0.06, h, -d * 0.33],
          [w * 0.06, h, -d * 0.33],
          [w * 0.06, h, -d * 0.12],
          [-w * 0.06, h, -d * 0.12],
        ],
        dark,
      )
      break
    case 'speaker': {
      stroke(top, [
        [-0.5 * w, h, 0.4 * d],
        [0.5 * w, h, 0.4 * d],
      ])
      const r = Math.min(w * 0.37, h * 0.215)
      ring(0, h * 0.335, r, shade)
      ring(0, h * 0.335, r * 0.72, light)
      ring(0, h * 0.335, r * 0.29, dark)
      ring(0, h * 0.76, r * 0.47, shade)
      ring(0, h * 0.76, r * 0.21, dark)
      break
    }
    case 'hub':
    case 'dock':
      stroke(
        top,
        [
          [0.25 * w, h, 0.26 * d],
          [0.39 * w, h, 0.26 * d],
        ],
        undefined,
        1.6,
      )
      for (const {
        at: [x, y, z],
      } of device.ports) {
        if (Math.abs(Math.abs(z) - F) > 0.01) continue
        const dx = Math.min(8, w / 2 - Math.abs(x)),
          dy = Math.min(4, y, h - y)
        if (dx > 0 && dy > 0) panel(x - dx, y - dy, dx * 2, dy * 2, dark, z < 0)
      }
      break
    case 'laptop':
      stroke(
        top,
        [
          [-0.08 * w, h, -0.05 * d],
          [0.08 * w, h, -0.05 * d],
          [0.08 * w, h, 0.05 * d],
          [-0.08 * w, h, 0.05 * d],
          [-0.08 * w, h, -0.05 * d],
        ],
        shade,
      )
      break
    case 'outlet':
      for (const x of [-0.25, 0.25]) {
        panel((x - 0.17) * w, h * 0.22, w * 0.34, h * 0.56, shade)
        for (const slot of [-0.06, 0.06])
          stroke(
            front,
            [
              [(x + slot) * w, h * 0.42, F],
              [(x + slot) * w, h * 0.62, F],
            ],
            undefined,
            1.5,
          )
      }
      break
    case 'strip':
      for (let i = -2; i <= 2; i++)
        for (const dz of [-0.065, 0.065])
          stroke(
            top,
            [
              [(i * 0.18 - 0.03) * w, h, dz * d],
              [(i * 0.18 + 0.03) * w, h, dz * d],
            ],
            undefined,
            1.5,
          )
  }
}

export function stock(p: Project) {
  const scene = new Scene(),
    solids: Solid[] = []
  const desk = new Group()
  scene.add(desk)
  const { width: w, depth: d, height: h, thickness: t } = p.desk
  const add = (
    ...args: Parameters<typeof block> extends [unknown, unknown, unknown, ...infer Rest] ? Rest : never
  ) => block(solids, desk, 'desk', ...args)
  const pieces = deskParts(p.desk)
  const frame = pieces.map((part) => add(...part))
  const surface = frame[0]
  const [lightTop, , edge, side] = finishes[p.desk.finish ?? 'Maple']
  // Laminated edge band and a narrow return at the rear seam.
  surface.front.fill = surface.back.fill = edge
  surface.sides.forEach((f) => (f.fill = side))
  surface.top.fill = lightTop
  stroke(
    surface.front,
    [
      [-w / 2, h - t * 0.24, d / 2],
      [w / 2, h - t * 0.24, d / 2],
    ],
    undefined,
    0.42,
  )
  for (const [i, face] of surface.sides.entries()) {
    const x = ((i ? 1 : -1) * w) / 2
    stroke(
      face,
      [
        [x, h - t * 0.24, -d / 2],
        [x, h - t * 0.24, d / 2],
      ],
      undefined,
      0.42,
    )
  }
  if (p.desk.min !== p.desk.max) {
    const [x, y, , width, height] = pieces[pieces.length - 1]
    const control = frame[frame.length - 1]
    stroke(
      control.front,
      [
        [x - width * 0.38, y + height * 0.5, d * 0.5],
        [x - width * 0.12, y + height * 0.5, d * 0.5],
      ],
      undefined,
      2,
    )
    for (const k of [0.12, 0.24, 0.36])
      stroke(
        control.front,
        [
          [x + width * k, y + height * 0.5, d * 0.5],
          [x + width * (k + 0.04), y + height * 0.5, d * 0.5],
        ],
        undefined,
        1.4,
      )
  }
  for (const device of p.devices) {
    const group = new Group()
    scene.add(group)
    group.position.set(...world(p, device.id, [0, 0, 0]))
    group.rotation.y = (heading(p, device.id) * Math.PI) / 180
    equipment(solids, group, device, p)
  }
  scene.updateMatrixWorld()
  return solids
}
