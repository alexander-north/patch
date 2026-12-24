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
  GitFork,
  Box,
  X,
  Cable as Wire,
  Table2,
  Move3D,
} from 'lucide-react'
import type { Kind, Project, Vec, Device, End } from './model'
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
export function num(n: number) {
  return Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '—'
}
export function metres(n: number) {
  return Number.isFinite(n) ? (n / 1000).toFixed(2) + ' m' : 'Unknown'
}
export function mm(n: number) {
  return n > 0 && n < 0.5 ? '<1 mm' : num(n) + ' mm'
}
export const statuses = { fits: 'Fits', tight: 'Tight', short: 'Short', unknown: 'Unknown' }
export function ReachSummary({ m }: { m: import('./geometry').Measurement }) {
  return (
    <small
      className="reach-summary"
      title="Current position and worst sampled position across full travel"
    >
      <strong className={m.currentStatus}>Now {statuses[m.currentStatus]}</strong>{' '}
      <strong className={m.status}>Full travel {statuses[m.status]}</strong>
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
}: {
  label: string
  value: string | number
  commit: (s: string) => void
  min?: number
  max?: number
  unit?: string
  step?: number
  allowBlank?: boolean
}) {
  const [s, set] = useState(String(value))
  useEffect(() => set(String(value)), [value])
  return (
    <label className="field">
      {label}
      <span>
        <input
          type={typeof value === 'number' || unit ? 'number' : 'text'}
          min={min}
          max={max}
          step={step}
          maxLength={128}
          value={s}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') set(String(value))
          }}
          onBlur={() => {
            const t = s.trim()
            if (!t && !allowBlank) {
              set(String(value))
              return
            }
            const clean =
              t && (typeof value === 'number' || unit) ? String(Math.max(min, Math.min(max, +t))) : t
            set(clean)
            if (clean !== String(value)) commit(clean)
          }}
        />
        {unit && <i>{unit}</i>}
      </span>
    </label>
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
  useEffect(() => {
    ref.current?.showModal()
    // React focuses autoFocus elements before the dialog opens, so do it here.
    ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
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
