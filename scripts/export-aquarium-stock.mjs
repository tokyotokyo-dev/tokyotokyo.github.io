import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeFile } from 'node:fs/promises'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const require = createRequire(resolve(root, 'base/package.json'))
const { build } = require('esbuild')
const source = resolve(root, 'mini-apps/15-aquarium/engine.ts')
const bundle = await build({ entryPoints: [source], bundle: true, write: false, format: 'esm', platform: 'node' })
const { Aquarium, SPECIES_CONFIG } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)

const aquarium = new Aquarium(20261208)
for (let frame = 0; frame < 720; frame++) aquarium.step(1 / 60, false, .65)
const fish = aquarium.fish.map(item => ({
  species: item.species,
  world: {
    x: (item.x - .5) * .8,
    y: (1 - item.y) * .48,
    z: (item.z - .5) * .36,
  },
  heading: item.heading,
  size: item.size,
  speed: item.speed,
  behavior: item.behavior,
}))
const counts = Object.groupBy(fish, item => item.species)
assert.equal(fish.length, 20)
assert.deepEqual(Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, value.length])), {
  neon: 8, rasbora: 6, gourami: 2, cory: 4,
})
for (const item of fish) {
  const config = SPECIES_CONFIG[item.species]
  const margin = config.capsuleRadius * item.size
  assert.ok(Math.abs(item.world.x) + config.capsuleHalfLength * item.size < .4 - margin)
  assert.ok(item.world.y - margin > .032 && item.world.y + margin < .445)
  assert.ok(Math.abs(item.world.z) + margin < .18)
}

const output = resolve(root, 'artifacts/habitats/aquarium-stock-layout.json')
await writeFile(output, `${JSON.stringify({
  seed: 20261208,
  simulation_seconds: aquarium.time,
  simulation_rate_hz: 60,
  stock: { neon: 8, rasbora: 6, gourami: 2, cory: 4 },
  dimensions_m: { width: .8, height: .48, depth: .36, substrate: .032, surface: .445 },
  fish,
}, null, 2)}\n`, 'utf8')
console.log(`Wrote ${fish.length} validated fish poses to ${output}`)
