import { useState } from 'react'
import { Printer } from 'lucide-react'
import type { Project, View } from './model'
import { WorkspaceSheet } from './Workspace'
import { WiringSheet } from './Schematic'
import { atWorst, angleFor, poseLabel, swivels } from './arms'
import { displayStand, edgeGaps } from './footprint'
import { conflicts } from './fit'
import { stock } from './stock'
import { world, measure, heading } from './geometry'
import Schedule, { type ScheduleSheet } from './Schedule'
import { needsPurchase } from './purchase'
import { formatLength, plain, unitName } from './units'
import './schedule.css'
import './blueprint.css'

const sheets = {
  workspace: 'Workspace',
  placement: 'Equipment placement',
  wiring: 'Wiring map',
  schedule: 'Cable schedule',
  shopping: 'To buy',
  routing: 'Routing',
  labels: 'Labels',
}
type Sheet = keyof typeof sheets
const names = Object.keys(sheets) as Sheet[]
const views: View[] = ['Perspective', 'Front', 'Side', 'Back', 'Left', 'Top']
const name = (v: View) =>
  ({
    Perspective: 'Three-quarter',
    Side: 'Right side',
    Left: 'Left side',
    Top: 'Top-down',
    Front: 'Front',
    Back: 'Back',
  })[v]
function toggle<T>(items: T[], v: T) {
  return items.includes(v) ? items.filter((x) => x !== v) : [...items, v]
}
export default function Blueprint({
  p,
  revision,
  selected,
  select,
  initial,
}: {
  p: Project
  revision?: number
  selected: string
  select: (id: string) => void
  initial: View[]
}) {
  const [chosen, set] = useState(() =>
    names.filter((k) => k !== 'shopping' || p.cables.some((c) => needsPurchase(c, measure(p, c)))),
  )
  const [angles, show] = useState([...new Set(initial)])
  const cable = p.cables.find((c) => c.id === selected) ?? p.cables[0]
  const m = cable && measure(p, cable)
  const [critical, pose] = useState(false)
  const sample = m && critical && chosen.includes('workspace') ? atWorst(p, m) : p
  const desk = sample.desk
  const content = chosen
    .filter((v): v is ScheduleSheet => v !== 'workspace' && v !== 'wiring' && v !== 'placement')
    .sort((a, b) => names.indexOf(a) - names.indexOf(b))
  return (
    <div className="blueprint">
      <aside className="print-settings">
        <h2>Print packet</h2>
        <p>
          {revision ? 'Saved revision ' + revision : 'Current draft'} · {p.name}
        </p>
        <h3>Sheets</h3>
        {names.map((k) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={chosen.includes(k)}
              onChange={() => set(toggle(chosen, k))}
            />
            {sheets[k]}
          </label>
        ))}
        {chosen.includes('workspace') && (
          <>
            <h3>Workspace views · up to 4</h3>
            {views.map((v) => (
              <label key={v}>
                <input
                  type="checkbox"
                  checked={angles.includes(v)}
                  disabled={
                    (angles.length === 1 && angles[0] === v) ||
                    (angles.length >= 4 && !angles.includes(v))
                  }
                  onChange={() => show(toggle(angles, v))}
                />
                {name(v)}
              </label>
            ))}
            {cable && (
              <label>
                <input type="checkbox" checked={critical} onChange={() => pose(!critical)} />
                Worst pose for {cable.id}
              </label>
            )}
          </>
        )}
        <button className="primary wide" disabled={!chosen.length} onClick={() => window.print()}>
          <Printer />
          Print / Save PDF
        </button>
        <p>Use A4 or Letter, portrait. Print labels at 100% and check the 50 mm reference.</p>
      </aside>
      <div className="preview">
        {!chosen.length && <p>Choose a sheet to preview.</p>}
        {chosen.includes('workspace') && (
          <div className="ps-packet">
            <section className="ps-sheet">
              <div className="ps-heading">
                <div>
                  <div className="ps-code">Patch / {p.name}</div>
                  <h2>Workspace</h2>
                </div>
                <span className="ps-code">{revision ? 'Rev ' + revision : 'Draft'}</span>
              </div>
              <div className="ps-meta">
                <span>
                  Desk {[desk.width, desk.depth, desk.thickness].map(plain).join(' × ')} {unitName()}
                </span>
                <span>
                  {desk.min === desk.max
                    ? 'Fixed height'
                    : 'Travel ' + plain(desk.min) + '–' + plain(desk.max) + ' ' + unitName()}
                </span>
                <span>
                  Pose {formatLength(desk.height)}{' '}
                  {sample.devices
                    .filter(swivels)
                    .map((d) => ' / ' + d.id + ' ' + angleFor(sample, d.id) + '°')}
                </span>
              </div>
              <div
                className={
                  'print-views ' + (angles.length === 1 ? 'one' : angles.length === 2 ? 'two' : '')
                }
              >
                {angles.map((v) => (
                  <figure key={v}>
                    <WorkspaceSheet project={sample} view={v} selected={cable?.id} />
                    <figcaption>{name(v)}</figcaption>
                  </figure>
                ))}
              </div>
              {m && (
                <p>
                  {cable.id} · {cable.name} · Longest sampled route {formatLength(m.worst)} at{' '}
                  {formatLength(m.height)} · {poseLabel(p, m)}. Heavy line marks the selected cable.
                  Dimensions in {unitName() === 'in' ? 'inches' : 'mm'}.
                </p>
              )}
              <div className="print-index">
                {p.devices.map((d) => (
                  <div key={d.id}>
                    <b>{d.id}</b> {d.name}
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
        {chosen.includes('placement') && <PlacementSheet p={sample} revision={revision} />}
        {chosen.includes('wiring') && <WiringSheet project={p} revision={revision} />}
        <Schedule
          project={p}
          revision={revision}
          onSelect={select}
          selected={selected}
          sheets={content}
        />
      </div>
    </div>
  )
}

function PlacementSheet({ p, revision }: { p: Project; revision?: number }) {
  const { width, depth, height } = p.desk
  const issues = conflicts(p, stock(p))
  const values = (...numbers: number[]) => numbers.map(plain).join(' × ')
  return (
    <div className="ps-packet">
      <section className="ps-sheet">
        <div className="ps-heading">
          <div>
            <div className="ps-code">Patch / {p.name}</div>
            <h2>Equipment placement</h2>
          </div>
          <span className="ps-code">{revision ? 'Rev ' + revision : 'Draft'}</span>
        </div>
        <div className="ps-meta">
          <span>
            Desktop {values(width, depth)} {unitName()}
          </span>
          <span>Height {formatLength(height)}</span>
          <span>
            {p.desk.finish ?? 'Maple'} · {p.desk.legs ? 'Four legs' : 'Two columns'}
          </span>
          <span>All lengths in {unitName() === 'in' ? 'inches' : 'mm'}</span>
        </div>
        <p>
          {p.desk.legs && (
            <>
              Square legs {plain(p.desk.legs.size)} wide, inset {plain(p.desk.legs.side)} from the sides
              and {plain(p.desk.legs.end)} from the front and back.{' '}
            </>
          )}
          Face the desk from the front. Measure to each device’s bottom centre from the left and back
          edges, then up from the floor. Positive angles turn counterclockwise in the top view. Arm
          positions refer to the clamp, angles to the linkage.
        </p>
        <div className="ps-scroll">
          <table className="ps-table ps-list positions">
            <thead>
              <tr>
                <th style={{ width: '23%' }}>Device / support</th>
                <th style={{ width: '22%' }}>Width × height × depth</th>
                <th>From left</th>
                <th>From back</th>
                <th>Above floor</th>
                <th>Angle</th>
                <th>Left / back gaps</th>
              </tr>
            </thead>
            {p.devices.map((d) => {
              const [x, y, z] = world(p, d.id, [0, 0, 0])
              const angle = heading(p, d.id)
              const gaps = edgeGaps(p.desk, d)
              const stand = d.kind === 'monitor' && d.parent === 'desk' ? displayStand(d) : undefined
              return (
                <tbody key={d.id}>
                  <tr>
                    <td>
                      <strong>{d.id}</strong> {d.name}
                      <span>On {d.parent}</span>
                      {stand && (
                        <span>
                          Base {values(stand.width, stand.depth)} · gap {plain(d.at[1])}
                        </span>
                      )}
                    </td>
                    <td className="ps-num">{values(...d.size)}</td>
                    <td className="ps-num">{plain(x + width / 2)}</td>
                    <td className="ps-num">{plain(z + depth / 2)}</td>
                    <td className="ps-num">{plain(y)}</td>
                    <td className="ps-num">{Math.round(angle * 100) / 100}°</td>
                    <td className="ps-num">
                      {d.parent === 'desk' ? plain(gaps.Left) + ' / ' + plain(gaps.Back) : '—'}
                    </td>
                  </tr>
                </tbody>
              )
            })}
          </table>
        </div>
        <p>
          Gaps measure to the outside of each rotated footprint. Negative values extend beyond an edge.
          Check generic measurements against your hardware.
        </p>
        {issues.length > 0 && (
          <p>
            <b>Check clearance</b> ·{' '}
            {issues
              .map((c) => c.a + ' / ' + c.b + (c.now ? ' now' : ' at ' + formatLength(c.height)))
              .join(' · ')}
          </p>
        )}
      </section>
    </div>
  )
}
