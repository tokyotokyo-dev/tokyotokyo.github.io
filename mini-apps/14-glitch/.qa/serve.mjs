import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const app = resolve(root, 'mini-apps/14-glitch')
const requireBase = createRequire(resolve(root, 'base/package.json'))
const { build, preview } = await import(pathToFileURL(requireBase.resolve('vite')).href)
const { default: react } = await import(pathToFileURL(requireBase.resolve('@vitejs/plugin-react')).href)
const dependencyRoot = resolve(root, 'base/node_modules')
const config = {
  configFile: false,
  root,
  envFile: false,
  publicDir: false,
  cacheDir: resolve(app, '.qa/vite-cache'),
  plugins: [react()],
  resolve: {
    alias: ['react', 'react-dom', 'lucide-react', '@fontsource-variable/manrope'].map(name => ({ find: name, replacement: resolve(dependencyRoot, name).replaceAll('\\', '/') })),
    dedupe: ['react', 'react-dom'],
  },
  build: { outDir: resolve(app, '.qa/dist'), emptyOutDir: true, rollupOptions: { input: resolve(app, 'index.html') } },
  preview: { host: '127.0.0.1', port: Number(process.env.GLITCH_QA_PORT ?? 5194), strictPort: true },
}

if (process.argv.includes('build')) await build(config)
else { const server = await preview(config); server.printUrls() }
