import { useEffect } from 'react'
const controls =
  '.btn,.providers button,.authMethod a,.toolRow button,.labTabs button,.panelBar button,.labFile,.review nav button,.files button,.cam button,.sceneNav button,.orbitTools button,.brand,.reviewLaunch'

// One delegated pointer listener per active page, with no React work per frame.
export function useDepth() {
  useEffect(() => {
    const media = matchMedia('(any-pointer:fine) and (prefers-reduced-motion:no-preference)')
    let frame = 0,
      x = 0,
      y = 0,
      hit: HTMLElement | null = null,
      previous: HTMLElement | null = null
    const group = document.querySelector<HTMLElement>('.gate,.journey')
    function reset() {
      cancelAnimationFrame(frame)
      frame = 0
      previous?.removeAttribute('data-near')
      previous = null
      group?.removeAttribute('data-lean')
    }
    function render() {
      frame = 0
      if (previous !== hit) previous?.removeAttribute('data-near')
      previous = hit
      if (group) {
        group.dataset.lean = ''
        const u = x / innerWidth - 0.5,
          v = y / innerHeight - 0.5
        group.style.setProperty('--leanX', -v * 4 + 'deg')
        group.style.setProperty('--leanY', u * 6 + 'deg')
        group.style.setProperty('--dx', u * 36 + 'px')
        group.style.setProperty('--dy', v * 32 + 'px')
        const form = group.querySelector('.gateForm')?.getBoundingClientRect()
        if (form) {
          group.style.setProperty('--beamX', x - form.left + 'px')
          group.style.setProperty('--beamY', y - form.top + 'px')
        }
      }
      if (!hit) return
      const rect = hit.getBoundingClientRect()
      const u = (x - rect.left) / Math.max(rect.width, 1),
        v = (y - rect.top) / Math.max(rect.height, 1)
      hit.style.setProperty('--tipX', (0.5 - v) * 10 + 'deg')
      hit.style.setProperty('--tipY', (u - 0.5) * 10 + 'deg')
      hit.style.setProperty('--gx', 100 * u + '%')
      hit.style.setProperty('--gy', 100 * v + '%')
      hit.dataset.near = ''
    }
    function track(e: PointerEvent) {
      if (
        !media.matches ||
        e.pointerType === 'touch' ||
        !(e.target instanceof Element) ||
        group?.querySelector('.artPane[data-paused="true"]')
      )
        return reset()
      hit = e.target.closest(controls)
      if (hit?.closest('.gatePane')) hit = null
      if (!group && !hit && !previous) return
      x = e.clientX
      y = e.clientY
      if (!frame) frame = requestAnimationFrame(render)
    }
    window.addEventListener('pointermove', track, { passive: true })
    window.addEventListener('blur', reset)
    document.addEventListener('pointerleave', reset)
    document.addEventListener('scroll', reset)
    media.addEventListener('change', reset)
    return () => {
      reset()
      window.removeEventListener('pointermove', track)
      window.removeEventListener('blur', reset)
      document.removeEventListener('pointerleave', reset)
      document.removeEventListener('scroll', reset)
      media.removeEventListener('change', reset)
    }
  }, [])
}
