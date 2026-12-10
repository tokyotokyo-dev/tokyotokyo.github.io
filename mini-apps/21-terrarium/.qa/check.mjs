import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const folder = resolve(dirname(fileURLToPath(import.meta.url)), '..'), root = resolve(folder, '../..')
const require = createRequire(resolve(root, 'base/package.json')), { chromium } = require('playwright'), { build } = require('esbuild')
const origin = process.env.PORTFOLIO_TEST_URL || 'http://127.0.0.1:5180'
const out = resolve(folder, '.qa/renders'); await mkdir(out, { recursive: true })
const source = (await build({ entryPoints: [resolve(folder, 'engine.ts')], bundle: true, write: false, format: 'esm', platform: 'node' })).outputFiles[0].text
const { Terrarium, GROUND, safePose, foodClearance, mouthPosition, footprintBounds } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)

const sim = new Terrarium(713)
assert.equal(sim.feed(), true)
assert.equal(sim.feed(), false)
assert.ok(sim.food)
assert.ok(sim.food.x >= GROUND.minX && sim.food.x <= GROUND.maxX && sim.food.z >= GROUND.minZ && sim.food.z <= GROUND.maxZ)
assert.ok(foodClearance(sim.food, sim.x, sim.z, sim.heading) >= .009, 'Food starts outside the rotated gecko footprint')
assert.ok(Math.hypot(sim.food.x - mouthPosition(sim.x, sim.z, sim.heading).x, sim.food.z - mouthPosition(sim.x, sim.z, sim.heading).z) > .035, 'Food is separate and visible before approach')
let elapsed = 0, safeFrames = 0
while (sim.eaten === 0 && elapsed < 30) {
  sim.step(1 / 60); elapsed += 1 / 60
  assert.ok(safePose(sim.x, sim.z, sim.heading), 'Full rotated body, legs and tail remain in the open ground region')
  const bounds = footprintBounds(sim.x, sim.z, sim.heading)
  assert.ok(bounds.minX >= GROUND.minX - 1e-6 && bounds.maxX <= GROUND.maxX + 1e-6)
  assert.ok(bounds.minZ >= GROUND.minZ - 1e-6 && bounds.maxZ <= GROUND.maxZ + 1e-6)
  safeFrames++
}
assert.equal(sim.eaten, 1, 'Gecko approaches and eats food within the runtime budget')
assert.equal(sim.food, null)
assert.ok(sim.lastBiteAge >= 1.5, 'Food remains present through the approach')
assert.ok(sim.lastBiteDistance <= .01, 'Eating occurs only at mouth proximity')
assert.ok(safeFrames > 90)
sim.mist(); assert.equal(sim.wet, 1)
for (let i = 0; i < 50000; i++) { sim.step(1 / 60); assert.ok(safePose(sim.x, sim.z, sim.heading), 'Idle route keeps the complete gecko silhouette within bounds') }
assert.equal(sim.wet, 0); assert.ok(Number.isFinite(sim.heading)); sim.reset()
assert.deepEqual([sim.x, sim.z], [-.02, .055]); assert.equal(sim.eaten, 0); assert.equal(sim.feeds, 0)

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Users/quququw/AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe', headless: true }), errors = [], renders = [], checks = []
const frames = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
const ready = page => page.waitForFunction(() => {
  const c = document.querySelector('canvas')
  return c?.dataset.models === 'blender-terrarium-environment,blender-gecko-rigged,blender-cricket-v2' && Number(c.dataset.renderCalls) > 0
})
const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
await context.route('https://telegram.org/**', route => route.fulfill({ body: '' }))
const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message))
try {
  await page.goto(`${origin}/mini-apps/21-terrarium/`, { waitUntil: 'networkidle' }); await ready(page)
  await page.getByRole('button', { name: 'Пауза', exact: true }).click()
  assert.equal(await page.locator('canvas').getAttribute('data-camera-view'), 'gecko', 'Gecko is the initial camera view')
  const assetContract = await page.locator('canvas').evaluate(c => ({ assets: c.dataset.modelAssets, camera: c.dataset.authoredCamera, lights: c.dataset.authoredLights, morphs: c.dataset.morphTargets, scale: Number(c.dataset.lightScale), skinTextures: c.dataset.skinTextures, rig: Number(c.dataset.animationRig), clips: c.dataset.authoredAnimations.split(','), gecko: JSON.parse(c.dataset.geckoWorldBounds), parts: JSON.parse(c.dataset.geckoMeshBounds) }))
  assert.equal(assetContract.assets, 'terrarium-environment.glb,gecko-rigged.glb,cricket-v2.glb')
  assert.equal(assetContract.camera, 'Terrarium_Camera')
  assert.match(assetContract.lights, /Terrarium_Key/)
  assert.match(assetContract.morphs, /Stride_A/); assert.match(assetContract.morphs, /Stride_B/)
  assert.match(assetContract.morphs, /Tail_Left/); assert.match(assetContract.morphs, /Tail_Right/)
  assert.equal(assetContract.scale, .004, 'Exported Blender light output is normalized for the enclosure scale')
  assert.match(assetContract.skinTextures, /Reference_BaseColor/, 'Embedded gecko base colour texture loads')
  assert.equal(assetContract.rig, 46)
  for (const clip of ['AN_Gecko_Idle', 'AN_Gecko_Walk', 'AN_Gecko_Bite', 'AN_Gecko_Trot']) assert.ok(assetContract.clips.includes(clip))
  for (const name of ['SM_ReferenceGecko_Eyes', 'SM_ReferenceGecko_Pupils', 'SM_ReferenceGecko_Creases']) {
    assert.ok(assetContract.parts.find(part => part.name === name)?.minY > .003, `${name}: facial geometry retains its original position on the head`)
  }
  const geckoHeight = assetContract.gecko.max[1] - assetContract.gecko.min[1], geckoDepth = assetContract.gecko.max[2] - assetContract.gecko.min[2], geckoLength = assetContract.gecko.max[0] - assetContract.gecko.min[0]
  assert.ok(assetContract.gecko.min[1] >= -.002 && assetContract.gecko.min[1] < .002, `Gecko feet rest at the local floor: ${JSON.stringify(assetContract.parts)}`)
  assert.ok(geckoHeight > .01 && geckoHeight < .02, `Loaded gecko remains upright and about 1.5 cm high, got ${geckoHeight}`)
  assert.ok(geckoDepth > .08 && geckoLength > .23, 'Loaded gecko keeps its ground width and 24 cm body length')
  checks.push('Blender environment, authored camera/lights, normalized light output, embedded gecko texture, Y-up gecko anatomy and morph targets load')

  for (const locale of ['ru', 'en']) {
    if (await page.locator('html').getAttribute('lang') !== locale) await page.locator('.locale-toggle').click()
    for (const theme of ['light', 'dark']) {
      if (await page.locator('html').getAttribute('data-appearance') !== theme) await page.locator('.appearance-toggle').click()
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: width > 700 ? 1000 : 844 }); await page.waitForTimeout(80); await frames(page)
        const geometry = await page.evaluate(() => {
           const canvas = document.querySelector('canvas'), enclosure = JSON.parse(canvas.dataset.enclosureScreenBounds), gecko = JSON.parse(canvas.dataset.geckoScreenBounds), rect = canvas.getBoundingClientRect()
          const buttons = [...document.querySelectorAll('button')].filter(el => el.checkVisibility())
          return {
            overflow: document.documentElement.scrollWidth - innerWidth,
            bad: buttons.filter(el => { const r = el.getBoundingClientRect(); return r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1 }).map(el => el.getAttribute('aria-label') || el.textContent),
             enclosure, gecko, projectedGeckoWidth: (gecko.right - gecko.left) * rect.width, projectedGeckoHeight: (gecko.bottom - gecko.top) * rect.height, canvasWidth: rect.width, canvasHeight: rect.height, triangles: Number(canvas.dataset.triangles), cameraNear: Number(canvas.dataset.cameraNear), cameraFar: Number(canvas.dataset.cameraFar), geckoNearDepth: Number(canvas.dataset.geckoNearDepth), geckoFarDepth: Number(canvas.dataset.geckoFarDepth),
          }
        })
        assert.ok(geometry.overflow <= 1, `${locale}/${theme}/${width}: page overflow`)
        assert.deepEqual(geometry.bad, [], `${locale}/${theme}/${width}: clipped or undersized controls`)
         assert.ok(geometry.triangles > 5000, `${locale}/${theme}/${width}: Blender scene geometry rendered`)
         assert.ok(Number.isFinite(geometry.cameraNear) && geometry.cameraNear > 0 && Number.isFinite(geometry.cameraFar) && geometry.cameraFar > geometry.cameraNear, `${locale}/${theme}/${width}: camera clipping range stays finite`)
         for (const value of Object.values(geometry.gecko)) assert.ok(value >= -.005 && value <= 1.005, `${locale}/${theme}/${width}: gecko corner outside camera`)
         assert.ok(geometry.projectedGeckoWidth > Math.min(190, geometry.canvasWidth * .6), `${locale}/${theme}/${width}: gecko has a useful projected width`)
         assert.ok(geometry.geckoNearDepth > geometry.cameraNear, `${locale}/${theme}/${width}: nearest animal corner is beyond the near plane`)
         assert.ok(geometry.geckoFarDepth < geometry.cameraFar, `${locale}/${theme}/${width}: farthest animal corner is before the far plane`)
        assert.equal(await page.locator('.locale-toggle').innerText(), locale.toUpperCase())
        if (locale === 'en') assert.ok(!/[А-Яа-яЁё]/.test(await page.locator('main').innerText()))
         await page.screenshot({ path: resolve(out, `${locale}-${theme}-${width}.png`), fullPage: true }); renders.push({ locale, theme, width, ...geometry })
         await page.locator('.terrarium-views button').nth(1).click(); await frames(page)
         const whole = await page.locator('canvas').evaluate(c => JSON.parse(c.dataset.enclosureScreenBounds))
         for (const edge of Object.values(whole)) assert.ok(edge >= -.005 && edge <= 1.005, `${locale}/${theme}/${width}: whole terrarium fits`)
         if (locale === 'ru' && theme === 'light') await page.screenshot({ path: resolve(out, `whole-${width}.png`), fullPage: true })
         await page.locator('.terrarium-views button').nth(0).click(); await frames(page)
      }
    }
  }

  if (await page.locator('html').getAttribute('data-appearance') !== 'light') await page.locator('.appearance-toggle').click()
  await page.setViewportSize({ width: 1056, height: 886 }); await page.waitForTimeout(80); await frames(page)
  const mid = await page.evaluate(() => {
    const canvas = document.querySelector('canvas'), enclosure = JSON.parse(canvas.dataset.enclosureScreenBounds)
    const bad = [...document.querySelectorAll('button')].filter(el => el.checkVisibility()).filter(el => { const r = el.getBoundingClientRect(); return r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1 }).map(el => el.getAttribute('aria-label') || el.textContent)
    return { overflow: document.documentElement.scrollWidth - innerWidth, enclosure, bad }
  })
  assert.ok(mid.overflow <= 1); assert.deepEqual(mid.bad, [])
  await page.screenshot({ path: resolve(out, 'mid-en-light-1056.png'), fullPage: true }); renders.push({ locale: 'en', theme: 'light', width: 1056, ...mid })
  await page.locator('.appearance-toggle').click(); await frames(page)
  await page.screenshot({ path: resolve(out, 'mid-en-dark-1056.png'), fullPage: true }); renders.push({ locale: 'en', theme: 'dark', width: 1056, ...mid })
  await page.locator('.appearance-toggle').click(); await frames(page)

  await page.setViewportSize({ width: 960, height: 720 }); await frames(page)
  const shortWindow = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - innerWidth,
    belowWindow: [...document.querySelectorAll('.terrarium-toolbar button')].filter(el => el.checkVisibility() && el.getBoundingClientRect().bottom > innerHeight).map(el => el.getAttribute('aria-label') || el.textContent),
  }))
  assert.ok(shortWindow.overflow <= 1); assert.deepEqual(shortWindow.belowWindow, [], 'Controls remain visible in a short desktop window')
  await page.screenshot({ path: resolve(out, 'short-en-light-960.png'), fullPage: true }); renders.push({ locale: 'en', theme: 'light', width: 960, height: 720, ...shortWindow })

  await page.setViewportSize({ width: 390, height: 844 }); await frames(page)
   await frames(page)
  const stopped = await page.locator('canvas').getAttribute('data-simulation-time'), frozen = await page.locator('canvas').screenshot()
  await frames(page); assert.equal(await page.locator('canvas').getAttribute('data-simulation-time'), stopped); assert.equal(Buffer.compare(frozen, await page.locator('canvas').screenshot()), 0)
  await page.getByRole('button', { name: 'Feed', exact: true }).click(); assert.equal(await page.locator('main').getAttribute('data-fed'), '1')
  await frames(page)
  const foodPosition = await page.locator('canvas').evaluate(c => ({ visible: c.dataset.foodVisible, bounds: JSON.parse(c.dataset.foodScreenBounds), enclosure: JSON.parse(c.dataset.enclosureScreenBounds) }))
  assert.equal(foodPosition.visible, 'true')
  assert.ok(foodPosition.bounds.left > foodPosition.enclosure.left && foodPosition.bounds.right < foodPosition.enclosure.right, 'Randomly placed cricket is rendered inside the enclosure')
  assert.ok(foodPosition.bounds.top > foodPosition.enclosure.top && foodPosition.bounds.bottom < foodPosition.enclosure.bottom)
  await page.screenshot({ path: resolve(out, 'cricket-visible-390.png'), fullPage: true })
  await page.getByRole('button', { name: 'Mist', exact: true }).click(); assert.equal(await page.locator('main').getAttribute('data-misted'), '1')
  assert.equal(await page.locator('main').getAttribute('data-running'), 'false')
  const pausedState = await page.locator('canvas').evaluate(c => ({ time: c.dataset.simulationTime, pose: c.dataset.geckoPosition, view: c.dataset.cameraView, foodAge: c.dataset.foodAge, gait: c.dataset.gait }))
  await page.locator('.locale-toggle').click(); await page.locator('.appearance-toggle').click()
  assert.equal(await page.locator('main').getAttribute('data-fed'), '1'); assert.equal(await page.locator('main').getAttribute('data-misted'), '1')
  assert.deepEqual(await page.locator('canvas').evaluate(c => ({ time: c.dataset.simulationTime, pose: c.dataset.geckoPosition, view: c.dataset.cameraView, foodAge: c.dataset.foodAge, gait: c.dataset.gait })), pausedState, 'locale/theme do not reset or advance paused simulation, camera choice, prey or rig')
  await page.locator('.locale-toggle').click()
  await page.getByRole('button', { name: 'Resume', exact: true }).click()
  await page.waitForFunction(() => Number(document.querySelector('canvas').dataset.lastBiteAge) >= 1.5)
  await page.waitForFunction(() => Number(document.querySelector('main').dataset.eaten) === 1, null, { timeout: 35000 })
  assert.ok(Number(await page.locator('canvas').getAttribute('data-last-bite-distance')) <= .01, 'Rendered run reaches the defined mouth-to-food distance')
  assert.ok(Number(await page.locator('canvas').getAttribute('data-last-bite-age')) >= 1.5)
  checks.push('pause preserves scene pixels; food stays visible; mist and preference switches preserve state; resume reaches the mouth before eating')

  await page.getByRole('button', { name: 'Night light', exact: true }).click(); assert.equal(await page.locator('main').getAttribute('data-night'), 'true')
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click(); await frames(page); assert.ok(Number(await page.locator('canvas').getAttribute('data-camera-zoom')) < 1)
   await page.getByRole('button', { name: 'Whole terrarium', exact: true }).click(); await frames(page); assert.equal(await page.locator('canvas').getAttribute('data-camera-zoom'), '1')
   const priorYaw = Number(await page.locator('canvas').getAttribute('data-camera-yaw'))
   await page.locator('canvas').focus(); await page.keyboard.press('ArrowRight'); await frames(page); assert.ok(Number(await page.locator('canvas').getAttribute('data-camera-yaw')) > priorYaw)
   const canvasBox = await page.locator('canvas').boundingBox()
   await page.mouse.move(canvasBox.x + canvasBox.width * .35, canvasBox.y + canvasBox.height * .5); await page.mouse.down()
   await page.mouse.move(canvasBox.x + canvasBox.width * .48, canvasBox.y + canvasBox.height * .53, { steps: 8 }); await page.mouse.up(); await frames(page)
   assert.ok(Number(await page.locator('canvas').getAttribute('data-camera-yaw')) > priorYaw + .1, 'pointer orbit changes the close camera')
   await page.getByRole('button', { name: 'Zoom in', exact: true }).click(); await frames(page)
   assert.ok(Number(await page.locator('canvas').getAttribute('data-camera-zoom')) < 1, 'close camera zoom remains available')
   await page.getByRole('button', { name: 'Zoom out', exact: true }).click(); await frames(page)
   await page.getByRole('button', { name: 'Whole terrarium', exact: true }).click(); await frames(page)
   const fittedEnclosure = await page.locator('canvas').evaluate(c => JSON.parse(c.dataset.enclosureScreenBounds))
   for (const edge of Object.values(fittedEnclosure)) assert.ok(edge >= -.005 && edge <= 1.005, `whole view fits after orbit/zoom: ${JSON.stringify(fittedEnclosure)}`)
   await page.getByRole('button', { name: 'Gecko', exact: true }).click(); await frames(page)
   await page.mouse.move(canvasBox.x + canvasBox.width * .52, canvasBox.y + canvasBox.height * .5); await page.mouse.down()
   await page.mouse.move(canvasBox.x + canvasBox.width * .62, canvasBox.y + canvasBox.height * .53, { steps: 8 }); await page.mouse.up(); await frames(page)
   const closeOrbit = await page.locator('canvas').evaluate(c => ({ gecko: JSON.parse(c.dataset.geckoScreenBounds), near: Number(c.dataset.geckoNearDepth), far: Number(c.dataset.geckoFarDepth), clipNear: Number(c.dataset.cameraNear), clipFar: Number(c.dataset.cameraFar) }))
   for (const edge of Object.values(closeOrbit.gecko)) assert.ok(edge >= -.005 && edge <= 1.005, `close orbit keeps gecko in frame: ${JSON.stringify(closeOrbit)}`)
   assert.ok(Number.isFinite(closeOrbit.near) && Number.isFinite(closeOrbit.far) && closeOrbit.near > closeOrbit.clipNear && closeOrbit.far < closeOrbit.clipFar, `close orbit keeps animal in clipping range: ${JSON.stringify(closeOrbit)}`)
   await page.screenshot({ path: resolve(out, 'close-orbit-390.png'), fullPage: true })
   await page.locator('canvas').focus(); await page.keyboard.press('m'); assert.equal(await page.locator('main').getAttribute('data-misted'), '2')
  await page.getByRole('button', { name: 'Reset', exact: true }).click(); assert.equal(await page.locator('main').getAttribute('data-eaten'), '0'); assert.equal(await page.locator('main').getAttribute('data-fed'), '0')
  await page.reload({ waitUntil: 'networkidle' }); await ready(page); assert.equal(await page.locator('main').getAttribute('data-night'), 'true')
  checks.push('saved night setting, camera zoom/fit and arrows, keyboard mist, reset')

  await page.evaluate(() => { const c = document.querySelector('canvas'); window.__contextRecovery = c.getContext('webgl2').getExtension('WEBGL_lose_context'); window.__contextRecovery.loseContext() })
  await page.getByRole('alert').waitFor(); await page.getByRole('button', { name: 'Try again', exact: true }).click(); await ready(page)
  await page.getByRole('alert').waitFor({ state: 'detached' }); checks.push('real WebGL loss and restoration')
  const failed = await context.newPage(); await failed.route('**/models/gecko-rigged.glb', route => route.abort()); await failed.goto(`${origin}/mini-apps/21-terrarium/`, { waitUntil: 'networkidle' }); await failed.getByRole('alert').waitFor(); await failed.unroute('**/models/gecko-rigged.glb'); await failed.getByRole('button', { name: 'Try again', exact: true }).click(); await ready(failed); await failed.close(); checks.push('model request failure offers retry and recovers')
  const reduced = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 320, height: 740 }, hasTouch: true }); await reduced.route('https://telegram.org/**', route => route.fulfill({ body: '' })); const touch = await reduced.newPage(); await touch.goto(`${origin}/mini-apps/21-terrarium/`, { waitUntil: 'networkidle' }); await ready(touch); assert.equal(await touch.locator('main').getAttribute('data-running'), 'false'); await touch.getByRole('button', { name: 'Продолжить', exact: true }).tap(); await touch.getByRole('button', { name: 'Опрыскать', exact: true }).tap(); assert.equal(await touch.locator('main').getAttribute('data-misted'), '1'); await touch.screenshot({ path: resolve(out, 'touch-320.png'), fullPage: true }); await reduced.close(); checks.push('reduced-motion initial pause and touch resume/mist at 320px')
  assert.deepEqual(errors, [])
  await writeFile(resolve(out, 'results.json'), JSON.stringify({ origin, passed: true, renders, checks, errors }, null, 2))
  console.log('PASS terrarium: metre-scale movement, full silhouette bounds, visible feeding, Blender assets/camera/lights, 16 layouts, preferences, input and WebGL recovery')
} finally { await browser.close() }
