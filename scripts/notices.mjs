import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8'))
const sections = [
  'Patch · Third-party notices\n\nOriginal Patch materials are proprietary. The following third-party materials remain under their own licenses.',
]
for (const [folder, pkg] of Object.entries(packages)) {
  if (!folder || pkg.dev) continue
  // The compiler runtime belongs to the React repository and omits its
  // root MIT file from its npm package.
  const dir = folder === 'node_modules/react-compiler-runtime' ? 'node_modules/react' : folder
  const licenses = readdirSync(dir).filter((f) => /^(licen[sc]e|notice|ofl|copyright)(\.|$)/i.test(f))
  if (!licenses.length) throw new Error('Missing notice for ' + folder)
  const name = folder.split('node_modules/').at(-1)
  sections.push(
    name +
      ' ' +
      pkg.version +
      ' · ' +
      pkg.license +
      '\n\n' +
      licenses.map((f) => readFileSync(dir + '/' + f, 'utf8').trim()).join('\n\n'),
  )
}
writeFileSync('dist/notices.txt', sections.join('\n\n' + '-'.repeat(70) + '\n\n'))
