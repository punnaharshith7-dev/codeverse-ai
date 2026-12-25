import * as T from 'three'
import { Flight, randomStream, type SceneRenderer } from './flight'
import { knotVertex, knotFragment } from './flux'

const surfaceVertex = `
varying vec3 normalV,viewV,pos;
void main(){
 pos=position;
 normalV=normalMatrix*normal;
 vec4 p=modelViewMatrix*vec4(position,1.);
 viewV=-p.xyz;
 gl_Position=projectionMatrix*p;
}`
const surfaceFragment = `
uniform float t,warm,energy,focus;
uniform vec2 pointer;
uniform sampler2D grain;
varying vec3 normalV,viewV,pos;
float noise(vec2 p){return texture2D(grain,p).r;}
float fbm(vec2 p){
 return .54*noise(p)+.26*noise(p*2.14+.17)+.14*noise(p*4.4+.56)+.06*noise(p*9.1);
}
void main(){
 vec3 n=normalize(normalV),v=normalize(viewV),p=normalize(pos);
 vec3 light=normalize(vec3(-.52+pointer.x*.4,.89-pointer.y*.22,.08));
 float sun=dot(n,light);
 float lit=smoothstep(-.22,1.,sun);
 float rim=1.-clamp(dot(v,n),0.,1.);
 // Cartesian noise on the sphere avoids a longitude seam during a full rotation.
 vec2 a=vec2(p.x+p.z*.35,p.y);
 float w=fbm(a*.015+vec2(t*.00055,.24));
 float storm=fbm(vec2(p.z*.028,p.y*.065)+w*.013);
 float latitude=p.y+w*.11+storm*.058;
 float gas=fbm(vec2(p.x*.051+p.z*.013,latitude*.66));
 float filaments=fbm(vec2(p.z*.21,latitude*2.4)+gas*.036);
 float terrain=gas*.51+filaments*.34+storm*.15;
 float l=lit*(.21+1.36*pow(terrain,2.1))+.11*max(0.,sun);
 vec3 base=mix(vec3(.47,.19,1.),vec3(1.,.32,.15),warm);
 base=mix(base,vec3(.22,.68,1.),focus*.41);
 vec3 color=vec3(.022,.011,.067)+base*l+vec3(.62,.48,.64)*l*l;
 color+=vec3(.08,.14,.38)*pow(max(dot(n,normalize(vec3(.76,-.88,.11))),0.),5.)*(.54+terrain*.75);
 color+=base*(pow(rim,2.4)*(.67+lit*1.36)+energy*.24);
 color+=vec3(1.,.82,1.)*pow(rim,8.)*(.64+lit*1.5);
 color+=vec3(.44,.22,.52)*pow(max(sun,0.),10.);
 color+=vec3(1.,.69,1.)*max(0.,noise(a*.75)-.89)*3.6*smoothstep(.55,.70,terrain)*(1.-lit);
 color+=(noise(gl_FragCoord.xy/512.)-.5)*.024;
 gl_FragColor=vec4(color,1.);
}`
const ringVertex = `
varying vec2 local;
void main(){
 local=position.xy;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const ringFragment = `
varying vec2 local;
uniform float t,warm,energy,focus,phase;
uniform sampler2D grain;
float band(float a,float b,float r){return smoothstep(a,a+.009,r)*(1.-smoothstep(b-.01,b,r));}
void main(){
 float r=length(local);
 float a=atan(local.y,local.x);
 float detail=texture2D(grain,vec2(r*.82,.5)).r;
 float trail=pow(.5+.5*cos(a*4.+r*8.-t*.88),6.);
 float mask=.16*band(1.1,1.32,r)+.42*band(1.35,1.55,r)+.96*band(1.55,1.63,r)+.62*band(1.64,1.78,r)+.31*band(1.83,1.97,r)+.14*band(2.01,2.12,r);
 float edge=pow(.5+.5*cos(r*114.),6.);
 float light=(.08+detail*.78+trail*.25+edge*.33)*mask;
 float wave=exp(-26.*abs(r-(phase*1.59+.94)))*energy;
 vec3 color=mix(vec3(.62,.39,1.),vec3(1.,.49,.25),warm);
 color=mix(color,vec3(.34,.72,1.),focus*.53);
 color+=vec3(.42,.36,.5)*(detail+trail*.53);
 gl_FragColor=vec4(color,clamp(light+wave*1.7,0.,1.));
}`

function gradient() {
  const el = document.createElement('canvas')
  el.width = el.height = 192
  const ctx = el.getContext('2d')!
  const g = ctx.createRadialGradient(96, 96, 0, 96, 96, 96)
  for (const [pos, alpha] of [
    [0, 1],
    [0.06, 0.93],
    [0.2, 0.63],
    [0.42, 0.31],
    [0.74, 0.06],
    [1, 0],
  ])
    g.addColorStop(pos, 'rgba(255,255,255,' + alpha + ')')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 192, 192)
  return new T.CanvasTexture(el)
}
function glyph(mark: string) {
  const el = document.createElement('canvas')
  el.width = el.height = 192
  const c = el.getContext('2d')!
  c.fillStyle = '#100c27'
  c.fillRect(0, 0, 192, 192)
  const g = c.createLinearGradient(0, 0, 132, 192)
  g.addColorStop(0, '#a177ff')
  g.addColorStop(0.48, '#4a259a')
  g.addColorStop(1, '#190f40')
  c.fillStyle = g
  c.fillRect(1, 1, 190, 190)
  c.fillStyle = '#f6eeff'
  c.font = 'bold ' + (mark === '</>' ? 74 : 94) + 'px monospace'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.shadowColor = '#dccfff'
  c.shadowBlur = 14
  c.fillText(mark, 96, 101)
  const tx = new T.CanvasTexture(el)
  tx.colorSpace = T.SRGBColorSpace
  return tx
}

// Render the entire login sculpture in one context. Meshes share the same camera and depth buffer.
export function space(
  canvas: HTMLCanvasElement,
  context: WebGL2RenderingContext,
  rig: Flight,
  kind: number,
): SceneRenderer {
  const renderer = new T.WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  })
  renderer.setClearColor(0, 0)
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(30, 1, 0.1, 80)
  camera.position.z = 10
  const group = new T.Group(),
    world = new T.Group()
  scene.add(group)
  group.add(world)
  const rnd = randomStream(),
    warm = kind === 2,
    knot = kind === 1
  const accent = warm ? '#ff763c' : '#793bff',
    pale = warm ? '#ffcb94' : '#d9bbff'
  const dust = Uint8Array.from({ length: 512 * 512 }, () => Math.floor(rnd() * 256))
  const grain = new T.DataTexture(dust, 512, 512, T.RedFormat)
  grain.wrapS = grain.wrapT = T.RepeatWrapping
  grain.magFilter = grain.minFilter = T.LinearFilter
  grain.needsUpdate = true
  const glow = gradient(),
    textures: T.Texture[] = [glow, grain]
  const uniforms = {
    grain: { value: grain },
    t: { value: 0 },
    pointer: { value: new T.Vector2() },
    warm: { value: +warm },
    energy: { value: 0 },
    focus: { value: 0 },
    phase: { value: 2 },
  }
  function sprite(
    parent: T.Object3D,
    color: string,
    opacity: number,
    size: number,
    x: number,
    y: number,
    z: number,
  ) {
    const obj = new T.Sprite(
      new T.SpriteMaterial({
        map: glow,
        color,
        opacity,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    )
    obj.position.set(x, y, z)
    obj.scale.setScalar(size)
    obj.renderOrder = -3
    parent.add(obj)
    return obj
  }
  const haze = sprite(group, accent, 0.95, 5.9, -0.22, 0.34, -1.9)
  sprite(group, warm ? '#ffb340' : '#5d55ff', 0.66, 4.1, 0.49, -0.17, -1.4)
  const flares = new T.Group()
  group.add(flares)
  flares.position.set(-0.51, 0.88, 0.05)
  sprite(flares, accent, 0.97, 1.16, 0, 0, 0)
  sprite(flares, '#fff0ff', 1, 0.24, 0, 0, 0.03)
  const streak = sprite(flares, pale, 0.93, 1.68, 0, 0, 0.04)
  streak.scale.y = 0.025
  streak.material.rotation = 0.32
  function points(parent: T.Object3D, xyz: number[], size: number, opacity: number, color: string) {
    const geom = new T.BufferGeometry()
    geom.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    const material = new T.PointsMaterial({
      size,
      transparent: true,
      opacity,
      color,
      blending: T.AdditiveBlending,
      depthWrite: false,
    })
    const field = new T.Points(geom, material)
    parent.add(field)
    return field
  }
  const sky = points(
    scene,
    Array.from({ length: 6800 * 3 }, (_, i) => (i % 3 === 2 ? rnd() * 11 - 8 : (rnd() - 0.5) * 17)),
    0.008,
    0.7,
    '#d4ccff',
  )
  const bright = points(
    scene,
    Array.from({ length: 1000 * 3 }, (_, i) => (i % 3 === 2 ? rnd() * 10 - 6 : (rnd() - 0.5) * 14)),
    0.014,
    0.92,
    '#ebdbff',
  )
  function orbit(parent: T.Object3D, r: number, x: number, z: number, opacity: number) {
    const path = Array.from(
      { length: 220 },
      (_, i) =>
        new T.Vector3(Math.cos((i * Math.PI) / 110) * r, Math.sin((i * Math.PI) / 110) * r, 0),
    )
    const line = new T.LineLoop(
      new T.BufferGeometry().setFromPoints(path),
      new T.LineBasicMaterial({
        color: pale,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    )
    line.rotation.set(x, 0, z, 'ZXY')
    parent.add(line)
    return line
  }
  const guide = orbit(group, 1.42, 0.48, -0.45, 0.21)
  orbit(group, 1.98, 1.12, -0.92, 0.19)
  orbit(group, 1.58, 0.87, 1.13, 0.16)
  const arc = orbit(group, 1.04, 0, 0, 0)
  const arc2 = orbit(group, 1.04, 0, 0, 0)
  const globe = new T.Mesh(
    new T.SphereGeometry(1, 128, 88),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: surfaceVertex,
      fragmentShader: surfaceFragment,
    }),
  )
  const bands: T.Points[] = []
  if (knot) {
    world.scale.setScalar(0.72)
    world.add(
      new T.Mesh(
        new T.TorusKnotGeometry(1.25, 0.38, 460, 72, 2, 3),
        new T.ShaderMaterial({ uniforms, vertexShader: knotVertex, fragmentShader: knotFragment }),
      ),
    )
    world.add(
      new T.Mesh(
        new T.TorusKnotGeometry(1.25, 0.49, 225, 16, 2, 3),
        new T.MeshBasicMaterial({
          wireframe: true,
          transparent: true,
          depthWrite: false,
          opacity: 0.13,
          color: pale,
          blending: T.AdditiveBlending,
        }),
      ),
    )
    flares.visible = false
  } else {
    world.add(globe)
    const disk = new T.Mesh(
      new T.RingGeometry(1.065, 2.3, 280),
      new T.ShaderMaterial({
        uniforms,
        vertexShader: ringVertex,
        fragmentShader: ringFragment,
        side: T.DoubleSide,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    )
    disk.rotation.x = -Math.PI / 2
    disk.renderOrder = 1
    world.add(disk)
    for (const radius of [1.095, 1.34, 1.58, 1.615, 1.8, 2.06, 2.26])
      orbit(world, radius, Math.PI / 2, 0, radius === 1.58 ? 0.95 : 0.55)
    for (let j = 0; j < 5; j++) {
      const xyz: number[] = []
      for (let i = 0; i < 3600; i++) {
        const r = 1.12 + (j + rnd()) * 0.219,
          a = rnd() * Math.PI * 2
        xyz.push(Math.sin(a) * r, (rnd() - 0.5) * (0.009 + 0.07 * rnd() ** 5), Math.cos(a) * r)
      }
      bands.push(points(world, xyz, 0.006, j === 2 ? 0.7 : 0.43, j === 4 ? pale : '#ede4ff'))
    }
  }
  const moons = Array.from({ length: 4 }, (_, i) => {
    const moon = new T.Mesh(
      new T.SphereGeometry([0.066, 0.085, 0.04, 0.032][i], 32, 22),
      globe.material,
    )
    world.add(moon)
    sprite(moon, accent, 0.72, 0.32, 0, 0, -0.075)
    return moon
  })
  const cubes = ['</>', '{ }', 'TS'].map((mark, i) => {
    const map = glyph(mark)
    textures.push(map)
    const orbiting = new T.Group()
    group.add(orbiting)
    const geo = new T.BoxGeometry(0.238, 0.238, 0.238)
    const face = new T.MeshBasicMaterial({ map })
    const side = new T.MeshBasicMaterial({ color: '#452587' })
    const cube = new T.Mesh(geo, [side, side, side, side, face, face])
    cube.add(
      new T.LineSegments(
        new T.EdgesGeometry(geo),
        new T.LineBasicMaterial({ color: '#d9cbff', transparent: true, opacity: 0.87 }),
      ),
    )
    orbiting.add(cube)
    sprite(orbiting, accent, 0.66, 0.86, 0, 0, -0.16)
    return orbiting
  })
  let x = 0,
    y = 0,
    small = false,
    frames = 0,
    slow = 0
  function resize(w: number, h: number) {
    if (!w || !h) return
    small = window.innerWidth <= 780
    const radius = small ? Math.min(h * 0.31, w * 0.192) : Math.min(h * 0.225, w * 0.244)
    camera.fov = (Math.atan(h / 20 / radius) * 360) / Math.PI
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, small ? 1.35 : 1.25, 1100 / Math.max(w, h)),
    )
    renderer.setSize(w, h, false)
    x = (-0.018 * w) / radius
    y = ((small ? -0.047 : 0.059) * h) / radius
    draw()
  }
  let lastTime = 0
  function draw() {
    const { time: t, pitch, yaw, zoom, power, focus } = rig
    if (t > lastTime && frames < 32) {
      slow += t - lastTime
      lastTime = t
      frames++
      if (frames === 32 && slow > 1.19 && renderer.getPixelRatio() > 1) renderer.setPixelRatio(1)
    }
    uniforms.t.value = t
    uniforms.energy.value = power
    uniforms.phase.value = rig.pulse
    uniforms.focus.value = focus
    uniforms.pointer.value.set(rig.x, rig.y)
    group.position.set(x + 0.092 * rig.x, y - 0.083 * rig.y + 0.033 * Math.sin(0.65 * t), 0)
    group.scale.setScalar(zoom * (1 + power * 0.045 + focus * 0.027))
    world.rotation.set(
      (knot ? 0.52 : 0.237) + pitch + rig.y * 0.155 + 0.052 * Math.sin(t * 0.38) + focus * 0.085,
      yaw + 0.24 * rig.x + (knot ? t * 0.22 : 0),
      (warm ? -0.31 : 0.405) + rig.roll + 0.056 * Math.sin(t * 0.31) - 0.06 * rig.x,
      'ZXY',
    )
    globe.rotation.y = t * 0.088
    haze.material.opacity = 0.83 + 0.16 * Math.sin(t * 0.68) + power * 0.42
    flares.position.x = -0.51 + rig.x * 0.15
    flares.position.y = Math.sqrt(1 - flares.position.x ** 2)
    streak.scale.x = 1.45 + 0.3 * Math.sin(t) + power * 2
    sky.rotation.set(0.014 * rig.y, -0.017 * rig.x, t * 0.003)
    bright.rotation.set(0.029 * rig.y, -0.04 * rig.x, -t * 0.006)
    bands.forEach((band, i) => {
      band.rotation.y = (t * 0.31) / (1.2 + i * 0.22) ** 1.5 + power * 0.08
    })
    moons.forEach((moon, i) => {
      const r = [1.34, 2.06, 1.8, 1.615][i]
      const a = [0.93, 4.19, 5.5, 2.97][i] + (t * 0.26) / r ** 1.5
      moon.position.set(Math.sin(a) * r, 0.025 * Math.sin(t + i), Math.cos(a) * r)
    })
    cubes.forEach((token, i) => {
      const a = [2.79, 0.82, -0.77][i] + Math.sin(t * 0.31 + i) * 0.09 + yaw * 0.67
      const r = [1.52, 1.45, 1.58][i] + 0.045 * Math.sin(t + i * 2)
      token.position.set(
        Math.cos(a) * r,
        Math.sin(a) * r * (0.95 - 0.14 * Math.sin(pitch)),
        0.47 + 0.69 * Math.sin(a * 2 + t * 0.33 + i),
      )
      token.rotation.set(
        0.3 * Math.cos(t * 0.63 + i) + rig.y * 0.33,
        0.42 * Math.sin(t * 0.55 + i * 2) + rig.x * 0.42 + yaw * 0.7,
        (i === 1 ? -0.18 : 0.21) + 0.12 * Math.sin(t * 0.44 + i),
      )
      token.scale.setScalar(
        (small ? 1.15 : 1) * (0.96 + 0.08 * Math.cos(i + t * 0.56) + power * 0.32),
      )
    })
    guide.rotation.z = 0.35 * Math.sin(t * 0.25) + yaw * 0.41
    for (const [i, line] of [arc, arc2].entries()) {
      const k = Math.min(1, Math.max(0, rig.pulse - i * 0.115))
      line.scale.setScalar(0.8 + 1.85 * k)
      line.material.opacity = Math.sin(k * Math.PI) ** 0.6 * (1 - k)
    }
    renderer.render(scene, camera)
  }
  return {
    draw,
    resize,
    dispose() {
      const materials = new Set<T.Material>(),
        geometries = new Set<T.BufferGeometry>()
      scene.add(globe)
      scene.traverse((o) => {
        if (
          o instanceof T.Mesh ||
          o instanceof T.Points ||
          o instanceof T.Line ||
          o instanceof T.Sprite
        ) {
          geometries.add(o.geometry)
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m)
        }
      })
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      textures.forEach((t) => t.dispose())
      renderer.dispose()
    },
  }
}
