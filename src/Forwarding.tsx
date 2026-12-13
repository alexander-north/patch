import type { Device, Port } from './model'
import { internalPath, forwardingDevice, usbSocket } from './analysis'
import { Field } from './ui'

export function Forwarding({
  device,
  port,
  update,
}: {
  device: Device
  port: Port
  update: (change: Partial<Port>) => void
}) {
  if (!forwardingDevice(device) || !usbSocket(port) || port.role === 'in') return null
  const path = internalPath(device, port)
  const hosts = device.ports.filter(
    (other) => other !== port && usbSocket(other) && other.role !== 'out',
  )
  if (!hosts.length) return <p>Add a USB host input to trace this port upstream.</p>
  return (
    <details>
      <summary>USB path to host{path ? ' · ' + path.upstream : ''}</summary>
      <label className="field">
        Upstream port
        <select
          value={path?.upstream ?? ''}
          onChange={(e) => update({ forwardsTo: e.target.value ? { port: e.target.value } : null })}
        >
          <option value="">No confirmed path</option>
          {hosts.map((host) => (
            <option key={host.id} value={host.id}>
              {host.name} · {host.id}
            </option>
          ))}
        </select>
      </label>
      {path && (
        <Field
          label="Internal hub stages"
          min={device.kind === 'hub' ? 1 : 0}
          max={128}
          allowBlank
          unit="hubs"
          value={path.hubStages ?? ''}
          commit={(s) =>
            update({ forwardsTo: { port: path.upstream, ...(s ? { hubStages: Math.round(+s) } : {}) } })
          }
        />
      )}
      <p>
        {path && port.forwardsTo === undefined ? 'Generic template. ' : ''}Only enter a documented count.
        Leave blank to show the known minimum in Schematic.
      </p>
    </details>
  )
}
