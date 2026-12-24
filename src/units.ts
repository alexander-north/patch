import { useSyncExternalStore } from 'react'

// Documents always hold millimetres. Convert only at an input, label or sheet.
export type Units = 'mm' | 'in'
/** Equipment sizes read in mm or inches. Cable runs read in metres or feet. */
export type Scale = 'size' | 'run'
const factors: Record<Units, Record<Scale, number>> = {
  mm: { size: 1, run: 1000 },
  in: { size: 25.4, run: 304.8 },
}
const names: Record<Units, Record<Scale, string>> = {
  mm: { size: 'mm', run: 'm' },
  in: { size: 'in', run: 'ft' },
}
const key = 'patch-units'
function stored(): Units {
  try {
    return localStorage.getItem(key) === 'in' ? 'in' : 'mm'
  } catch {
    return 'mm'
  }
}
let current = stored()
const listeners = new Set<() => void>()
export function setUnits(next: Units) {
  current = next
  try {
    localStorage.setItem(key, next)
  } catch {
    /* The choice still applies until this tab closes. */
  }
  listeners.forEach((notify) => notify())
}
export const units = () => current
export function useUnits() {
  return useSyncExternalStore((notify) => {
    listeners.add(notify)
    return () => listeners.delete(notify)
  }, units)
}

export const factor = (scale: Scale = 'size') => factors[current][scale]
export const unitName = (scale: Scale = 'size') => names[current][scale]
const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits

/** Editable text for a stored length. Metric text keeps the exact stored value. */
export function toInput(mm: number, scale: Scale = 'size') {
  return current === 'mm' ? mm / factor(scale) : round(mm / factor(scale), 3)
}
export function fromInput(n: number, scale: Scale = 'size') {
  const mm = n * factor(scale)
  return current === 'mm' && scale === 'run' ? Math.round(mm) : round(mm, 2)
}

/** A bare number for drawings and tables that name the unit elsewhere. */
export function plain(mm: number) {
  return String(current === 'mm' ? Math.round(mm) : round(mm / factor(), 1))
}
export function formatLength(mm: number) {
  if (!Number.isFinite(mm)) return '— ' + unitName()
  if (current === 'mm')
    return mm > 0 && mm < 0.5 ? '<1 mm' : Math.round(mm).toLocaleString('en-US') + ' mm'
  return mm > 0 && mm < 1.27 ? '<0.1 in' : (mm / factor()).toFixed(1) + ' in'
}
export function formatRun(mm: number, digits = 2) {
  return Number.isFinite(mm) ? (mm / factor('run')).toFixed(digits) + ' ' + unitName('run') : 'Unknown'
}
