import type { Cable, End, Project, Ratings } from './model'
import { resolveEnd, traceHost } from './analysis'

export type Capability = 'dataGbps' | 'powerW' | 'mode'
export type Verdict = 'unknown' | 'limited' | 'matches'
export type RatingCheck = {
  key: Capability
  label: string
  requested?: string
  modeOnly?: boolean
  verdict: Verdict
  evidence: string[]
  /** Each physical link contributes a port, a cable and a port. */
  values: { label: string; value?: string }[]
}

const labels = { dataGbps: 'Data rate', powerW: 'Power', mode: 'Display' }
const metrics: Capability[] = ['mode', 'dataGbps', 'powerW']

// Empty fields mean unknown. A zero rating is meaningful, e.g. a lead
// explicitly specified as carrying no power.
export function setRating(
  ratings: Ratings | undefined,
  key: Exclude<keyof Ratings, 'sample'>,
  text: string,
): Ratings | undefined {
  const next = { ...ratings }
  const value = text.trim()
  if (!value) delete next[key]
  else if (key === 'dataGbps' || key === 'powerW' || key === 'refreshHz' || key === 'depthBpc') {
    const n = Number(value)
    if (!Number.isFinite(n) || n < 0 || n > 1e6) return ratings
    if (key === 'depthBpc' && (!Number.isInteger(n) || n < 1 || n > 128)) return ratings
    if (key === 'refreshHz' && n <= 0) return ratings
    next[key] = n
  } else next[key] = value
  return Object.keys(next).some((k) => k !== 'sample') ? next : undefined
}

function format(key: Capability, ratings?: Ratings) {
  if (key === 'mode') {
    const mode = ratings?.mode?.trim()
    const note = ratings?.displayNote?.trim()
    const extra = [
      ratings?.refreshHz ? ratings.refreshHz + ' Hz' : undefined,
      ratings?.depthBpc ? ratings.depthBpc + ' bpc' : undefined,
      ratings?.compression,
      note,
    ].filter(Boolean)
    if (!mode && !extra.length) return undefined
    return [mode || 'Unknown mode', ...extra].join(' · ')
  }
  const n = ratings?.[key]
  return n == null ? undefined : n + (key === 'powerW' ? ' W' : ' Gbps')
}

function normalized(value?: string) {
  return value?.trim().replace(/\s+/g, ' ').toLowerCase()
}

// Follow only declared internal USB links. Do not propagate power or video
// requirements through a device that may supply power or convert signals.
function usbPath(p: Project, c: Cable) {
  const ends = [c.from, c.to]
  const endpoints = ends.map((end) => resolveEnd(p, end))
  const usb = (end: End) => /^USB/i.test(resolveEnd(p, end).port?.connector.trim() ?? '')
  if (
    !endpoints.some(({ device }) => device?.kind === 'hub' || device?.kind === 'dock') ||
    endpoints.some(({ device }) => device?.kind === 'tower' || device?.kind === 'laptop') ||
    !ends.every(usb)
  )
    return
  const paths = ends.flatMap((end) => {
    const trace = traceHost(p, end)
    return trace.incomplete
      ? []
      : trace.hosts.filter((path) => path.cables[0] === c.id && path.cables.length > 1)
  })
  if (paths.length !== 1) return null
  const path = paths[0]
  const byId = new Map(p.cables.map((wire) => [wire.id, wire]))
  const wires: Cable[] = []
  for (const [i, id] of path.cables.entries()) {
    const wire = byId.get(id)
    if (!wire || !usb(wire.from) || !usb(wire.to)) return null
    // Show each link from the peripheral toward the host, regardless of draw direction.
    wires.push(wire.from.device === path.devices[i] ? wire : { ...wire, from: wire.to, to: wire.from })
  }
  return { wires, host: path.device }
}

export function compareRatings(p: Project, c: Cable): RatingCheck[] {
  function port(end: End) {
    return {
      label: end.device + '/' + end.port,
      ratings: resolveEnd(p, end).port?.ratings,
    }
  }
  const link = (wire: Cable) => [
    port(wire.from),
    { label: wire.id, ratings: wire.ratings },
    port(wire.to),
  ]
  const local = link(c)
  return metrics.map((key): RatingCheck => {
    const path = key === 'dataGbps' && c.needs?.dataGbps != null ? usbPath(p, c) : undefined
    const chain = path ? path.wires.flatMap(link) : local
    const values = chain.map(({ label, ratings }) => ({ label, value: format(key, ratings) }))
    const requested = format(key, c.needs)
    const result: RatingCheck = {
      key,
      label: labels[key],
      requested,
      values,
      verdict: 'unknown',
      evidence: [],
    }
    if (
      c.needs?.sample ||
      chain.some((item) => item.ratings?.sample && format(key, item.ratings) != null)
    ) {
      result.evidence.push('Includes sample values. Verify against the hardware.')
    }
    if (requested === undefined) return result
    if (path === null) result.evidence.push('USB host path unconfirmed. Only this link was checked.')
    if (path) {
      result.label = 'USB data to ' + path.host
      result.evidence.push(
        'Port and cable ratings only. Internal throughput and shared bandwidth are unknown.',
      )
    }
    const missing: string[] = []
    const limits: string[] = []
    const other: string[] = []
    if (key === 'mode') {
      const mode = normalized(c.needs?.mode)
      const note = normalized(c.needs?.displayNote)
      if (!mode) {
        result.evidence.push('Specify the requested display mode.')
        return result
      }
      for (const { label, ratings } of chain) {
        if (!normalized(ratings?.mode)) missing.push(label)
        else if (normalized(ratings?.mode) !== mode) other.push(label)
        else if (note && !normalized(ratings?.displayNote)) missing.push(label)
        else if (note && normalized(ratings?.displayNote) !== note) other.push(label)
      }
      for (const field of ['refreshHz', 'depthBpc', 'compression'] as const) {
        const name = { refreshHz: 'refresh rate', depthBpc: 'colour depth', compression: 'compression' }[
          field
        ]
        const requested = c.needs?.[field]
        if (requested == null) continue
        for (const { label, ratings } of chain) {
          const value = ratings?.[field]
          if (value == null) missing.push(label + ' (' + name + ')')
          else if (normalized(String(value)) !== normalized(String(requested)))
            other.push(label + ' (' + name + ')')
        }
      }
      if (!note && (!c.needs?.depthBpc || !c.needs?.compression)) {
        const conditions = new Set(
          chain.map((item) => normalized(item.ratings?.displayNote)).filter(Boolean),
        )
        if (conditions.size > 1) {
          result.evidence.push('Depth or compression entries differ. Specify both in the request.')
          return result
        }
        const partial = c.needs?.depthBpc
          ? 'Compression unchecked.'
          : c.needs?.compression
            ? 'Colour depth unchecked.'
            : undefined
        result.modeOnly = true
        result.evidence.push(partial ?? 'Depth and compression unchecked.')
      }
    } else {
      const need = c.needs?.[key]
      for (const { label, ratings } of chain) {
        const value = ratings?.[key]
        if (value == null) missing.push(label)
        else if (need != null && value < need) limits.push(label)
      }
    }
    if (limits.length) result.evidence.push('Below requirement at ' + limits.join(', ') + '.')
    if (other.length) result.evidence.push('Different entry at ' + other.join(', ') + '.')
    if (missing.length) result.evidence.push('Missing rating at ' + missing.join(', ') + '.')
    result.verdict = limits.length
      ? 'limited'
      : missing.length || other.length || path === null
        ? 'unknown'
        : 'matches'
    return result
  })
}

export function hasValues(check: RatingCheck) {
  return check.requested != null || check.values.some((v) => v.value != null)
}

export function verdictText(check: RatingCheck) {
  if (!check.requested) return 'No request'
  if (check.modeOnly && check.verdict === 'matches') return 'Mode only'
  return { limited: 'Below target', unknown: 'Unconfirmed', matches: 'Ratings match' }[check.verdict]
}
