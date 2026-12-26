import { useState, useEffect, useRef, type ReactNode } from 'react'
import {
  Monitor,
  Computer,
  Keyboard,
  Mouse,
  Speaker,
  Usb,
  Laptop,
  Plug,
  Power,
  GitFork,
  Box,
  X,
  Cable as Wire,
  Table2,
  Move3D,
} from 'lucide-react'
import type { Kind, Project, Vec, Device, End } from './model'
import { fromInput, toInput, unitName, type Scale } from './units'
export const icons = {
  monitor: Monitor,
  tower: Computer,
  keyboard: Keyboard,
  mouse: Mouse,
  speaker: Speaker,
  hub: GitFork,
  laptop: Laptop,
  dock: Usb,
  arm: Move3D,
  tray: Box,
  strip: Plug,
  outlet: Power,
  box: Box,
  desk: Table2,
  cable: Wire,
}
export function Glyph({ kind, size = 16 }: { kind: Kind | 'desk' | 'cable'; size?: number }) {
  const Icon = icons[kind]
  return <Icon size={size} />
}
export type Editor = {
  p: Project
  edit: (p: Project, transient?: boolean) => void
  select: (id: string) => void
  selected: string
}
export const statuses = { fits: 'Fits', tight: 'Tight', short: 'Short', unknown: 'Unknown' }
export function ReachSummary({
  m,
  crosses,
}: {
  m: import('./geometry').Measurement
  crosses?: boolean
}) {
  return (
    <small
      className="reach-summary"
      title="Current position and worst sampled position across full travel"
    >
      <strong className={m.currentStatus}>Now {statuses[m.currentStatus]}</strong>{' '}
      <strong className={m.status}>Full travel {statuses[m.status]}</strong>
      {crosses && <strong className="tight">Passes through the desktop</strong>}
    </small>
  )
}
export function endpoint(p: Project, e: End) {
  const d = p.devices.find((x) => x.id === e.device)
  return (d?.name ?? e.device) + ' · ' + (d?.ports.find((port) => port.id === e.port)?.name ?? e.port)
}
export function Field({
  label,
  value,
  commit,
  min = -100000,
  max = 100000,
  unit = '',
  step = 1,
  allowBlank = false,
  scale,
}: {
  label: string
  value: string | number
  commit: (s: string) => void
  min?: number
  max?: number
  unit?: string
  step?: number
  allowBlank?: boolean
  /** A stored length in millimetres, shown and typed in the chosen units. */
  scale?: Scale
}) {
  const show = (v: string | number) => String(scale && v !== '' ? toInput(Number(v), scale) : v)
  const numeric = typeof value === 'number' || !!unit || !!scale
  const shown = show(value)
  const [s, set] = useState(shown)
  useEffect(() => set(shown), [shown])
  return (
    <label className="field">
      {label}
      <span>
        <input
          type={numeric ? 'number' : 'text'}
          min={scale ? undefined : min}
          max={scale ? undefined : max}
          step={scale ? 'any' : step}
          maxLength={128}
          value={s}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') set(shown)
          }}
          onBlur={() => {
            const t = s.trim()
            // Untouched text never rewrites a stored value through its rounded display.
            if ((!t && !allowBlank) || t === shown) {
              set(shown)
              return
            }
            const n = scale ? fromInput(+t, scale) : +t
            const clean = t && numeric ? String(Math.max(min, Math.min(max, n))) : t
            // A support constraint may reject the edit or clamp back to the old value.
            // The committed value arrives through the prop.
            set(shown)
            if (clean !== String(value)) commit(clean)
          }}
        />
        {(unit || scale) && <i>{unit || unitName(scale)}</i>}
      </span>
    </label>
  )
}
/** A free-form length input for forms. The value is millimetres as text, or blank. */
export function LengthInput({
  value,
  change,
  scale = 'size',
  placeholder,
}: {
  value: string
  change: (mm: string) => void
  scale?: Scale
  placeholder?: string
}) {
  const [text, set] = useState(value && String(toInput(Number(value), scale)))
  const parse = (t: string) => (t.trim() ? String(fromInput(Number(t), scale)) : '')
  useEffect(() => {
    if (parse(text) !== value) set(value && String(toInput(Number(value), scale)))
  }, [value])
  return (
    <input
      type="number"
      min="0"
      step="any"
      placeholder={placeholder}
      value={text}
      onChange={(e) => {
        set(e.target.value)
        change(parse(e.target.value))
      }}
    />
  )
}
export function Vector({
  value,
  commit,
  labels = ['X', 'Y', 'Z'],
  min,
  heightRange,
}: {
  value: Vec
  commit: (v: Vec) => void
  labels?: string[]
  min?: number
  heightRange?: [number, number]
}) {
  return (
    <div className="vector">
      {value.map((v, i) => (
        <Field
          key={i}
          label={labels[i]}
          scale="size"
          value={Math.round(v * 10) / 10}
          min={i === 1 && heightRange ? heightRange[0] : min}
          max={i === 1 && heightRange ? heightRange[1] : undefined}
          commit={(s) => {
            const n: Vec = [...value]
            n[i] = +s
            commit(n)
          }}
        />
      ))}
    </div>
  )
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string
  children: ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const pressed = useRef(false)
  useEffect(() => {
    ref.current?.showModal()
    // React focuses autoFocus elements before the dialog opens, so do it here.
    ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      // A text selection can end on the backdrop. Only a press that began there closes.
      onPointerDown={(e) => {
        pressed.current = e.target === ref.current
      }}
      onClick={(e) => {
        if (e.target === ref.current && pressed.current) close()
      }}
    >
      <div className="dialog-body">
        <div className="row">
          <h2>{title}</h2>
          <button className="icon" title="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function deviceName(p: Project, id: string) {
  return id === 'desk'
    ? 'Desktop'
    : id === 'floor'
      ? 'Floor'
      : (p.devices.find((d) => d.id === id)?.name ?? id)
}
export function Parent({
  p,
  parent,
  change,
  exclude,
}: {
  p: Project
  parent: string
  change: (id: string) => void
  exclude?: Device
}) {
  const choices = [
    'desk',
    'floor',
    ...p.devices
      .filter((d) => {
        let x: Device | undefined = d
        while (x) {
          if (x === exclude) return false
          const id: string = x.parent
          x = p.devices.find((y) => y.id === id)
        }
        return true
      })
      .map((d) => d.id),
  ]
  return (
    <label className="field">
      Attached to
      <select value={parent} onChange={(e) => change(e.target.value)}>
        {choices.map((id) => (
          <option value={id} key={id}>
            {deviceName(p, id)}
            {id === 'desk' || id === 'floor' ? '' : ' · ' + id}
          </option>
        ))}
      </select>
    </label>
  )
}
