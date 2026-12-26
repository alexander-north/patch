import { useState } from 'react'
import type { Device, Port, Vec } from './model'
import { Field, Vector } from './ui'
import { unitName } from './units'
import { onFace, facePosition, faces, type FaceName } from './portFace'

export function PortPosition({
  device,
  port,
  commit,
}: {
  device: Device
  port: Port
  commit: (at: Vec) => void
}) {
  const { size } = device
  const [preferred, prefer] = useState<FaceName>()
  const position = (f: FaceName) => facePosition(f, size, port.at)
  const face =
    preferred && position(preferred).inside ? preferred : faces.find((f) => position(f).inside)
  const [manual, setManual] = useState(false)
  const pos = face && position(face)
  const fine = (n: number) => Math.round(n * 100) / 100
  return (
    <div className="port-location">
      <label className="field">
        Socket position
        <select
          value={manual ? '' : (face ?? '')}
          onChange={(e) => {
            const next = e.target.value as FaceName
            setManual(!next)
            if (next) {
              prefer(next)
              const { width, height, inside } = position(next)
              if (!inside) commit(onFace(next, size, width / 2, height / 2))
            }
          }}
        >
          <option value="">Local coordinates</option>
          {faces.map((f) => (
            <option key={f} value={f}>
              {f} face
            </option>
          ))}
        </select>
      </label>
      {!manual && face && pos ? (
        <>
          <div
            className="socket-map"
            style={{ aspectRatio: String(Math.max(1.6, Math.min(5, pos.width / pos.height))) }}
            title="Click to place the socket. Diagram scaled to fit."
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
              const y = Math.max(0, Math.min(1, (rect.bottom - e.clientY) / rect.height))
              commit(
                onFace(
                  face,
                  size,
                  Math.min(pos.width, fine(pos.width * x)),
                  Math.min(pos.height, fine(pos.height * y)),
                ),
              )
            }}
          >
            {device.ports.map((other) => {
              const pt = facePosition(face, size, other.at)
              if (!pt.inside || other.id === port.id) return null
              return (
                <span
                  key={other.id}
                  style={{ left: (pt.u / pt.width) * 100 + '%', bottom: (pt.v / pt.height) * 100 + '%' }}
                  title={other.name}
                />
              )
            })}
            <b
              style={{ left: (pos.u / pos.width) * 100 + '%', bottom: (pos.v / pos.height) * 100 + '%' }}
            />
          </div>
          <div className="pair">
            <Field
              label="From left"
              min={0}
              max={pos.width}
              value={fine(pos.u)}
              scale="size"
              commit={(s) => commit(onFace(face, size, +s, pos.v))}
            />
            <Field
              label="From bottom"
              min={0}
              max={pos.height}
              value={fine(pos.v)}
              scale="size"
              commit={(s) => commit(onFace(face, size, pos.u, +s))}
            />
          </div>
          <p>
            Looking at the {face.toLowerCase()} from outside. Click to place or enter distances to the
            socket centre.
          </p>
        </>
      ) : (
        <>
          <h3>Local position · {unitName()}</h3>
          <Vector value={port.at} commit={commit} />
        </>
      )}
    </div>
  )
}
