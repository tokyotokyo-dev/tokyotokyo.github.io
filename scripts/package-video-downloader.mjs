import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { videoDownloaderFiles } from './video-downloader-files.mjs'

const require = createRequire(resolve('base/package.json'))
const { zipSync, unzipSync } = require('fflate')
const project = 'video-downloader'
const names = videoDownloaderFiles
const credentialFixtures = {
  'video-downloader/tests/test_config.py': ['http://user:pass@localhost:8081'],
  'video-downloader/tests/test_logging.py': ['http://dummy:password@example.com/private'],
}
const files = Object.fromEntries(await Promise.all(names.map(async name => [`${project}/${name}`, new Uint8Array(await readFile(resolve('projects', project, name)))])))
for (const [name, bytes] of Object.entries(files)) {
  const text = Buffer.from(bytes).toString('utf8')
  assert.ok(!/\b\d{6,}:[A-Za-z0-9_-]{30,}\b/.test(text), `${name}: bot token must not ship`)
  const withoutFixtures = (credentialFixtures[name] ?? []).reduce((value, fixture) => value.replaceAll(fixture, '[test URL]'), text)
  assert.ok(!/(?:https?|socks[45]h?):\/\/[^/\s:@]+:[^/\s@]+@/i.test(withoutFixtures), `${name}: embedded credentials must not ship`)
  assert.ok(!/[A-Z]:\\Users\\/i.test(text), `${name}: personal local paths must not ship`)
}
const env = Buffer.from(files[`${project}/.env.example`]).toString('utf8')
for (const key of ['BOT_TOKEN', 'COOKIES_PATH']) {
  const entries = env.split(/\r?\n/).filter(line => new RegExp(`^\\s*${key}\\s*=`).test(line))
  assert.equal(entries.length, 1, `.env.example: exactly one ${key}`)
  assert.equal(entries[0].slice(entries[0].indexOf('=') + 1).trim(), '', `.env.example: ${key} is empty`)
}
const archive = zipSync(files, { level: 9, mtime: new Date(2026, 11, 10, 0, 0, 0) })
const extracted = unzipSync(archive)
assert.deepEqual(Object.keys(extracted).sort(), names.map(name => `${project}/${name}`).sort())
for (const [name, bytes] of Object.entries(extracted)) assert.ok(Buffer.from(bytes).equals(Buffer.from(files[name])), `${name}: exact packaged contents`)
const sha256 = value => createHash('sha256').update(value).digest('hex')
await mkdir('public/downloads', { recursive: true })
await mkdir(`artifacts/${project}`, { recursive: true })
await writeFile(`public/downloads/${project}.zip`, archive)
await writeFile(`artifacts/${project}/package.json`, JSON.stringify({
  file: `public/downloads/${project}.zip`, bytes: archive.byteLength, sha256: sha256(archive), files: names,
  contents: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, sha256(bytes)])),
}, null, 2))
console.log(`Packed ${project}.zip: ${archive.byteLength} bytes, ${names.length} allowlisted project files`)
