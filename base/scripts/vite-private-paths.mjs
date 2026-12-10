import { posix } from 'node:path'

// Keep Vite's default dotenv/certificate/Git exclusions when extending fs.deny.
export const privateViteDeny = Object.freeze([
  '.env', '.env.*', '*.{crt,pem}', '**/.git/**',
  '**/server/**', '**/.impeccable/**', '**/.taste-skill/**',
  '**/{backup,backups,.backup,.backups,db,database,databases,.ssh,.aws}/**',
  '**/*.{sqlite,sqlite3,db,db3,mdb,accdb,sql,dump,bak,backup,old,orig,save}',
  '**/*.{sqlite,sqlite3,db,db3,mdb,accdb,sql,dump,bak,backup}.*',
  '**/*.{sqlite,sqlite3,db,db3}-{wal,shm,journal}',
  '**/*.{key,p12,pfx,jks,keystore}', '**/id_{rsa,dsa,ecdsa,ed25519}',
])

const privateDirectory = /^(?:server|\.impeccable|\.taste-skill|\.git|backup|backups|\.backup|\.backups|db|database|databases|\.ssh|\.aws)$/i
const privateFile = /(?:^\.env(?:\.|$)|\.(?:sqlite\d*|db\d*|mdb|accdb|sql|dump|bak|backup|old|orig|save)(?:[-.].*)?$|\.(?:crt|pem|key|p12|pfx|jks|keystore)$|^id_(?:rsa|dsa|ecdsa|ed25519)$)/i

function decodedPath(url) {
  let path = url.split(/[?#]/, 1)[0]
  // Some transform URLs reach middleware before percent decoding. Reject excess
  // encoding rather than relying on the different decoders used downstream.
  for (let count = 0; count < 4; count++) {
    const decoded = decodeURIComponent(path)
    if (decoded === path) return path.replaceAll('\\', '/').split(/[?#]/, 1)[0]
    path = decoded
  }
  if (/%[\da-f]{2}/i.test(path)) throw new URIError('Too many URL encodings')
  return path.replaceAll('\\', '/').split(/[?#]/, 1)[0]
}

function privatePath(path) {
  const segments = path.split('/').map(segment => segment.replace(/[ .]+$/, ''))
  return segments.some(segment => privateDirectory.test(segment)) || privateFile.test(segments.at(-1) ?? '')
}

function guard(request, response, next, proxyPaths) {
  let path
  try { path = decodedPath(request.url ?? '/') } catch {
    response.statusCode = 400
    response.end('Invalid request path')
    return
  }
  // Product IDs such as "server" or "backup" are valid API path segments.
  // Bypass file policy only for the configured API/upload proxies and their
  // literal, normalized URLs; encoded filesystem URLs still receive all checks.
  if (path === (request.url ?? '/').split(/[?#]/, 1)[0] && path === posix.normalize(path)
    && proxyPaths.some(prefix => path === prefix || path.startsWith(`${prefix}/`))) return next()
  if (privatePath(path) || privatePath(posix.normalize(path))) {
    response.statusCode = 403
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('Content-Type', 'text/plain; charset=utf-8')
    response.end(request.method === 'HEAD' ? undefined : 'Private project files are unavailable')
    return
  }
  next()
}

export function vitePrivatePaths() {
  const install = (server, proxy) => {
    const proxyPaths = ['/api', '/uploads'].filter(prefix => Object.hasOwn(proxy ?? {}, prefix))
    server.middlewares.use((request, response, next) => guard(request, response, next, proxyPaths))
  }
  return {
    name: 'vite-private-paths',
    enforce: 'pre',
    config(config) {
      return { server: { fs: { deny: [...new Set([...privateViteDeny, ...(config.server?.fs?.deny ?? [])])] } } }
    },
    // Install before Vite's public/static/raw/transform middleware. fs.deny is a
    // second boundary for resolved files; URL checks also cover transform queries.
    configureServer(server) { install(server, server.config?.server?.proxy) },
    configurePreviewServer(server) { install(server, server.config?.preview?.proxy) },
  }
}
