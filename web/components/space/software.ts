import { Flight, randomStream, type SceneRenderer } from './flight'
const tau = Math.PI * 2
const mix = (a: number, b: number, t: number) => a + (b - a) * t
function sheet(width: number, height: number) {
  const c = document.createElement('canvas')
  c.width = Math.ceil(width)
  c.height = Math.ceil(height)
  return c.getContext('2d')!
}
// Cache a lit sphere from the front-facing normals and turbulent bands of latitude.
function planet(warm: boolean) {
  const g = sheet(448, 448),
    pixels = g.createImageData(448, 448),
    random = randomStream()
  const lattice = Float32Array.from({ length: 65536 }, random)
  function noise(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y),
      ix = i & 255,
      jy = (j & 255) << 8,
      nx = (i + 1) & 255,
      ny = ((j + 1) & 255) << 8
    const a = x - i,
      b = y - j,
      u = a * a * (3 - 2 * a),
      v = b * b * (3 - 2 * b)
    return mix(
      mix(lattice[ix + jy], lattice[nx + jy], u),
      mix(lattice[ix + ny], lattice[nx + ny], u),
      v,
    )
  }
  for (let j = 0; j < 448; j++)
    for (let i = 0; i < 448; i++) {
      const x = (i - 223.5) / 224,
        y = (j - 223.5) / 224,
        r = x * x + y * y
      if (r > 1) continue
      const z = Math.sqrt(1 - r)
      const a = x * 3 + z * 0.9,
        b = y * 6 - z * 1.35
      const wind = noise(a, b) * 0.32 + noise(a * 3, b * 2) * 0.14 + noise(a * 12, b * 5) * 0.035
      const clouds =
        noise(a * 4, 21 * (b + wind)) * 0.45 +
        noise(a * 11, 54 * (b + wind)) * 0.26 +
        noise(a * 31, 120 * (b + wind)) * 0.22 +
        random() * 0.14
      const lit = Math.max(0, -0.42 * x - 0.87 * y + 0.015 * z)
      const rim = (1 - z) ** 3,
        edge = (1 - z) ** 12
      const brightness = lit ** 1.4 * (0.3 + 1.25 * clouds ** 1.7)
      const bounce = Math.max(0, x * 0.75 + y * 0.45) ** 3
      const t = rim * (0.45 + lit * 0.9) + edge * 1.7 + brightness
      const k = 4 * (j * 448 + i),
        arr = pixels.data
      const grain = random() * 5
      arr[k] = 8 + grain + lit * 28 + (warm ? 235 : 121) * t + 80 * t * t + 10 * bounce
      arr[k + 1] = 5 + grain + lit * 13 + (warm ? 95 : 57) * t + 66 * t * t + 19 * bounce
      arr[k + 2] =
        20 + grain + lit * 48 + (warm ? 72 : 215) * t + 38 * t * t + (warm ? 20 : 81) * bounce
      arr[k + 3] = Math.min(255, (1 - r) * 48000)
    }
  g.putImageData(pixels, 0, 0)
  return g.canvas
}
function halo(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const glow = c.createRadialGradient(x, y, 0, x, y, r)
  glow.addColorStop(0, color)
  glow.addColorStop(1, 'transparent')
  c.fillStyle = glow
  c.fillRect(x - r, y - r, r * 2, r * 2)
}
// Ring plane viewed at an inclination. A far pass is occluded by the sphere.
function rings(front: boolean, warm: boolean) {
  const c = sheet(1800, 540),
    rnd = randomStream()
  c.translate(900, 270)
  const bands = [
    [1.16, 1.36, 0.2],
    [1.38, 1.57, 0.56],
    [1.58, 1.66, 0.85],
    [1.71, 1.88, 0.53],
    [1.89, 2.07, 0.19],
    [2.17, 2.2, 0.11],
  ]
  const tint = warm ? '255,162,120' : '182,137,255'
  for (const [min, max, light] of bands) {
    for (let r = min; r < max; r += 0.0027) {
      const value = light * (0.17 + rnd() * 0.56)
      c.strokeStyle = 'rgba(' + (rnd() > 0.85 ? '235,226,255' : tint) + ',' + value + ')'
      c.lineWidth = 0.7 + rnd() * 1.6
      c.beginPath()
      c.ellipse(0, 0, r * 390, r * 390 * 0.207, 0, front ? 0 : Math.PI, front ? Math.PI : tau)
      c.stroke()
    }
  }
  for (let i = 0; i < 17500; i++) {
    const r = 1.2 + rnd(),
      a = (rnd() + (front ? 0 : 1)) * Math.PI,
      x = 390 * r * Math.cos(a),
      y = 390 * r * 0.207 * Math.sin(a)
    c.fillStyle = 'rgba(244,232,255,' + rnd() * 0.85 + ')'
    c.fillRect(x, y + (rnd() - 0.5) * rnd() * 32, rnd() * 2.7 + 0.3, rnd() * 2 + 0.25)
  }
  for (const r of [1.12, 1.39, 1.615, 1.7, 1.89, 2.24]) {
    c.strokeStyle = 'rgba(245,233,255,.65)'
    c.lineWidth = r === 1.615 ? 2 : 0.8
    c.beginPath()
    c.ellipse(0, 0, r * 390, r * 390 * 0.207, 0, front ? 0 : Math.PI, front ? Math.PI : tau)
    c.stroke()
  }
  return c.canvas
}
const textures = new Map<
  boolean,
  { globe: HTMLCanvasElement; near: HTMLCanvasElement; far: HTMLCanvasElement }
>()
function surfaces(warm: boolean) {
  let cache = textures.get(warm)
  if (!cache) {
    cache = { globe: planet(warm), near: rings(true, warm), far: rings(false, warm) }
    textures.set(warm, cache)
  }
  return cache
}
export function software(canvas: HTMLCanvasElement, rig: Flight, scene: number): SceneRenderer {
  const warm = scene === 2,
    knot = scene === 1,
    c = canvas.getContext('2d')!,
    rnd = randomStream()
  // The trefoil does not use planetary textures.
  const maps = knot ? undefined : surfaces(warm)
  const globe = maps?.globe ?? canvas,
    near = maps?.near ?? canvas,
    far = maps?.far ?? canvas
  const particles = Array.from({ length: 620 }, () => [
    rnd() * tau,
    1.16 + rnd() * 1.12,
    rnd() * 0.042 - 0.021,
    rnd(),
  ])
  let w = 0,
    h = 0,
    dpr = 1,
    sky = sheet(1, 1)
  const tint = warm ? '#ff734d' : '#8742ff'
  function resize(width: number, height: number) {
    w = width
    h = height
    if (!w || !h) return
    dpr = Math.min(1.2, window.devicePixelRatio)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    sky = sheet(canvas.width, canvas.height)
    sky.scale(dpr, dpr)
    for (let i = 0; i < 1700; i++) {
      const x = rnd() * w,
        y = rnd() * h,
        a = rnd() ** 6
      sky.fillStyle = 'rgba(228,217,255,' + (0.12 + a * 0.8) + ')'
      sky.beginPath()
      sky.arc(x, y, 0.28 + a * 0.95, 0, tau)
      sky.fill()
      if (a > 0.955) halo(sky, x, y, 4 + rnd() * 6, tint + 'a0')
    }
    draw()
  }
  function draw() {
    const { x: px, y: py, time: t } = rig

    if (!w || !h) return
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.clearRect(0, 0, w, h)
    c.drawImage(sky.canvas, 0, 0, w, h)
    const mobile = w > h * 1.39
    const R =
      rig.zoom *
      (1 + rig.power * 0.042) *
      (mobile ? Math.min(h * 0.31, w * 0.19) : Math.min(h * 0.231, w * 0.253))
    c.save()
    c.translate(
      w * 0.488 + px * R * 0.066,
      h * (mobile ? 0.54 : 0.452) + py * R * 0.055 + Math.sin(0.46 * t) * R * 0.025,
    )
    c.rotate((warm ? 0.27 : -0.39) + rig.roll + px * 0.13 + Math.sin(t * 0.21) * 0.035)
    halo(c, -R * 0.42, -R * 0.54, R * 1.82, tint + 'e0')
    halo(c, 0, 0, R * 1.59, tint + 'b0')
    c.strokeStyle = warm ? '#ffcb953d' : '#e5d2ff39'
    c.lineWidth = 0.65
    for (const [rad, angle, tilt] of [
      [1.35, 0, 0.97],
      [1.93, 1.5, 0.55],
      [2.39, 0, 0.207],
    ]) {
      c.beginPath()
      c.ellipse(0, 0, R * rad, R * rad * tilt, angle, 0, tau)
      c.stroke()
    }
    function belt(front: boolean) {
      c.save()
      c.scale(1, Math.max(0.24, 1 + rig.pitch * 1.6 + rig.focus * 0.14))
      const orbit = t + rig.yaw * 5

      const d = R / 390
      c.drawImage(front ? near : far, -900 * d, -270 * d, 1800 * d, 540 * d)
      for (const [start, r, z, lum] of particles) {
        const a = start + (orbit * 0.35) / r ** 1.5,
          sin = Math.sin(a)
        if (sin > 0 !== front) continue
        c.fillStyle = 'rgba(250,240,255,' + (0.2 + 0.72 * lum) + ')'
        c.fillRect(Math.cos(a) * r * R, (sin * r * 0.207 + z) * R, 0.55 + lum * 1.25, 0.55 + lum)
      }
      for (const [angle, r, size] of [
        [2.64, 1.81, 0.035],
        [0.6, 2.08, 0.052],
        [4.88, 2.24, 0.023],
      ]) {
        const a = angle + (orbit * 0.16) / r ** 1.5
        if (Math.sin(a) > 0 !== front) continue
        const x = Math.cos(a) * r * R,
          y = Math.sin(a) * r * R * 0.207
        halo(c, x, y, R * 0.2, tint)
        c.drawImage(globe, x - R * size, y - R * size, 2 * R * size, 2 * R * size)
      }
      c.restore()
    }
    if (knot) {
      c.save()
      c.rotate(rig.yaw + t * 0.18)
      c.scale(1, 1 + rig.pitch * 0.25)
      for (let i = 0; i < 85; i++) {
        c.rotate(0.152)
        c.beginPath()
        c.ellipse(R * 0.54, 0, R * 0.9, R * 0.65, 0.4, 0, tau)
        c.strokeStyle = 'rgba(174,120,255,' + (0.45 + 0.3 * Math.sin(i * 0.35 + t * 2)) + ')'
        c.stroke()
      }
      c.restore()
    } else {
      belt(false)
      c.drawImage(globe, -R, -R, R * 2, R * 2)
      belt(true)
    }
    if (rig.pulse < 1) {
      c.strokeStyle = 'rgba(213,174,255,' + (1 - rig.pulse) + ')'
      c.lineWidth = 2
      c.beginPath()
      c.ellipse(0, 0, R * (1 + rig.pulse * 1.4), R * (1 + rig.pulse * 1.4), 0, 0, tau)
      c.stroke()
    }
    c.globalCompositeOperation = 'lighter'
    for (const [x, y, s] of [
      [-0.42, -0.907, 0.29],
      [1.56, 0.105, 0.18],
      [-1.825, 0.052, 0.13],
    ]) {
      c.save()
      c.translate(x * R, y * R)
      halo(c, 0, 0, R * s, tint + 'd0')
      halo(c, 0, 0, R * s * 0.23, '#fffaff')
      c.scale(1, 0.022)
      halo(c, 0, 0, R * s * 2, '#f3dfffaa')
      c.restore()
    }
    c.restore()
  }
  return {
    draw,
    resize,
    dispose: () => {
      canvas.width = 0
    },
  }
}
