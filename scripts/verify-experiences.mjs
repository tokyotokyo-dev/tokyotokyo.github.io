import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { variants, variantUrl } from '../mini-apps/variants.mjs'

const execute = promisify(execFile)
export async function checkExperiences({ browser, origin, root, out, capturePreviews, results, failures }) {
  for (const variant of variants.filter(v => v.kind === 'experience')) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    const page = await context.newPage(), errors = []
    page.on('pageerror', error => errors.push(error.message))
    await context.route('https://telegram.org/js/telegram-web-app.js', route => route.fulfill({ contentType: 'application/javascript', body: 'window.Telegram={WebApp:{initData:"",platform:"unknown"}};' }))
    try {
      await page.goto(`${origin}${variantUrl(variant)}`, { waitUntil: 'networkidle' })
      await page.locator('h1').waitFor()
      await page.evaluate(() => document.fonts.ready)
      assert.equal(await page.locator('.brand-name, .product-card').count(), 0, `${variant.id}: store markup`)
      assert.ok(!(await page.locator('body').innerText()).includes('Your name'), `${variant.id}: store name leaked`)
      assert.ok(!variantUrl(variant, true, 'Custom name').includes('name='))
      const widths = []
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: width > 700 ? 1000 : 844 })
        await page.evaluate(() => new Promise(resolveFrame => requestAnimationFrame(() => requestAnimationFrame(resolveFrame))))
        const geometry = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - innerWidth, controlsOutside: [...document.querySelectorAll('button, input, select')].filter(element => { const r = element.getBoundingClientRect(); return element.checkVisibility() && r.width > 0 && r.height > 0 && (r.left < -1 || r.right > innerWidth + 1) && getComputedStyle(element).position !== 'absolute' }).map(element => element.getAttribute('aria-label') || element.textContent), canvases: [...document.querySelectorAll('canvas')].map(canvas => ({ width: canvas.width, height: canvas.height })) }))
        assert.ok(geometry.overflow <= 1, `${variant.id} ${width}px: overflow ${geometry.overflow}`)
        assert.deepEqual(geometry.controlsOutside, [], `${variant.id} ${width}px: controls outside viewport`)
        await page.screenshot({ path: resolve(out, `${variant.id}-${width}.png`), fullPage: true })
        if (width === 390 && capturePreviews) await page.screenshot({ path: resolve(root, `public/previews/${variant.id}.webp`), type: 'webp' })
        widths.push({ width, ...geometry })
      }
      assert.deepEqual(errors, [], `${variant.id}: browser errors`)
      results.push({ variant: variant.id, widths, interactions: 'standalone app, no store branding, responsive render and controls' })
      console.log(`PASS ${variant.name}: standalone app and 4 widths`)
    } catch (error) { failures.push({ variant: variant.id, message: error.stack }); console.error(`FAIL ${variant.name}: ${error.message}`) }
    finally { await context.close() }
  }
}

export async function checkExperienceWorkflows({ origin, root, out, failures }) {
  const queue = variants.filter(v => v.kind === 'experience')
  const reports = []
  await Promise.all(Array.from({ length: 2 }, async () => {
    while (queue.length) {
      const variant = queue.shift()
      try {
        const { stdout, stderr } = await execute(process.execPath, [resolve(root, `mini-apps/${variant.folder}/.qa/check.mjs`)], { cwd: root, env: { ...process.env, PORTFOLIO_TEST_URL: origin }, timeout: 420000, maxBuffer: 2 * 1024 * 1024 })
        reports.push({ variant: variant.id, passed: true, output: stdout, stderr })
        console.log(`PASS ${variant.name}: app workflow checks`)
      } catch (error) {
        reports.push({ variant: variant.id, passed: false, output: error.stdout, stderr: error.stderr, message: error.message })
        failures.push({ variant: variant.id, message: `Workflow: ${error.message}\n${error.stdout || ''}\n${error.stderr || ''}` })
        console.error(`FAIL ${variant.name} workflow: ${error.message}`)
      }
    }
  }))
  await writeFile(resolve(out, 'experience-workflows.json'), JSON.stringify({ origin, reports }, null, 2))
}
