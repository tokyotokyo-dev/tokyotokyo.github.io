import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const require = createRequire(resolve('base/package.json'))
const { zipSync, unzipSync } = require('fflate')
const names = [
  '.env.example', 'README.txt', 'config.py', 'database.py', 'formatters.py',
  'handlers.py', 'keyboards.py', 'main.py', 'requirements.txt', 'tiktok.py',
  'utils.py', 'youtube.py',
]
const files = Object.fromEntries(await Promise.all(names.map(async name => [`shain/${name}`, new Uint8Array(await readFile(resolve('projects/shain', name)))])))
const archive = zipSync(files, { level: 9, mtime: new Date(2026, 11, 9, 0, 0, 0) })
const extracted = unzipSync(archive)
assert.deepEqual(Object.keys(extracted).sort(), names.map(name => `shain/${name}`).sort())
for (const [name, bytes] of Object.entries(extracted)) {
  assert.ok(Buffer.from(bytes).equals(Buffer.from(files[name])), `${name}: packaged contents differ`)
  assert.ok(!/\.md$|(?:^|\/)(?:\.qwen|\.codex|\.claude|\.agents|__pycache__)(?:\/|$)|\.pyc$|bot\.db$/i.test(name))
}
for (const [name, bytes] of Object.entries(files)) {
  const text = Buffer.from(bytes).toString('utf8')
  assert.ok(!/\bprox(?:y|ies)["']?\s*[:=]/i.test(text), `${name}: proxy configuration must not ship`)
  assert.ok(!/(?:https?|socks[45]h?):\/\/[^/\s:@]+:[^/\s@]+@/i.test(text), `${name}: embedded credentials must not ship`)
  assert.ok(!/YT_COOKIES/i.test(text), `${name}: static session cookies must not ship`)
  assert.ok(!/\b(?:Cookie|sessionid(?:_ss)?|msToken|ttwid)["']?\s*[:=]\s*["'][^"'\r\n]+["']/i.test(text), `${name}: static session cookies must not ship`)
  assert.ok(!/\b\d{6,}:[A-Za-z0-9_-]{30,}\b/.test(text), `${name}: bot token must not ship`)
}
const envLines = Buffer.from(files['shain/.env.example']).toString('utf8').split(/\r?\n/)
for (const key of ['BOT_TOKEN', 'ADMIN_IDS', 'CHANNEL_URL']) {
  const entries = envLines.filter(line => new RegExp(`^\\s*${key}\\s*=`).test(line))
  assert.ok(entries.length === 1 && entries[0].slice(entries[0].indexOf('=') + 1).trim() === '', `.env.example: ${key} must occur once and be empty`)
}
await mkdir('public/downloads', { recursive: true })
await mkdir('artifacts/shain', { recursive: true })
await writeFile('public/downloads/youtube-tiktok-parser.zip', archive)
await writeFile('artifacts/shain/package.json', JSON.stringify({
  file: 'public/downloads/youtube-tiktok-parser.zip', bytes: archive.byteLength,
  sha256: createHash('sha256').update(archive).digest('hex'),
  files: names,
  contents: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, createHash('sha256').update(bytes).digest('hex')])),
}, null, 2))
console.log(`Packed youtube-tiktok-parser.zip: ${archive.byteLength} bytes, ${names.length} allowlisted files; no database, bytecode cache, banner image, Markdown, proxy configuration, or agent material`)
