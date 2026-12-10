import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { externalProjectFiles } from './external-project-files.mjs'

const project = process.argv[2]

const artifactMap = {
  'kwork-parser': {
    archivePath: 'public/downloads/kwork-parser.zip',
    manifestPath: 'artifacts/kwork-parser/package.json',
  },
  'youtube-parser': {
    archivePath: 'public/downloads/youtube-parser.zip',
    manifestPath: 'artifacts/youtube-parser/package.json',
  },
  'telegram-shop-prototype': {
    archivePath: 'public/downloads/telegram-shop-prototype.zip',
    manifestPath: 'artifacts/telegram-shop-prototype/package.json',
  },
  'telegram-subscription-bot': {
    archivePath: 'public/downloads/telegram-subscription-bot.zip',
    manifestPath: 'artifacts/telegram-subscription-bot/package.json',
  },
  autojointg: {
    archivePath: 'public/downloads/telegram-channel-joiner.zip',
    manifestPath: 'artifacts/autojointg/package.json',
  },
}

assert.ok(Object.hasOwn(externalProjectFiles, project), `Unknown external project: ${project}`)
assert.ok(Object.hasOwn(artifactMap, project), `No artifact mapping for external project: ${project}`)

const require = createRequire(resolve('base/package.json'))
const { zipSync, unzipSync } = require('fflate')
const names = externalProjectFiles[project]
const artifact = artifactMap[project]
const files = Object.fromEntries(await Promise.all(names.map(async name => [
  `${project}/${name}`,
  new Uint8Array(await readFile(resolve('projects', project, name))),
])))

const utf8 = new TextDecoder('utf-8', { fatal: true })
const texts = Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, utf8.decode(bytes)]))

for (const [name, bytes] of Object.entries(files)) {
  const text = texts[name]
  assert.ok(!/\.md$/i.test(name), `${name}: Markdown must not ship`)
  assert.ok(!/(?:^|\/)(?:\.git|\.qwen|\.codex|\.claude|\.agents|__pycache__)(?:\/|$)/i.test(name), `${name}: agent data must not ship`)
  assert.ok(!/\b\d{6,}:[A-Za-z0-9_-]{30,}\b/.test(text), `${name}: bot token must not ship`)
  assert.ok(!/(?:https?|socks[45]h?):\/\/[^/\s:@]+:[^/\s@]+@/i.test(text), `${name}: embedded credentials must not ship`)
  assert.ok(!/(?:[A-Z]:[\\/]Users[\\/]+[^\\/\s]+|\/(?:Users|home)\/[^/\s]+)/i.test(text), `${name}: personal local paths must not ship`)
  assert.ok(!/-----BEGIN (?:RSA|OPENSSH|EC|DSA) PRIVATE KEY-----/i.test(text), `${name}: private key must not ship`)
}

if (project === 'kwork-parser') {
  const env = Buffer.from(files[`${project}/.env.example`]).toString('utf8')
  for (const key of ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID']) {
    const entries = env.split(/\r?\n/).filter(line => new RegExp(`^\\s*${key}\\s*=`).test(line))
    assert.equal(entries.length, 1, `.env.example: exactly one ${key}`)
    assert.equal(entries[0].slice(entries[0].indexOf('=') + 1).trim(), '', `.env.example: ${key} is empty`)
  }
}

if (project === 'youtube-parser') {
  const settings = JSON.parse(Buffer.from(files[`${project}/settings.json`]).toString('utf8'))
  assert.deepEqual(settings.youtube_api_keys, ['', ''], 'settings.json: API key placeholders must be empty')
}

if (project === 'telegram-shop-prototype') {
  const env = Buffer.from(files[`${project}/.env.example`]).toString('utf8')
  for (const key of ['BOT_TOKEN', 'SUPPORT_USERNAME']) {
    const entries = env.split(/\r?\n/).filter(line => new RegExp(`^\\s*${key}\\s*=`).test(line))
    assert.equal(entries.length, 1, `.env.example: exactly one ${key}`)
    assert.equal(entries[0].slice(entries[0].indexOf('=') + 1).trim(), '', `.env.example: ${key} is empty`)
  }
}

if (project === 'telegram-subscription-bot') {
  assert.deepEqual(names, [
    '.env.example', '.gitignore', 'README.txt', 'config.py', 'database.py', 'db_utils.py',
    'handlers/__init__.py', 'handlers/admin.py', 'handlers/menu.py', 'handlers/payments.py',
    'handlers/start.py', 'keyboards.py', 'main.py', 'middleware.py', 'models.py',
    'payment_service.py', 'requirements.txt', 'states.py', 'texts.py',
  ], 'telegram-subscription-bot: exact source allowlist is required')

  async function findExcludedFiles(directory, prefix = '') {
    const entries = await readdir(directory, { withFileTypes: true })
    const found = []
    for (const entry of entries) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        if (/^(?:\.venv|venv|__pycache__|\.qwen|\.git)$/i.test(entry.name)) found.push(relative)
        else found.push(...await findExcludedFiles(resolve(directory, entry.name), relative))
      } else if (/^(?:\.env|.*\.(?:db|sqlite|sqlite3)(?:-wal|-shm)?|.*\.orig|.*\.py[cod]|.*\.session(?:$|[.-]))$/i.test(entry.name)) {
        found.push(relative)
      }
    }
    return found
  }
  const projectDirectory = resolve('projects', project)
  assert.deepEqual(await findExcludedFiles(projectDirectory), [], 'source copy: credentials, databases, sessions, caches, and editor files must not exist')
  async function listFiles(directory, prefix = '') {
    const entries = await readdir(directory, { withFileTypes: true })
    const found = []
    for (const entry of entries) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name
      if (entry.isDirectory()) found.push(...await listFiles(resolve(directory, entry.name), relative))
      else found.push(relative)
    }
    return found
  }
  assert.deepEqual((await listFiles(projectDirectory)).sort(), [...names].sort(), 'source copy: only the fixed allowlist may exist')

  const env = texts[`${project}/.env.example`]
  for (const key of ['BOT_TOKEN', 'PROXY_URL', 'ADMIN_IDS', 'CRYPTOBOT_API_TOKEN', 'VPN_INSTRUCTION_LINK', 'HOW_TO_USE_LINK', 'SUPPORT_LINK']) {
    const entries = env.split(/\r?\n/).filter(line => new RegExp(`^\\s*${key}\\s*=`).test(line))
    assert.equal(entries.length, 1, `.env.example: exactly one ${key}`)
    assert.equal(entries[0].slice(entries[0].indexOf('=') + 1).trim(), '', `.env.example: ${key} is empty`)
  }

  assert.ok(!/\b(?:telegram_subscription_demo|offline\s+cli)\b/i.test(Object.values(texts).join('\n')), 'offline CLI demo files must not ship')
  assert.match(texts[`${project}/handlers/menu.py`], /F\.data\s*==\s*["']pay_sbp["']/)
  assert.match(texts[`${project}/texts.py`], /SBP payments temporarily unavailable/i)
  assert.match(texts[`${project}/payment_service.py`], /https:\/\/pay\.crypt\.bot\/api/)
  assert.match(texts[`${project}/handlers/payments.py`], /successful_payment/)
  assert.match(texts[`${project}/main.py`], /start_polling/)
}

if (project === 'autojointg') {
  assert.deepEqual(names, [
    '.gitignore', 'README.txt', 'account_manager.py', 'accounts/example.json', 'config.py',
    'create_session.py', 'joiner.py', 'links.txt', 'main.py', 'requirements.txt',
  ], 'autojointg: exact ten-file allowlist is required')

  const accountDirectory = resolve('projects', project, 'accounts')
  const accountEntries = await readdir(accountDirectory, { withFileTypes: true })
  assert.deepEqual(
    accountEntries.map(entry => entry.name).sort(),
    ['example.json'],
    'accounts: only the fictional example.json may exist',
  )
  assert.ok(!names.some(name => /(?:^|[\\/])[^\\/]+\.session(?:$|[\\/])/i.test(name)), 'allowlist: session files must not ship')

  async function findSessionFiles(directory, prefix = '') {
    const entries = await readdir(directory, { withFileTypes: true })
    const found = []
    for (const entry of entries) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        found.push(...await findSessionFiles(resolve(directory, entry.name), relative))
      } else if (/\.session(?:$|[.-])/i.test(entry.name)) {
        found.push(relative)
      }
    }
    return found
  }
  assert.deepEqual(await findSessionFiles(resolve('projects', project)), [], 'source copy: session files must not exist')

  const ignoreLines = new Set(texts[`${project}/.gitignore`].split(/\r?\n/).map(line => line.trim()))
  for (const pattern of ['*.session', '.session', 'accounts/*.session*', 'accounts/*.json', '!accounts/example.json']) {
    assert.ok(ignoreLines.has(pattern), `.gitignore: missing required exclusion ${pattern}`)
  }

  const exampleAccount = JSON.parse(texts[`${project}/accounts/example.json`])
  assert.deepEqual(
    Object.keys(exampleAccount).sort(),
    ['api_hash', 'api_id', 'app_version', 'device_model', 'system_version'].sort(),
    'accounts/example.json: exact fictional account keys are required',
  )
  assert.equal(exampleAccount.api_id, 123456, 'accounts/example.json: api_id must be the fictional placeholder')
  assert.equal(exampleAccount.api_hash, 'your_api_hash_here', 'accounts/example.json: api_hash must be the placeholder')

  const links = texts[`${project}/links.txt`]
  assert.ok(
    links.split(/\r?\n/).every(line => {
      const value = line.trim()
      return value === '' || value.startsWith('#')
    }),
    'links.txt: only blank or comment lines may ship',
  )

  const allowedPhoneExample = '+79001234567'
  const phonePattern = /(?<!\d)\+?\d(?:[\d(). \t-]*\d)?(?!\d)/g
  const apiHashPattern = /\bapi_hash\b\s*[:=]\s*(?:(['"])(.*?)\1|([A-Za-z0-9_-]+)(?=\s*(?:[,#]|$)))/gim
  const privateLinkPattern = /\b(?:https?:\/\/)?(?:t\.me|telegram\.me)\/(?:\+|joinchat\/|c\/|addlist\/)[^\s"'<>]+/gi
  for (const [name, text] of Object.entries(texts)) {
    assert.ok(!privateLinkPattern.test(text), `${name}: private Telegram links must not ship`)
    for (const match of text.matchAll(phonePattern)) {
      const phone = match[0].replace(/[().\s-]/g, '')
      if (phone.replace(/\D/g, '').length >= 10) {
        assert.equal(phone, allowedPhoneExample, `${name}: real phone numbers must not ship`)
      }
    }
    for (const match of text.matchAll(apiHashPattern)) {
      const value = match[2] ?? match[3] ?? ''
      assert.ok(
        value === '' || value === 'your_api_hash_here',
        `${name}: api_hash values must be empty or the fictional placeholder`,
      )
    }
  }
}

const archive = zipSync(files, { level: 9, mtime: new Date(2026, 11, 10, 0, 0, 0) })
const extracted = unzipSync(archive)
assert.deepEqual(Object.keys(extracted).sort(), names.map(name => `${project}/${name}`).sort())
for (const [name, bytes] of Object.entries(extracted)) {
  assert.ok(Buffer.from(bytes).equals(Buffer.from(files[name])), `${name}: packaged contents differ`)
}

const sha256 = value => createHash('sha256').update(value).digest('hex')
await mkdir('public/downloads', { recursive: true })
await mkdir(`artifacts/${project}`, { recursive: true })
await writeFile(artifact.archivePath, archive)
await writeFile(artifact.manifestPath, JSON.stringify({
  file: artifact.archivePath,
  bytes: archive.byteLength,
  sha256: sha256(archive),
  files: names,
  contents: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, sha256(bytes)])),
}, null, 2))
console.log(`Packed ${artifact.archivePath}: ${archive.byteLength} bytes, ${names.length} allowlisted project files`)
