import type { Cable, End, Project, Ratings } from './model'
import { resolveEnd } from './analysis'

export type Capability = 'dataGbps' | 'powerW' | 'mode'
export type Verdict = 'unknown' | 'limited' | 'matches'
export type RatingCheck = {
  key: Capability
  label: string
  requested?: string
  verdict: Verdict
  evidence: string[]
  /** Ordered values are for the first port, cable and second port. */
  values: { label: string; value?: string }[]
}

const labels = { dataGbps: 'Data rate', powerW: 'Power', mode: 'Display' }
const metrics: Capability[] = ['mode', 'dataGbps', 'powerW']

// Empty fields mean unknown. A zero rating is meaningful, e.g. a lead
// explicitly specified as carrying no power.
export function setRating(
  ratings: Ratings | undefined,
  key: keyof Ratings,
  text: string,
): Ratings | undefined {
  const next = { ...ratings }
  const value = text.trim()
  if (!value) delete next[key]
  else if (key === 'dataGbps' || key === 'powerW') {
    const n = Number(value)
    if (!Number.isFinite(n) || n < 0 || n > 1e6) return ratings
    next[key] = n
  } else next[key] = value
  return Object.keys(next).length ? next : undefined
}

function format(key: Capability, ratings?: Ratings) {
  if (key === 'mode') {
    const mode = ratings?.mode?.trim()
    const note = ratings?.displayNote?.trim()
    if (!mode && !note) return undefined
    return (mode || 'Unknown mode') + (note ? ' · ' + note : '')
  }
  const n = ratings?.[key]
  return n == null ? undefined : n + (key === 'powerW' ? ' W' : ' Gbps')
}

function normalized(value?: string) {
  return value?.trim().replace(/\s+/g, ' ').toLowerCase()
}

/** Only compare the three independently entered ratings on this one link.
 * A different display mode is not evidence against the requested mode.
 * Numeric limits, however, can rule out a request even with missing evidence.
 */
export function compareRatings(p: Project, c: Cable): RatingCheck[] {
  function port(end: End) {
    return {
      label: end.device + '/' + end.port,
      ratings: resolveEnd(p, end).port?.ratings,
    }
  }
  const chain = [port(c.from), { label: c.id, ratings: c.ratings }, port(c.to)]
  return metrics.map((key): RatingCheck => {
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
    if (requested === undefined) return result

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
      if (!note) {
        const conditions = new Set(
          chain.map((item) => normalized(item.ratings?.displayNote)).filter(Boolean),
        )
        if (conditions.size > 1) {
          result.evidence.push('Depth or compression entries differ. Specify both in the request.')
          return result
        }
        result.evidence.push('Depth and compression unchecked.')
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
      : missing.length || other.length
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
  if (check.key === 'mode' && check.verdict === 'matches' && check.evidence.length)
    return 'Mode only'
  return { limited: 'Below target', unknown: 'Unconfirmed', matches: 'Ratings match' }[
    check.verdict
  ]
}
