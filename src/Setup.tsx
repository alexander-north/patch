import { useState } from 'react'
import { empty } from './example'
import { DeskPreview } from './DeskPreview'
import { Modal, LengthInput } from './ui'
import { factor, formatLength, unitName, setUnits, useUnits, type Units } from './units'
import { FinishPicker } from './FinishPicker'
import { fitLegs } from './placement'
import type { Finish, Project } from './model'

// Common round sizes for each system, held in millimetres.
const defaults: Record<Units, Record<'width' | 'depth' | 'thickness' | 'min' | 'max', string>> = {
  mm: { width: '1600', depth: '800', thickness: '35', min: '720', max: '1220' },
  in: { width: '1524', depth: '762', thickness: '38.1', min: '736.6', max: '1219.2' },
}

export function Setup({ close, create }: { close: () => void; create: (p: Project) => void }) {
  const unit = useUnits()
  const [finish, choose] = useState<Finish>('Maple')
  const [name, setName] = useState('')
  const [fixed, lock] = useState(false)
  const [dims, set] = useState(defaults[unit])
  const width = +dims.width,
    depth = +dims.depth,
    thickness = +dims.thickness,
    min = +dims.min,
    max = fixed ? min : +dims.max
  const error =
    width < 300 || width > 10000 || depth < 200 || depth > 10000
      ? 'Choose a width of at least ' +
        formatLength(300) +
        ' and depth of at least ' +
        formatLength(200) +
        '. Both can be up to ' +
        formatLength(10000) +
        '.'
      : thickness < 1 || thickness >= min
        ? 'Top thickness must be positive and less than the desk height.'
        : min < 100 || max > 10000
          ? 'Choose a desk height between ' + formatLength(100) + ' and ' + formatLength(10000) + '.'
          : !fixed && max <= min
            ? 'Standing height must be above seated height.'
            : ''
  const project: Project = {
    ...empty(),
    name: name.trim() || 'Untitled desk',
    desk: { width, depth, thickness, min, max, height: min, angle: 0, finish },
  }
  if (fixed && !error) project.desk.legs = fitLegs(project.desk)
  const presets =
    unit === 'mm'
      ? [
          [1200, 600],
          [1600, 800],
          [1800, 800],
        ]
      : [
          [48, 24],
          [60, 30],
          [72, 30],
        ]
  function measureIn(next: Units) {
    // Only untouched starting sizes change. Entered measurements are converted.
    if (dims === defaults[unit]) set(defaults[next])
    setUnits(next)
  }
  function field(key: keyof typeof dims, label: string) {
    return (
      <label key={key + unit} className="field">
        {label}
        <span>
          <LengthInput value={dims[key]} change={(v) => set((prev) => ({ ...prev, [key]: v }))} />
          <i>{unitName()}</i>
        </span>
      </label>
    )
  }
  return (
    <Modal title="New project" close={close}>
      <form
        className="desk-setup"
        onSubmit={(e) => {
          e.preventDefault()
          if (!error) create(project)
        }}
      >
        <label className="field">
          Project name
          <input
            data-autofocus
            maxLength={256}
            placeholder="Untitled desk"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="setup-preview">
          {error ? <p role="alert">{error}</p> : <DeskPreview project={project} />}
        </div>
        <div className="row">
          <h3>Desktop</h3>
          <FinishPicker value={finish} change={choose} />
          <div className="segments">
            {(['mm', 'in'] as const).map((u) => (
              <button key={u} type="button" aria-pressed={unit === u} onClick={() => measureIn(u)}>
                {u}
              </button>
            ))}
          </div>
        </div>
        <div className="presets">
          {presets.map(([w, d]) => {
            const width = String(Math.round(w * factor() * 100) / 100),
              depth = String(Math.round(d * factor() * 100) / 100)
            return (
              <button
                key={w}
                type="button"
                className="outline"
                aria-pressed={dims.width === width && dims.depth === depth}
                onClick={() => set({ ...dims, width, depth })}
              >
                {w} × {d}
              </button>
            )
          })}
        </div>
        <div className="vector">
          {field('width', 'Width')}
          {field('depth', 'Depth')}
          {field('thickness', 'Thickness')}
        </div>
        <div className="row">
          <h3>Height</h3>
          <div className="segments">
            <button type="button" aria-pressed={!fixed} onClick={() => lock(false)}>
              Adjustable
            </button>
            <button type="button" aria-pressed={fixed} onClick={() => lock(true)}>
              Fixed
            </button>
          </div>
        </div>
        <div className="pair">
          {field('min', fixed ? 'Floor to surface' : 'Seated')}
          {!fixed && field('max', 'Standing')}
        </div>
        <div className="row">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={!!error}>
            Create desk
          </button>
        </div>
      </form>
    </Modal>
  )
}
