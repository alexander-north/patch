import { z } from 'zod'
import { cameraViews, type Project } from '../src/model'

const label = z
  .string()
  .max(256)
  .refine((name) => name.trim().length > 0)
const id = z
  .string()
  .min(1)
  .max(128)
  .refine((key) => !(key in Object.prototype))
const coord = z.number().min(-1e6).max(1e6)
const dimension = z.number().positive().max(1e5)
const length = z.number().nonnegative().max(1e7)
const at = z.tuple([coord, coord, coord])
const attachment = { id, name: label, parent: id, at }
const end = z.strictObject({ device: id, port: id })

const ratings = z.strictObject({
  sample: z.literal(true).optional(),
  dataGbps: z.number().nonnegative().max(1e6).optional(),
  powerW: z.number().nonnegative().max(1e6).optional(),
  refreshHz: z.number().positive().max(1e6).optional(),
  depthBpc: z.number().int().positive().max(128).optional(),
  compression: z.string().max(128).optional(),
  mode: z.string().max(128).optional(),
  displayNote: z.string().max(128).optional(),
})
const port = z.strictObject({
  forwardsTo: z
    .strictObject({ port: id, hubStages: z.number().int().min(0).max(128).optional() })
    .nullable()
    .optional(),
  ratings: ratings.optional(),
  id,
  name: label,
  connector: z.string().max(128),
  role: z.enum(['in', 'out', 'both', 'unknown']),
  at,
})
const device = z
  .strictObject({
    stand: z.strictObject({ width: dimension, depth: dimension, lift: dimension }).optional(),
    yaw: z.number().min(-180).max(180).optional(),
    pivot: z.number().min(0).max(100000).optional(),
    angle: z.number().min(-60).max(60).optional(),
    ...attachment,
    kind: z.enum([
      'arm',
      'monitor',
      'tower',
      'keyboard',
      'mouse',
      'hub',
      'dock',
      'laptop',
      'speaker',
      'strip',
      'tray',
      'outlet',
      'box',
    ]),
    size: z.tuple([dimension, dimension, dimension]),
    ports: z.array(port).max(128),
    profile: z.string().max(1024).optional(),
    sources: z
      .array(z.url({ protocol: /^https?$/ }).max(2048))
      .max(20)
      .optional(),
  })
  .refine(
    (d) => !d.stand || (d.kind === 'monitor' && (d.parent !== 'desk' || d.at[1] === d.stand.lift)),
    'Invalid monitor stand',
  )
const cable = z.strictObject({
  bend: z.enum(['elbow', 'ellipse', 'straight']).optional(),
  sag: z.number().min(0).max(80).optional(),
  startHandle: at.optional(),
  endHandle: at.optional(),
  ratings: ratings.optional(),
  needs: ratings.optional(),
  id,
  name: label,
  from: end,
  to: end,
  anchors: z
    .array(
      z.strictObject({
        ...attachment,
        incoming: at.optional(),
        outgoing: at.optional(),
        free: z.boolean().optional(),
        split: z.number().min(0).max(1024).optional(),
      }),
    )
    .max(128),
  length: length.nullable(),
  slack: length,
})
const desk = z
  .strictObject({
    finish: z.enum(['Maple', 'Oak', 'Walnut', 'White', 'Slate']).optional(),
    legs: z.strictObject({ size: dimension, side: length, end: length }).optional(),
    width: dimension,
    depth: dimension,
    thickness: dimension,
    min: dimension,
    max: dimension,
    height: dimension,
    angle: z.number().min(-360).max(360),
  })
  .refine(
    (d) =>
      !d.legs ||
      (d.min === d.max &&
        // Legs fitted flush to the centre can round a hair past it.
        d.legs.side + d.legs.size <= d.width / 2 + 1e-6 &&
        d.legs.end + d.legs.size <= d.depth / 2 + 1e-6),
    'Invalid leg placement',
  )
  .refine((d) => d.min <= d.height && d.height <= d.max && d.thickness < d.min, 'Invalid desk limits')

// Keep electrical conflicts editable. Dangling references and attachment cycles
// would make a document impossible to render safely after a reload.
function coherent(doc: Project) {
  const devices = new Map(doc.devices.map((d) => [d.id, d]))
  const used = new Set(['desk', 'floor'])
  function parentExists(parent: string) {
    return parent === 'desk' || parent === 'floor' || devices.has(parent)
  }
  function unique(items: { id: string }[]) {
    return new Set(items.map((v) => v.id)).size === items.length
  }
  for (const d of doc.devices) {
    if (used.has(d.id) || !parentExists(d.parent) || !unique(d.ports)) return false
    for (const port of d.ports) {
      const link = port.forwardsTo
      if (!link) continue
      if (
        !['hub', 'dock'].includes(d.kind) ||
        link.port === port.id ||
        !d.ports.some((u) => u.id === link.port) ||
        (d.kind === 'hub' && link.hubStages === 0)
      )
        return false
    }
    used.add(d.id)
    let ancestor = devices.get(d.parent)
    for (let depth = 0; ancestor; depth++) {
      if (depth >= devices.size) return false
      ancestor = devices.get(ancestor.parent)
    }
  }
  for (const c of doc.cables) {
    if (used.has(c.id) || !unique(c.anchors) || !c.anchors.every((a) => parentExists(a.parent)))
      return false
    used.add(c.id)
    for (const e of [c.from, c.to])
      if (!devices.get(e.device)?.ports.some((p) => p.id === e.port)) return false
  }
  return true
}

export const projectSchema = z
  .strictObject({
    version: z.literal(1),
    workspace: z
      .strictObject({
        layout: z.enum(['columns', 'rows', 'grid']),
        focus: z.number().int().min(0).max(3).nullable(),
        views: z.array(z.enum(cameraViews)).length(4),
        xray: z.boolean(),
        selected: z.union([id, z.literal('')]),
        hidden: z.array(id).max(769).optional(),
      })
      .refine((v) => v.focus === null || v.focus < (v.layout === 'grid' ? 4 : 2))
      .optional(),
    name: label,
    desk,
    devices: z.array(device).max(256),
    cables: z.array(cable).max(512),
    diagram: z.record(id, z.tuple([coord, coord])),
  })
  .refine(coherent, 'Check device, port and cable references.') satisfies z.ZodType<Project>

export const createSchema = z.strictObject({ project: projectSchema })
const revision = z.int().positive().max(2147483646)
export const updateSchema = createSchema.extend({ revision })
export const deleteSchema = z.strictObject({ revision })
