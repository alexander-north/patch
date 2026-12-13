import { useState } from 'react'
import { Check, ExternalLink, Search } from 'lucide-react'
import { kinds } from './example'
import {
  inferKind,
  suggestedSize,
  makeDevices,
  parseModels,
  prototypeFor,
  validMeasurements,
  type ModelRow,
} from './modelList'
import type { Device, Kind, Project } from './model'
import './catalogue.css'

type Props = { p: Project; add: (devices: Device[]) => void; signedIn: boolean }
type Match = { title: string; url: string; excerpt: string }

function Review({
  row,
  update,
  signedIn,
}: {
  row: ModelRow
  update: (row: ModelRow) => void
  signedIn: boolean
}) {
  const [results, setResults] = useState<Match[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const template = prototypeFor(row)
  async function search() {
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch('/api/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: row.name }),
      })
      const body = (await response.json()) as {
        results: Match[]
        error?: string
      }
      if (!response.ok) {
        setMessage(
          body.error || 'Search is unavailable. Enter dimensions below.',
        )
        return
      }
      setResults(body.results)
      setMessage(
        body.results.length
          ? 'Check the exact model and variant before attaching a source.'
          : 'No manufacturer page found. Choose a type and add measurements manually.',
      )
    } catch {
      setMessage('Search is unavailable. You can still add this device.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="cat-item" aria-label={row.name}>
      <div className="row">
        <strong>
          {row.count} × {row.name}
        </strong>
        <select
          aria-label={'Equipment type for ' + row.name}
          value={row.kind ?? ''}
          onChange={(e) =>
            update({
              ...row,
              kind: e.target.value as Kind,
              measurements: ['', '', ''],
            })
          }
        >
          <option value="" disabled>
            Choose type
          </option>
          {Object.entries(kinds).map(([kind, name]) => (
            <option key={kind} value={kind}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className="row">
        <small>
          {row.existing && template === row.existing
            ? 'Using this project’s profile'
            : template
              ? 'Generic shape · approximate ports'
              : 'Choose a shape to continue'}
        </small>
        {signedIn && !results.length && (
          <button type="button" onClick={search} disabled={busy}>
            <Search size={13} />
            {busy ? 'Searching…' : 'Find specs'}
          </button>
        )}
      </div>
      {message && <small role="status">{message}</small>}
      {results.map((match) => {
        const size = suggestedSize(match.excerpt)
        return (
          <div className="cat-source" key={match.url}>
            <div className="row">
              <a href={match.url} target="_blank" rel="noopener noreferrer">
                {match.title} <ExternalLink size={12} />
              </a>
              <button
                type="button"
                aria-pressed={row.source === match.url}
                onClick={() => {
                  if (row.source === match.url)
                    update({ ...row, source: undefined })
                  else
                    update({
                      ...row,
                      kind: row.kind ?? inferKind(match.title),
                      source: match.url,
                    })
                }}
              >
                {row.source === match.url ? (
                  <>
                    <Check size={13} />
                    Attached
                  </>
                ) : (
                  'Attach'
                )}
              </button>
            </div>
            <small>
              {new URL(match.url).hostname}
              {match.excerpt ? ' · ' + match.excerpt : ''}
            </small>
            {size && template && (
              <div>
                <button
                  type="button"
                  onClick={() =>
                    update({
                      ...row,
                      source: match.url,
                      measurements: [
                        String(size[0]),
                        String(size[1]),
                        String(size[2]),
                      ],
                    })
                  }
                >
                  Use {size.join(' × ')} mm and attach
                </button>
              </div>
            )}
          </div>
        )
      })}
      {template && (
        <div className="cat-measures">
          {['Width', 'Height', 'Depth'].map((label, i) => (
            <label key={label}>
              {label} (mm)
              <input
                type="number"
                min="0.01"
                step="any"
                max="100000"
                placeholder={'~' + Math.round(template.size[i])}
                value={row.measurements[i]}
                onChange={(e) => {
                  const measurements: ModelRow['measurements'] = [
                    ...row.measurements,
                  ]
                  measurements[i] = e.target.value
                  update({ ...row, measurements })
                }}
              />
            </label>
          ))}
        </div>
      )}
      {!validMeasurements(row) && (
        <small role="alert">Use positive dimensions up to 100,000 mm.</small>
      )}
    </section>
  )
}

export default function Catalogue({ p, add, signedIn }: Props) {
  const [input, setInput] = useState('')
  const [rows, setRows] = useState<ModelRow[]>([])
  const [error, setError] = useState('')
  const count = rows.reduce((sum, item) => sum + item.count, 0)
  function review() {
    try {
      setRows(parseModels(input, p))
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <div className="cat">
      <div className="row">
        <strong>{count ? 'Review equipment' : 'Add by model'}</strong>
        {count > 0 && (
          <button type="button" onClick={() => setRows([])}>
            Edit list
          </button>
        )}
      </div>
      {count === 0 ? (
        <>
          <textarea
            value={input}
            onChange={(e) => {
              setInput(e.target.value)
              setError('')
            }}
            rows={3}
            maxLength={4096}
            aria-label="Model names, one per line"
            placeholder={'2 × Dell S2721QS\nLogitech MX Master 3S'}
          />
          <div className="row">
            <small>One model per line. Use 2 × for a pair.</small>
            <button type="button" onClick={review} disabled={!input.trim()}>
              Review list
            </button>
          </div>
          {error && <small role="alert">{error}</small>}
        </>
      ) : (
        <>
          <small>
            {signedIn
              ? '“Find specs” sends one model name to Perplexity. Five new searches daily.'
              : 'Sign in for manufacturer search or enter dimensions manually.'}{' '}
            Leave measurements blank to keep the suggested size. Port
            capabilities remain unverified.
          </small>
          {rows.map((row, i) => (
            <Review
              key={row.name}
              row={row}
              signedIn={signedIn}
              update={(next) =>
                setRows((items) =>
                  items.map((item, index) => (index === i ? next : item)),
                )
              }
            />
          ))}
          <button
            type="button"
            className="primary"
            disabled={rows.some((r) => !r.kind || !validMeasurements(r))}
            onClick={() => add(makeDevices(p, rows))}
          >
            Add {count} {count === 1 ? 'device' : 'devices'}
          </button>
        </>
      )}
    </div>
  )
}
