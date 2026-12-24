// The fragment names what is on screen, so Back, reload and links agree.
// Each entry keeps its position to let a refused Back be undone exactly.
export type Place =
  { kind: 'home' | 'draft' } | { kind: 'project'; id: string; revision?: number } | { kind: 'other' }

export const draftHash = '#editor'
export function projectHash(id: string, revision?: number) {
  return '#project/' + encodeURIComponent(id) + (revision ? '/' + revision : '')
}
export function readPlace(hash: string): Place {
  if (!hash || hash === '#') return { kind: 'home' }
  if (hash === draftHash) return { kind: 'draft' }
  const match = hash.match(/^#project\/([\w-]{1,128})(?:\/([1-9]\d{0,9}))?$/)
  if (match) return { kind: 'project', id: match[1], revision: match[2] ? Number(match[2]) : undefined }
  return { kind: 'other' }
}

let at = 0
let shown = ''
const position = () => (history.state as { at?: number } | null)?.at
const url = (hash: string) => hash || location.pathname

export function begin(hash = location.hash) {
  at = position() ?? 0
  shown = hash
  history.replaceState({ at }, '', url(hash))
}
export const showing = () => shown
/** Name the current entry without adding one. */
export function settle(hash: string) {
  at = position() ?? at + 1
  shown = hash
  history.replaceState({ at }, '', url(hash))
}
export function visit(hash: string) {
  if (hash === location.hash) return settle(hash)
  shown = hash
  history.pushState({ at: ++at }, '', url(hash))
}
/** Return to what is on screen after the user declines a browser navigation. */
export function retreat() {
  if (location.hash === shown) return
  const now = position()
  if (now !== undefined && now !== at) history.go(at - now)
  else settle(shown)
}
