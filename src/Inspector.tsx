import {
  RotateCcw,
  RotateCw,
  AlignCenterHorizontal,
  AlignCenterVertical,
  ArrowUp,
  ArrowDown,
  Plus,
  X,
  Trash2,
  TriangleAlert,
  Check,
  MoveRight,
  Unplug,
} from 'lucide-react'
import type { Anchor, Cable, Device, Port, Vec } from './model'
import { Divider } from './Panels'
import { oversize, removeItem, resizeDesk } from './editing'
import { ScreenSize } from './ScreenSize'
import { DisplayMount, ArmMount } from './MountControls'
import { slide, pivot, mounted, canMount, support } from './mounts'
import { envelope, atGap, edgeGaps, type Edge } from './footprint'
import { separate, type Conflict } from './fit'
import { FinishPicker } from './FinishPicker'
import { fitLegs, turnDevice, placeDevice } from './placement'
import { motion } from './motion'
import { useMemo, useRef, useState } from 'react'
import { attachment, facing, reparent, removePoint, resetHandles } from './anchors'
import ClipDialog from './ClipDialog'
import { atWorst, poseLabel } from './arms'
import { CableRatings, PortRatings } from './Ratings'
import { analyze } from './analysis'
import { measure } from './geometry'
import { bendRadius, defaultSag } from './cablePath'
import { Field, Glyph, Parent, Vector, statuses, type Editor } from './ui'
import { formatLength, formatRun, toInput, unitName } from './units'
import { needsPurchase, purchaseLabel, suggestLength } from './purchase'
import { desktopCrossings, detours, trayRoute } from './clearance'
import { EndpointPicker } from './EndpointPicker'
import { Forwarding } from './Forwarding'
import { PortPosition } from './PortPosition'
import { AddPort, PortOptions } from './PortEditor'
const axes = ['Width', 'Height', 'Depth']
export function Inspector({
  clashes,
  p,
  edit,
  selected,
  select,
  connect,
  remove,
}: Editor & {
  clashes: Conflict[]
  connect: (device?: string, port?: string) => void
  remove: () => void
}) {
  const c = p.cables.find((c) => c.id === selected),
    d = p.devices.find((d) => d.id === selected)
  const desk = p.desk
  const large = oversize(p)
  const fixed = desk.min === desk.max
  const [unresolved, setUnresolved] = useState<{ doc: Editor['p']; id: string }>()
  const overlapping = clashes.some((hit) => hit.now && (hit.a === selected || hit.b === selected))
  function set(k: Exclude<keyof typeof desk, 'legs' | 'finish'>, v: number) {
    const next = { ...desk, [k]: v }
    next.height = Math.max(next.min, Math.min(next.max, next.height))
    edit(resizeDesk(p, next))
  }
  return (
    <aside className="inspector panel">
      <Divider side="right" label="inspector" />
      <div className="paneltitle">
        Inspector <span>{d?.id ?? c?.id ?? (selected === 'desk' ? 'DESK' : '')}</span>
      </div>
      <div className="panelbody" key={selected}>
        {!d && !c && selected !== 'desk' ? (
          <section className="nothing">
            <h2>Nothing selected</h2>
            <p>Select a device, cable or the desk to edit it here.</p>
          </section>
        ) : (
          <>
            {!c && (
              <div className="itemheading">
                <Glyph kind={d?.kind ?? 'desk'} size={21} />
                <h2>{d?.name ?? (fixed ? 'Fixed desk' : 'Standing desk')}</h2>
              </div>
            )}
            {clashes
              .filter((hit) => hit.a === selected || hit.b === selected)
              .map((hit) => {
                const other = hit.a === selected ? hit.b : hit.a
                const name =
                  p.devices.find((x) => x.id === other)?.name ?? (fixed ? 'Fixed desk' : 'Standing desk')
                return (
                  <div className="fit-notice" key={other}>
                    <div>
                      <TriangleAlert size={15} />
                      {hit.now
                        ? 'Overlaps now'
                        : 'Overlaps during travel, such as at ' + formatLength(hit.height)}
                    </div>
                    <button onClick={() => select(other)}>
                      {other === 'desk' ? '' : other + ' · '}
                      {name}
                      <MoveRight />
                    </button>
                    {!hit.now && (
                      <button className="outline" onClick={() => set('height', hit.height)}>
                        Show height
                      </button>
                    )}
                  </div>
                )
              })}
            {overlapping &&
              d?.parent === 'desk' &&
              d.at[1] >= 0 &&
              !p.devices.some((item) => item.parent === d.id) && (
                <div className="find-space">
                  <button
                    className="wide outline"
                    onClick={() => {
                      const next = separate(p, selected)
                      if (next) edit(next)
                      else setUnresolved({ doc: p, id: selected })
                    }}
                  >
                    Find open space
                  </button>
                  {unresolved?.doc === p && unresolved.id === selected && (
                    <p role="status">
                      No clear position found. Try another angle or move a nearby item.
                    </p>
                  )}
                </div>
              )}
            {c ? (
              <CablePanel {...{ p, edit, c, select }} />
            ) : d ? (
              <DevicePanel {...{ p, edit, d, select, connect, remove }} />
            ) : (
              <>
                <section>
                  <h3>Dimensions · {unitName()}</h3>
                  <div className="vector">
                    {(['width', 'depth', 'thickness'] as const).map((k, i) => (
                      <Field
                        key={k}
                        label={['Width', 'Depth', 'Top'][i]}
                        scale="size"
                        value={desk[k]}
                        min={[300, 200, 1][i]}
                        max={i === 2 ? desk.min - 1 : 10000}
                        commit={(s) => set(k, +s)}
                      />
                    ))}
                  </div>
                  <FinishPicker
                    value={desk.finish}
                    change={(finish) => edit({ ...p, desk: { ...desk, finish } })}
                  />
                  {large.length > 0 && (
                    <p className="tight" role="status">
                      Larger than the desktop · {large.map((d) => d.id + ' ' + d.name).join(', ')}.
                    </p>
                  )}
                </section>
                <Divider label="desk dimensions" />
                <section>
                  <div className="row">
                    <h3>Height</h3>
                    <div className="segments">
                      <button
                        aria-pressed={!fixed}
                        onClick={() => {
                          if (fixed)
                            edit(resizeDesk(p, { ...desk, max: Math.min(100000, desk.height + 500) }))
                        }}
                      >
                        Adjustable
                      </button>
                      <button
                        aria-pressed={fixed}
                        onClick={() => {
                          if (!fixed)
                            edit(
                              resizeDesk(p, {
                                ...desk,
                                min: desk.height,
                                max: desk.height,
                                legs: fitLegs(desk),
                              }),
                            )
                        }}
                      >
                        Fixed
                      </button>
                    </div>
                  </div>
                  {fixed && (
                    <>
                      <label className="field">
                        Base
                        <select
                          value={desk.legs ? 'legs' : 'columns'}
                          onChange={(e) =>
                            edit(
                              resizeDesk(p, {
                                ...desk,
                                legs: e.target.value === 'legs' ? fitLegs(desk) : undefined,
                              }),
                            )
                          }
                        >
                          <option value="legs">Four square legs</option>
                          <option value="columns">Two columns</option>
                        </select>
                      </label>
                      {desk.legs && (
                        <>
                          <div className="vector">
                            {(['size', 'side', 'end'] as const).map((key, i) => (
                              <Field
                                key={key}
                                label={['Leg width', 'Side inset', 'Front inset'][i]}
                                value={desk.legs![key]}
                                min={i === 0 ? 1 : 0}
                                scale="size"
                                commit={(s) =>
                                  edit(resizeDesk(p, { ...desk, legs: { ...desk.legs!, [key]: +s } }))
                                }
                              />
                            ))}
                          </div>
                          <p>
                            Measure to the outside of a leg from the side and front edges. The back
                            matches the front.
                          </p>
                        </>
                      )}
                    </>
                  )}
                  {!fixed && (
                    <div className="pair">
                      <Field
                        label="Seated"
                        value={desk.min}
                        min={desk.thickness + 1}
                        max={desk.max - 1}
                        scale="size"
                        commit={(s) => set('min', +s)}
                      />
                      <Field
                        label="Standing"
                        value={desk.max}
                        min={desk.min + 1}
                        scale="size"
                        commit={(s) => set('max', +s)}
                      />
                    </div>
                  )}
                  <Field
                    label={fixed ? 'Floor to surface' : 'Current height'}
                    value={desk.height}
                    min={fixed ? desk.thickness + 1 : desk.min}
                    max={fixed ? 100000 : desk.max}
                    scale="size"
                    commit={(s) =>
                      fixed
                        ? edit(resizeDesk(p, { ...desk, min: +s, max: +s, height: +s }))
                        : set('height', +s)
                    }
                  />
                </section>
                <section>
                  <p>
                    {fixed
                      ? 'Height is locked. Choose Adjustable to model desk travel.'
                      : 'Desk attachments travel together. Equipment attached to the floor stays fixed.'}
                  </p>
                </section>
              </>
            )}
          </>
        )}
      </div>
    </aside>
  )
}
type Change = Pick<Editor, 'p' | 'edit' | 'select'>
function CablePanel({ p, c, edit, select }: Change & { c: Cable }) {
  const [adding, add] = useState(false)
  const adjusting = useRef(false)
  const manual = c.startHandle || c.endHandle || c.anchors.some((a) => a.incoming || a.outgoing)
  const m = measure(p, c)
  const crossing = desktopCrossings(p, c, m).length > 0
  const routes = useMemo(() => (crossing ? detours(p, c) : []), [p, c, crossing])
  const tray = useMemo(
    () => (crossing ? routes.find((r) => r.tray) : trayRoute(p, c)),
    [p, c, crossing, routes],
  )
  const suggested = suggestLength(c, m)
  const update = (data: Partial<Cable>) =>
    edit({ ...p, cables: p.cables.map((x) => (x === c ? { ...c, ...data } : x)) })
  function anchor(a: Anchor, data: Partial<Anchor>) {
    update({ anchors: c.anchors.map((x) => (x === a ? { ...a, ...data } : x)) })
  }
  function swap(i: number, j: number) {
    const anchors = [...c.anchors]
    ;[anchors[i], anchors[j]] = [anchors[j], anchors[i]]
    update({ anchors })
  }
  const required = m.required ?? m.current
  const shortage = c.length === null ? 0 : required - c.length
  return (
    <>
      <div className="itemheading">
        <Glyph kind="cable" size={21} />
        <h2>{c.name}</h2>
        <button
          className="outline add-point"
          disabled={c.anchors.length >= 128}
          title="Double-click any segment to add a point there"
          onClick={() => add(true)}
        >
          <Plus />
          Add point
        </button>
      </div>
      <section>
        <EndpointPicker
          p={p}
          value={c.from}
          other={c.to}
          cableId={c.id}
          label="From"
          visit={select}
          change={(from) => update({ from })}
        />
        <EndpointPicker
          p={p}
          value={c.to}
          other={c.from}
          cableId={c.id}
          label="To"
          visit={select}
          change={(to) => update({ to })}
        />
        <label className="field">
          Cable route
          <select
            value={c.bend ?? 'natural'}
            onChange={(e) =>
              update({
                ...resetHandles(c),
                bend: e.target.value === 'natural' ? undefined : e.target.value,
              } as Partial<Cable>)
            }
          >
            <option value="natural">Natural</option>
            <option value="straight">Straight</option>
            <option value="elbow">90° turns</option>
            <option value="ellipse">Elliptical</option>
          </select>
        </label>
        {tray && (
          <button
            className="outline wide"
            title="Required length across desk travel. Use X-ray to adjust the new clips."
            onClick={() => motion(() => update({ anchors: tray.cable.anchors }))}
          >
            Route through tray · {formatRun(tray.worst)}
          </button>
        )}
        {c.anchors.some((a) => p.devices.some((d) => d.id === a.parent && d.kind === 'tray')) && (
          <small>Use X-ray to see and drag the tray clips.</small>
        )}
        {!c.bend && (
          <label className="field">
            Sag
            <select
              value={c.sag == null ? 'auto' : 'manual'}
              onChange={(e) => update({ sag: e.target.value === 'auto' ? undefined : defaultSag })}
            >
              <option value="auto">Automatic · installed length</option>
              <option value="manual">Manual · fixed percentage</option>
            </select>
          </label>
        )}
        {!c.bend && c.sag == null && (
          <p>
            {c.length == null
              ? `Enter an installed length to calculate sag. Previewing ${defaultSag}% for now.`
              : 'Loose cable hangs down and pulls taut as the desk rises.'}
          </p>
        )}
        {!c.bend && c.sag != null && (
          <label className="row cable-sag">
            Amount
            <input
              type="range"
              aria-label="Cable sag"
              min="0"
              max="80"
              value={c.sag}
              onPointerDown={(e) => {
                adjusting.current = true
                e.currentTarget.setPointerCapture(e.pointerId)
              }}
              onChange={(e) => {
                const sag = Number(e.target.value)
                edit(
                  { ...p, cables: p.cables.map((w) => (w === c ? { ...w, sag } : w)) },
                  adjusting.current,
                )
              }}
              onLostPointerCapture={() => {
                if (adjusting.current) edit(p)
                adjusting.current = false
              }}
            />
            <span className="mono">{c.sag}%</span>
          </label>
        )}
        {c.bend !== 'straight' && (
          <p title="Tight spaces and custom handles can override this estimate.">
            Target bend radius · {formatLength(bendRadius(p, c))}
          </p>
        )}
        <p>
          Double-click a cable to add a point. Select a point or port and drag its handles. Hold Alt to
          adjust just one side.
        </p>
        {manual && (
          <>
            <p>Adjusted handles stay fixed. Changing the route resets them.</p>
            <button className="outline wide" onClick={() => update(resetHandles(c))}>
              <RotateCcw /> Reset all handles
            </button>
          </>
        )}
      </section>
      <Divider label="connections" />
      <section>
        <div className="pair">
          <Field
            label="Installed"
            value={c.length ?? ''}
            allowBlank
            scale="run"
            min={0}
            max={1e7}
            commit={(s) => update({ length: s === '' ? null : +s })}
          />
          <Field
            label="Service slack"
            value={c.slack}
            min={0}
            scale="size"
            commit={(s) => update({ slack: +s })}
          />
        </div>
        {/* Keep the action above conditional results so blur cannot move it out from under the pointer. */}
        <button className="outline wide" onClick={() => edit(atWorst(p, m))}>
          Show worst pose
        </button>
        {crossing && (
          <div className="advice" role="status">
            <b className="row tight">
              <TriangleAlert />
              Passes through the desktop
            </b>
            <p>
              The lengths below follow this shortcut, so a real run needs more cable.
              {routes.length
                ? ' Pick a route or add clips.'
                : ' Add clips to lead it around an edge.'}{' '}
              If the desk has a hole there, use a Grommet clip.
            </p>
            {routes
              .filter((r) => !r.tray)
              .map((r) => (
                <button
                  className="outline wide"
                  key={r.label}
                  onClick={() => motion(() => update({ anchors: r.cable.anchors }))}
                >
                  {r.label} · {formatRun(r.worst)}
                </button>
              ))}
          </div>
        )}
        <div className={'reach ' + m.currentStatus}>
          <div className="row">
            <b>
              {m.currentStatus === 'fits' ? <Check /> : <TriangleAlert />}
              {m.currentStatus === 'tight'
                ? 'Reaches without full slack'
                : m.currentStatus === 'short'
                  ? 'Short by ' + formatLength(shortage)
                  : statuses[m.currentStatus]}
            </b>
            <strong>{formatRun(m.current)}</strong>
          </div>
          <div className="track">
            <div style={{ width: Math.min(100, (100 * required) / (c.length ?? Infinity)) + '%' }} />
          </div>
          {m.required != null && c.length != null && (
            <>
              <div className="row">
                <span>Hanging slack</span>
                <b>{formatLength(Math.max(0, m.current - required))}</b>
              </div>
              {c.length - m.current > 0.5 && (
                <p>
                  {formatLength(c.length - m.current)} extra beyond the hanging curve. Allow room to coil
                  it.
                </p>
              )}
              <div className="row">
                <span>Required now</span>
                <b>{formatRun(required)}</b>
              </div>
            </>
          )}
          <div className="row">
            <span>Required + service slack</span>
            <b>{formatRun(required + c.slack)}</b>
          </div>
          {m.currentMargin !== null && (
            <div className="row">
              <span>{m.currentMargin < 0 ? 'Gap to target' : 'Spare length'}</span>
              <b>{formatLength(Math.abs(m.currentMargin))}</b>
            </div>
          )}
        </div>
        <h3>Maximum required reach</h3>
        <div className="row">
          <strong>{formatRun(m.worst)}</strong>
          <span className={'badge ' + m.status}>{statuses[m.status]}</span>
        </div>
        {m.status === 'short' && c.length !== null && (
          <div className="row short">
            <span>Physical shortfall</span>
            <b>{formatLength(m.worst - c.length)}</b>
          </div>
        )}
        <p>
          Desk {formatLength(m.height)} · {poseLabel(p, m)}
        </p>
        <div className="row">
          <span>With slack</span>
          <b>{formatLength(m.worst + c.slack)}</b>
        </div>
        {m.margin !== null && (
          <div className="row">
            <span>{m.margin < 0 ? 'Gap to target' : 'Spare length'}</span>
            <b>{formatLength(Math.abs(m.margin))}</b>
          </div>
        )}
        {needsPurchase(c, m) && Number.isFinite(m.worst) && (
          <div className="advice">
            <div className="row">
              <b>{suggested ? 'Suggested purchase' : 'No common length is long enough'}</b>
              {suggested && <b>{purchaseLabel(suggested)}</b>}
            </div>
            <p>
              {suggested
                ? 'Next common length above the longest checked route with slack. Not every cable type is sold in it.'
                : 'Look for ' + formatRun(m.worst + c.slack) + ' or more, or shorten the route.'}
              {crossing && ' Move the route off the desktop first.'}
            </p>
            {suggested && (
              <button className="outline wide" onClick={() => update({ length: suggested })}>
                Set installed to {purchaseLabel(suggested)}
              </button>
            )}
          </div>
        )}
      </section>
      <Divider label="length checks" />
      <section>
        <div className="row">
          <h3>
            Route · {c.anchors.length} {c.anchors.length === 1 ? 'anchor' : 'anchors'}
          </h3>
          <button title="Add clip" disabled={c.anchors.length >= 128} onClick={() => add(true)}>
            <Plus />
            Clip
          </button>
        </div>
        {adding && (
          <ClipDialog
            p={p}
            c={c}
            close={() => add(false)}
            save={(next) => {
              motion(() => {
                update(next)
                add(false)
              })
            }}
          />
        )}
        <p>
          Double-click a point to remove it. Use Clip to wrap a desk edge or attach a guide to a surface.
        </p>
        {c.anchors.map((a, i) => (
          <details key={a.id}>
            <summary>
              <span className="mono">{i + 1}</span> {a.name}
            </summary>
            <Field label="Name" value={a.name} commit={(name) => anchor(a, { name })} />
            <Parent p={p} parent={a.parent} change={(parent) => anchor(a, reparent(p, a, parent))} />
            <Vector value={a.at} commit={(at) => anchor(a, { at })} />
            <div className="row">
              <span>Offset · {unitName()}</span>
              <button disabled={!i} title="Move earlier" onClick={() => motion(() => swap(i, i - 1))}>
                <ArrowUp />
              </button>
              <button
                disabled={i === c.anchors.length - 1}
                title="Move later"
                onClick={() => motion(() => swap(i, i + 1))}
              >
                <ArrowDown />
              </button>
              <button title="Remove clip" onClick={() => motion(() => update(removePoint(c, i)))}>
                <X />
              </button>
            </div>
          </details>
        ))}
        <p>Sampled estimate. Only the desktop is checked for clearance. Bend radius is unchecked.</p>
      </section>
      <CableRatings p={p} c={c} update={update} />
      <section>
        <h3>Connection checks</h3>
        {analyze(p, c).issues.map((i, k) => (
          <p className={i.level === 'conflict' ? 'danger' : ''} key={k}>
            {i.message}
          </p>
        ))}
        {!analyze(p, c).issues.length && <p>No known port conflict.</p>}
        <Field label="Cable name" value={c.name} commit={(name) => update({ name })} />
        <button
          className="danger wide"
          onClick={() => {
            motion(() => {
              edit(removeItem(p, c.id))
              select('')
            })
          }}
        >
          <Unplug />
          Disconnect
        </button>
      </section>
    </>
  )
}
function DevicePanel({
  p,
  edit,
  d,
  select,
  connect,
  remove,
}: Change & { d: Device; connect: (id: string, port: string) => void; remove: () => void }) {
  const [adding, add] = useState(false)
  const [added, notice] = useState<string>()
  const latest = d.ports.find((port) => port.id === added)
  const update = (data: Partial<Device>) => {
    const q = { ...p, devices: p.devices.map((x) => (x === d ? { ...d, ...data } : x)) }
    if (data.size && d.kind === 'monitor') {
      const arm = p.devices.find((a) => a.id === d.parent && a.kind === 'arm')
      const screen = q.devices.find((a) => a.id === d.id)!
      if (arm && !canMount(p, arm, screen)) return
      edit(support(p, screen, arm))
      return
    }
    if (data.size && d.kind === 'arm') {
      const positioned = placeDevice(q, d.id, d.at)
      const arm = positioned.devices.find((a) => a.id === d.id)!
      const screen = mounted(p, d)
      if (screen && !canMount(positioned, arm, screen)) return
      edit(slide(positioned, arm, pivot(p, d)))
      return
    }
    edit(data.at || data.size || data.parent ? placeDevice(q, d.id, data.at ?? d.at) : q)
  }
  const port = (s: Port, data: Partial<Port>) =>
    update({ ports: d.ports.map((x) => (x === s ? { ...s, ...data } : x)) })
  const resize = (size: Vec) =>
    update({
      size,
      ports: d.ports.map((s) => ({
        ...s,
        at: s.at.map((n, i) => (n * size[i]) / d.size[i]) as Vec,
      })),
    })

  const parentArm = p.devices.find((a) => a.kind === 'arm' && a.id === d.parent)
  const display = d.kind === 'arm' ? mounted(p, d) : undefined
  const heightRange: [number, number] | undefined = display
    ? [Math.ceil((display.size[1] / 2 + 6) / 0.91), 100000]
    : d.kind === 'monitor' && parentArm
      ? [1, Math.floor((parentArm.size[1] * 0.91 - 6) * 2)]
      : undefined
  const wired = p.cables.filter((x) => x.from.device === d.id || x.to.device === d.id).length
  return (
    <>
      <section>
        <Field label="Name" value={d.name} commit={(name) => update({ name })} />
        {d.kind === 'monitor' ? (
          <DisplayMount {...{ p, d, edit, select }} />
        ) : d.kind === 'arm' ? (
          <ArmMount {...{ p, d, edit, select }} />
        ) : (
          <>
            <Parent
              p={p}
              parent={d.parent}
              exclude={d}
              change={(parent) =>
                update({ parent, at: attachment(p, d, parent), ...facing(p, d, parent) })
              }
            />
            <h3>Position · {unitName()}</h3>
            <Vector
              labels={['Across (X)', 'Lift (Y)', 'Depth (Z)']}
              value={d.at}
              commit={(at) => update({ at })}
            />
            <div className="heading-tools">
              <Field
                label="Rotation"
                unit="°"
                step={0.1}
                min={-180}
                max={180}
                value={d.yaw ?? 0}
                commit={(s) => edit(turnDevice(p, d, +s))}
              />
              <button
                className="outline"
                title="Rotate left 90° (Shift+R)"
                onClick={() => edit(turnDevice(p, d, (d.yaw ?? 0) + 90))}
              >
                <RotateCcw />
              </button>
              <button
                className="outline"
                title="Rotate right 90° (R)"
                onClick={() => edit(turnDevice(p, d, (d.yaw ?? 0) - 90))}
              >
                <RotateCw />
              </button>
            </div>
          </>
        )}
        {d.parent === 'desk' && <EdgeControls {...{ p, d, edit }} />}
        <h3>Dimensions · {unitName()}</h3>
        <Vector min={1} heightRange={heightRange} value={d.size} labels={axes} commit={resize} />
        {d.kind === 'monitor' && <ScreenSize size={d.size} limit={heightRange?.[1]} apply={resize} />}
        {heightRange && (
          <p>
            {display
              ? 'Minimum shaft height ' + toInput(heightRange[0])
              : 'Maximum mounted height ' + toInput(heightRange[1])}{' '}
            {unitName()} for desktop clearance.
          </p>
        )}
        <p>
          {d.kind === 'box'
            ? 'Custom enclosure. Enter the outside dimensions and add the ports you need.'
            : (d.profile ?? 'Equipment') +
              ' · Approximate shape and ports. Verify measurements before buying.'}
        </p>
        {d.sources?.map((s, i) => (
          <a href={s} key={i} target="_blank" rel="noreferrer">
            Source {i + 1}{' '}
          </a>
        ))}
      </section>
      <Divider label="device properties" />
      <section>
        <div className="row">
          <h3>Ports · {d.ports.length}</h3>
          <button type="button" disabled={d.ports.length >= 128} onClick={() => add(true)}>
            <Plus />
            Add port
          </button>
        </div>
        {adding && (
          <AddPort
            device={d}
            close={() => add(false)}
            save={(s) => {
              motion(() => {
                update({ ports: [...d.ports, s] })
                notice(s.id)
                add(false)
              })
            }}
          />
        )}
        {latest && (
          <div className="row ep-saved" role="status">
            <span>
              Added {latest.name} · {latest.id}
            </span>
            <button type="button" className="icon" title="Dismiss" onClick={() => notice(undefined)}>
              <X />
            </button>
          </div>
        )}
        {d.ports.map((s) => {
          const links = p.cables.filter((c) =>
            [c.from, c.to].some((e) => e.device === d.id && e.port === s.id),
          )
          return (
            <details key={s.id}>
              <summary>
                {s.name} <span className="mono">{links.map((c) => c.id).join(', ') || s.role}</span>
              </summary>
              <Field label="Label" value={s.name} commit={(name) => port(s, { name })} />
              <PortOptions port={s} update={(change) => port(s, change)} />
              <PortPosition device={d} port={s} commit={(at) => port(s, { at })} />
              <Forwarding device={d} port={s} update={(change) => port(s, change)} />
              <PortRatings port={s} update={(change) => port(s, change)} />
              {links.length ? (
                links.map((c) => (
                  <button key={c.id} onClick={() => select(c.id)}>
                    {c.id} · {c.name}
                    <MoveRight />
                  </button>
                ))
              ) : (
                <div className="row">
                  <button onClick={() => connect(d.id, s.id)}>
                    Connect
                    <MoveRight />
                  </button>
                  <button
                    title="Remove port"
                    onClick={() =>
                      motion(() =>
                        update({
                          ports: d.ports
                            .filter((x) => x !== s)
                            .map((x) => (x.forwardsTo?.port === s.id ? { ...x, forwardsTo: null } : x)),
                        }),
                      )
                    }
                  >
                    <Trash2 />
                  </button>
                </div>
              )}
            </details>
          )
        })}
        <p>Sample ratings are estimates. Confirm or clear them after checking the hardware.</p>
      </section>
      <section>
        <button className="danger wide" onClick={remove}>
          <Trash2 />
          Remove device
        </button>
        {wired > 0 && (
          <p>
            Also disconnects {wired} {wired === 1 ? 'cable' : 'cables'}. Attached equipment and clips
            stay in place.
          </p>
        )}
      </section>
    </>
  )
}

function EdgeControls({ p, d, edit }: Pick<Editor, 'p' | 'edit'> & { d: Device }) {
  const gaps = edgeGaps(p.desk, d)
  const box = envelope(d)
  const [x, y, z] = d.at
  const move = (at: Vec) => edit(placeDevice(p, d.id, at))
  return (
    <>
      <div className="edge-heading">
        <h3>{d.kind === 'arm' ? 'Clamp' : 'Desk'} edge gaps</h3>
        <button
          title="Centre left to right"
          disabled={x === -box.x}
          onClick={() => move([-box.x, y, z])}
        >
          <AlignCenterHorizontal />
        </button>
        <button
          title="Centre front to back"
          disabled={z === -box.z}
          onClick={() => move([x, y, -box.z])}
        >
          <AlignCenterVertical />
        </button>
      </div>
      <div className="pair">
        {(Object.keys(gaps) as Edge[]).map((edge) => (
          <Field
            key={edge}
            scale="size"
            label={edge}
            min={0}
            value={Math.round(gaps[edge] * 100) / 100}
            commit={(s) => move(atGap(p.desk, d, edge, +s))}
          />
        ))}
      </div>
      {Object.values(gaps).some((g) => g < -0.001) && (
        <p className="tight">Extends past the desktop. Check the size and rotation.</p>
      )}
    </>
  )
}
