import { useRef, useEffect } from 'react'
import { randomStream } from './space/flight'

// Perspective projection keeps the field lightweight while the graph renderer starts.
export default function StarFlight({ warp = false }: { warp?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext('2d')
    if (!ctx) return
    const random = randomStream(),
      reduce = matchMedia('(prefers-reduced-motion: reduce)')
    const stars = Array.from({ length: warp ? 750 : 430 }, () => ({
      x: random() * 2 - 1,
      y: random() * 2 - 1,
      z: random() + 0.05,
      color: random() > 0.8 ? '#e2dbff' : '#a288ff',
    }))
    let width = 0,
      height = 0,
      frame = 0,
      then = 0,
      px = 0,
      py = 0,
      tx = 0,
      ty = 0,
      impulse = 0
    function paint(now: number) {
      frame = 0
      if (!ctx || document.hidden) return
      const dt = reduce.matches ? 0 : Math.min(0.05, (now - then) * 0.001)
      then = now
      const smooth = 1 - Math.exp(-dt * 4)
      px += (tx - px) * smooth
      py += (ty - py) * smooth
      impulse *= Math.exp(-dt * 3)
      const s = Math.max(width, height) * 0.65
      ctx.clearRect(0, 0, width, height)
      const speed = (warp ? 0.29 : 0.012) + impulse
      for (const star of stars) {
        star.z -= dt * speed
        if (star.z < 0.05) star.z += 1
        const dx = (star.x - px) * s,
          dy = (star.y - py) * s
        const x = width / 2 + dx / star.z,
          y = height / 2 + dy / star.z
        if (x < 0 || y < 0 || x > width || y > height) continue
        ctx.globalAlpha = Math.min(0.88, 0.075 + (1.07 - star.z) * (warp ? 1 : 0.6))
        ctx.strokeStyle = star.color
        ctx.lineWidth = 0.65 / star.z
        ctx.beginPath()
        ctx.moveTo(x, y)
        const trail = star.z + (reduce.matches ? 0 : speed * 0.055)
        ctx.lineTo(width / 2 + dx / trail + 0.3, height / 2 + dy / trail + 0.3)
        ctx.stroke()
      }
      if (!reduce.matches) frame = requestAnimationFrame(paint)
    }
    function resize() {
      const scale = Math.min(1.5, devicePixelRatio)
      width = innerWidth
      height = innerHeight
      canvas.width = width * scale
      canvas.height = height * scale
      ctx!.setTransform(scale, 0, 0, scale, 0, 0)
      ctx!.lineCap = 'round'
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(paint)
    }
    function move(e: PointerEvent) {
      tx = (e.clientX / width - 0.5) * 0.12
      ty = (e.clientY / height - 0.5) * 0.1
    }
    function boost() {
      if (!reduce.matches) impulse = 0.44
    }
    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerdown', boost)
    reduce.addEventListener('change', resize)
    document.addEventListener('visibilitychange', resize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', boost)
      reduce.removeEventListener('change', resize)
      document.removeEventListener('visibilitychange', resize)
    }
  }, [warp])
  return <canvas className="starFlight" ref={ref} aria-hidden="true" />
}
