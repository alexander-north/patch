import { angleFor, atWorst, poseLabel, swivels } from './arms'
import type { ReactNode } from 'react'
import type { Cable, End, Project } from './model'
import { ANGLE_STEP, measure } from './geometry'
import type { Measurement, Reach } from './geometry'
import { analyze, resolveEnd } from './analysis'
import { compareRatings, hasValues, verdictText } from './capabilities'
import { RouteFigure } from './RouteFigure'
import { desktopCrossings } from './clearance'
import { purchaseLabel, shoppingList } from './purchase'
import { factor, formatRun, plain, unitName, units } from './units'

export type ScheduleSheet = 'schedule' | 'shopping' | 'routing' | 'labels'
export type ScheduleProps = {
  project: Project
  revision?: number
  onSelect?: (id: string) => void
  selected?: string
  sheets?: ScheduleSheet[]
}
const sections: Record<ScheduleSheet, string> = {
  schedule: 'Cable schedule',
  shopping: 'To buy',
  routing: 'Routing',
  labels: 'Cable labels',
}
const terms: Record<Reach, string> = {
  fits: 'Fits',
  tight: 'Low slack',
  short: 'Short',
  unknown: 'Unknown',
}
const number = (mm: number | null) => (mm != null && Number.isFinite(mm) ? plain(mm) : '—')
const metres = (mm: number | null) =>
  mm != null && Number.isFinite(mm) ? (mm / factor('run')).toFixed(3) : '—'
const gap = (mm: number) =>
  mm > 0 && number(mm) === '0' ? (units() === 'mm' ? '<1' : '<0.1') : number(mm)

function Sheet({
  project,
  revision,
  sheet,
  children,
}: ScheduleProps & { sheet: ScheduleSheet; children: ReactNode }) {
  return (
    <section className="ps-sheet" data-sheet={sheet}>
      <div className="ps-heading">
        <div>
          <div className="ps-code">Patch / {project.name}</div>
          <h2>{sections[sheet]}</h2>
        </div>
        <span className="ps-code">{revision ? 'Rev ' + revision : 'Draft'}</span>
      </div>
      {project.cables.length ? children : <p>Connect two ports to include a cable on this sheet.</p>}
    </section>
  )
}

function CableId({
  cable,
  onSelect,
  selected,
}: Pick<ScheduleProps, 'onSelect' | 'selected'> & { cable: Cable }) {
  return onSelect ? (
    <button
      type="button"
      className="ps-id"
      aria-pressed={selected === cable.id}
      onClick={() => onSelect(cable.id)}
    >
      {cable.id}
    </button>
  ) : (
    <strong className="ps-id">{cable.id}</strong>
  )
}

function endpoint(p: Project, end: End) {
  const { device, port } = resolveEnd(p, end)
  return {
    short: end.device + ' / ' + end.port,
    label: (device?.name ?? end.device) + ' · ' + (port?.name ?? end.port),
    connector: port?.connector || '?',
    at: port?.at,
  }
}

function ReachCell({ m, c, crosses }: Row) {
  return (
    <td>
      <strong className="ps-result" data-status={m.status}>
        {terms[m.status]}
      </strong>
      {m.margin !== null && c.length !== null && (
        <>
          {m.status === 'short' && (
            <span>
              Short by {gap(m.worst - c.length)} {unitName()}
            </span>
          )}
          <span>
            {m.margin < 0
              ? gap(-m.margin) + ' ' + unitName() + ' needed'
              : '+' + number(m.margin) + ' ' + unitName() + ' spare'}
          </span>
        </>
      )}
      {crosses && <strong className="ps-crosses">Passes through the desktop</strong>}
    </td>
  )
}

function Requirements({ p, c }: { p: Project; c: Cable }) {
  const checks = compareRatings(p, c)
  const unknown = checks.filter((check) => !hasValues(check))
  return (
    <>
      {checks.filter(hasValues).map((check) => (
        <span key={check.key}>
          <strong>
            {check.label} · {verdictText(check)}
          </strong>
          {check.requested && ' · Need ' + check.requested}
          {' · ' + check.values.map((v) => v.label + ' ' + (v.value ?? 'unknown')).join(' · ')}
          {check.evidence.length > 0 && ' — ' + check.evidence.join(' ')}
        </span>
      ))}
      {!!unknown.length && (
        <span>Unknown · {unknown.map((check) => check.label.toLowerCase()).join(', ')}</span>
      )}
    </>
  )
}

function ScheduleTable(props: ScheduleProps & { rows: Row[] }) {
  const { project: p, rows } = props
  return (
    <>
      <div className="ps-meta">
        <span>
          {p.cables.length} {p.cables.length === 1 ? 'run' : 'runs'}
        </span>
        <span>
          Desk {number(p.desk.min)}–{number(p.desk.max)} {unitName()}
        </span>
        <span>
          Now {number(p.desk.height)} {unitName()} ·{' '}
          {p.devices
            .filter(swivels)
            .map((d) => d.id + ' ' + angleFor(p, d.id) + '°')
            .join(' · ')}
        </span>
      </div>
      <div className="ps-scroll">
        <table className="ps-table ps-list">
          <colgroup>
            <col style={{ width: '10%' }} />
            <col style={{ width: '24%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '13%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '13%' }} />
            <col style={{ width: '19%' }} />
          </colgroup>
          <thead>
            <tr>
              <th>Cable</th>
              <th>Endpoints</th>
              <th>
                Need now
                <br />
                {unitName('run')}
              </th>
              <th>
                Peak need
                <br />
                {unitName('run')}
              </th>
              <th>
                Slack
                <br />
                {unitName()}
              </th>
              <th>
                Installed
                <br />
                {unitName('run')}
              </th>
              <th>At longest</th>
            </tr>
          </thead>
          {rows.map((row) => {
            const { c, m } = row
            const a = endpoint(p, c.from),
              b = endpoint(p, c.to)
            const { issues } = analyze(p, c)
            return (
              <tbody key={c.id} data-selected={props.selected === c.id}>
                <tr>
                  <td>
                    <CableId cable={c} {...props} />
                  </td>
                  <td>
                    <strong>{c.name}</strong>
                    <span>
                      {c.startHandle || c.endHandle || c.anchors.some((a) => a.incoming || a.outgoing)
                        ? 'Custom curve'
                        : c.bend
                          ? { elbow: '90° turns', ellipse: 'Elliptical', straight: 'Straight' }[c.bend]
                          : 'Natural'}
                    </span>
                    <span>
                      {a.short} → {b.short}
                    </span>
                    <span>
                      {a.connector} → {b.connector}
                    </span>
                  </td>
                  <td className="ps-num">
                    {metres(m.required ?? m.current)}
                    <span>{terms[m.currentStatus]}</span>
                  </td>
                  <td className="ps-num">{metres(m.worst)}</td>
                  <td className="ps-num">{number(c.slack)}</td>
                  <td className="ps-num">{metres(c.length)}</td>
                  <ReachCell {...row} />
                </tr>
                <tr className="ps-detail">
                  <td />
                  <td colSpan={6}>
                    {Number.isFinite(m.worst) ? (
                      <>
                        Peak at {number(m.height)} {unitName()} · {poseLabel(p, m)} &nbsp; / &nbsp; Allow{' '}
                        {metres(m.worst + c.slack)} {unitName('run')} with slack
                      </>
                    ) : (
                      'Route incomplete'
                    )}
                    <Requirements p={p} c={c} />
                    {issues.map((issue, i) => (
                      <span key={i}>{issue.message}</span>
                    ))}
                  </td>
                </tr>
              </tbody>
            )
          })}
        </table>
      </div>
      <div className="ps-notes">
        <p>
          <strong>Reading the results.</strong> Required lengths exclude automatic sag. Short by measures
          the physical gap. Needed includes service slack. Low slack means the cable reaches without the
          full allowance. A dash indicates missing data. A route marked as passing through the desktop is
          measured along that shortcut and needs clips before its length is realistic.
        </p>
        <p>
          <strong>Estimate.</strong> Lengths follow the 3D curve, including manual bends and hidden
          sections. Desk travel limits and swivel rotation from −60° to +60° in {ANGLE_STEP}° steps plus
          the current angle. For three or more linked arms, only a subset of combinations is checked.
          Verify clearance and bends on site.
        </p>
        <p>
          <strong>Capabilities.</strong> USB data requests follow known links to the host. Power and
          display checks cover each cable and its ports. Display entries must match exactly. Protocol
          support is unverified.
        </p>
      </div>
    </>
  )
}

function movement(p: Project, parent: string) {
  const seen = new Set<string>()
  while (parent !== 'desk' && parent !== 'floor') {
    const d = p.devices.find((item) => item.id === parent)
    if (!d || seen.has(parent)) return 'Unknown'
    if (swivels(d)) return d.kind === 'arm' ? 'Arm' : 'Stand'
    seen.add(parent)
    parent = d.parent
  }
  return parent === 'desk' ? 'Desk' : 'Fixed'
}

function RouteCard({ row, ...props }: ScheduleProps & { row: Row }) {
  const { c, m } = row
  const project = props.project
  const posed = atWorst(project, m)
  function socket(end: End) {
    const { label, at } = endpoint(project, end)
    return { name: label, parent: end.device, at }
  }
  const nodes = [socket(c.from), ...c.anchors, socket(c.to)]
  return (
    <div className="ps-route" data-selected={props.selected === c.id}>
      <div className="ps-top">
        <CableId cable={c} {...props} />
        <strong>{c.name}</strong>
        <span>
          {number(m.height)} {unitName()} · {poseLabel(project, m)} · {metres(m.worst)} {unitName('run')}
        </span>
      </div>
      {Number.isFinite(m.worst) && (
        <div className="ps-views">
          {(['Front', 'Side'] as const).map((plane) => (
            <div key={plane}>
              <RouteFigure project={posed} cable={c} plane={plane} />
              <div className="ps-code">{plane}</div>
            </div>
          ))}
        </div>
      )}
      <table className="ps-table ps-stops">
        <thead>
          <tr>
            <th>#</th>
            <th>Attachment</th>
            <th>Owner</th>
            <th>Motion</th>
            <th>Local X / Y / Z · {unitName()}</th>
          </tr>
        </thead>
        <tbody>
          {nodes.map(({ name, parent, at }, i) => (
            <tr key={i}>
              <td className="ps-num">{i + 1}</td>
              <td>{name}</td>
              <td>{parent}</td>
              <td>{movement(project, parent)}</td>
              <td className="ps-num">{at ? at.map(number).join(' / ') : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Labels({ project: p }: ScheduleProps) {
  return (
    <>
      <div className="ps-notes">
        <p>
          Print at actual size (100%). Check the line below with a ruler. Cut along the borders. Each tag
          names the opposite end. Attach the left tag at the first endpoint in the schedule.
        </p>
        <div className="ps-scale">50 mm{units() === 'in' && ' (1.97 in)'}</div>
      </div>
      {p.cables.map((c) => (
        <div className="ps-pair" key={c.id}>
          {[c.to, c.from].map((end, i) => {
            const { short, label } = endpoint(p, end)
            return (
              <div key={i} className="ps-tag">
                <strong>{c.id}</strong>
                <div>
                  <b>→ {short}</b>
                  <span>{label}</span>
                </div>
              </div>
            )
          })}
        </div>
      ))}
    </>
  )
}

function Shopping({ project, rows }: ScheduleProps & { rows: Row[] }) {
  const list = shoppingList(project, rows)
  const doubtful = rows.filter((r) => r.crosses && list.some((item) => item.cables.includes(r.c.id)))
  if (!list.length)
    return <p>Nothing to buy. Every cable has an installed length that covers its checked route.</p>
  return (
    <>
      <table className="ps-table ps-buy">
        <thead>
          <tr>
            <th>Qty</th>
            <th>Connectors</th>
            <th>Suggested length</th>
            <th>Longest need</th>
            <th>For</th>
          </tr>
        </thead>
        <tbody>
          {list.map((item) => (
            <tr key={item.cables[0]}>
              <td className="ps-num">{item.cables.length}</td>
              <td>
                <strong>{item.connectors}</strong>
              </td>
              <td className="ps-num">{item.length ? purchaseLabel(item.length) : 'Custom'}</td>
              <td className="ps-num">{formatRun(item.need)}</td>
              <td>{item.cables.join(', ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ps-notes">
        <p>
          <strong>Suggestions only.</strong> Includes cables with no installed length and cables that are
          short or low on slack. Each length is the next common size above the longest checked route plus
          slack. Check availability, connectors and ratings before ordering.
        </p>
        {doubtful.length > 0 && (
          <p>
            <strong>Fix first.</strong> {doubtful.map((r) => r.c.id).join(', ')}{' '}
            {doubtful.length === 1 ? 'passes' : 'pass'} through the desktop, so the real run is longer.
          </p>
        )}
      </div>
    </>
  )
}

type Row = { c: Cable; m: Measurement; crosses: boolean }

export default function Schedule(props: ScheduleProps) {
  const { project, sheets = ['schedule', 'shopping', 'routing', 'labels'] } = props
  const rows = project.cables.map((c) => {
    const m = measure(project, c)
    return { c, m, crosses: desktopCrossings(project, c, m).length > 0 }
  })
  return (
    <div className="ps-packet">
      {sheets.map((sheet) => (
        <Sheet key={sheet} sheet={sheet} {...props}>
          {sheet === 'schedule' && <ScheduleTable rows={rows} {...props} />}
          {sheet === 'shopping' && <Shopping rows={rows} {...props} />}
          {sheet === 'routing' && (
            <>
              <p className="ps-guide">
                X-ray at the longest sampled pose. Follow numbered points in order. Arm and stand points
                rotate with their joint. Offsets are relative to each owner.
              </p>
              {rows.map((row) => (
                <RouteCard key={row.c.id} row={row} {...props} />
              ))}
            </>
          )}
          {sheet === 'labels' && <Labels {...props} />}
        </Sheet>
      ))}
    </div>
  )
}
