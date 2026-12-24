import { useState } from 'react'
import { FolderOpen } from 'lucide-react'
import type { Device, Project } from './model'
import { request, ExpiredSession, type FileRow } from './projectApi'
import { copyEquipment } from './modelList'
import { Glyph } from './ui'
import { plain, unitName } from './units'

export default function SavedEquipment({ p, add }: { p: Project; add: (devices: Device[]) => void }) {
  const [expanded, show] = useState(false)
  const [files, list] = useState<FileRow[]>([])
  const [id, choose] = useState('')
  const [devices, load] = useState<Device[]>([])
  const [selected, select] = useState<string[]>([])
  const [busy, wait] = useState(false)
  const [error, report] = useState('')
  async function read(file?: FileRow) {
    wait(true)
    report('')
    select([])
    load([])
    choose(file?.id ?? '')
    try {
      if (file) {
        const data = await request(
          '/api/projects/' + encodeURIComponent(file.id) + '?revision=' + file.revision,
        )
        load(data.project.devices)
      } else {
        list((await request<{ projects: FileRow[] }>('/api/projects')).projects)
      }
    } catch (e) {
      report(
        e instanceof ExpiredSession
          ? 'Session expired. Close this window and sign in again.'
          : 'Could not open saved equipment. Close this section and try again.',
      )
    } finally {
      wait(false)
    }
  }
  const full = p.devices.length + selected.length > 256
  return (
    <section className="cat">
      <button
        className="outline"
        aria-expanded={expanded}
        disabled={busy}
        onClick={() => {
          if (!expanded) void read()
          show(!expanded)
        }}
      >
        <FolderOpen size={16} />
        Reuse saved equipment
      </button>
      {expanded && (
        <>
          {files.length > 0 && (
            <select
              aria-label="Source project"
              disabled={busy}
              value={id}
              onChange={(e) => void read(files.find((f) => f.id === e.target.value))}
            >
              <option value="" disabled>
                Choose a saved desk…
              </option>
              {files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} · R{f.revision}
                </option>
              ))}
            </select>
          )}
          {busy ? (
            <small role="status">Loading…</small>
          ) : error ? (
            <small role="alert">{error}</small>
          ) : !files.length ? (
            <small>Save a project first to reuse its equipment.</small>
          ) : id && !devices.length ? (
            <small>This desk has no equipment.</small>
          ) : (
            devices.length > 0 && (
              <>
                <small>
                  Copy measurements, ports, ratings and sources. Placement and wiring start fresh.
                </small>
                <div className="saved-list">
                  {devices.map((d) => (
                    <label key={d.id}>
                      <input
                        type="checkbox"
                        checked={selected.includes(d.id)}
                        onChange={(e) =>
                          select(
                            e.target.checked ? [...selected, d.id] : selected.filter((v) => v !== d.id),
                          )
                        }
                      />
                      <Glyph kind={d.kind} size={17} />
                      <span>
                        {d.id} · {d.name}
                        <br />
                        <small>
                          {d.size.map(plain).join(' × ')} {unitName()} · {d.ports.length}{' '}
                          {d.ports.length === 1 ? 'port' : 'ports'}
                        </small>
                      </span>
                    </label>
                  ))}
                </div>
                {full && (
                  <small role="alert">This desk can hold {256 - p.devices.length} more devices.</small>
                )}
                <button
                  className="primary"
                  disabled={!selected.length || full}
                  onClick={() =>
                    add(
                      copyEquipment(
                        p,
                        devices.filter((d) => selected.includes(d.id)),
                      ),
                    )
                  }
                >
                  Add {selected.length || 'selected'} {selected.length === 1 ? 'device' : 'devices'}
                </button>
              </>
            )
          )}
        </>
      )}
    </section>
  )
}
