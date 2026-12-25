'use client'
import { useRef, useState, useEffect } from 'react'
import {
  Pause,
  Play,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Plus,
  Minus,
  Move3D,
} from 'lucide-react'
import { Brand, useMotion } from './Common'
import { Flight, type SceneRenderer } from './space/flight'
import { space } from './space/planet'
import { software } from './space/software'

const scenes = ['Violet orbit', 'Flux knot', 'Solar drift']
export default function OrbitScene({ register }: { register: boolean }) {
  const motion = useMotion(),
    [paused, pause] = useState(false),
    [scene, choose] = useState(register ? 1 : 0),
    [fallback, setFallback] = useState(false)
  const [rig] = useState(() => new Flight())
  const host = useRef<HTMLDivElement>(null),
    request = useRef(() => {})
  const run = motion && !paused
  useEffect(() => {
    rig.running = run
    request.current()
  }, [run, rig])
  useEffect(() => {
    // Give the first form paint priority over shader compilation.
    let cleanup: (() => void) | undefined
    let delay = 0
    const first = requestAnimationFrame(() => {
      delay = window.setTimeout(() => {
        cleanup = attach()
      }, 0)
    })
    return () => {
      cancelAnimationFrame(first)
      clearTimeout(delay)
      cleanup?.()
    }
    function attach() {
      const area = host.current!,
        gate = area.closest<HTMLElement>('.gate')!
      const canvas = document.createElement('canvas')
      canvas.setAttribute('aria-hidden', 'true')
      canvas.className = 'worldCanvas'
      area.append(canvas)
      const gl =
        !fallback &&
        canvas.getContext('webgl2', {
          alpha: true,
          antialias: true,
          powerPreference: 'low-power',
        })
      let renderer: SceneRenderer
      try {
        renderer = gl ? space(canvas, gl, rig, scene) : software(canvas, rig, scene)
        area.dataset.renderer = gl ? 'webgl' : 'canvas'
      } catch {
        const spare = document.createElement('canvas')
        canvas.replaceWith(spare)
        spare.setAttribute('aria-hidden', 'true')
        spare.className = 'worldCanvas'
        renderer = software(spare, rig, scene)
        area.dataset.renderer = 'canvas'
      }
      function onLoss() {
        setFallback(true)
      }
      canvas.addEventListener('webglcontextlost', onLoss)
      let frame = 0,
        last = 0
      let interacting = false
      let suspendUntil = 0
      let initialized = false
      const pane = gate.querySelector<HTMLElement>('.gatePane')!
      const enter = () => {
        interacting = true
      }
      const leave = () => {
        interacting = false
      }
      const prioritize = () => {
        suspendUntil = performance.now() + 220
      }
      pane.addEventListener('pointerenter', enter)
      pane.addEventListener('pointerleave', leave)
      pane.addEventListener('pointerdown', prioritize)
      pane.addEventListener('keydown', prioritize)
      function tick(now: number) {
        frame = 0
        if (document.hidden) return
        if (!initialized) return
        const active = interacting || pane.contains(document.activeElement)
        const interval = rig.held ? 0 : active ? 64 : 32
        if (rig.running && !rig.held && (now < suspendUntil || now - last < interval)) {
          wake()
          return
        }
        if (rig.update((now - last) / 1000)) renderer.draw()
        last = now
        if (rig.running) wake()
      }
      function wake() {
        if (!frame && !document.hidden) frame = requestAnimationFrame(tick)
      }
      request.current = wake
      function resize() {
        renderer.resize(area.clientWidth, area.clientHeight)
        initialized = true
        last = performance.now()
        wake()
      }
      function gaze(e: PointerEvent) {
        if (e.pointerType === 'touch' || !rig.running) return
        rig.point((2 * e.clientX) / innerWidth - 1, (2 * e.clientY) / innerHeight - 1)
      }
      function react(e: FocusEvent) {
        const el = e.target
        if (!(el instanceof HTMLElement)) return
        rig.signal(
          el.id === 'pass' ? 1 : el.id === 'otp' ? 0.86 : el.tagName === 'INPUT' ? 0.56 : 0,
        )
      }
      function clear() {
        rig.signal(0)
      }
      function crossedControl(e: PointerEvent) {
        const target =
          e.target instanceof Element &&
          e.target.closest('.providers button,.authMethod a,.gateForm .primary')
        return target && (!(e.relatedTarget instanceof Node) || !target.contains(e.relatedTarget))
      }
      function over(e: PointerEvent) {
        if (crossedControl(e)) rig.signal(0.8)
      }
      function out(e: PointerEvent) {
        if (crossedControl(e)) clear()
      }
      function burst() {
        rig.flash()
      }
      const ro = new ResizeObserver(resize)
      ro.observe(area)
      gate.addEventListener('pointermove', gaze)
      gate.addEventListener('focusin', react)
      gate.addEventListener('focusout', clear)
      gate.addEventListener('pointerover', over)
      gate.addEventListener('pointerout', out)
      gate.addEventListener('submit', burst)
      document.addEventListener('visibilitychange', wake)
      wake()
      return () => {
        document.removeEventListener('visibilitychange', wake)
        gate.removeEventListener('pointermove', gaze)
        gate.removeEventListener('focusin', react)
        gate.removeEventListener('focusout', clear)
        gate.removeEventListener('pointerover', over)
        gate.removeEventListener('pointerout', out)
        gate.removeEventListener('submit', burst)
        cancelAnimationFrame(frame)
        ro.disconnect()
        pane.removeEventListener('pointerenter', enter)
        pane.removeEventListener('pointerleave', leave)
        pane.removeEventListener('pointerdown', prioritize)
        pane.removeEventListener('keydown', prioritize)
        canvas.removeEventListener('webglcontextlost', onLoss)
        renderer.dispose()
        if (gl && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext()
        area.replaceChildren()
        request.current = () => {}
      }
    }
  }, [scene, rig, fallback])
  function change(direction: number) {
    rig.reset()
    choose((v) => (v + direction + 3) % 3)
  }
  function action(key: string) {
    switch (key) {
      case 'ArrowLeft':
        rig.turn(-0.32, 0)
        break
      case 'ArrowRight':
        rig.turn(0.32, 0)
        break
      case 'ArrowUp':
        rig.turn(0, -0.18)
        break
      case 'ArrowDown':
        rig.turn(0, 0.18)
        break
      case '+':
      case '=':
        rig.magnify(0.14)
        break
      case '-':
        rig.magnify(-0.14)
        break
      case '0':
      case 'Home':
        rig.reset()
        break
      case ' ':
      case 'Enter':
        rig.flash()
        break
      default:
        return false
    }
    request.current()
    return true
  }
  return (
    <section className={'artPane scene' + scene} data-paused={!run}>
      <Brand />
      <div
        className="universe"
        key={scene}
        ref={host}
        tabIndex={0}
        role="group"
        aria-label={
          scenes[scene] +
          '. Drag or use arrow keys to rotate. Plus and minus zoom. Home resets.' +
          (run ? ' Tap or press Enter for a pulse.' : '')
        }
        onKeyDown={(e) => {
          if (!e.ctrlKey && !e.metaKey && action(e.key)) e.preventDefault()
        }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          rig.start(e.pointerId, e.clientX, e.clientY, e.timeStamp)
          e.currentTarget.dataset.held = 'true'
        }}
        onPointerMove={(e) => {
          if (rig.held) {
            rig.move(e.pointerId, e.clientX, e.clientY, e.timeStamp, e.currentTarget.clientWidth)
            request.current()
          }
        }}
        onPointerUp={(e) => {
          rig.end(e.pointerId, e.timeStamp)
          delete e.currentTarget.dataset.held
          request.current()
        }}
        onLostPointerCapture={(e) => {
          rig.end(e.pointerId, e.timeStamp, true)
          delete e.currentTarget.dataset.held
        }}
      />
      <div className="orbitTools">
        <button aria-label="Zoom out scene" title="Zoom out" onClick={() => action('-')}>
          <Minus size={15} />
        </button>
        <button aria-label="Reset scene" title="Reset view" onClick={() => action('Home')}>
          <RotateCcw size={14} />
        </button>
        <button aria-label="Zoom in scene" title="Zoom in" onClick={() => action('+')}>
          <Plus size={15} />
        </button>
      </div>
      <div className="artCaption">
        <div className="sceneNav">
          <button type="button" aria-label="Previous scene" onClick={() => change(-1)}>
            <ChevronLeft size={16} />
          </button>
          <span aria-live="polite">
            0{scene + 1} / 03 &nbsp; {scenes[scene]}
          </span>
          <button type="button" aria-label="Next scene" onClick={() => change(1)}>
            <ChevronRight size={16} />
          </button>
          {motion && (
            <button
              type="button"
              aria-label={paused ? 'Resume animation' : 'Pause animation'}
              onClick={() => pause((v) => !v)}
            >
              {paused ? <Play size={13} /> : <Pause size={13} />}
            </button>
          )}
        </div>
        <h2>
          See beyond
          <br />
          <em>the code.</em>
        </h2>
      </div>
      <div className="dragHint">
        <Move3D size={15} />
        Drag to orbit{run ? ' · Tap to pulse' : ''}
      </div>
    </section>
  )
}
