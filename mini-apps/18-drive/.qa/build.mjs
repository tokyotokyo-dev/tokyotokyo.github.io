import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url)), app = resolve(here, '..'), root = resolve(app, '../..')
const require = createRequire(resolve(root, 'base/package.json'))
const ts = require('typescript')
const source = ts.readConfigFile(resolve(root, 'tsconfig.json'), ts.sys.readFile).config
const config = ts.parseJsonConfigFileContent({ ...source, include: ['mini-apps/18-drive/*.ts', 'mini-apps/18-drive/*.tsx'] }, ts.sys, root)
const diagnostics = ts.getPreEmitDiagnostics(ts.createProgram(config.fileNames, config.options))
if (diagnostics.length) {
  console.error(ts.formatDiagnosticsWithColorAndContext(diagnostics, { getCanonicalFileName: file => file, getCurrentDirectory: () => root, getNewLine: () => '\n' }))
  process.exit(1)
}
const { build } = await import(pathToFileURL(require.resolve('vite')).href)
const { default: react } = await import(pathToFileURL(require.resolve('@vitejs/plugin-react')).href)
await build({
  configFile: false, root: app, base: './', publicDir: false, envFile: false, plugins: [react()],
  resolve: { alias: ['react', 'react-dom', 'lucide-react', '@fontsource-variable/manrope'].map(name => ({ find: name, replacement: resolve(root, 'base/node_modules', name).replaceAll('\\', '/') })) },
  build: { outDir: resolve(here, 'dist'), emptyOutDir: true, rollupOptions: { input: resolve(app, 'index.html') } },
})
console.log('Night Drive: strict app TypeScript and isolated production build passed. No peer app builds run.')
