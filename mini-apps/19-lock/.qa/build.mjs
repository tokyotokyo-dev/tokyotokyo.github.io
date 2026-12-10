import { createRequire } from 'node:module'
import { resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const root = resolve(app, '../..')
const requireBase = createRequire(resolve(root, 'base/package.json'))
const { build, createServer } = await import(pathToFileURL(requireBase.resolve('vite')).href)
const { default: react } = await import(pathToFileURL(requireBase.resolve('@vitejs/plugin-react')).href)
const aliases = ['react', 'react-dom', 'lucide-react', '@fontsource-variable/manrope'].map(name => ({ find: name, replacement: resolve(root, 'base/node_modules', name).replaceAll('\\', '/') }))
const config = {
  configFile: false, root: app, base: './', publicDir: false, envFile: false,
  cacheDir: resolve(app, '.qa/.vite'), plugins: [react()],
  resolve: { alias: aliases, dedupe: ['react', 'react-dom'] },
  build: { outDir: resolve(app, '.qa/dist'), emptyOutDir: true },
  server: { host: '127.0.0.1', port: 5199, strictPort: true, fs: { allow: [root] } },
}
if (process.argv.includes('--serve')) {
  const server = await createServer(config)
  await server.listen()
  server.printUrls()
} else {
  const typed = spawnSync(process.execPath, [requireBase.resolve('typescript/bin/tsc'), '-p', resolve(app, '.qa/tsconfig.json')], { stdio: 'inherit', cwd: app })
  if (typed.status !== 0) process.exit(typed.status ?? 1)
  await build(config)
}
