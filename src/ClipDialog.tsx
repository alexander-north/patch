import { useState } from 'react'
import type { Cable, Project } from './model'
import { edges, wrapEdge } from './snapping'
import { insertClip, mounts } from './anchors'
import { measure } from './geometry'
import { Modal, deviceName, endpoint } from './ui'
import { formatLength } from './units'

export default function ClipDialog({
  p,
  c,
  close,
  save,
}: {
  p: Project
  c: Cable
  close: () => void
  save: (c: Cable, index: number) => void
}) {
  const [index, choose] = useState(c.anchors.length)
  const [snap, set] = useState(-1)
  const points = [endpoint(p, c.from), ...c.anchors.map((a) => a.name), endpoint(p, c.to)]
  const options = mounts(p)
  const wrap = edges[snap - options.length]
  const next = wrap ? wrapEdge(p, c, index, wrap) : insertClip(p, c, index, 0.5, undefined, snap < 0)
  const clip = next.anchors[index]
  if (!clip || c === next)
    return (
      <Modal title="Add clip" close={close}>
        <p>This route already has the maximum number of clips.</p>
      </Modal>
    )
  if (snap >= 0 && !wrap) next.anchors[index] = { ...clip, ...options[snap] }
  const proposed = measure(p, next),
    change = proposed.worst - measure(p, c).worst
  return (
    <Modal title={'Add a clip to ' + c.id} close={close}>
      <label className="field">
        Insert between
        <select value={index} onChange={(e) => choose(+e.target.value)}>
          {points.slice(1).map((end, i) => (
            <option key={i} value={i}>
              {points[i]} → {end}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Position
        <select value={snap} onChange={(e) => set(+e.target.value)}>
          <option value={-1}>Point on this curve</option>
          <optgroup label="Wrap around the desktop">
            {edges.map((edge, i) => (
              <option disabled={c.anchors.length > 126} key={edge} value={options.length + i}>
                {edge} edge · top and underside
              </option>
            ))}
          </optgroup>
          {options.map((o, i) => (
            <option key={i} value={i}>
              {o.name} · {deviceName(p, o.parent)} ({o.parent})
            </option>
          ))}
        </select>
      </label>
      <p>
        Attached to {deviceName(p, next.anchors[index].parent)}. Drag the circle after placing it, or
        edit its offsets in the inspector.
      </p>
      <div className="row">
        <span>Longest checked route</span>
        <b>
          {formatLength(proposed.worst)} ({change >= 0 ? '+' : ''}
          {formatLength(change)})
        </b>
      </div>
      {proposed.margin !== null && (
        <div className={'row ' + proposed.status}>
          <span>{proposed.margin < 0 ? 'Gap including slack' : 'Spare with slack'}</span>
          <b>{formatLength(Math.abs(proposed.margin))}</b>
        </div>
      )}
      <button className="primary wide" onClick={() => save(next, index)}>
        {wrap ? 'Place two clips' : 'Place clip'}
      </button>
    </Modal>
  )
}
