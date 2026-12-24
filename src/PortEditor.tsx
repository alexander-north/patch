import { useState } from 'react'
import type { Device, Port } from './model'
import { connectorGroups, newPort, defaultLabel } from './ports'
import { Field, Modal, Vector } from './ui'
import { PortRatings } from './Ratings'
import { unitName } from './units'
import './ports.css'

type Editor = { port: Port; update: (change: Partial<Port>) => void }
const known = Object.values(connectorGroups).flat()
export function PortOptions({ port, update, draft = false }: Editor & { draft?: boolean }) {
  const [custom, setCustom] = useState(false)
  const other = custom || (!!port.connector && !known.includes(port.connector))
  return (
    <>
      <label className="field">
        Connector
        <select
          value={other ? 'custom' : port.connector}
          onChange={(e) => {
            const value = e.target.value
            setCustom(value === 'custom')
            if (value !== 'custom') {
              const rename = !!port.name && port.name === port.connector && !!value
              update({
                connector: value,
                ...(rename ? { name: value } : {}),
                ...(value !== port.connector && port.ratings?.sample ? { ratings: undefined } : {}),
              })
            }
          }}
        >
          <option value="">Unknown</option>
          {Object.entries(connectorGroups).map(([group, items]) => (
            <optgroup key={group} label={group}>
              {items.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </optgroup>
          ))}
          <option value="custom">Custom…</option>
        </select>
      </label>
      {other &&
        (draft ? (
          <CustomConnector port={port} update={update} />
        ) : (
          <Field
            label="Custom connector"
            value={port.connector}
            allowBlank
            commit={(connector) =>
              update({ connector, ...(port.ratings?.sample ? { ratings: undefined } : {}) })
            }
          />
        ))}
      <label className="field">
        Role
        <select value={port.role} onChange={(e) => update({ role: e.target.value as Port['role'] })}>
          <option value="unknown">Unknown</option>
          <option value="in">Input</option>
          <option value="out">Output</option>
          <option value="both">Bidirectional</option>
        </select>
      </label>
      {/^USB/i.test(port.connector) && (
        <label className="field">
          Set a USB value
          <select
            value=""
            onChange={(e) => {
              const [key, value] = e.target.value.split(':')
              if (value) update({ ratings: { ...port.ratings, [key]: Number(value) } })
            }}
          >
            <option value="">Choose only if verified…</option>
            <optgroup label="Data rate">
              {[0.48, 5, 10, 20, 40, 80].map((n) => (
                <option key={n} value={'dataGbps:' + n}>
                  {n} Gbps
                </option>
              ))}
            </optgroup>
            <optgroup label="Power">
              {[15, 27, 45, 60, 65, 90, 100, 140, 180, 240].map((n) => (
                <option key={n} value={'powerW:' + n}>
                  {n} W
                </option>
              ))}
            </optgroup>
          </select>
        </label>
      )}
      {(port.ratings?.dataGbps != null || port.ratings?.powerW != null) && (
        <p className="ep-ratings" role="status">
          {[
            port.ratings.dataGbps != null ? port.ratings.dataGbps + ' Gbps' : null,
            port.ratings.powerW != null ? port.ratings.powerW + ' W' : null,
          ]
            .filter(Boolean)
            .join(' · ')}{' '}
          · Check ratings after connector changes.
        </p>
      )}
    </>
  )
}

function CustomConnector({ port, update }: Editor) {
  return (
    <label className="field">
      Custom connector
      <input
        value={port.connector}
        maxLength={128}
        placeholder="Enter connector name"
        onChange={(e) => update({ connector: e.target.value })}
      />
    </label>
  )
}

export function AddPort({
  device,
  save,
  close,
}: {
  device: Device
  save: (port: Port) => void
  close: () => void
}) {
  const [port, set] = useState(() => newPort(device))
  const update = (change: Partial<Port>) => set((p) => ({ ...p, ...change }))
  const fallback = defaultLabel(device, port.connector)
  return (
    <Modal title={'Add port to ' + device.name} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save({ ...port, name: port.name.trim() || fallback, connector: port.connector.trim() })
        }}
        onKeyDown={(e) => {
          e.stopPropagation()
          if ((e.ctrlKey || e.metaKey) && ['s', 'p'].includes(e.key.toLowerCase())) e.preventDefault()
        }}
      >
        <p>
          {device.id} / {port.id} · Leave unknown ratings blank. The connector alone sets no
          capabilities.
        </p>
        <PortOptions port={port} update={update} draft />
        <label className="field">
          Label
          <input
            value={port.name}
            placeholder={fallback}
            maxLength={128}
            onChange={(e) => update({ name: e.target.value })}
          />
        </label>
        <h3>Local position · {unitName()}</h3>
        <Vector value={port.at} commit={(at) => update({ at })} />
        <PortRatings port={port} update={update} />
        <div className="row ep-actions">
          <button type="button" className="outline" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="primary">
            Add port
          </button>
        </div>
      </form>
    </Modal>
  )
}
