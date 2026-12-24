import type { Cable, Project } from './model'
import type { Measurement } from './geometry'
import { resolveEnd } from './analysis'
import { factor, unitName, units } from './units'

// Usual shop sizes, not a promise that every connector is sold in each one.
const common = {
  mm: [0.5, 1, 1.5, 2, 3, 5, 10, 15],
  in: [1, 3, 6, 10, 15, 25, 50],
}

export const needsPurchase = (c: Cable, m: Measurement) => c.length === null || m.margin! < 0

/** Shortest common length that covers the longest checked route and its slack. */
export function suggestLength(c: Cable, m: Measurement): number | undefined {
  const need = m.worst + c.slack
  if (!Number.isFinite(need)) return
  return common[units()].map((n) => n * factor('run')).find((length) => length >= need - 1e-6)
}
export function purchaseLabel(mm: number) {
  return Math.round((mm / factor('run')) * 100) / 100 + ' ' + unitName('run')
}

export type Purchase = {
  connectors: string
  length?: number
  need: number
  cables: string[]
}
/** Missing, short and low-slack cables, grouped the way they would be ordered. */
export function shoppingList(p: Project, rows: { c: Cable; m: Measurement }[]) {
  const groups = new Map<string, Purchase>()
  for (const { c, m } of rows) {
    if (!needsPurchase(c, m)) continue
    const connectors = [c.from, c.to]
      .map((end) => resolveEnd(p, end).port?.connector || 'Unknown')
      .sort()
      .join(' to ')
    const length = suggestLength(c, m)
    const need = m.worst + c.slack
    // Runs without a usual size keep their own row and exact requirement.
    const key = JSON.stringify([connectors, length ?? c.id])
    const row = groups.get(key)
    if (row) {
      row.cables.push(c.id)
      row.need = Math.max(row.need, need)
    } else groups.set(key, { connectors, length, need, cables: [c.id] })
  }
  return [...groups.values()].sort((a, b) => a.connectors.localeCompare(b.connectors))
}
