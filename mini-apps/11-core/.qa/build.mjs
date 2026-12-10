import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const root = resolve(app, '../..')
const require = createRequire(resolve(root, 'base/package.json'))
const typed = spawnSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', resolve(app, '.qa/tsconfig.json')], { stdio: 'inherit' })
if (typed.status !== 0) process.exit(typed.status ?? 1)
const { build } = await import(pathToFileURL(require.resolve('vite')).href)
const { default: react } = await import(pathToFileURL(require.resolve('@vitejs/plugin-react')).href)
await build({
  configFile: false, root, envFile: false, publicDir: false, plugins: [react()],
  resolve: { alias: ['react', 'react-dom', 'lucide-react', '@fontsource-variable/manrope'].map(name => ({ find: name, replacement: resolve(root, 'base/node_modules', name).replaceAll('\\', '/') })) },
  build: { outDir: resolve(app, '.qa/build'), emptyOutDir: true, rollupOptions: { input: resolve(app, 'index.html') } },
})
