import type { Device } from './model'
import { separate, conflicts } from './fit'
import { stock as solids } from './stock'
import { displayStand } from './footprint'
import { Field, Vector, type Editor } from './ui'
import { unitName } from './units'
import { angleFor, setAngle } from './arms'
import { canMount, mounted, pivot, limits, support, orient, slide } from './mounts'
import { placeDevice } from './placement'
import { stock, nextId } from './example'
import { Monitor, RotateCw } from 'lucide-react'

type Props = Pick<Editor, 'p' | 'edit' | 'select'> & { d: Device }
function Position({ p, d, edit }: Props) {
  return (
    <>
      <h3>Base position · {unitName()}</h3>
      <div className="pair">
        <Field
          label="Across (X)"
          scale="size"
          value={d.at[0]}
          commit={(s) => edit(placeDevice(p, d.id, [+s, d.at[1], d.at[2]]))}
        />
        <Field
          label="Depth (Z)"
          scale="size"
          value={d.at[2]}
          commit={(s) => edit(placeDevice(p, d.id, [d.at[0], d.at[1], +s]))}
        />
      </div>
    </>
  )
}
function Lift({ p, d, edit }: Props) {
  const { min, max } = limits(d, mounted(p, d))
  return (
    <Field
      label="Joint height"
      value={pivot(p, d)}
      scale="size"
      min={min}
      max={max}
      commit={(s) => edit(slide(p, d, +s))}
    />
  )
}

export function ArmMount(props: Props) {
  const { p, d, edit, select } = props
  const attached = mounted(p, d)
  const available = p.devices.filter(
    (a) => a.kind === 'monitor' && a.parent === 'desk' && canMount(p, d, a),
  )
  const add = stock('monitor', nextId([...p.devices, ...p.cables], 'M'))
  function install(screen: Device) {
    const next = screen === add ? { ...p, devices: [...p.devices, screen] } : p
    edit(support(next, screen, d))
    select(screen.id)
  }
  return (
    <>
      {attached ? (
        <button className="wide outline" onClick={() => select(attached.id)}>
          Select {attached.id} · Rotate display
        </button>
      ) : (
        <>
          <button
            className="wide outline"
            disabled={p.devices.length >= 256 || !canMount(p, d, add)}
            onClick={() => install(add)}
          >
            <Monitor />
            Add mounted monitor
          </button>
          {!canMount(p, d, add) && <p>Increase the shaft height to mount a standard display.</p>}
          {available.length > 0 && (
            <label className="field">
              Mount an existing display
              <select
                value=""
                onChange={(e) => install(available.find((a) => a.id === e.target.value)!)}
              >
                <option disabled value="">
                  Choose a display
                </option>
                {available.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.id}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      <Position {...props} />
      <Lift {...props} />
      <p>Drag the joint vertically on the shaft. Select the display to swivel it.</p>
    </>
  )
}
export function DisplayMount(props: Props) {
  const { p, d, edit, select } = props
  const arms = p.devices.filter((a) => a.kind === 'arm')
  const arm = arms.find((a) => a.id === d.parent)
  const base = displayStand(d)
  const swivel = arm ?? d
  const [w, h, z] = d.size
  const blocked = arm && !canMount(p, arm, { ...d, size: [h, w, z] })
  return (
    <>
      <label className="field">
        Display support
        <select
          value={arm?.id ?? 'desk'}
          onChange={(e) => {
            const next = arms.find((a) => a.id === e.target.value)
            const result = support(p, d, next)
            const blocked =
              !next && conflicts(result, solids(result)).some((hit) => hit.a === d.id || hit.b === d.id)
            edit(blocked ? (separate(result, d.id) ?? result) : result)
          }}
        >
          <option value="desk">Desktop stand</option>
          {arms.map((a) => (
            <option key={a.id} value={a.id} disabled={!canMount(p, a, d)}>
              {a.name} · {a.id}
              {!canMount(p, a, d) ? (mounted(p, a) ? ' · occupied' : ' · too short') : ''}
            </option>
          ))}
        </select>
      </label>
      <button className="outline wide" disabled={!!blocked} onClick={() => edit(orient(p, d))}>
        <RotateCw />
        Switch to {w >= h ? 'portrait' : 'landscape'}
      </button>
      {blocked && <p>Use a taller arm or switch to the desktop stand first.</p>}
      {arm ? (
        <>
          <button className="wide" onClick={() => select(arm.id)}>
            Select arm {arm.id}
          </button>
          <Lift {...props} d={arm} />
        </>
      ) : (
        <>
          <Position {...props} />
          <details className="stand-options">
            <summary>Stand dimensions</summary>
            <Vector
              labels={['Width', 'Depth', 'Clearance']}
              min={1}
              value={[base.width, base.depth, base.lift]}
              commit={([width, depth, lift]) =>
                edit(support(p, { ...d, stand: { width, depth, lift } }))
              }
            />
            <p>Measure the base, then the gap from the desktop to the bottom of the display.</p>
          </details>
        </>
      )}
      <Field
        label={arm ? 'Arm rotation' : 'Stand rotation'}
        unit="°"
        min={-60}
        max={60}
        value={angleFor(p, swivel.id)}
        commit={(s) => edit(setAngle(p, swivel.id, +s))}
      />
    </>
  )
}
