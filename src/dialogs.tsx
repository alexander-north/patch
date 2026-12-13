import { attachment } from './anchors'
import Catalogue from './Catalogue'
import { useState } from 'react'
import { MoveRight } from 'lucide-react'
import { analyze, resolveEnd } from './analysis'
import type { Device, End, Kind, Project, Vec, Cable } from './model'
import { cable, kinds, nextId, stock } from './example'
import { Modal, Glyph, endpoint } from './ui'
export function Add({
  p,
  add,
  close,
  signedIn,
}: {
  p: Project
  add: (devices: Device[]) => void
  close: () => void
  signedIn: boolean
}) {
  function insert(kind: Kind) {
    const id = nextId(p.devices, kind[0].toUpperCase())
    const n = p.devices.filter((d) => d.kind === kind).length
    const arm = p.devices.find((x) => x.kind === 'arm' && !p.devices.some((d) => d.parent === x.id))
    const at: Vec =
      kind === 'tower'
        ? [p.desk.width / 2 + 190 + n * 280, 0, 0]
        : kind === 'tray'
          ? [0, -p.desk.thickness - 95, -p.desk.depth * 0.35]
          : kind === 'arm'
            ? [n * 300, 0, -p.desk.depth / 2 + 85]
            : kind === 'monitor' && arm
              ? [0, 160, 230]
              : [n * 130, 0, 0]
    const d = stock(
      kind,
      id,
      at,
      kinds[kind] + (n ? ' ' + (n + 1) : ''),
      kind === 'monitor' ? arm?.id : undefined,
    )
    if (arm && kind === 'monitor') d.at = attachment(p, d, arm.id)
    add([d])
  }
  return (
    <Modal title="Add equipment" close={close}>
      <p>Place a generic shape, then edit its measurements and ports in the inspector.</p>
      <div className="tiles">
        {(Object.keys(kinds) as Kind[]).map((k) => (
          <button className="outline" key={k} onClick={() => insert(k)}>
            <Glyph kind={k} size={20} />
            {kinds[k]}
          </button>
        ))}
      </div>
      <Catalogue p={p} signedIn={signedIn} add={add} />
    </Modal>
  )
}
export function Connect({
  p,
  from,
  to,
  done,
  close,
}: {
  p: Project
  from?: End
  to?: End
  done: (c: Cable) => void
  close: () => void
}) {
  const ends = p.devices.flatMap((d) => d.ports.map((s) => ({ device: d.id, port: s.id })))
  const idx = (e?: End) => ends.findIndex((x) => e?.device === x.device && e?.port === x.port)
  const [a, setA] = useState(Math.max(0, idx(from))),
    [b, setB] = useState(to ? idx(to) : ends.findIndex((e) => e.device !== ends[a]?.device))
  const [length, set] = useState('2.5')
  const result =
    ends[a] && ends[b]
      ? cable(
          nextId(p.cables, 'C'),
          resolveEnd(p, ends[a]).port?.connector || 'Cable',
          ends[a],
          ends[b],
          length ? Math.round(Number(length) * 1000) : null,
        )
      : null
  const issues = result ? analyze(p, result).issues : []
  function port(label: string, index: number, update: (v: number) => void) {
    return (
      <label className="field">
        {label}
        <select value={index} onChange={(e) => update(+e.target.value)}>
          <option disabled value={-1}>
            Select a port
          </option>
          {ends.map((e, i) => (
            <option value={i} key={i}>
              {e.device} · {endpoint(p, e)} ({resolveEnd(p, e).port?.role})
            </option>
          ))}
        </select>
      </label>
    )
  }
  return (
    <Modal title="Connect ports" close={close}>
      {ends.length < 2 ? (
        <p>Add at least two ports first.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (result) done(result)
          }}
        >
          {port('From', a, setA)}
          {port('To', b, setB)}
          <label className="field">
            Installed length · metres
            <input
              type="number"
              value={length}
              placeholder="Unknown"
              onChange={(e) => set(e.target.value)}
              min={0}
              step=".001"
              max={10000}
            />
          </label>
          <p>Check direction and connectors before installing. Signal support is unverified.</p>
          {issues.map((v, i) => (
            <p key={i} className={v.level === 'conflict' ? 'danger' : ''}>
              {v.message}
            </p>
          ))}
          <button
            className="primary wide"
            disabled={!result || issues.some((i) => i.level === 'conflict')}
          >
            Connect cable <MoveRight />
          </button>
        </form>
      )}
    </Modal>
  )
}
export function Guide({ close }: { close: () => void }) {
  return (
    <Modal title="Working with Patch" close={close}>
      <h3>Try the sample</h3>
      <p>
        Select C01, press Extend and watch the gap. Change Installed to 3 m and press Enter, or turn on
        X-ray and drag clip 2 along the tray. Show worst pose sets the desk and arms to the longest
        sampled route.
      </p>
      <h3>Place equipment</h3>
      <p>
        Open the desk name to start a new desk. Add equipment accepts a list or a stock shape. Drag in
        the three-quarter view to place an item. Drag left or right in front and back views. Use side
        view to adjust depth. Drag empty space to pan, scroll to zoom.
      </p>
      <h3>Wire and route</h3>
      <p>
        Drag between ports in Schematic, or use Connect ports. Moving a symbol leaves its physical
        position unchanged. Double-click a drawn cable in Workspace or choose + Clip to add a route
        point. Set its attachment in the inspector.
      </p>
      <h3>Save and print</h3>
      <p>
        Sign in, then save with Ctrl+S. Open the desk name to rename, reopen or review revisions.
        Blueprint prints the displayed revision or your current draft. Verify actual size with the
        reference line.
      </p>
      <h3>Shortcuts</h3>
      <p>
        Ctrl+Z undoes, Ctrl+Shift+Z redoes. Esc stops travel or restores a split. Press ? to reopen this
        guide.
      </p>
      <div className="row">
        <span className="mono">Build {import.meta.env.PATCH_BUILD}</span>
        <a href="/notices.txt" target="_blank" rel="noreferrer">
          Third-party notices
        </a>
      </div>
    </Modal>
  )
}
