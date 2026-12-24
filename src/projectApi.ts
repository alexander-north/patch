import { readSampleLabels } from './sampleRatings'
import type { Project } from './model'
export type Saved = { id: string; revision: number; project: Project; historical?: boolean }
export type FileRow = { id: string; revision: number; name: string; updatedAt: string }
export class ExpiredSession extends Error {}
export class MissingProject extends Error {}
export async function request<T = Saved>(path: string, method = 'GET', body?: unknown) {
  const res = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = (await res.json()) as T & { error?: string }
  if (res.status === 401) throw new ExpiredSession()
  if (res.status === 404) throw new MissingProject(data.error)
  if (!res.ok) throw Error(data.error || 'Could not complete the request.')
  if (method === 'GET' && data && typeof data === 'object' && 'project' in data)
    readSampleLabels(data.project as Project)
  return data
}
