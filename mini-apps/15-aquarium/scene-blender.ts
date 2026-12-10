import * as T from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { Aquarium, Fish } from './engine'
import { FishAnimation } from './fish-animation'
import { varyPlant } from './plants'
import { TANK, SPECIES_IDS, STOCK, worldPosition, type SpeciesId } from './habitat'

type AuthoredLight = { light: T.Light; intensity: number; color: T.Color }
type Plant = { node: T.Object3D; rotation: T.Quaternion; phase: number }
const BOUNDS = new T.Box3(new T.Vector3(-.41, -.018, -.19), new T.Vector3(.41, .49, .19))
const LIGHT_SCALE = .004
const asVector = (x: number, y: number, z: number) => { const p = worldPosition(x, y, z); return new T.Vector3(p.x, p.y, p.z) }

export class AquariumScene {
  readonly renderer: T.WebGLRenderer
  readonly scene = new T.Scene()
  readonly camera = new T.PerspectiveCamera(38, 1, .005, 10)
  readonly ready: Promise<void>
  readonly fish: T.Group[] = []
  yaw = .20
  pitch = .10
  zoom = 1
  private aspect = 1
  private disposed = false
  private observer: ResizeObserver
  private contextRecovery: WEBGL_lose_context | null
  private lights: AuthoredLight[] = []
  private plants: Plant[] = []
  private animations: FishAnimation[] = []
  private bubbles: T.InstancedMesh | null = null
  private flakes: T.InstancedMesh | null = null
  private ripples: T.Mesh[] = []
  private water: T.ShaderMaterial | null = null
  private caustics: T.ShaderMaterial | null = null
  private dummy = new T.Object3D()
  private ray = new T.Raycaster()
  private plane = new T.Plane(new T.Vector3(0, 0, 1), 0)
  private target = new T.Vector3(0, .24, 0)
  private lastTime = -1
  private debug = new URLSearchParams(location.search).has('debug')
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.7))
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = T.PCFShadowMap
    this.renderer.outputColorSpace = T.SRGBColorSpace; this.renderer.toneMapping = T.ACESFilmicToneMapping; this.renderer.toneMappingExposure = .95
    this.renderer.setClearColor('#202b2f', 1)
    this.scene.fog = new T.FogExp2('#25433c', .32)
    this.contextRecovery = this.renderer.getContext().getExtension('WEBGL_lose_context')
    this.observer = new ResizeObserver(() => {
      const rect = canvas.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      this.aspect = rect.width / rect.height; this.camera.aspect = this.aspect; this.camera.updateProjectionMatrix(); this.renderer.setSize(rect.width, rect.height, false)
    })
    this.observer.observe(canvas)
    const loader = new GLTFLoader()
    const names = ['aquarium-environment', ...SPECIES_IDS.map(id => `fish-${id}`)]
    this.ready = Promise.allSettled(names.map(name => loader.loadAsync(`/models/${name}.glb`))).then(results => {
      const loaded = results.filter((result): result is PromiseFulfilledResult<GLTF> => result.status === 'fulfilled').map(result => result.value)
      if (this.disposed || loaded.length !== names.length) {
        for (const asset of loaded) this.release(asset.scene)
        if (!this.disposed) throw new Error('Aquarium asset load failed')
        return
      }
      const environment = loaded[0]
      this.scene.add(environment.scene); environment.scene.updateMatrixWorld(true)
      const camera = environment.scene.getObjectByName('Aquarium_Camera') ?? environment.cameras[0]
      if (!(camera instanceof T.PerspectiveCamera)) throw new Error('Aquarium scene has no authored camera')
      this.camera.fov = camera.fov; this.camera.updateProjectionMatrix()
      environment.scene.traverse(node => {
        if (node instanceof T.Light) {
          this.lights.push({ light: node, intensity: node.intensity, color: node.color.clone() })
          if (node instanceof T.SpotLight || node instanceof T.PointLight || node instanceof T.DirectionalLight) {
            node.castShadow = /Aquarium_Key/.test(node.name); node.shadow.mapSize.set(1024, 1024)
            node.shadow.camera.near = .005; node.shadow.camera.far = 3; node.shadow.bias = -.000005; node.shadow.normalBias = .0004; node.shadow.camera.updateProjectionMatrix()
            node.shadow.radius = 5; node.shadow.intensity = .42
          }
        }
        if (/^Plant_/.test(node.name)) {
          varyPlant(node)
          this.plants.push({ node, rotation: node.quaternion.clone(), phase: this.plants.length * 1.37 })
        }
        if (node instanceof T.Mesh) {
          const materials = Array.isArray(node.material) ? node.material : [node.material]
          const translucent = materials.some(mat => mat.transparent || mat instanceof T.MeshPhysicalMaterial && mat.transmission > 0)
          let plant = false
          node.traverseAncestors(ancestor => { if (ancestor.name.startsWith('Plant_')) plant = true })
          node.castShadow = !translucent && !plant && !/Leaf|Plant|Caustic|Surface|FX_/.test(node.name)
          node.receiveShadow = !translucent && node.name !== 'SM_Aquarium_RearField'
          if (/Glass/.test(node.name)) for (const material of materials) {
            material.transparent = true; material.opacity = .045; material.depthWrite = false; material.side = T.DoubleSide
            if (material instanceof T.MeshPhysicalMaterial) material.transmission = 0
          }
        }
      })
      if (!this.lights.length) throw new Error('Aquarium scene has no authored lights')
      const ambient = new T.HemisphereLight('#c2d8cb', '#433d29', .22)
      ambient.name = 'Aquarium_WaterScatter'
      this.scene.add(ambient); this.lights.push({ light: ambient, intensity: ambient.intensity / LIGHT_SCALE, color: ambient.color.clone() })
      const water = environment.scene.getObjectByName('SM_Aquarium_WaterSurface')
      const caustics = environment.scene.getObjectByName('SM_Aquarium_Caustics')
      if (!(water instanceof T.Mesh) || !(caustics instanceof T.Mesh)) throw new Error('Aquarium water meshes are missing')
      this.water = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide,
        uniforms: { time: { value: 0 }, light: { value: 1 } },
        vertexShader: 'varying vec2 vUv; uniform float time; void main(){vUv=uv;vec3 p=position;p.y+=sin(p.x*34.+time)*.0005+cos(p.z*43.+time*.7)*.0003;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
        fragmentShader: 'varying vec2 vUv;uniform float time;uniform float light;void main(){float a=sin(vUv.x*55.+sin(vUv.y*18.+time)*2.+time*.7);float b=cos(vUv.y*44.+sin(vUv.x*22.+time*.5)*2.);float shine=pow(max(0.,a*b),12.);gl_FragColor=vec4(mix(vec3(.12,.23,.38),vec3(.59,.78,.68),light),.025+shine*.085);}' })
      this.caustics = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending,
        uniforms: { time: { value: 0 }, light: { value: 1 } },
        vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: 'varying vec2 vUv;uniform float time;uniform float light;void main(){vec2 p=vUv*15.;float n=sin(p.x*2.1+sin(p.y*2.+time*.4))+cos(p.y*3.+sin(p.x+time*.25)*2.);float a=pow(1.-abs(sin(n*2.)),18.)*.09;gl_FragColor=vec4(mix(vec3(.1,.2,.4),vec3(.8,.9,.65),light),a);}' })
      water.material = this.water; water.castShadow = false; water.receiveShadow = false
      caustics.material = this.caustics; caustics.castShadow = false; caustics.receiveShadow = false
      this.bubbles = this.particles(environment.scene, 'FX_Bubble', 160)
      this.flakes = this.particles(environment.scene, 'FX_Flake', 100)
      const rippleTemplate = environment.scene.getObjectByName('FX_Ripple')
      if (!(rippleTemplate instanceof T.Mesh)) throw new Error('Aquarium ripple mesh is missing')
      rippleTemplate.visible = false
      const ring = this.templateGeometry(rippleTemplate); ring.rotateX(Math.PI / 2)
      for (let i = 0; i < 12; i++) {
        const mesh = new T.Mesh(ring, new T.MeshBasicMaterial({ color: '#beded8', transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false }))
        mesh.visible = false; this.ripples.push(mesh); this.scene.add(mesh)
      }
      const gltfClips: Record<string, string[]> = {}
      SPECIES_IDS.forEach((species, index) => {
        const asset = loaded[index + 1]; gltfClips[species] = asset.animations.map(clip => clip.name)
        for (let n = 0; n < STOCK[species]; n++) {
          const model = clone(asset.scene) as T.Group
          model.traverse(node => { if (node instanceof T.SkinnedMesh) { node.castShadow = true; node.frustumCulled = false } })
          model.userData.species = species
          this.scene.add(model); this.fish.push(model); this.animations.push(new FishAnimation(model, species))
        }
      })
      Object.assign(canvas.dataset, {
        models: 'blender-aquarium-environment,blender-neon,blender-rasbora,blender-gourami,blender-cory', modelAssets: names.map(name => `${name}.glb`).join(','),
        authoredCamera: camera.name, authoredLights: this.lights.map(record => record.light.name).join(','), lightScale: String(LIGHT_SCALE),
        species: SPECIES_IDS.join(','), fishCount: String(this.fish.length), skinnedFish: String(this.animations.length), gltfClips: JSON.stringify(gltfClips),
      })
    })
  }
  private templateGeometry(mesh: T.Mesh) {
    const geometry = mesh.geometry.clone()
    const scale = new T.Vector3(), rotation = new T.Quaternion()
    mesh.matrixWorld.decompose(new T.Vector3(), rotation, scale)
    geometry.applyMatrix4(new T.Matrix4().compose(new T.Vector3(), rotation, scale)); geometry.center(); geometry.computeBoundingBox()
    const size = geometry.boundingBox!.getSize(new T.Vector3())
    geometry.scale(2 / Math.max(size.x, size.y, size.z), 2 / Math.max(size.x, size.y, size.z), 2 / Math.max(size.x, size.y, size.z))
    return geometry
  }
  private particles(root: T.Group, name: string, count: number) {
    const template = root.getObjectByName(name)
    if (!(template instanceof T.Mesh)) throw new Error(`Aquarium particle template missing: ${name}`)
    template.visible = false
    const batch = new T.InstancedMesh(this.templateGeometry(template), template.material, count)
    batch.count = 0; batch.frustumCulled = false; this.scene.add(batch); return batch
  }
  point(x: number, y: number) {
    this.ray.setFromCamera(new T.Vector2(x * 2 - 1, 1 - y * 2), this.camera)
    const hit = this.ray.ray.intersectPlane(this.plane, new T.Vector3())
    return hit ? { x: T.MathUtils.clamp(hit.x / TANK.width + .5, .05, .95), y: T.MathUtils.clamp(1 - hit.y / TANK.height, .08, .9) } : { x, y }
  }
  rotate(dx: number, dy: number) { this.yaw = T.MathUtils.clamp(this.yaw + dx, -.75, .75); this.pitch = T.MathUtils.clamp(this.pitch + dy, -.08, .48) }
  resetCamera() { this.yaw = .20; this.pitch = .10; this.zoom = 1 }
  restoreContext() { if (!this.contextRecovery) return false; this.contextRecovery.restoreContext(); return true }
  draw(state: Aquarium, flow: number, reduced: boolean, _paused = false) {
    const reset = state.time < this.lastTime
    const dt = this.lastTime < 0 || reset ? 0 : Math.min(.25, state.time - this.lastTime)
    if (reset) for (const animation of this.animations) animation.reset()
    this.lastTime = state.time
    for (const { light, intensity, color } of this.lights) {
      const level = light instanceof T.HemisphereLight ? .48 + state.light * .52 : .16 + state.light * .84
      light.intensity = intensity * LIGHT_SCALE * level
      light.color.copy(color); if (state.light < 1) light.color.lerp(new T.Color('#819bd7'), (1 - state.light) * .6)
    }
    for (const material of [this.water, this.caustics]) if (material) { material.uniforms.time.value = state.time; material.uniforms.light.value = state.light }
    const direction = new T.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch))
    const right = new T.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), up = new T.Vector3().crossVectors(direction, right)
    const tan = Math.tan(T.MathUtils.degToRad(this.camera.fov / 2)) * .94
    let distance = 0
    for (const corner of this.corners(BOUNDS)) { const p = corner.sub(this.target); distance = Math.max(distance, p.dot(direction) + Math.max(Math.abs(p.dot(right)) / (tan * this.aspect), Math.abs(p.dot(up)) / tan)) }
    this.camera.position.copy(this.target).addScaledVector(direction, distance * this.zoom); this.camera.lookAt(this.target); this.camera.updateMatrixWorld(true)
    this.fish.forEach((model, i) => {
      const fish = state.fish[i] as Fish & { heading?: number; pitch?: number; roll?: number }
      if (!fish) return
      model.position.copy(asVector(fish.x, fish.y, fish.z)); model.scale.setScalar(fish.size)
      const yaw = fish.heading ?? Math.atan2(-fish.vz * TANK.depth, fish.vx * TANK.width)
      const pitch = fish.pitch ?? Math.atan2(-fish.vy * TANK.height, Math.hypot(fish.vx * TANK.width, fish.vz * TANK.depth))
      model.quaternion.setFromEuler(new T.Euler(0, yaw, 0)).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), pitch)).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), fish.roll ?? 0))
      this.animations[i].update(fish, dt, reduced)
    })
    this.plants.forEach(plant => plant.node.quaternion.copy(plant.rotation).multiply(new T.Quaternion().setFromEuler(new T.Euler(Math.sin(state.time * .7 + plant.phase) * .012 * flow, 0, Math.sin(state.time * .55 + plant.phase) * .018 * flow))))
    if (this.bubbles) {
      this.bubbles.count = Math.min(160, state.bubbles.length)
      state.bubbles.slice(0, 160).forEach((bubble, i) => { this.dummy.position.copy(asVector(bubble.x, bubble.y, bubble.z)); this.dummy.scale.setScalar(bubble.r * TANK.width); this.dummy.rotation.set(0, 0, 0); this.dummy.updateMatrix(); this.bubbles!.setMatrixAt(i, this.dummy.matrix) })
      this.bubbles.instanceMatrix.needsUpdate = true
    }
    if (this.flakes) {
      this.flakes.count = Math.min(100, state.food.length)
      state.food.slice(0, 100).forEach((flake, i) => { this.dummy.position.copy(asVector(flake.x, flake.y, flake.z)); this.dummy.scale.set(.0012, .00045, .0009); this.dummy.rotation.set(state.time + flake.wobble, flake.wobble, state.time * .4); this.dummy.updateMatrix(); this.flakes!.setMatrixAt(i, this.dummy.matrix) })
      this.flakes.instanceMatrix.needsUpdate = true
    }
    this.ripples.forEach((mesh, i) => { const ripple = state.ripples[Math.floor(i / 2)]; mesh.visible = Boolean(ripple); if (!ripple) return; mesh.position.copy(asVector(ripple.x, ripple.y, 1.005)); mesh.scale.setScalar(.006 + ripple.age * .048 + i % 2 * .012); (mesh.material as T.MeshBasicMaterial).opacity = Math.max(0, .4 - ripple.age * .3) })
    this.renderer.render(this.scene, this.camera)
    const corners = this.corners(BOUNDS).map(p => p.project(this.camera))
    Object.assign(this.renderer.domElement.dataset, { renderCalls: String(this.renderer.info.render.calls), triangles: String(this.renderer.info.render.triangles), cameraYaw: String(this.yaw), cameraZoom: String(this.zoom), simulationTime: String(state.time), enclosureScreenBounds: JSON.stringify({ left: (Math.min(...corners.map(p => p.x)) + 1) / 2, right: (Math.max(...corners.map(p => p.x)) + 1) / 2, top: (1 - Math.max(...corners.map(p => p.y))) / 2, bottom: (1 - Math.min(...corners.map(p => p.y))) / 2 }) })
    if (this.debug) this.renderer.domElement.dataset.fishGait = JSON.stringify(this.animations.map(animation => animation.telemetry()))
  }
  private corners(box: T.Box3) { const corners: T.Vector3[] = []; for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new T.Vector3(x, y, z)); return corners }
  private release(root: T.Object3D) {
    const geometries = new Set<T.BufferGeometry>(), materials = new Set<T.Material>(), textures = new Set<T.Texture>()
    root.traverse(node => { if (node instanceof T.Mesh) { geometries.add(node.geometry); for (const material of Array.isArray(node.material) ? node.material : [node.material]) { materials.add(material); for (const value of Object.values(material)) if (value instanceof T.Texture) textures.add(value) } } if (node instanceof T.SpotLight || node instanceof T.PointLight || node instanceof T.DirectionalLight) node.shadow.map?.dispose() })
    for (const geometry of geometries) geometry.dispose(); for (const material of materials) material.dispose(); for (const texture of textures) texture.dispose()
  }
  dispose() { this.disposed = true; this.observer.disconnect(); this.release(this.scene); this.renderer.dispose() }
}
