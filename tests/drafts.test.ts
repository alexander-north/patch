import assert from 'node:assert/strict'
import test from 'node:test'
import { example } from '../src/example'
import { recoverDraft, rememberGuest, prepareLogin } from '../src/drafts'

function tab() {
  const data = new Map<string, string>()
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v)
    },
    removeItem: (k: string) => {
      data.delete(k)
    },
  }
}
test('guest edits survive a reload only in the same tab and sign-in consumes the snapshot once', () => {
  const storage = tab()
  const doc = example()
  doc.desk.height = 1220
  doc.cables[0].length = 3000
  rememberGuest(doc, storage)
  assert.deepEqual(recoverDraft(false, storage), doc)
  assert.equal(recoverDraft(false, tab()), undefined)
  prepareLogin(doc, storage)
  assert.equal(recoverDraft(false, storage), undefined)
  assert.deepEqual(recoverDraft(true, storage), doc)
  assert.equal(recoverDraft(true, storage), undefined)
})
test('quota failure preserves recoverable edits and clearing a draft forgets them', () => {
  const storage = tab()
  rememberGuest(example(), storage)
  assert.throws(() =>
    prepareLogin(example(), {
      ...storage,
      setItem() {
        throw Error('storage full')
      },
    }),
  )
  assert.deepEqual(recoverDraft(false, storage), example())
  rememberGuest(undefined, storage)
  assert.equal(recoverDraft(false, storage), undefined)
  assert.equal(recoverDraft(false, { ...storage, getItem: () => '{' }), undefined)
})
