import type { Project } from './model'
import { readSampleLabels } from './sampleRatings'

const format = 'patch-desk'
export const MAX_FILE = 1024 * 1024

/** Copy only document fields. Account, project and revision identity never leave the app. */
export function serializeDesk(p: Project) {
  const { version, name, desk, devices, cables, diagram, workspace } = p
  return JSON.stringify({
    format,
    project: { version, name, desk, devices, cables, diagram, workspace },
  })
}
export function deskFilename(name: string) {
  const base = name
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return (base || 'desk') + '.patch.json'
}

const unreadable = 'This is not a Patch desk file.'
export async function parseDesk(text: string): Promise<Project> {
  if (new TextEncoder().encode(text).length > MAX_FILE) throw new Error('Desk files can be up to 1 MB.')
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error(unreadable)
  }
  if (!data || typeof data !== 'object' || !('format' in data) || data.format !== format)
    throw new Error(unreadable)
  // The validator is only needed here, so keep it out of the first download.
  const [{ config }, { projectSchema }] = await Promise.all([import('zod'), import('../worker/project')])
  // The site policy forbids the generated code zod would otherwise try to use.
  config({ jitless: true })
  const parsed = projectSchema.safeParse('project' in data ? data.project : undefined)
  if (!parsed.success) {
    const where = parsed.error.issues[0]?.path.join('.')
    throw new Error(
      'This desk file has missing or invalid details' +
        (where ? ' at ' + where : '') +
        '. Nothing changed.',
    )
  }
  return readSampleLabels(parsed.data)
}

export async function openDesk(file: File) {
  if (file.size > MAX_FILE) throw new Error('Desk files can be up to 1 MB.')
  return parseDesk(await file.text())
}
export function downloadDesk(p: Project) {
  const href = URL.createObjectURL(new Blob([serializeDesk(p)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = href
  link.download = deskFilename(p.name)
  link.click()
  setTimeout(() => URL.revokeObjectURL(href), 10000)
}
