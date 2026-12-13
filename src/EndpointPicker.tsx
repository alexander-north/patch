import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ArrowUpRight } from 'lucide-react'
import type { End, Project } from './model'
import { endpoints, sameEnd, searchPorts, type EndpointOption } from './ports'
import './ports.css'

type Props = {
  p: Project
  label: string
  value?: End
  other?: End
  cableId?: string
  change: (end: End) => void
  visit?: (device: string) => void
}

export function EndpointPicker({ p, label, value, other, cableId, change, visit }: Props) {
  const uid = useId()
  const options = useMemo(() => endpoints(p, cableId, other), [p, cableId, other])
  const current = options.find((o) => sameEnd(o.end, value))
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [open, show] = useState(false)
  const [query, setQuery] = useState('')
  const [index, highlight] = useState(0)
  const filtered = useMemo(() => (open ? searchPorts(options, query) : []), [options, query, open])
  const count = filtered.filter((o) => !o.disabled).length
  const title = current
    ? current.end.device +
      ' · ' +
      current.name +
      ' · ' +
      current.label +
      ' (' +
      current.end.port +
      ')'
    : ''
  const active = filtered[index]
  function reset() {
    setQuery('')
    highlight(0)
  }
  function choose(row?: EndpointOption) {
    if (!row || row.disabled) return
    input.current?.blur()
    if (!sameEnd(value, row.end)) change(row.end)
  }

  useLayoutEffect(() => {
    if (!open) return
    const node = list.current!
    function position() {
      const target = input.current!
      const rect = target.getBoundingClientRect()
      const width = Math.min(innerWidth - 16, Math.max(rect.width, 315))
      const below = innerHeight - rect.bottom
      const above = below < 220 && rect.top > below
      Object.assign(node.style, {
        left: Math.max(8, Math.min(innerWidth - width - 8, rect.left)) + 'px',
        top: above ? 'auto' : rect.bottom + 4 + 'px',
        bottom: above ? innerHeight - rect.top + 4 + 'px' : 'auto',
        width: width + 'px',
        maxHeight: Math.max(86, Math.min(275, (above ? rect.top : below) - 12)) + 'px',
      })
    }
    position()
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
    }
  }, [open])
  useEffect(() => {
    if (!open) return
    const node = list.current
    const option = node?.children[index] as HTMLElement | undefined
    if (!node || !option) return
    if (option.offsetTop < node.scrollTop) node.scrollTop = option.offsetTop
    else if (option.offsetTop + option.offsetHeight > node.scrollTop + node.clientHeight)
      node.scrollTop = option.offsetTop + option.offsetHeight - node.clientHeight
  }, [open, index, query])

  return (
    <div className="ep-field">
      <div className="ep-title">
        <label htmlFor={uid}>{label}</label>
        {visit && current && (
          <button
            type="button"
            title={'Inspect ' + current.name}
            onClick={() => visit(current.end.device)}
          >
            {current.end.device} / {current.end.port}
            <ArrowUpRight />
          </button>
        )}
      </div>
      <div className="ep-input">
        <input
          id={uid}
          ref={input}
          role="combobox"
          aria-expanded={open}
          autoComplete="off"
          aria-autocomplete="list"
          aria-controls={uid + '-list'}
          aria-activedescendant={open && active && !active.disabled ? uid + '-' + index : undefined}
          title={title}
          value={open ? query : title}
          placeholder={open ? 'Search devices, ports or IDs' : 'Select a port'}
          onFocus={() => {
            reset()
            show(true)
          }}
          onBlur={() => show(false)}
          onChange={(e) => {
            setQuery(e.target.value)
            highlight(0)
            show(true)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              e.currentTarget.blur()
            }
            if (e.key === 'Enter') {
              e.preventDefault()
              choose(active)
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              if (count) highlight((index + (e.key === 'ArrowDown' ? 1 : -1) + count) % count)
            }
          }}
        />
        <ChevronDown size={15} />
      </div>
      {current && visit && (
        <small>
          {current.label} · {current.connector || 'Unknown connector'} · {current.role}
        </small>
      )}
      {open && (
        <div
          role="listbox"
          aria-label={label}
          id={uid + '-list'}
          ref={list}
          className="ep-list"
          onMouseDown={(e) => e.preventDefault()}
        >
          {!filtered.length && <p>No matching ports.</p>}
          {filtered.map((row, i) => (
            <div
              role="option"
              id={uid + '-' + i}
              key={JSON.stringify(row.end)}
              data-highlight={i === index && !row.disabled}
              aria-selected={sameEnd(row.end, value)}
              aria-disabled={!!row.disabled}
              onClick={() => choose(row)}
            >
              <div>
                <b>{row.name}</b> · {row.label}
              </div>
              <small>
                {row.end.device} / {row.end.port} · {row.connector || 'Unknown connector'} ·{' '}
                {row.role}
                {row.disabled && <strong> · {row.disabled}</strong>}
              </small>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
