import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Handle,
  Position,
  Controls,
  BaseEdge,
  ConnectionMode,
  getBezierPath,
  useUpdateNodeInternals,
} from '@xyflow/react'
import type { Node, NodeProps, Edge, EdgeProps, ReactFlowInstance } from '@xyflow/react'
import {
  Box,
  Cable as CableIcon,
  Keyboard,
  Laptop,
  Monitor,
  Mouse,
  Network,
  PcCase,
  Plug,
  PlugZap,
  Speaker,
  Usb,
  Route,
  Unplug,
} from 'lucide-react'
import { analyze, resolveEnd } from './analysis'
import type { Device, End, Project } from './model'
import {
  SYMBOL_WIDTH,
  HEADER_HEIGHT,
  PORT_PITCH,
  emphasis,
  layout,
  moveSymbols,
  onLeft,
  portY,
  socketKey,
  socketUses,
} from './diagram'
import type { SymbolNode, SocketUse } from './diagram'
import '@xyflow/react/style.css'
import './schematic.css'

type SchematicProps = {
  p: Project
  edit: (p: Project, transient?: boolean) => void
  selected: string
  select: (id: string) => void
  connect: (from: End, to: End) => void
}
type SymbolData = {
  symbol: SymbolNode
  occupied: Map<string, SocketUse>
  related: boolean
  moveEnd?: (end: End) => void
  allowed?: Set<string>
}
type DiagramNode = Node<SymbolData, 'equipment'>
type DiagramEdge = Edge<{ related: boolean; conflict: boolean }, 'cable'>
type Flow = ReactFlowInstance<DiagramNode, DiagramEdge>
const icons = {
  monitor: Monitor,
  keyboard: Keyboard,
  mouse: Mouse,
  laptop: Laptop,
  hub: Network,
  dock: Usb,
  tower: PcCase,
  speaker: Speaker,
  strip: PlugZap,
  outlet: Plug,
  box: Box,
  tray: CableIcon,
  arm: Monitor,
}
const limit = (s: string, len: number) => (s.length > len ? s.slice(0, len - 1) + '…' : s)
const position = (d: Device, i: number) => (onLeft(d, d.ports[i]) ? Position.Left : Position.Right)
const fitOptions = { padding: { top: '24px', bottom: '54px', x: '28px' }, maxZoom: 1.2 } as const

function SymbolDrawing({ symbol, occupied, related, selected }: SymbolData & { selected?: boolean }) {
  const { device: d, height } = symbol
  const Icon = icons[d.kind]
  const w = SYMBOL_WIDTH
  return (
    <svg
      className="sg-symbol"
      width={w}
      height={height}
      viewBox={'0 0 ' + w + ' ' + height}
      overflow="visible"
    >
      <title>{d.id + ' · ' + d.name}</title>
      <rect
        x="0"
        y="0"
        width={w}
        height={height}
        rx="7"
        fill="var(--panel)"
        stroke={selected || related ? 'var(--sg-accent)' : 'var(--secondary, #50504c)'}
        strokeWidth={selected ? 3 : 1.5}
      />
      <Icon x={15} y={15} width={28} height={28} size={28} strokeWidth={1.4} />
      <text
        x="54"
        y="21"
        className="sg-mono"
        fontSize="12"
        fill={selected ? 'var(--sg-accent)' : 'var(--secondary, #66655e)'}
      >
        {d.id}
      </text>
      <text fill="currentColor" x="54" y="41" fontSize="15" fontWeight="600">
        {limit(d.name, 18)}
      </text>
      <line x1="0" y1={HEADER_HEIGHT} x2={w} y2={HEADER_HEIGHT} stroke="var(--muted-border, #b7b7b0)" />
      {d.ports.map((port, i) => {
        const use = occupied.get(socketKey({ device: d.id, port: port.id }))
        const left = onLeft(d, port)
        const y = portY(i)
        const ink = use?.active ? 'var(--sg-accent)' : 'var(--secondary, #3f4843)'
        const role = { in: 'IN', out: 'OUT', both: 'I/O', unknown: '?' }[port.role]
        return (
          <g key={port.id} transform={'translate(0 ' + y + ')'} fill={ink}>
            <title>
              {port.name + ' · ' + port.connector + ' · ' + role + (use ? ' · ' + use.id : '')}
            </title>
            {i > 0 && (
              <path d={'M12 ' + -PORT_PITCH / 2 + ' h' + (w - 24)} stroke="var(--line, #e3e2db)" />
            )}
            <text
              x={left ? 15 : w - 15}
              y="5"
              fontSize="14"
              textAnchor={left ? 'start' : 'end'}
              fontWeight={use ? 550 : 400}
            >
              {limit(port.name || port.connector, 16)}
            </text>
            <text
              x={left ? w - 15 : 15}
              y="4"
              fontSize="12"
              className="sg-mono"
              textAnchor={left ? 'end' : 'start'}
            >
              {use ? (use.conflict ? '! ' : '') + use.id : role}
            </text>
            <circle
              cx={left ? 0 : w}
              cy="0"
              r="6.5"
              fill="var(--panel)"
              stroke={ink}
              strokeWidth="1.7"
            />
            {use && <circle cx={left ? 0 : w} cy="0" r="3.6" fill={ink} />}
          </g>
        )
      })}
    </svg>
  )
}

function Equipment({ data, id, selected }: NodeProps<DiagramNode>) {
  const d = data.symbol.device
  const update = useUpdateNodeInternals()
  const portSignature = d.ports.map((p) => p.id + ':' + p.role).join('|')
  useEffect(() => {
    update(id)
  }, [id, portSignature, update])
  return (
    <>
      <SymbolDrawing {...data} selected={selected} />
      {d.ports.map((port, i) => {
        const end = { device: id, port: port.id }
        const use = data.occupied.get(socketKey(end))
        const hint = d.name + ' · ' + port.name + ' · ' + (use ? 'Used by ' + use.id : 'Free')
        const style = { top: portY(i) }
        const side = position(d, i)
        if (data.moveEnd && !use && data.allowed?.has(socketKey(end)))
          return (
            <button
              type="button"
              key={port.id}
              className={'nodrag nopan sg-target ' + side}
              style={style}
              title={'Move cable to ' + hint}
              aria-label={'Move cable to ' + hint}
              onClick={(e) => {
                e.stopPropagation()
                data.moveEnd?.(end)
              }}
            />
          )
        return (
          <Handle
            key={port.id}
            id={port.id}
            type="source"
            position={side}
            isConnectable={!use && !data.moveEnd}
            isConnectableStart={!use && !data.moveEnd}
            isConnectableEnd={!use && !data.moveEnd}
            style={style}
            title={hint}
            aria-label={hint}
          />
        )
      })}
    </>
  )
}

function CableDrawing(props: EdgeProps<DiagramEdge>) {
  const [path, x, y] = getBezierPath(props)
  const active = props.selected || props.data?.related
  const color = active ? 'var(--sg-accent)' : 'var(--secondary, #50504c)'
  return (
    <BaseEdge
      id={props.id}
      path={path}
      labelX={x}
      labelY={y}
      style={{
        stroke: color,
        strokeWidth: active ? 3.6 : 2,
        strokeDasharray: props.data?.conflict ? '7 4' : undefined,
      }}
      label={(props.data?.conflict ? '! ' : '') + props.id}
      labelShowBg
      labelBgPadding={[8, 5]}
      labelBgBorderRadius={4}
      labelBgStyle={{ fill: 'var(--panel)', stroke: color, strokeWidth: active ? 2 : 1 }}
      labelStyle={{ fill: color, fontFamily: 'IBM Plex Mono,monospace', fontSize: 14, fontWeight: 500 }}
    />
  )
}

const nodeTypes = { equipment: Equipment }
const edgeTypes = { cable: CableDrawing }

export default function Schematic({ p, edit, selected, select, connect }: SchematicProps) {
  const [flow, setFlow] = useState<Flow>()
  const [pending, setPending] = useState<{ id: string; side: 'from' | 'to' }>()
  const cable = p.cables.find((c) => c.id === selected)
  const moving = pending && pending.id === cable?.id ? pending.side : undefined
  const focus = useMemo(() => emphasis(p, selected), [p, selected])
  const occupied = useMemo(() => socketUses(p, focus.cables), [p, focus])
  const symbols = useMemo(() => layout(p), [p])
  const shape = symbols.map((s) => s.device.id).join('|')
  useEffect(() => {
    setPending(undefined)
  }, [selected, shape])
  useEffect(() => {
    if (!flow) return
    const frame = requestAnimationFrame(() => void flow.fitView(fitOptions))
    return () => cancelAnimationFrame(frame)
  }, [flow, shape])
  // Follow panel and window changes until the user chooses their own view.
  const board = useRef<HTMLDivElement>(null)
  const placed = useRef(false)
  useEffect(() => {
    if (!flow || !board.current) return
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      if (!placed.current) frame = requestAnimationFrame(() => void flow.fitView(fitOptions))
    })
    observer.observe(board.current)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [flow])

  const moveEnd =
    moving && cable
      ? (end: End) => {
          edit({ ...p, cables: p.cables.map((c) => (c.id === cable.id ? { ...c, [moving]: end } : c)) })
          setPending(undefined)
        }
      : undefined
  const allowed = new Set<string>()
  if (moving && cable)
    for (const d of p.devices) {
      if (d.id === cable[moving === 'from' ? 'to' : 'from'].device) continue
      for (const port of d.ports) {
        const end = { device: d.id, port: port.id }
        if (analyze(p, { ...cable, [moving]: end }).status !== 'conflict') allowed.add(socketKey(end))
      }
    }
  const nodes: DiagramNode[] = symbols.map((symbol) => ({
    id: symbol.device.id,
    type: 'equipment',
    className: p.workspace?.hidden?.includes(symbol.device.id) ? 'ghost-symbol' : undefined,
    position: { x: symbol.x, y: symbol.y },
    width: SYMBOL_WIDTH,
    height: symbol.height,
    selected: symbol.device.id === selected,
    data: { symbol, occupied, related: focus.devices.has(symbol.device.id), moveEnd, allowed },
    ariaLabel: symbol.device.id + ' · ' + symbol.device.name,
  }))
  const edges: DiagramEdge[] = p.cables
    .filter((c) => resolveEnd(p, c.from).port && resolveEnd(p, c.to).port)
    .map((c) => ({
      id: c.id,
      type: 'cable',
      className: p.workspace?.hidden?.includes(c.id) ? 'ghost-wire' : undefined,
      source: c.from.device,
      sourceHandle: c.from.port,
      target: c.to.device,
      targetHandle: c.to.port,
      selected: c.id === selected,
      ariaLabel: c.id + ' · ' + c.name,
      data: { related: focus.cables.has(c.id), conflict: analyze(p, c).status === 'conflict' },
    }))
  return (
    <div className="sg-board">
      <div className="sg-canvas" ref={board}>
        <ReactFlow<DiagramNode, DiagramEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView
          fitViewOptions={fitOptions}
          minZoom={0.12}
          maxZoom={2.5}
          snapToGrid
          snapGrid={[10, 10]}
          deleteKeyCode={null}
          multiSelectionKeyCode={null}
          selectionKeyCode={null}
          onInit={setFlow}
          onMoveStart={(event) => {
            if (event) placed.current = true
          }}
          onNodesChange={(changes) => {
            const moves = changes.getByType('position')
            if (moves.length)
              edit(
                moveSymbols(p, moves),
                moves.some((m) => m.dragging),
              )
            const picked = changes.getByType('select').find((s) => s.selected)
            if (picked) select(picked.id)
          }}
          onEdgesChange={(changes) => {
            const picked = changes.getByType('select').find((s) => s.selected)
            if (picked) select(picked.id)
          }}
          onNodeClick={(_, n) => select(n.id)}
          onEdgeClick={(_, e) => select(e.id)}
          onPaneClick={() => {
            setPending(undefined)
            select('')
          }}
          connectionMode={ConnectionMode.Loose}
          onConnect={({ source, sourceHandle, target, targetHandle }) => {
            if (sourceHandle && targetHandle && source !== target)
              connect({ device: source, port: sourceHandle }, { device: target, port: targetHandle })
          }}
          isValidConnection={(link) => link.source !== link.target}
        >
          <Background
            id="fine"
            variant={BackgroundVariant.Lines}
            gap={20}
            color="var(--grid-small, #e3e3da)"
            lineWidth={0.7}
          />
          <Background
            id="major"
            variant={BackgroundVariant.Lines}
            gap={100}
            color="var(--grid-large, #d0d1c8)"
            lineWidth={0.8}
          />
          <Controls
            orientation="horizontal"
            showInteractive={false}
            fitViewOptions={fitOptions}
            onFitView={() => (placed.current = false)}
          />
        </ReactFlow>
        {!nodes.length && <p className="sg-empty">Add a device with ports to start wiring.</p>}
      </div>
      <div className="sg-info">
        {moving && cable ? (
          <>
            <span role="status">
              {allowed.size
                ? 'Choose a highlighted port to replace ' +
                  cable[moving].device +
                  ' / ' +
                  cable[moving].port +
                  ' on ' +
                  cable.id +
                  '.'
                : 'No free port with a suitable direction. Add or edit equipment first.'}
            </span>
            <button type="button" onClick={() => setPending(undefined)}>
              Cancel
            </button>
          </>
        ) : (
          <>
            {focus.message.startsWith('Disconnect ') ? <Unplug size={16} /> : <Route size={16} />}
            <span role="status">
              {focus.message ||
                'Drag between empty ports to connect. Moving symbols only changes this diagram.'}
            </span>
            {cable && (
              <div className="sg-rewire">
                {(['from', 'to'] as const).map((side) => (
                  <button
                    type="button"
                    key={side}
                    onClick={() => setPending({ id: selected, side })}
                    title={'Move ' + cable.id + ' to a different port'}
                  >
                    Move {cable[side].device} / {cable[side].port}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function endpointXY(symbols: SymbolNode[], end: End) {
  const s = symbols.find((s) => s.device.id === end.device)
  if (!s) return
  const i = s.device.ports.findIndex((port) => port.id === end.port)
  if (i < 0) return
  const side = position(s.device, i)
  return { x: s.x + (side === Position.Left ? -7 : SYMBOL_WIDTH + 7), y: s.y + portY(i), side }
}

/** The print map reuses the exact symbol positions and port rows, without the editor surface. */
export function WiringSheet({ project, revision }: { project: Project; revision?: number }) {
  const symbols = layout(project)
  const occupied = socketUses(project, new Set())
  const lines = project.cables.flatMap((c) => {
    const a = endpointXY(symbols, c.from),
      b = endpointXY(symbols, c.to)
    if (!a || !b) return []
    const [path, x, y] = getBezierPath({
      sourceX: a.x,
      sourceY: a.y,
      sourcePosition: a.side,
      targetX: b.x,
      targetY: b.y,
      targetPosition: b.side,
    })
    return [{ path, x, y, id: c.id, conflict: analyze(project, c).status === 'conflict' }]
  })
  const xs = [
    ...symbols.flatMap((s) => [s.x, s.x + SYMBOL_WIDTH]),
    ...lines.flatMap((l) => [l.x - 30, l.x + 30]),
  ]
  const ys = [
    ...symbols.flatMap((s) => [s.y, s.y + s.height]),
    ...lines.flatMap((l) => [l.y - 16, l.y + 16]),
  ]
  const x = Math.min(...xs) - 28,
    y = Math.min(...ys) - 28
  const bounds = [x, y, Math.max(...xs) - x + 28, Math.max(...ys) - y + 28]
  function endpoint(end: End) {
    const { device, port } = resolveEnd(project, end)
    return end.device + ' / ' + end.port + ' · ' + (device?.name ?? '?') + ' · ' + (port?.name ?? '?')
  }
  return (
    <section className="sg-sheet">
      <div className="sg-heading">
        <div>
          <span>Patch / {project.name}</span>
          <h2>Wiring map</h2>
        </div>
        <span>{revision ? 'Rev ' + revision : 'Draft'}</span>
      </div>
      {symbols.length > 0 && (
        <svg
          className="sg-map"
          viewBox={bounds.join(' ')}
          role="img"
          aria-label={'Wiring map for ' + project.name}
        >
          {lines.map(({ path, x, y, id, conflict }) => (
            <g key={id}>
              <path
                d={path}
                stroke="currentColor"
                strokeWidth={2.6}
                fill="none"
                strokeDasharray={conflict ? '7 4' : undefined}
              />
              <rect
                x={x - 26}
                y={y - 14}
                width={52}
                height={28}
                rx={4}
                fill="var(--field-bg, white)"
                stroke="currentColor"
              />
              <text x={x} y={y + 5} textAnchor="middle" className="sg-mono" fontSize="15">
                {(conflict ? '! ' : '') + id}
              </text>
            </g>
          ))}
          {symbols.map((s) => (
            <g key={s.device.id} transform={'translate(' + s.x + ' ' + s.y + ')'}>
              <SymbolDrawing symbol={s} occupied={occupied} related={false} />
            </g>
          ))}
        </svg>
      )}
      {project.cables.length ? (
        <table>
          <thead>
            <tr>
              <th>Cable</th>
              <th>First end</th>
              <th>Second end</th>
            </tr>
          </thead>
          <tbody>
            {project.cables.map((c) => (
              <tr key={c.id}>
                <td className="sg-mono">{c.id}</td>
                <td>{endpoint(c.from)}</td>
                <td>{endpoint(c.to)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>No cables connected.</p>
      )}
      <p>
        Filled ports are occupied. A dashed link marked ! indicates a port conflict. Diagram distances
        are illustrative.
      </p>
    </section>
  )
}
