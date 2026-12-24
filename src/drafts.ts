import type { Project } from './model'

type TabStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const guestKey = 'patch-guest'
const returnKey = 'patch-return'

export function recoverDraft(
  authReturn: boolean,
  store: TabStorage = sessionStorage,
): Project | undefined {
  const data = store.getItem(authReturn ? returnKey : guestKey)
  if (authReturn) store.removeItem(returnKey)
  if (!data) return
  try {
    const doc = JSON.parse(data) as Project
    if (
      doc?.version === 1 &&
      doc.desk &&
      Array.isArray(doc.devices) &&
      Array.isArray(doc.cables) &&
      doc.diagram
    )
      return doc
  } catch {
    /* Ignore incomplete tab storage. */
  }
}
export function rememberGuest(doc: Project | undefined, store: TabStorage = sessionStorage) {
  if (doc) store.setItem(guestKey, JSON.stringify(doc))
  else store.removeItem(guestKey)
}
export function prepareLogin(doc: Project | undefined, store: TabStorage = sessionStorage) {
  // Write first so a quota error never destroys a recoverable guest draft.
  if (doc) store.setItem(returnKey, JSON.stringify(doc))
  else store.removeItem(returnKey)
  store.removeItem(guestKey)
}
