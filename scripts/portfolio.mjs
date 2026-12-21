import { existsSync, copyFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { variants, variantUrl, storeShowcase } from '../mini-apps/variants.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dependencyRoot = resolve(root, 'base/node_modules')
if (!existsSync(resolve(dependencyRoot, 'vite'))) {
  console.error('Сначала установите зависимости: npm run setup')
  process.exit(1)
}
const requireBase = createRequire(resolve(root, 'base/package.json'))
const { createServer, build, preview } = await import(pathToFileURL(requireBase.resolve('vite')).href)
const { default: react } = await import(pathToFileURL(requireBase.resolve('@vitejs/plugin-react')).href)
const { vitePrivatePaths } = await import('../base/scripts/vite-private-paths.mjs')

const args = process.argv.slice(2)
const command = args[0] ?? 'dev'
const flag = name => { const i = args.indexOf(name); return i === -1 ? undefined : args[i + 1] }
const appName = flag('--app')
const selected = appName ? [...variants, storeShowcase].find(v => v.id === appName || v.folder === appName) : undefined
if (appName && !selected) throw new Error(`Неизвестный вариант: ${appName}`)
const port = Number(flag('--port') ?? process.env.PORTFOLIO_PORT ?? (command === 'dev' ? 5180 : 4180))
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Некорректный порт')
const apiTarget = process.env.PORTFOLIO_API ?? 'http://127.0.0.1:3001'
const proxy = { '/api': apiTarget, '/uploads': apiTarget }
const dependencies = ['react', 'react-dom', 'lucide-react', 'three', '@fontsource-variable/manrope', '@fontsource-variable/cinzel']
const config = {
  configFile: false,
  root,
  envFile: false,
  publicDir: resolve(root, 'public'),
  plugins: [vitePrivatePaths(), {
    name: 'portfolio-favicon',
    transformIndexHtml() {
      return [
        { tag: 'link', attrs: { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' }, injectTo: 'head' },
        { tag: 'link', attrs: { rel: 'icon', type: 'image/svg+xml', sizes: 'any', href: '/favicon.svg' }, injectTo: 'head' },
      ]
    },
  }, {
    name: 'portfolio-store-localization',
    enforce: 'pre',
    transform(source, id) {
      if (id.replaceAll('\\', '/').includes('/base/src/') && id.endsWith('.tsx')) return `/** @jsxImportSource /mini-apps/shared/localized */\n${source}`
    },
  }, react()],
  resolve: {
    alias: [
      ...dependencies.map(name => ({ find: name, replacement: resolve(dependencyRoot, name).replaceAll('\\', '/') })),
      { find: '/fonts', replacement: resolve(root, 'base/public/fonts').replaceAll('\\', '/') },
      { find: '/images', replacement: resolve(root, 'base/public/images').replaceAll('\\', '/') },
    ],
    dedupe: ['react', 'react-dom'],
  },
  server: { host: '127.0.0.1', port, strictPort: true, proxy, fs: { allow: [root] } },
  preview: { host: '127.0.0.1', port, strictPort: true, proxy },
  build: {
    outDir: resolve(root, selected ? `dist/${selected.folder}` : 'dist/gallery'),
    emptyOutDir: true,
    rollupOptions: {
      input: selected
        ? { [selected.id]: resolve(root, `mini-apps/${selected.folder}/index.html`), ...(selected.id === 'store' ? { storeView: resolve(root, 'mini-apps/store/view/index.html') } : {}) }
        : Object.fromEntries([['gallery', resolve(root, 'index.html')], ['store', resolve(root, 'mini-apps/store/index.html')], ['storeView', resolve(root, 'mini-apps/store/view/index.html')], ...variants.map(v => [v.id, resolve(root, `mini-apps/${v.folder}/index.html`)])]),
    },
  },
}

if (command === 'build') {
  const result = spawnSync(process.execPath, [resolve(dependencyRoot, 'typescript/bin/tsc'), '-b'], { cwd: resolve(root, 'base'), stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
  const typed = spawnSync(process.execPath, [resolve(dependencyRoot, 'typescript/bin/tsc'), '-p', resolve(root, 'tsconfig.json')], { cwd: root, stdio: 'inherit' })
  if (typed.status !== 0) process.exit(typed.status ?? 1)
  await build(config)
  if (selected) copyFileSync(resolve(config.build.outDir, `mini-apps/${selected.folder}/index.html`), resolve(config.build.outDir, 'index.html'))
} else if (command === 'dev') {
  const server = await createServer(config)
  await server.listen()
  console.log(`Portfolio: http://127.0.0.1:${port}${selected ? variantUrl(selected) : '/'}`)
} else if (command === 'preview') {
  const server = await preview(config)
  server.printUrls()
} else {
  throw new Error(`Неизвестная команда: ${command}`)
}
