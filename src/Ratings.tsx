import { Fragment } from 'react'
import type { Cable, Port, Project, Ratings } from './model'
import { compareRatings, hasValues, setRating, verdictText, type RatingCheck } from './capabilities'
import { Field } from './ui'
import './ratings.css'

function RatingFields({
  heading,
  values,
  change,
}: {
  heading: string
  values?: Ratings
  change: (values?: Ratings) => void
}) {
  function field(key: keyof Ratings) {
    return {
      value: values?.[key] ?? '',
      allowBlank: true,
      commit: (s: string) => change(setRating(values, key, s)),
    }
  }
  return (
    <details className="rt-fields">
      <summary>{heading}</summary>
      <div role="group" aria-label={heading}>
        <div className="pair">
          <Field label="Data rate" unit="Gbps" min={0} max={1e6} step={0.01} {...field('dataGbps')} />
          <Field label="Power" unit="W" min={0} max={1e6} step={0.1} {...field('powerW')} />
        </div>
        <Field label="Resolution or saved display mode" {...field('mode')} />
        <div className="pair">
          <Field
            label="Refresh rate"
            unit="Hz"
            min={0.001}
            step={0.001}
            max={1e6}
            {...field('refreshHz')}
          />
          <Field label="Colour depth" unit="bpc" min={1} max={128} {...field('depthBpc')} />
        </div>
        <Field label="Compression" {...field('compression')} />
        <Field label="Other display conditions" {...field('displayNote')} />
        <p>
          Use one exact configuration, e.g. 3840 × 2160, 144 Hz, 10 bpc and DSC. Leave unknown values
          blank.
        </p>
      </div>
    </details>
  )
}

function Result({ check }: { check: RatingCheck }) {
  return (
    <div className="rt-result">
      <div className="row">
        <b>{check.label}</b>
        <span data-rating={check.verdict}>{verdictText(check)}</span>
      </div>
      <dl>
        <dt>Requested</dt>
        <dd>{check.requested ?? 'Unknown'}</dd>
        {check.values.map(({ label, value }, i) => (
          <Fragment key={i}>
            <dt>{label}</dt>
            <dd>{value ?? 'Unknown'}</dd>
          </Fragment>
        ))}
      </dl>
      {check.evidence.length > 0 && <p>{check.evidence.join(' ')}</p>}
    </div>
  )
}

export function PortRatings({ port, update }: { port: Port; update: (change: Partial<Port>) => void }) {
  return (
    <RatingFields
      heading="Confirmed port ratings"
      values={port.ratings}
      change={(ratings) => update({ ratings })}
    />
  )
}

export function CableRatings({
  p,
  c,
  update,
}: {
  p: Project
  c: Cable
  update: (change: Partial<Cable>) => void
}) {
  const checks = compareRatings(p, c)
  const unknown = checks.filter((check) => !hasValues(check))
  return (
    <section className="rt-section">
      <h3>Requirements &amp; ratings</h3>
      <RatingFields
        heading="Required capabilities"
        values={c.needs}
        change={(needs) => update({ needs })}
      />
      <RatingFields
        heading="Confirmed cable ratings"
        values={c.ratings}
        change={(ratings) => update({ ratings })}
      />
      {checks.filter(hasValues).map((check) => (
        <Result key={check.key} check={check} />
      ))}
      {unknown.length > 0 && (
        <p>Unknown · {unknown.map((check) => check.label.toLowerCase()).join(', ')}.</p>
      )}
      <p>
        Edit ports on each device. USB data requests follow known links to the host. Power and display
        checks cover this cable and its ports. Display entries must match exactly. Protocol support is
        unverified.
      </p>
    </section>
  )
}
