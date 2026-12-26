import { memo, useMemo } from 'react'
import { empty, stock as part } from './example'
import type { Kind, Project } from './model'
import { projection } from './drawing'
import { stock } from './stock'
import { Drawing } from './Workspace'

// Previews use the same geometry, lighting and cable occlusion as the editor.
export const DeskPreview = memo(function DeskPreview({
  project,
  travel = false,
}: {
  project: Project
  travel?: boolean
}) {
  const width = 520,
    height = 320
  const fit = useMemo(() => ({ ...project, workspace: undefined }), [project])
  const camera = projection(
    fit,
    'Perspective',
    width,
    height,
    travel ? { zoom: 1.09, pan: [0, 8] } : undefined,
    !travel,
  )
  return (
    <svg viewBox="0 0 520 320" aria-hidden="true" className="desk-art">
      <Drawing
        {...{ project, camera, width, height }}
        solids={stock(project)}
        view="Perspective"
        preview
        xray={false}
        selected={travel ? 'C01' : ''}
      />
    </svg>
  )
})

export const PartPreview = memo(function PartPreview({ kind }: { kind: Kind }) {
  const project = empty()
  const device = part(kind, 'sample')
  if (kind === 'monitor') device.at[1] = 80
  project.devices = [device]
  project.workspace = {
    layout: 'single',
    focus: null,
    views: ['Perspective'],
    xray: false,
    selected: '',
    hidden: ['desk'],
  }
  const width = 220,
    height = 180
  const camera = projection(project, 'Perspective', width, height, { zoom: 1.16, pan: [0, 0] }, true)
  return (
    <svg viewBox="0 0 220 180" aria-hidden="true">
      <Drawing
        {...{ project, camera, width, height }}
        solids={stock(project).filter((s) => s.id !== 'desk')}
        view="Perspective"
        hidden={['desk']}
        preview
        xray={false}
        selected=""
      />
    </svg>
  )
})
