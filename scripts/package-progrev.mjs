import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const require = createRequire(resolve('base/package.json'))
const { zipSync, unzipSync } = require('fflate')
const names = ['actions.py', 'config.py', 'database.py', 'main.py', 'orchestrator.py', 'requirements.txt', 'README.txt']
const files = Object.fromEntries(await Promise.all(names.map(async name => [`progrev/${name}`, new Uint8Array(await readFile(resolve('projects/progrev', name)))])))
const archive = zipSync(files, { level: 9, mtime: new Date(2026, 11, 9, 0, 0, 0) })
const extracted = unzipSync(archive)
assert.deepEqual(Object.keys(extracted).sort(), names.map(name => `progrev/${name}`).sort())
for (const [name, bytes] of Object.entries(extracted)) {
  assert.ok(Buffer.from(bytes).equals(Buffer.from(files[name])), `${name}: packaged contents differ`)
  assert.ok(!/\.md$|(?:^|\/)(?:\.qwen|\.codex|\.claude|\.agents|__pycache__)(?:\/|$)/i.test(name))
}
await mkdir('public/downloads', { recursive: true })
await mkdir('artifacts/progrev', { recursive: true })
await writeFile('public/downloads/telegram-account-warmer.zip', archive)
await writeFile('artifacts/progrev/package.json', JSON.stringify({ file: 'public/downloads/telegram-account-warmer.zip', bytes: archive.byteLength, sha256: createHash('sha256').update(archive).digest('hex'), files: names, contents: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, createHash('sha256').update(bytes).digest('hex')])) }, null, 2))
console.log(`Packed telegram-account-warmer.zip: ${archive.byteLength} bytes, ${names.length} project files; no Markdown, agent folders, tests, sessions, or databases`)
