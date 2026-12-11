// The robot cell in 3D (three.js): simple shapes, shadows, the fence and the door, markers, TCP axes.
// Pinch and drag to orbit (OrbitControls), double tap to zoom in, buttons +, - and whole view.
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Mat3, Vec3 } from '../../engine'
import { compose, poseToXform } from '../../engine'
import type { Cell, Marker } from '../../sim/cell'
import { bandLength, bandPoint, bandRz } from '../../sim/devices'

/** robot mm, Z up  ->  three metres, Y up */
const P = (v: Vec3) => new THREE.Vector3(v[0] / 1000, v[2] / 1000, -v[1] / 1000)
/** rotation matrix (robot) -> three quaternion */
function Q(R: Mat3): THREE.Quaternion {
  // columns of R are the local axes in robot world; map each to three coordinates
  const ax = (i: number) => new THREE.Vector3(R[i], R[6 + i], -R[3 + i])
  const m = new THREE.Matrix4().makeBasis(ax(0), ax(1), ax(2))
  return new THREE.Quaternion().setFromRotationMatrix(m)
}

const YELLOW = 0xf2c200
const UP = new THREE.Vector3(0, 1, 0)

function link(r: number, color = YELLOW) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 20), new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.1 }))
  m.castShadow = true
  return m
}
function place(m: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  const d = new THREE.Vector3().subVectors(b, a)
  const len = Math.max(d.length(), 1e-4)
  m.position.copy(a).addScaledVector(d, 0.5)
  m.quaternion.setFromUnitVectors(UP, d.normalize())
  m.scale.set(1, len, 1)
}
function ball(r: number, color = YELLOW) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), new THREE.MeshStandardMaterial({ color, roughness: 0.45 }))
  m.castShadow = true
  return m
}

function axes(size: number) {
  const g = new THREE.Group()
  const mk = (dir: THREE.Vector3, color: number) => {
    const a = new THREE.ArrowHelper(dir, new THREE.Vector3(), size, color, size * 0.25, size * 0.12)
    g.add(a)
  }
  // local X red, Y green, Z blue (in the frame's own coordinates, mapped later by the quaternion)
  mk(new THREE.Vector3(1, 0, 0), 0xff4b3e)
  mk(new THREE.Vector3(0, 1, 0), 0x2bd46a)
  mk(new THREE.Vector3(0, 0, 1), 0x4a90d9)
  return g
}

interface Props {
  cell: Cell
  markers?: Marker[]
  className?: string
}

const HOME_VIEW = { target: new THREE.Vector3(0.6, 0.7, 0), pos: new THREE.Vector3(3.6, 2.9, 3.4) }

export function RobotScene({ cell, markers, className }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const api = useRef<{ zoom: (k: number) => void; reset: () => void } | null>(null)
  const markersRef = useRef(markers)
  markersRef.current = markers

  useEffect(() => {
    const el = host.current!
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.setClearColor(0x12171c)
    el.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.fog = new THREE.Fog(0x12171c, 8, 16)
    const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 60)
    camera.position.copy(HOME_VIEW.pos)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.copy(HOME_VIEW.target)
    controls.enableDamping = true
    controls.maxPolarAngle = Math.PI * 0.495
    controls.minDistance = 0.6
    controls.maxDistance = 12
    controls.update()

    // light
    scene.add(new THREE.HemisphereLight(0xdde8f0, 0x1a1f24, 0.9))
    const sun = new THREE.DirectionalLight(0xffffff, 1.6)
    sun.position.set(3, 6, 2)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    const sc = sun.shadow.camera as THREE.OrthographicCamera
    sc.left = -4; sc.right = 4; sc.top = 4; sc.bottom = -4
    scene.add(sun)

    // floor with a grid and the robot's reach circle
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshStandardMaterial({ color: 0x2a3138, roughness: 0.95 }))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    scene.add(floor)
    const grid = new THREE.GridHelper(14, 28, 0x3a444e, 0x323b44)
    grid.position.y = 0.001
    scene.add(grid)
    const reach = new THREE.Mesh(new THREE.RingGeometry(1.78, 1.81, 96), new THREE.MeshBasicMaterial({ color: 0xf2c200, transparent: true, opacity: 0.35 }))
    reach.rotation.x = -Math.PI / 2
    reach.position.y = 0.003
    scene.add(reach)
    // hazard stripes on the floor around the fence area
    const f = cell.def.fence
    const zone = new THREE.Mesh(
      new THREE.PlaneGeometry((f.max[0] - f.min[0]) / 1000, (f.max[1] - f.min[1]) / 1000),
      new THREE.MeshStandardMaterial({ color: 0x343b2a, roughness: 1, transparent: true, opacity: 0.5 })
    )
    zone.rotation.x = -Math.PI / 2
    zone.position.set((f.min[0] + f.max[0]) / 2000, 0.002, -(f.min[1] + f.max[1]) / 2000)
    zone.receiveShadow = true
    scene.add(zone)

    // boxes of the cell
    const doorMat = new THREE.MeshStandardMaterial({ color: 0xf2c200, transparent: true, opacity: 0.55 })
    let door: THREE.Mesh | null = null
    for (const b of cell.def.boxes) {
      const size = new THREE.Vector3((b.max[0] - b.min[0]) / 1000, (b.max[2] - b.min[2]) / 1000, (b.max[1] - b.min[1]) / 1000)
      const color = b.kind === 'fence' ? 0x9aa6b2 : b.kind === 'table' ? 0x6b5b47 : b.kind === 'post' ? 0xc9d1d9 : b.kind === 'pallet' ? 0xb08954 : 0x7d8a96
      const mat = b.kind === 'door' ? doorMat
        : b.kind === 'fence' ? new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.22, roughness: 0.6, side: THREE.DoubleSide })
        : new THREE.MeshStandardMaterial({ color, roughness: 0.7 })
      const m = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), mat)
      m.position.set((b.min[0] + b.max[0]) / 2000, (b.min[2] + b.max[2]) / 2000, -(b.min[1] + b.max[1]) / 2000)
      m.castShadow = b.kind !== 'fence' && b.kind !== 'door'
      m.receiveShadow = true
      if (b.kind === 'fence' || b.kind === 'door') {
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: b.kind === 'door' ? 0xf2c200 : 0x55606b }))
        m.add(edges)
      }
      if (b.kind === 'door') door = m
      scene.add(m)
    }

    // Band: a dark belt with a moving stripe pattern, and the Lichtschranke
    const devs = cell.def.devices ?? {}
    let belt: THREE.Mesh | null = null
    let beam: THREE.Mesh | null = null
    const beamMat = new THREE.MeshBasicMaterial({ color: 0x26b864, transparent: true, opacity: 0.8 })
    if (devs.band) {
      const b = devs.band
      const len = bandLength(b)
      const tex = (() => {
        const cv = new THREE.DataTexture(new Uint8Array([40, 44, 50, 255, 28, 31, 36, 255]), 1, 2)
        cv.wrapS = cv.wrapT = THREE.RepeatWrapping
        cv.magFilter = THREE.NearestFilter
        cv.needsUpdate = true
        cv.repeat.set(1, len / 80)
        return cv
      })()
      belt = new THREE.Mesh(new THREE.PlaneGeometry(b.width / 1000, len / 1000), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }))
      belt.rotation.x = -Math.PI / 2
      const mid = bandPoint(b, len / 2)
      belt.position.copy(P([mid[0], mid[1], b.from[2] + 1]))
      belt.rotation.z = (bandRz(b) - 90) * Math.PI / 180
      belt.receiveShadow = true
      scene.add(belt)
      if (b.ls) {
        const at = bandPoint(b, len - b.ls.at)
        const rz = bandRz(b) * Math.PI / 180
        const nx = -Math.sin(rz), ny = Math.cos(rz)
        const w = b.width / 2 + 60
        const a1 = P([at[0] + nx * w, at[1] + ny * w, b.from[2] + 60]), a2 = P([at[0] - nx * w, at[1] - ny * w, b.from[2] + 60])
        for (const a of [a1, a2]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.03), new THREE.MeshStandardMaterial({ color: 0x1f5fae }))
          post.position.set(a.x, a.y, a.z)
          scene.add(post)
        }
        beam = link(0.004, 0x26b864)
        beam.material = beamMat
        place(beam, a1, a2)
        scene.add(beam)
      }
    }
    // parts (Karton, Zwischenlage)
    const partMeshes = new Map<number, THREE.Mesh>()
    const partMat = new THREE.MeshStandardMaterial({ color: 0xc79a5b, roughness: 0.85 })
    const sheetMat = new THREE.MeshStandardMaterial({ color: 0xd9d2bf, roughness: 0.9 })
    const dropMat = new THREE.MeshStandardMaterial({ color: 0xd9534f, roughness: 0.85 })
    function syncParts() {
      const seen = new Set<number>()
      for (const pt of cell.dev.st.parts) {
        seen.add(pt.id)
        let m = partMeshes.get(pt.id)
        if (!m) {
          m = new THREE.Mesh(new THREE.BoxGeometry(pt.size[0] / 1000, pt.size[2] / 1000, pt.size[1] / 1000), pt.sheet ? sheetMat : partMat)
          m.castShadow = true
          m.receiveShadow = true
          const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0x6b4f2a }))
          m.add(e)
          partMeshes.set(pt.id, m)
          scene.add(m)
        }
        m.material = pt.dropped ? dropMat : pt.sheet ? sheetMat : partMat
        m.position.copy(P([pt.pos[0], pt.pos[1], pt.pos[2] + pt.size[2] / 2]))
        m.rotation.set(0, pt.rz * Math.PI / 180, 0)
      }
      for (const [id, m] of partMeshes) if (!seen.has(id)) { scene.remove(m); m.geometry.dispose(); partMeshes.delete(id) }
    }
    let beltShift = 0

    // robot
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.2, 32), new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.6 }))
    base.position.y = 0.1
    base.castShadow = true
    base.receiveShadow = true
    scene.add(base)
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.33, 32), new THREE.MeshStandardMaterial({ color: YELLOW, roughness: 0.5 }))
    turret.castShadow = true
    scene.add(turret)
    const shoulderBlock = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.3), new THREE.MeshStandardMaterial({ color: YELLOW, roughness: 0.5 }))
    shoulderBlock.castShadow = true
    scene.add(shoulderBlock)
    const upper = link(0.09)
    const elbowLink = link(0.08)
    const fore = link(0.07)
    const wristLink = link(0.055, 0x30353b)
    const jShoulder = ball(0.12, 0x30353b)
    const jElbow = ball(0.1, 0x30353b)
    const jWrist = ball(0.075)
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 24), new THREE.MeshStandardMaterial({ color: 0x9aa6b2, metalness: 0.6, roughness: 0.3 }))
    flange.castShadow = true
    const gripper = link(0.028, 0x5d6670)
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.03, 0.04, 20), new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.9 }))
    cup.castShadow = true
    scene.add(upper, elbowLink, fore, wristLink, jShoulder, jElbow, jWrist, flange, gripper, cup)

    const tcpAxes = axes(0.18)
    scene.add(tcpAxes)
    const ufAxes = axes(0.3)
    scene.add(ufAxes)
    const tcpDot = ball(0.014, 0xff4b3e)
    scene.add(tcpDot)

    const allArm = [turret, shoulderBlock, upper, elbowLink, fore, jWrist]
    const armMats = allArm.map(m => m.material as THREE.MeshStandardMaterial)

    // markers
    const markerGroup = new THREE.Group()
    scene.add(markerGroup)
    let markerKey = ''
    const syncMarkers = () => {
      const list = markersRef.current ?? []
      const key = list.map(m => m.id + m.at.join(',')).join('|')
      if (key === markerKey) return
      markerKey = key
      markerGroup.clear()
      for (const mk of list) {
        const s = new THREE.Mesh(new THREE.SphereGeometry((mk.radius ?? 10) / 1000, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffd43b, emissive: 0x8a6d00, transparent: true, opacity: 0.85 }))
        s.position.copy(P(mk.at))
        markerGroup.add(s)
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, mk.at[2] / 1000, 6), new THREE.MeshBasicMaterial({ color: 0xffd43b, transparent: true, opacity: 0.4 }))
        stick.position.set(mk.at[0] / 1000, mk.at[2] / 2000, -mk.at[1] / 1000)
        markerGroup.add(stick)
      }
    }

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight
      renderer.setSize(w, h, false)
      camera.aspect = w / Math.max(1, h)
      camera.updateProjectionMatrix()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(el)
    resize()

    // double tap / double click: zoom in toward the tapped point's direction
    let lastTap = 0
    const onPointerUp = (e: PointerEvent) => {
      const now = performance.now()
      if (now - lastTap < 300 && e.isPrimary) zoom(0.6)
      lastTap = now
    }
    renderer.domElement.addEventListener('pointerup', onPointerUp)

    function zoom(k: number) {
      const d = new THREE.Vector3().subVectors(camera.position, controls.target)
      const len = THREE.MathUtils.clamp(d.length() * k, controls.minDistance, controls.maxDistance)
      camera.position.copy(controls.target).addScaledVector(d.normalize(), len)
      controls.update()
    }
    api.current = {
      zoom,
      reset: () => { controls.target.copy(HOME_VIEW.target); camera.position.copy(HOME_VIEW.pos); controls.update() }
    }

    let raf = 0
    const frame = () => {
      const c = cell.c
      const ch = c.chain()
      turret.position.set(0, 0.2 + 0.165, 0)
      turret.rotation.y = c.joints[0] * Math.PI / 180
      const sh = P(ch.shoulder)
      shoulderBlock.position.set(sh.x * 0.6, sh.y - 0.05, sh.z * 0.6)
      shoulderBlock.rotation.y = c.joints[0] * Math.PI / 180
      jShoulder.position.copy(sh)
      place(upper, sh, P(ch.elbow))
      jElbow.position.copy(P(ch.elbow))
      place(elbowLink, P(ch.elbow), P(ch.forearm))
      place(fore, P(ch.forearm), P(ch.wrist))
      jWrist.position.copy(P(ch.wrist))
      place(wristLink, P(ch.wrist), P(ch.flange.p))
      flange.position.copy(P(ch.flange.p))
      // flange disk faces along the tool Z
      const zf = new THREE.Vector3(ch.flange.R[2], ch.flange.R[8], -ch.flange.R[5])
      flange.quaternion.setFromUnitVectors(UP, zf)
      if (cell.def.gripper) {
        const tip = compose(ch.flange, poseToXform(cell.def.gripper)).p
        place(gripper, P(ch.flange.p), P(tip))
        cup.position.copy(P(tip)).addScaledVector(zf, -0.02)
        cup.quaternion.setFromUnitVectors(UP, zf.clone().negate())
        gripper.visible = cup.visible = true
      } else gripper.visible = cup.visible = false
      // TCP and frames
      const t = c.tcpWorld()
      tcpDot.position.copy(P(t.p))
      tcpAxes.position.copy(P(t.p))
      tcpAxes.quaternion.copy(Q(c.coord === 'TOOL' ? t.R : c.coord === 'USER' ? c.ufXform().R : [1, 0, 0, 0, 1, 0, 0, 0, 1]))
      tcpAxes.visible = c.coord !== 'JOINT'
      const uf = c.ufXform()
      ufAxes.visible = c.uf !== 0
      ufAxes.position.copy(P(uf.p))
      ufAxes.quaternion.copy(Q(uf.R))
      // collision: the arm glows red
      const hit = c.alarms.some(a => a.code === 'SRVO-050')
      for (const m of armMats) m.emissive.setHex(hit ? 0x7a0a05 : 0x000000)
      if (door) { door.visible = !cell.doorOpen; doorMat.opacity = 0.55 }
      // devices
      const ds = cell.dev.st
      const cupMat = cup.material as THREE.MeshStandardMaterial
      cupMat.emissive.setHex(ds.grip >= 1 ? (ds.held ? 0x1d6b3a : 0x6b5200) : 0x000000)
      if (belt && devs.band && ds.bandRunning) {
        const map = (belt.material as THREE.MeshStandardMaterial).map
        if (map) { beltShift = performance.now() * devs.band.speed / 80000; map.offset.y = -beltShift }
      }
      if (beam && devs.band?.ls) beamMat.color.setHex(cell.c.DI[devs.band.ls.di] ? 0xd9534f : 0x26b864)
      syncParts()
      syncMarkers()
      controls.update()
      renderer.render(scene, camera)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
      controls.dispose()
      renderer.dispose()
      scene.traverse(o => {
        const m = o as THREE.Mesh
        m.geometry?.dispose?.()
        const mat = m.material as THREE.Material | THREE.Material[] | undefined
        if (Array.isArray(mat)) mat.forEach(x => x.dispose())
        else mat?.dispose?.()
      })
      el.removeChild(renderer.domElement)
    }
  }, [cell])

  return (
    <div className={`scene ${className ?? ''}`} data-touch="own">
      <div className="scene-canvas" ref={host} />
      <div className="scene-tools">
        <button onClick={() => api.current?.zoom(0.8)} aria-label="Ближе">+</button>
        <button onClick={() => api.current?.zoom(1.25)} aria-label="Дальше">−</button>
        <button onClick={() => api.current?.reset()} aria-label="Весь вид">⤢</button>
      </div>
    </div>
  )
}
