import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(resolve(root, 'base/package.json')), sharp = require('sharp')
const out = resolve(root, 'artifacts/preferences')
const apps = ['gallery', 'core', 'sand', 'lofi', 'glitch', 'aquarium', 'turntable', 'pixels', 'drive', 'lock', 'maze', 'terrarium']
for (const locale of ['ru', 'en']) for (const theme of ['light', 'dark']) for (const width of [320, 390, 768, 1440]) {
  const tiles = await Promise.all(apps.map(async (app, index) => {
    const image = sharp(resolve(out, `${app}-${locale}-${theme}-${width}.png`)), meta = await image.metadata()
    const tileWidth = width === 320 ? 256 : 360, maxHeight = width === 320 ? 680 : 380
    const resizedHeight = Math.round(meta.height * tileWidth / meta.width)
    const topHeight = Math.min(maxHeight, resizedHeight)
    const top = await image.clone().resize({ width: tileWidth }).extract({ left: 0, top: 0, width: tileWidth, height: topHeight }).png().toBuffer()
    const bottom = resizedHeight > maxHeight ? await image.clone().resize({ width: tileWidth }).extract({ left: 0, top: Math.max(topHeight, resizedHeight - 260), width: tileWidth, height: Math.min(260, resizedHeight - topHeight) }).png().toBuffer() : null
    const title = Buffer.from(`<svg width="${tileWidth}" height="26"><rect width="100%" height="100%" fill="#fff"/><text x="6" y="18" font-family="Arial" font-size="14" fill="#111">${app} ${locale}/${theme} ${width}</text></svg>`)
    const components = [{ input: title, top: 0, left: 0 }, { input: top, top: 26, left: 0 }]
    if (bottom) components.push({ input: bottom, top: 26 + maxHeight + 4, left: 0 })
    const tileHeight = 26 + maxHeight + (width === 320 ? 264 : 264)
    return { input: await sharp({ create: { width: tileWidth, height: tileHeight, channels: 3, background: theme === 'dark' ? '#171819' : '#f5f5f4' } }).composite(components).png().toBuffer(), left: (index % 4) * tileWidth, top: Math.floor(index / 4) * tileHeight }
  }))
  const tileWidth = width === 320 ? 256 : 360, tileHeight = 26 + (width === 320 ? 680 : 380) + 264
  await sharp({ create: { width: tileWidth * 4, height: tileHeight * 3, channels: 3, background: theme === 'dark' ? '#171819' : '#f5f5f4' } }).composite(tiles).png().toFile(resolve(out, `review-${locale}-${theme}-${width}.png`))
}
console.log('Created 16 contact sheets from final preference captures; top and lower controls are shown for long pages')
