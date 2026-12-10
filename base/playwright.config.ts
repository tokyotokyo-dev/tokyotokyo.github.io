import { defineConfig } from '@playwright/test'

const port = Number(process.env.BESTIK_UI_PORT ?? 4174)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid BESTIK_UI_PORT')
const baseURL = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: './tests/ui',
  fullyParallel: true,
  use: {
    baseURL,
    browserName: 'chromium',
    channel: 'chrome',
    viewport: { width: 1440, height: 1000 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node tests/fixtures/preview-server.mjs',
    url: baseURL,
    reuseExistingServer: false,
  },
})
