import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../../..')
const require = createRequire(resolve(root, 'base/package.json'))
const { preview } = await import(pathToFileURL(require.resolve('vite')).href)
const server = await preview({ configFile: false, root: resolve(here, '..'), envFile: false, publicDir: false, build: { outDir: resolve(here, 'dist') }, preview: { host: '127.0.0.1', port: Number(process.env.DRIVE_QA_PORT || 5188), strictPort: true } })
server.printUrls()
