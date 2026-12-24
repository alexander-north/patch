import test from 'node:test'
import assert from 'node:assert/strict'
import { deskFilename, MAX_FILE, parseDesk, serializeDesk } from '../src/deskFile'
import { example } from '../src/example'
import { publicDesks } from '../src/publicDesks'
import type { Project } from '../src/model'

test('every sample survives a download and reopen unchanged', async () => {
  for (const { project } of publicDesks)
    assert.deepEqual(await parseDesk(serializeDesk(project)), JSON.parse(JSON.stringify(project)))
})

test('a file holds the document and no account or project identity', () => {
  const p = { ...example(), id: 'secret-project', revision: 7, userId: 'secret-user' } as Project
  const text = serializeDesk(p)
  assert.doesNotMatch(text, /secret|revision/)
  assert.deepEqual(Object.keys(JSON.parse(text)), ['format', 'project'])
})

test('unreadable, foreign, oversized and incoherent files are refused with a reason', async () => {
  await assert.rejects(parseDesk('{'), /not a Patch desk/)
  await assert.rejects(parseDesk('null'), /not a Patch desk/)
  await assert.rejects(parseDesk(JSON.stringify(example())), /not a Patch desk/)
  await assert.rejects(parseDesk(' '.repeat(MAX_FILE + 1)), /up to 1 MB/)
  const wrap = (change: (p: Project) => void) => {
    const p = example()
    change(p)
    return serializeDesk(p)
  }
  await assert.rejects(parseDesk(wrap((p) => (p.devices[2].size[0] = -1))), /devices\.2\.size\.0/)
  await assert.rejects(parseDesk(wrap((p) => (p.cables[0].from.device = 'gone'))), /invalid details/)
  await assert.rejects(
    parseDesk(wrap((p) => (p.devices[0].sources = ['javascript:alert(1)']))),
    /invalid details/,
  )
})

test('file names stay portable', () => {
  assert.equal(deskFilename('My desk / 2: "left"'), 'My-desk-2-left.patch.json')
  assert.equal(deskFilename('???'), 'desk.patch.json')
})
