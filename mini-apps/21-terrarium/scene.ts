import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mouthPosition, type Terrarium } from './engine'
import { GeckoAnimation } from './animation'

const ASSETS = ['terrarium-environment', 'gecko-rigged', 'cricket-v2'] as const
const ENCLOSURE = new T.Box3(new T.Vector3(-.312, -.035, -.192), new T.Vector3(.312, .365, .192))
const LIGHT_SCALE = .004
type LightState = { light: T.Light; intensity: number; color: T.Color }
type WetMaterial = { material: T.MeshStandardMaterial; roughness: number; color: T.Color }
export type CameraView = 'gecko' | 'terrarium'

export class TerrariumScene {
  renderer: T.WebGLRenderer
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(37, 1, .01, 10)
  ready: Promise<void>
  yaw = 0
  pitch = .3
  zoom = 1
  cameraView: CameraView = 'gecko'
  private observer: ResizeObserver
  private disposed = false
  private gecko: T.Group | null = null
  private insect = new T.Group()
  private animation: GeckoAnimation | null = null
  private lights: LightState[] = []
  private wetMaterials: WetMaterial[] = []
  private mistNodes: T.Object3D[] = []
  private aspect = 1
  private baseYaw = 0
  private basePitch = .3
  private target = new T.Vector3(0, .15, 0)
  private enclosureTarget = new T.Vector3(0, .15, 0)
  private cameraDistance = 0
  private cameraFrame = 0
  private snapCamera = true
  private animalLocalBounds = new T.Box3()
  private animalWorldBounds = new T.Box3()
  private insectLocalBounds = new T.Box3()
  private insectWorldBounds = new T.Box3()
  private boundsPoints: T.Vector3[] = []
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.7))
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = T.PCFShadowMap
    this.renderer.toneMapping = T.ACESFilmicToneMapping; this.renderer.toneMappingExposure = .9; this.renderer.outputColorSpace = T.SRGBColorSpace
    this.renderer.setClearColor('#262b22', 1)
    this.insect.visible = false; this.scene.add(this.insect)
    this.boundsPoints = this.corners(ENCLOSURE)
    const loader = new GLTFLoader()
    this.ready = Promise.allSettled(ASSETS.map(name => loader.loadAsync(`/models/${name}.glb`))).then(results => {
      const assets = results.filter((result): result is PromiseFulfilledResult<GLTF> => result.status === 'fulfilled').map(result => result.value)
      if (this.disposed || assets.length !== ASSETS.length) {
        for (const asset of assets) this.disposeObject(asset.scene)
        if (!this.disposed) throw new Error('Terrarium model load failed')
        return
      }
      const [environment, animal, cricket] = assets
      this.scene.add(environment.scene); environment.scene.updateMatrixWorld(true)
      const authoredCamera = environment.scene.getObjectByName('Terrarium_Camera') || environment.cameras[0]
      if (!(authoredCamera instanceof T.PerspectiveCamera)) throw new Error('The Blender environment must include Terrarium_Camera')
      this.camera.fov = authoredCamera.fov
      const position = authoredCamera.getWorldPosition(new T.Vector3()), forward = authoredCamera.getWorldDirection(new T.Vector3())
      const centre = ENCLOSURE.getCenter(new T.Vector3())
       this.target.copy(position).addScaledVector(forward, centre.clone().sub(position).dot(forward))
       this.enclosureTarget.copy(this.target)
      const offset = position.sub(this.target)
      this.baseYaw = Math.atan2(offset.x, offset.z)
      this.basePitch = Math.max(.12, Math.atan2(offset.y, Math.hypot(offset.x, offset.z)) - .18)
      this.resetCamera()
      const materialSet = new Set<T.Material>()
      environment.scene.traverse(node => {
        if (node instanceof T.Mesh) {
          const materials = Array.isArray(node.material) ? node.material : [node.material]
          const glass = materials.some(material => material.transparent || (material instanceof T.MeshPhysicalMaterial && material.transmission > 0))
          node.castShadow = !glass; node.receiveShadow = !glass
          if (/mist|droplet/i.test(node.name)) { this.mistNodes.push(node); node.visible = false; node.castShadow = false; node.receiveShadow = false }
          for (const material of materials) if (material instanceof T.MeshStandardMaterial && /soil|substrate/i.test(`${node.name} ${material.name}`) && !materialSet.has(material)) {
            materialSet.add(material); this.wetMaterials.push({ material, roughness: material.roughness, color: material.color.clone() })
          }
        }
        if (node instanceof T.Light) {
          this.lights.push({ light: node, intensity: node.intensity, color: node.color.clone() })
          if (node instanceof T.SpotLight || node instanceof T.PointLight || node instanceof T.DirectionalLight) {
            node.castShadow = /Terrarium_Key/i.test(node.name)
            node.shadow.mapSize.set(2048, 2048); node.shadow.bias = -.000005; node.shadow.normalBias = .00035; node.shadow.camera.near = .01; node.shadow.camera.far = 2
            if (node instanceof T.PointLight || node instanceof T.SpotLight) node.decay = 2
            node.shadow.camera.updateProjectionMatrix()
          }
        }
      })
      if (!this.lights.length) throw new Error('The Blender environment must include its lighting')
      this.gecko = animal.scene; this.gecko.scale.setScalar(1)
      // Blender exported transformed geometry and node translations in glTF Y-up coordinates.
      this.scene.add(this.gecko)
      const morphNames = new Set<string>(), skinTextures = new Set<string>(), geckoMeshBounds: { name: string; minY: number; maxY: number }[] = []
      this.gecko.traverse(node => {
        if (!(node instanceof T.Mesh)) return
        node.updateMatrixWorld(true)
        const meshBounds = new T.Box3().setFromObject(node)
        geckoMeshBounds.push({ name: node.name, minY: meshBounds.min.y, maxY: meshBounds.max.y })
        // The gecko casts onto the soil. Its baked shading handles its own folds without self-shadow acne.
        node.castShadow = true; node.receiveShadow = false
        if (node.name === 'SM_ReferenceGecko_Skin' && node.morphTargetDictionary && node.morphTargetInfluences) {
          for (const name of Object.keys(node.morphTargetDictionary)) { morphNames.add(name); node.morphTargetInfluences[node.morphTargetDictionary[name]] = 0 }
          for (const material of Array.isArray(node.material) ? node.material : [node.material]) if (material instanceof T.MeshStandardMaterial && material.map?.image) skinTextures.add(material.map.name)
        }
      })
      this.animation = new GeckoAnimation(this.gecko)
      this.gecko.updateMatrixWorld(true); this.animalLocalBounds.setFromObject(this.gecko)
      cricket.scene.scale.setScalar(.055 * 1.3); cricket.scene.updateMatrixWorld(true)
      const cricketBounds = new T.Box3().setFromObject(cricket.scene)
      cricket.scene.position.y -= cricketBounds.min.y; cricket.scene.updateMatrixWorld(true)
      cricket.scene.traverse(node => { if (node instanceof T.Mesh) { node.castShadow = true; node.receiveShadow = false } })
      this.insect.add(cricket.scene); this.insectLocalBounds.setFromObject(this.insect)
      Object.assign(canvas.dataset, {
        models: 'blender-terrarium-environment,blender-gecko-rigged,blender-cricket-v2', modelAssets: ASSETS.map(name => `${name}.glb`).join(','),
        animationRig: String(this.animation.bones.size), authoredAnimations: animal.animations.map(clip => clip.name).join(','),
        authoredCamera: authoredCamera.name, authoredLights: this.lights.map(({ light }) => light.name).join(','), morphTargets: [...morphNames].join(','),
        lightScale: String(LIGHT_SCALE), skinTextures: [...skinTextures].join(','), geckoLocalBounds: JSON.stringify(this.boxData(this.animalLocalBounds)), geckoMeshBounds: JSON.stringify(geckoMeshBounds), cricketSize: JSON.stringify(cricketBounds.getSize(new T.Vector3()).toArray()),
      })
    })
    this.observer = new ResizeObserver(() => {
      const r = canvas.getBoundingClientRect(); if (!r.width || !r.height) return
      this.aspect = r.width / r.height; this.camera.aspect = this.aspect; this.camera.updateProjectionMatrix(); this.renderer.setSize(r.width, r.height, false); this.snapCamera = true
    }); this.observer.observe(canvas)
  }
  rotate(x: number, y: number) {
    const close = this.cameraView === 'gecko'
    this.yaw = T.MathUtils.clamp(this.yaw + x, close ? -1.15 : this.baseYaw - .7, close ? 1.15 : this.baseYaw + .7)
    this.pitch = T.MathUtils.clamp(this.pitch + y, close ? .28 : Math.max(.1, this.basePitch - .16), close ? .9 : Math.min(.8, this.basePitch + .3))
  }
  setCameraView(value: CameraView) { this.cameraView = value; this.resetCamera() }
  resetCamera() { this.yaw = this.cameraView === 'gecko' ? .32 : this.baseYaw; this.pitch = this.cameraView === 'gecko' ? .48 : this.basePitch; this.zoom = 1; this.snapCamera = true }
  draw(state: Terrarium, _paused: boolean, reduced: boolean) {
    const time = state.time
    this.zoom = T.MathUtils.clamp(this.zoom, .72, 1.65)
    for (const { light, intensity, color } of this.lights) { light.intensity = intensity * LIGHT_SCALE * (state.night ? .4 : 1); light.color.copy(color); if (state.night) light.color.lerp(new T.Color('#abb9de'), .62) }
    for (const { material, roughness, color } of this.wetMaterials) { material.roughness = Math.max(.48, roughness - state.wet * .22); material.color.copy(color).multiplyScalar(1 - state.wet * .15) }
    for (const node of this.mistNodes) node.visible = state.wet > .2
    if (this.gecko) {
      this.gecko.position.set(state.x, 0, state.z); this.gecko.rotation.set(0, state.heading, 0)
      this.animation?.update(state, reduced)
      this.gecko.updateMatrixWorld(true); this.animalWorldBounds.copy(this.animalLocalBounds).applyMatrix4(this.gecko.matrixWorld)
    }
    this.insect.visible = Boolean(state.food || state.heldPrey && state.heldPrey.age < .9)
    this.insect.scale.setScalar(state.heldPrey ? Math.max(.08, 1 - smoothPrey(state.heldPrey.age / .9)) : 1)
    if (state.food) { this.insect.position.set(state.food.x, .0006, state.food.z); this.insect.rotation.y = -.45 + Math.sin(time * 3) * .05 }
    else if (state.heldPrey && this.animation) { this.insect.position.copy(this.animation.mouth); this.insect.rotation.y = state.heading }
    this.insect.updateMatrixWorld(true); this.insectWorldBounds.copy(this.insectLocalBounds).applyMatrix4(this.insect.matrixWorld)
    this.frameCamera(state, reduced)
    const enclosureDepths = this.boundsPoints.map(point => -point.clone().applyMatrix4(this.camera.matrixWorldInverse).z)
    const animalDepths = this.corners(this.animalWorldBounds).map(point => -point.applyMatrix4(this.camera.matrixWorldInverse).z)
    this.renderer.render(this.scene, this.camera)
    const foodScreen = this.insect.position.clone().project(this.camera), foodBounds = this.screenBounds(this.insectWorldBounds), enclosureScreen = this.screenBounds(ENCLOSURE)
    const mouth = mouthPosition(state.x, state.z, state.heading), mouthDistance = state.food ? Math.hypot(state.food.x - mouth.x, state.food.z - mouth.z) : 0
    Object.assign(this.renderer.domElement.dataset, {
      triangles: String(this.renderer.info.render.triangles), renderCalls: String(this.renderer.info.render.calls), simulationTime: String(state.time), cameraYaw: String(this.yaw), cameraZoom: String(this.zoom), cameraView: this.cameraView, cameraTarget: JSON.stringify(this.target.toArray()), cameraDistance: String(this.cameraDistance),
       foodVisible: String(this.insect.visible), foodScreenX: String((foodScreen.x + 1) / 2), foodScreenY: String((1 - foodScreen.y) / 2), foodScreenBounds: JSON.stringify(foodBounds), foodAge: String(state.food?.age ?? 0), mouthDistance: String(mouthDistance),
       lastBiteDistance: String(state.lastBiteDistance),
       lastBiteAge: String(state.lastBiteAge),
       behavior: state.behavior, phaseAge: String(state.phaseAge), speed: String(state.speed), angularVelocity: String(state.angularVelocity), heldPrey: String(Boolean(state.heldPrey)), gait: JSON.stringify(this.animation?.telemetry()),
        cameraNear: String(this.camera.near), cameraFar: String(this.camera.far), enclosureNearDepth: String(Math.min(...enclosureDepths)), enclosureFarDepth: String(Math.max(...enclosureDepths)),
       geckoNearDepth: String(Math.min(...animalDepths)), geckoFarDepth: String(Math.max(...animalDepths)),
       geckoWorldBounds: JSON.stringify(this.boxData(this.animalWorldBounds)), geckoScreenBounds: JSON.stringify(this.screenBounds(this.animalWorldBounds)), enclosureScreenBounds: JSON.stringify(enclosureScreen), geckoPosition: JSON.stringify([state.x, state.z, state.heading]),
    })
  }
  private frameCamera(state: Terrarium, reduced: boolean) {
    const close = this.cameraView === 'gecko' && this.gecko
    const points = close ? this.corners(this.animalLocalBounds).map(point => point.applyMatrix4(this.gecko!.matrixWorld)) : this.boundsPoints
    const trackingFood = Boolean(close && (state.food || state.heldPrey && state.heldPrey.age < .9))
    if (trackingFood) points.push(...this.corners(this.insectWorldBounds))
    const desiredTarget = close ? new T.Box3().setFromPoints(points).getCenter(new T.Vector3()) : this.enclosureTarget.clone()
    // Follow the root's ground position, not the breathing or foot IK offsets.
    if (close) desiredTarget.y = .018
    const now = performance.now() / 1000, dt = Math.min(.1, Math.max(0, now - this.cameraFrame)); this.cameraFrame = now
    const blend = this.snapCamera ? 1 : reduced ? 1 : 1 - Math.exp(-dt * 5)
    this.target.lerp(desiredTarget, blend)
    const direction = new T.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch))
    const right = new T.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), up = new T.Vector3().crossVectors(direction, right)
    const tan = Math.tan(T.MathUtils.degToRad(this.camera.fov / 2)) * (close ? .78 : .91)
    let fit = close ? .24 : 0
    for (const corner of points) {
      const point = corner.clone().sub(this.target)
      fit = Math.max(fit, point.dot(direction) + Math.max(Math.abs(point.dot(right)) / (tan * this.aspect), Math.abs(point.dot(up)) / tan))
    }
    const desiredDistance = fit * this.zoom * (close ? 1.22 : 1)
    // Tracking follows the prey smoothly but does not leave a prey-centered view behind after it is eaten.
    const distanceBlend = this.snapCamera || reduced ? 1 : 1 - Math.exp(-dt * (this.cameraView === 'gecko' && !trackingFood ? 1.6 : 5))
    this.cameraDistance = T.MathUtils.lerp(this.cameraDistance, desiredDistance, distanceBlend)
    // Zoom may crop the tail, but the head, body and planted feet retain a safe near plane.
    this.camera.near = .003
    this.camera.far = Math.max(2, this.cameraDistance + 1)
    this.camera.updateProjectionMatrix()
    this.camera.position.copy(this.target).addScaledVector(direction, this.cameraDistance); this.camera.lookAt(this.target); this.camera.updateMatrixWorld(true)
    this.snapCamera = false
  }
  private corners(box: T.Box3) { const points: T.Vector3[] = []; for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) points.push(new T.Vector3(x, y, z)); return points }
  private screenBounds(box: T.Box3) { const points = this.corners(box).map(point => point.project(this.camera)); return { left: (Math.min(...points.map(p => p.x)) + 1) / 2, right: (Math.max(...points.map(p => p.x)) + 1) / 2, top: (1 - Math.max(...points.map(p => p.y))) / 2, bottom: (1 - Math.min(...points.map(p => p.y))) / 2 } }
  private boxData(box: T.Box3) { return { min: box.min.toArray(), max: box.max.toArray() } }
  restoreContext() { const ext = this.renderer.getContext().getExtension('WEBGL_lose_context'); if (!ext) return false; ext.restoreContext(); return true }
  private disposeObject(root: T.Object3D) {
    const geometries = new Set<T.BufferGeometry>(), materials = new Set<T.Material>(), textures = new Set<T.Texture>()
    root.traverse(node => {
      if (node instanceof T.Mesh || node instanceof T.Line) { geometries.add(node.geometry); for (const material of Array.isArray(node.material) ? node.material : [node.material]) { materials.add(material); for (const value of Object.values(material)) if (value instanceof T.Texture) textures.add(value) } }
      if (node instanceof T.SpotLight || node instanceof T.PointLight || node instanceof T.DirectionalLight) node.shadow.map?.dispose()
    })
    for (const geometry of geometries) geometry.dispose(); for (const material of materials) material.dispose(); for (const texture of textures) texture.dispose()
  }
  dispose() { this.disposed = true; this.observer.disconnect(); this.disposeObject(this.scene); this.renderer.dispose() }
}

function smoothPrey(value: number) { const t = T.MathUtils.clamp(value, 0, 1); return t * t * (3 - 2 * t) }
