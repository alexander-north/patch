import { useState } from 'react'
import { LengthInput } from './ui'
import { unitName, toInput } from './units'
import type { Vec } from './model'

const formats = [
  ['16∶9', 16, 9],
  ['16∶10', 16, 10],
  ['21∶9', 21, 9],
  ['3440 × 1440', 3440, 1440],
  ['3840 × 1600', 3840, 1600],
  ['32∶9', 32, 9],
  ['4∶3', 4, 3],
  ['5∶4', 5, 4],
] as const

/** Flat active panel with equal bezel allowances on each side. */
export function screenSize(
  diagonal: number,
  across: number,
  down: number,
  bezel: number,
  portrait: boolean,
) {
  const factor = (diagonal * 25.4) / Math.hypot(across, down)
  return (portrait ? [down, across] : [across, down]).map(
    (n) => Math.round((factor * n + 2 * bezel) * 10) / 10,
  )
}

export function ScreenSize({
  size,
  limit,
  apply,
}: {
  size: Vec
  limit?: number
  apply: (size: Vec) => void
}) {
  const portrait = size[1] > size[0]
  const [diagonal, set] = useState('')
  const [bezel, border] = useState('8')
  const [index, choose] = useState(0)
  const [, w, h] = formats[index]
  const [width, height] = screenSize(+diagonal, w, h, +bezel, portrait)
  const valid = +diagonal >= 1 && +diagonal <= 300 && bezel !== '' && +bezel >= 0 && +bezel <= 500
  const blocked = !!limit && height > limit
  const dimensions = toInput(width) + ' × ' + toInput(height) + ' ' + unitName()
  return (
    <details className="screen-estimate">
      <summary>Estimate from screen diagonal</summary>
      <div className="pair">
        <label className="field">
          Diagonal
          <span>
            <input
              type="number"
              value={diagonal}
              placeholder="27"
              min="1"
              max="300"
              step="any"
              onChange={(e) => set(e.target.value)}
            />
            <i>in</i>
          </span>
        </label>
        <label className="field">
          Bezel per side
          <span>
            <LengthInput key={unitName()} value={bezel} change={border} />
            <i>{unitName()}</i>
          </span>
        </label>
      </div>
      <label className="field">
        Panel aspect ratio or resolution
        <select value={index} onChange={(e) => choose(+e.target.value)}>
          {formats.map(([label], i) => (
            <option key={label} value={i}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <p>
        Flat screen with equal borders. Keeps the current depth and orientation. Verify outside
        dimensions and socket positions.
      </p>
      {valid && blocked && (
        <p className="tight" role="alert">
          {dimensions} needs a taller arm or a stand.
        </p>
      )}
      <button
        className="outline wide"
        disabled={!valid || blocked || (width === size[0] && height === size[1])}
        onClick={() => apply([width, height, size[2]])}
      >
        {valid ? 'Use ' + dimensions : 'Enter a diagonal and bezel'}
      </button>
    </details>
  )
}
