import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { execFileSync } from 'node:child_process'
function buildId() {
  try {
    const git = (...args: string[]) =>
      execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    return git('rev-parse', '--short=10', 'HEAD') + (git('status', '--porcelain') ? '-dev' : '')
  } catch {
    return 'local'
  }
}
const build = buildId()
export default defineConfig({
  define: { 'import.meta.env.PATCH_BUILD': JSON.stringify(build) },
  plugins: [
    react(),
    {
      name: 'patch-build',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'build.json', source: JSON.stringify({ build }) })
      },
    },
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          diagram: ['@xyflow/react'],
          scene: ['three'],
          ui: ['react', 'react-dom/client'],
        },
      },
    },
  },
})
