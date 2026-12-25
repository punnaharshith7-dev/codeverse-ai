import { useRef, useEffect, useState } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { common, tint, nameOf, type Snapshot } from '../lib/desk'
import { useMotion } from './Common'

const surface = `
uniform vec3 base;
uniform float key,weight;
varying vec3 loc,norm;
float hash(vec3 p){p=fract(p*0.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float noise(vec3 p){
 vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+1.),f.x),f.y),f.z);
}
void main(){
 vec3 v=normalize(norm);vec3 p=loc*4.+key;
 float cloud=noise(p)+.42*noise(p*2.8)+.22*noise(p*8.);
 float striation=sin(loc.y*63.+cloud*(6.+weight*.4));
 float f=.47+.24*cloud+.12*striation+.11*noise(p*13.);
 float lit=pow(max(0.,dot(v,normalize(vec3(-.65,.72,.37)))),1.3);
 float rim=1.-clamp(v.z,0.,1.);
 vec3 c=(base*.91+vec3(.17,.09,.21))*f*(.09+1.37*lit)+base*.76*pow(rim,2.)+vec3(.87,.8,1.)*pow(rim,7.);
 gl_FragColor=vec4(c,1.);
}`
type MapProps = { rows: Snapshot[]; active: string; choose: (id: string) => void; hero?: boolean }
export default function Starmap({ rows, active, choose, hero = false }: MapProps) {
  const host = useRef<HTMLDivElement>(null),
    motion = useMotion(),
    [flat, setFlat] = useState(false)
  const actions = useRef({ active, choose })
  const move = useRef((id: string) => {})
  useEffect(() => {
    actions.current = { active, choose }
    move.current(active)
  }, [active, choose])
  useEffect(() => {
    const root = host.current!
    if (flat) return
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true })
    if (!gl) {
      setFlat(true)
      return
    }
    root.append(canvas)
    const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(37, 1, 0.1, 120)
    const ctrl = new OrbitControls(camera, canvas)
    ctrl.enableDamping = motion
    ctrl.enablePan = false
    ctrl.enableZoom = !hero
    ctrl.minDistance = 3
    ctrl.maxDistance = 45
    const ray = new T.Raycaster(),
      balls: T.Mesh[] = [],
      rings: T.Mesh[] = [],
      moons: T.Group[] = []
    let seed = 4312
    const rand = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const stars = new T.BufferGeometry()
    stars.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        Array.from({ length: 5400 }, () => rand() * 48 - 24),
        3,
      ),
    )
    scene.add(
      new T.Points(
        stars,
        new T.PointsMaterial({ color: '#ded6ff', size: 0.027, opacity: 0.73, transparent: true }),
      ),
    )
    const halo = document.createElement('canvas')
    halo.width = halo.height = 128
    const ctx = halo.getContext('2d')!,
      grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    grad.addColorStop(0, 'white')
    grad.addColorStop(0.44, 'rgba(255,255,255,.44)')
    grad.addColorStop(1, 'transparent')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 128, 128)
    const map = new T.CanvasTexture(halo)
    const amount = Math.max(rows.length, 1)
    for (let i = 0; i < amount; i++) {
      const r = rows[i],
        a = i * 2.4,
        dist = amount === 1 ? 0 : Math.sqrt(i) * 2.3
      const rad = hero ? 1.16 : Math.min(1, 0.35 + Math.log2((r?.stats.files || 1) + 1) * 0.072)
      const color = r ? tint(r) : '#af76ff'
      const ball = new T.Mesh(
        new T.SphereGeometry(rad, 52, 38),
        new T.ShaderMaterial({
          uniforms: {
            base: { value: new T.Color(color) },
            weight: { value: Math.min(r?.stats.complexity || 2, 20) },
            key: { value: r ? parseInt(r.stats.dna.slice(0, 4), 16) / 981 : 11 },
          },
          vertexShader:
            'varying vec3 loc,norm;void main(){loc=normalize(position);norm=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
          fragmentShader: surface,
        }),
      )
      ball.position.set(dist * Math.cos(a), dist * Math.sin(a) * 0.59, i ? rand() * 2 - 1 : 0)
      ball.rotation.z = 0.32
      balls.push(ball)
      scene.add(ball)
      const glow = new T.Sprite(
        new T.SpriteMaterial({
          map,
          color,
          opacity: 0.36 + (r?.stats.health ?? 80) * 0.006,
          depthWrite: false,
          blending: T.AdditiveBlending,
        }),
      )
      glow.scale.setScalar(5 * rad)
      glow.position.copy(ball.position)
      scene.add(glow)
      const orbit = new T.Group()
      moons.push(orbit)
      orbit.position.copy(ball.position)
      orbit.rotation.z = 0.39
      scene.add(orbit)
      for (let j = 0; j < (hero ? 42 : 10); j++) {
        const size = rad * (1.2 + rand() * 0.95)
        const ring = new T.Mesh(
          new T.RingGeometry(size, size + 0.005 + rand() * 0.011, 128),
          new T.MeshBasicMaterial({
            color: j % 2 ? color : '#dac9ff',
            transparent: true,
            opacity: 0.2 + rand() * 0.48,
            side: T.DoubleSide,
            depthWrite: false,
            blending: T.AdditiveBlending,
          }),
        )
        ring.position.copy(ball.position)
        ring.rotation.set(1.29, 0, 0.34, 'ZXY')
        scene.add(ring)
      }
      for (let j = 0; j < Math.min(7, r?.stats.groups ?? 4); j++) {
        const moon = new T.Mesh(
          new T.SphereGeometry(0.045 + rand() * 0.046, 14, 10),
          new T.MeshBasicMaterial({ color: '#ebe1ff' }),
        )
        const t = j * 1.8 + 1
        moon.position.set(
          Math.cos(t) * rad * 2.1,
          0.45 * Math.sin(t) * rad,
          Math.sin(t) * rad * 2.1,
        )
        orbit.add(moon)
      }
      const mark = new T.Mesh(
        new T.RingGeometry(rad * 1.22, rad * 1.24, 96),
        new T.MeshBasicMaterial({
          color: '#e4d6ff',
          transparent: true,
          opacity: 0.75,
          side: T.DoubleSide,
        }),
      )
      mark.position.copy(ball.position)
      rings.push(mark)
      scene.add(mark)
      for (let j = 0; j < i; j++)
        if (common(r, rows[j]).length) {
          const line = new T.BufferGeometry().setFromPoints([ball.position, balls[j].position])
          scene.add(
            new T.Line(
              line,
              new T.LineBasicMaterial({ color: '#a78aff', transparent: true, opacity: 0.62 }),
            ),
          )
        }
    }
    let frame = 0,
      last = 0,
      home = 8,
      target = new T.Vector3(),
      travel = false
    function resize() {
      const w = root.clientWidth,
        h = root.clientHeight
      if (!w || !h) return
      renderer.setSize(w, h)
      camera.aspect = w / h
      home = hero
        ? 5.65
        : Math.max(6, Math.sqrt(amount) * 4.45, (Math.sqrt(amount) * 7.8) / camera.aspect)
      camera.position.set(0, 0.45, home)
      ctrl.target.set(0, 0, 0)
      camera.updateProjectionMatrix()
      ctrl.update()
      draw()
    }
    function draw() {
      rings.forEach((ring, i) => {
        ring.quaternion.copy(camera.quaternion)
        ring.visible = !hero && rows[i]?.id === actions.current.active
      })
      renderer.render(scene, camera)
    }
    function tick(t: number) {
      if (t - last > 31) {
        const dt = Math.min(0.09, (t - last) / 1000)
        last = t
        balls.forEach((b, i) => {
          b.rotation.y += dt * 0.135
          moons[i].rotation.y += dt * 0.18
        })
        if (travel) {
          const delta = target.clone().sub(ctrl.target).multiplyScalar(0.12)
          camera.position.add(delta)
          ctrl.target.add(delta)
          if (delta.length() < 0.001) travel = false
        }
        ctrl.update()
        draw()
      }
      frame = requestAnimationFrame(tick)
    }
    move.current = (id) => {
      if (hero) return
      const index = rows.findIndex((r) => r.id === id)
      target.copy(index < 0 ? new T.Vector3() : balls[index].position)
      if (motion) travel = true
      else {
        camera.position.add(target.clone().sub(ctrl.target))
        ctrl.target.copy(target)
        ctrl.update()
        draw()
      }
    }
    ctrl.addEventListener('change', draw)
    const ro = new ResizeObserver(resize)
    ro.observe(root)
    resize()
    if (motion) frame = requestAnimationFrame(tick)
    let x = 0,
      y = 0
    canvas.onpointerdown = (e) => {
      x = e.clientX
      y = e.clientY
      travel = false
    }
    canvas.onpointerup = (e) => {
      if (Math.hypot(e.clientX - x, e.clientY - y) > 6) return
      const rect = canvas.getBoundingClientRect()
      ray.setFromCamera(
        new T.Vector2(
          (2 * (e.clientX - rect.left)) / rect.width - 1,
          1 - (2 * (e.clientY - rect.top)) / rect.height,
        ),
        camera,
      )
      const hit = ray.intersectObjects(balls, false)[0]
      if (hit) {
        const r = rows[balls.indexOf(hit.object as T.Mesh)]
        if (r) actions.current.choose(r.id)
      }
    }
    canvas.ondblclick = () => {
      if (actions.current.active) location.hash = 'p/' + actions.current.active
    }
    const lost = () => setFlat(true)
    canvas.addEventListener('webglcontextlost', lost)
    return () => {
      move.current = () => {}
      cancelAnimationFrame(frame)
      ro.disconnect()
      ctrl.dispose()
      scene.traverse((obj) => {
        if (
          obj instanceof T.Mesh ||
          obj instanceof T.Line ||
          obj instanceof T.Points ||
          obj instanceof T.Sprite
        ) {
          obj.geometry.dispose()
          obj.material.dispose()
        }
      })
      map.dispose()
      renderer.dispose()
      canvas.removeEventListener('webglcontextlost', lost)
      renderer.forceContextLoss()
      canvas.remove()
    }
  }, [rows, hero, motion, flat])
  return (
    <div className={'dMap ' + (hero ? 'dHeroMap' : '')}>
      <div ref={host} className="dCanvas" aria-hidden="true" />
      {flat && (
        <div className="dFlat">
          {rows.map((r) => (
            <button key={r.id} style={{ borderColor: tint(r) }} onClick={() => choose(r.id)}>
              {nameOf(r)}
            </button>
          ))}
        </div>
      )}
      {!hero && (
        <button className="dMapMode" onClick={() => setFlat(!flat)}>
          {flat ? 'Try 3D' : '2D list'}
        </button>
      )}
    </div>
  )
}
