import SavedEquipment from './SavedEquipment'
import { makeDevices } from './modelList'
import Catalogue from './Catalogue'
import { useState } from 'react'
import { MoveRight, ArrowDownUp } from 'lucide-react'
import { analyze, resolveEnd } from './analysis'
import { EndpointPicker } from './EndpointPicker'
import { endpoints, firstPort, sameEnd } from './ports'
import type { Device, End, Kind, Project, Cable } from './model'
import { sampleCable } from './sampleRatings'
import { cable, kinds, nextId, stock } from './example'
import { PartPreview } from './DeskPreview'
import { LengthInput, Modal, Glyph } from './ui'
import { unitName } from './units'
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
      <p>Choose a shape, then edit its dimensions and ports in the inspector.</p>
      <div className="tiles">
        {(Object.keys(kinds) as Kind[])
          .filter((k) => k !== 'box')
          .map((k) => (
            <button
              className="outline"
              key={k}
              disabled={p.devices.length >= 256}
              onClick={() => insert(k)}
            >
              <PartPreview kind={k} />
              {kinds[k]}
            </button>
          ))}
      </div>
      <button
        type="button"
        className="wide outline custom-device"
        disabled={p.devices.length >= 256}
        onClick={() => insert('box')}
      >
        <Glyph kind="box" />
        Custom device <small>Blank enclosure · add your own ports</small>
      </button>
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
  const [a, setA] = useState<End | undefined>(() => from ?? firstPort(p, selected))
  const [b, setB] = useState(to)
  const [length, set] = useState('')
  const result =
    a && b
      ? sampleCable(
          p,
          cable(
            nextId(p.cables, 'C'),
            resolveEnd(p, a).port?.connector || 'Cable',
            a,
            b,
            length ? Number(length) : null,
          ),
        )
      : null
  const occupied = endpoints(p).find((o) => sameEnd(o.end, a))?.usedBy
  const issues = result ? analyze(p, result).issues : []
  const blocked =
    !result ||
    !(Number(length) >= 0 && Number(length) <= 1e7) ||
    issues.some((i) => i.level === 'conflict') ||
    result.from.device === result.to.device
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
          {occupied && (
            <p className="danger">This port is used by {occupied}. Choose a free starting port.</p>
          )}
          <button
            className="outline wide"
            type="button"
            onClick={() => {
              setA(b)
              setB(a)
            }}
          >
            <ArrowDownUp />
            Swap endpoints
          </button>
          <EndpointPicker p={p} value={b} label="To" other={a} change={setB} />
          {[a, b].some((e) => p.devices.some((d) => d.id === e?.device && d.kind === 'speaker')) && (
            <p>
              For a linked pair, connect the source to the first speaker's 3.5 mm input. Then connect
              Speaker link out to the other speaker's input. Use Add port if your model has a different
              link.
            </p>
          )}
          <label className="field">
            Installed length · {unitName('run')}
            <LengthInput scale="run" value={length} change={set} placeholder="Unknown" />
          </label>
          <p>Leave the length blank if you do not have the cable yet. Patch suggests one to buy.</p>
          {result?.ratings?.sample && (
            <p>
              Includes editable sample requirements and cable ratings. Verify them against your hardware.
            </p>
          )}
          <p>
            Choose either end first. Input and output roles determine signal direction. Check support
            before installing.
          </p>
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
        Select C01, press Extend and watch the gap. Change Installed to 3 m and press Enter, or turn on
        X-ray and drag clip 2 along the tray. Show worst pose sets the desk and arms to the longest
        sampled route.
      </p>
      <h3>Place equipment</h3>
      <p>
        Choose Patch for all projects. Drag items in Top-down or either three-quarter view. Pull the
        desktop or the double arrow to lift it. Select a monitor to swivel it with the arc or turn it
        with the corner button. Drag the grip on the shaft to raise or lower the display. Select an empty
        arm to attach a monitor. Click empty space to deselect or drag to pan. Scroll to zoom. Choose a
        fixed view from the menu in the top left of each pane. Choose mm / m in the status bar for inches
        and feet.
      </p>
      <h3>Measure and align</h3>
      <p>
        Plan shows gaps from the selected item to the desktop edges. Drag to align centres or edges. Turn
        equipment with the round corner grip. Measure between two points in plan, including corners and
        ports. Hold Alt to skip snapping. Press Escape to finish. Use the focus button beside zoom to
        inspect a small part.
      </p>
      <p>
        Choose Custom device to start with an empty enclosure. Use Add port to pick a face and click the
        socket centre, or measure from the left and bottom as you look at that face from outside. Check
        overlap warnings before moving the desk. Show height takes you to a conflict during travel.
      </p>
      <h3>Wire and route</h3>
      <p>
        Drag between ports in Schematic, or use Connect ports. Moving a symbol leaves its physical
        position unchanged. In Workspace, choose Natural and enter the installed length. Automatic sag
        uses the spare cable as the desk moves. Service slack is a target for reach checks. Choose Manual
        to set a fixed sag percentage. Drag the cable to reshape it or double-click to add a point. Drag
        the point or its two handles. Hold Alt to adjust one handle independently. Double-click a point
        or select it and press Delete to remove it. Select a port on the cable to shape its end. Use Clip
        to attach a guide or wrap a desk edge. With a tray under the desk, select a cable and choose
        Route through tray. Use X-ray to see and drag the tray clips. Changing the curve updates the 3D
        length, including hidden sections. If a run passes through the desktop, select it for a suggested
        route. Leave Installed blank for cables you still need. Blueprint lists common lengths to buy.
      </p>
      <h3>Save and print</h3>
      <p>
        Sign in, then save with Ctrl+S. Open the desk name to rename, reopen or review revisions.
        Blueprint prints the displayed revision or your current draft. Verify actual size with the
        reference line. Download file in the desk menu keeps a copy without an account. Open file starts
        a new desk from it.
      </p>
      <h3>Shortcuts</h3>
      <p>
        Ctrl+C copies a device and its attached children. Ctrl+V adds an independent copy. Delete or
        Backspace removes the selection. R turns equipment 90° clockwise, Shift+R turns it back. Use the
        inspector for exact angles and edge gaps. Arrow keys move a device 10 mm, or 1 mm with Shift.
        Ctrl+Z undoes, Ctrl+Shift+Z or Ctrl+Y redoes. Esc stops travel or restores a split. Press ? to
        reopen this guide.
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
