import {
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
import { DisplayMount, ArmMount } from './MountControls'
import { slide, pivot, mounted, canMount, support } from './mounts'
import { placeDevice } from './placement'
import { motion } from './motion'
import { useMemo, useState } from 'react'
import { attachment, reparent } from './anchors'
import ClipDialog from './ClipDialog'
import { atWorst, poseLabel } from './arms'
import { CableRatings, PortRatings } from './Ratings'
import { analyze } from './analysis'
import { measure } from './geometry'
import { Field, Glyph, Parent, Vector, statuses, type Editor } from './ui'
import { formatLength, formatRun, toInput, unitName } from './units'
import { needsPurchase, purchaseLabel, suggestLength } from './purchase'
import { desktopCrossings, detours } from './clearance'
import { EndpointPicker } from './EndpointPicker'
import { Forwarding } from './Forwarding'
import { AddPort, PortOptions } from './PortEditor'
const axes = ['Width', 'Height', 'Depth']
export function Inspector({
  p,
  edit,
  selected,
  select,
  connect,
  remove,
}: Editor & { connect: (device?: string, port?: string) => void; remove: () => void }) {
  const c = p.cables.find((c) => c.id === selected),
    d = p.devices.find((d) => d.id === selected)
  const desk = p.desk
  const large = oversize(p)
  function set(k: keyof typeof desk, v: number) {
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
            <p>Select a device, cable or the standing desk to edit it here.</p>
          </section>
        ) : (
          <>
            {!c && (
              <div className="itemheading">
                <Glyph kind={d?.kind ?? 'desk'} size={21} />
                <h2>{d?.name ?? 'Standing desk'}</h2>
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
                  {large.length > 0 && (
                    <p className="tight" role="status">
                      Larger than the desktop · {large.map((d) => d.id + ' ' + d.name).join(', ')}.
                    </p>
                  )}
                </section>
                <Divider label="desk dimensions" />
                <section>
                  <h3>Height limits</h3>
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
                  <Field
                    label="Current height"
                    value={desk.height}
                    min={desk.min}
                    max={desk.max}
                    scale="size"
                    commit={(s) => set('height', +s)}
                  />
                </section>
                <section>
                  <p>Desk attachments travel together. Equipment attached to the floor stays fixed.</p>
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
  const m = measure(p, c)
  const crossing = useMemo(() => desktopCrossings(p, c).length > 0, [p, c])
  const routes = useMemo(() => (crossing ? detours(p, c) : []), [p, c, crossing])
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
  const shortage = c.length === null ? 0 : m.current - c.length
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
          Cable bends
          <select
            value={c.bend ?? 'straight'}
            onChange={(e) =>
              update({
                bend: e.target.value === 'straight' ? undefined : e.target.value,
              } as Partial<Cable>)
            }
          >
            <option value="straight">Straight</option>
            <option value="elbow">90° turns</option>
            <option value="ellipse">Elliptical</option>
          </select>
        </label>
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
            {routes.map((r) => (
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
            <div style={{ width: Math.min(100, (100 * m.current) / (c.length ?? Infinity)) + '%' }} />
          </div>
          <div className="row">
            <span>Current route + slack</span>
            <b>{formatRun(m.current + c.slack)}</b>
          </div>
          {m.currentMargin !== null && (
            <div className="row">
              <span>{m.currentMargin < 0 ? 'Gap to target' : 'Spare length'}</span>
              <b>{formatLength(Math.abs(m.currentMargin))}</b>
            </div>
          )}
        </div>
        <h3>Longest checked route</h3>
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
          Double-click a cable to add a point. Drag to snap, or hold Alt to move freely. Use Clip to wrap
          a desk edge.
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
              <button
                title="Remove clip"
                onClick={() => motion(() => update({ anchors: c.anchors.filter((x) => x !== a) }))}
              >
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
              change={(parent) => update({ parent, at: attachment(p, d, parent) })}
            />
            <h3>Local position · {unitName()}</h3>
            <Vector value={d.at} commit={(at) => update({ at })} />
          </>
        )}
        <h3>Dimensions · {unitName()}</h3>
        <Vector
          min={1}
          heightRange={heightRange}
          value={d.size}
          labels={axes}
          commit={(size) =>
            update({
              size,
              ports: d.ports.map((s) => ({
                ...s,
                at: s.at.map((n, i) => (n * size[i]) / d.size[i]) as Vec,
              })),
            })
          }
        />
        {heightRange && (
          <p>
            {display
              ? 'Minimum shaft height ' + toInput(heightRange[0])
              : 'Maximum mounted height ' + toInput(heightRange[1])}{' '}
            {unitName()} for desktop clearance.
          </p>
        )}
        <p>{d.profile} · Approximate shape and ports. Verify measurements before buying.</p>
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
              <Vector value={s.at} commit={(at) => port(s, { at })} />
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
