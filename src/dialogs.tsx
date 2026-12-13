import SavedEquipment from './SavedEquipment'
import { makeDevices } from './modelList'
import Catalogue from './Catalogue'
import { useState } from 'react'
import { MoveRight } from 'lucide-react'
import { analyze, resolveEnd } from './analysis'
import { EndpointPicker } from './EndpointPicker'
import { firstPort } from './ports'
import type { Device, End, Kind, Project, Cable } from './model'
import { cable, kinds, nextId, stock } from './example'
import { Modal, Glyph } from './ui'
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
    const n = p.devices.filter((d) => d.kind === kind).length
    const name = kinds[kind] + (n ? ' ' + (n + 1) : '')
    add(
      makeDevices(p, [
        { name, kind, count: 1, existing: stock(kind, 'preview'), measurements: ['', '', ''] },
      ]),
    )
  }
  return (
    <Modal title="Add equipment" close={close}>
      <p>Place a generic shape, then edit its measurements and ports in the inspector.</p>
      <div className="tiles">
        {(Object.keys(kinds) as Kind[]).map((k) => (
          <button
            className="outline"
            key={k}
            disabled={p.devices.length >= 256}
            onClick={() => insert(k)}
          >
            <Glyph kind={k} size={20} />
            {kinds[k]}
          </button>
        ))}
      </div>
      {signedIn && <SavedEquipment p={p} add={add} />}
      <Catalogue p={p} signedIn={signedIn} add={add} />
    </Modal>
  )
}
export function Connect({
  p,
  from,
  to,
  selected,
  done,
  close,
}: {
  p: Project
  from?: End
  to?: End
  selected?: string
  done: (c: Cable) => void
  close: () => void
}) {
  const [a, setA] = useState(() => from ?? firstPort(p, selected))
  const [b, setB] = useState(to)
  const [length, set] = useState('2.5')
  const result =
    a && b
      ? cable(
          nextId(p.cables, 'C'),
          resolveEnd(p, a).port?.connector || 'Cable',
          a,
          b,
          length ? Math.round(Number(length) * 1000) : null,
        )
      : null
  const issues = result ? analyze(p, result).issues : []
  const blocked =
    !result || issues.some((i) => i.level === 'conflict') || result.from.device === result.to.device
  return (
    <Modal title="Connect ports" close={close}>
      {p.devices.filter((d) => d.ports.length).length < 2 ? (
        <p>Add ports on at least two devices first.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!blocked && result) done(result)
          }}
        >
          <EndpointPicker
            p={p}
            value={a}
            label="From"
            change={(end) => {
              setA(end)
              if (end.device === b?.device) setB(undefined)
            }}
          />
          <EndpointPicker p={p} value={b} label="To" other={a} change={setB} />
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
          <button className="primary wide" disabled={blocked}>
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
        Select C01, press Extend and watch the gap. Change Installed to 3 m and press Enter, or turn
        on X-ray and drag clip 2 along the tray. Show worst pose sets the desk and arms to the
        longest sampled route.
      </p>
      <h3>Place equipment</h3>
      <p>
        Open the desk name to start a new desk. Add equipment accepts a list or a stock shape. Drag
        in the three-quarter view to place an item. Drag left or right in front and back views. Use
        side view to adjust depth. Drag empty space to pan, scroll to zoom.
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
        Ctrl+Z undoes, Ctrl+Shift+Z redoes. Esc stops travel or restores a split. Press ? to reopen
        this guide.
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
