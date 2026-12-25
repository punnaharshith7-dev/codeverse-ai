import StarFlight from './StarFlight'
import { useEffect, useState } from 'react'
export function Brand() {
  return (
    <a href="#home" className="brand" aria-label="Codeverse home">
      <svg width="41" height="41" viewBox="0 0 48 48" fill="none">
        <defs>
          <linearGradient id="logo" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#f4eaff" />
            <stop offset=".48" stopColor="#ba99ff" />
            <stop offset="1" stopColor="#7842ff" />
          </linearGradient>
        </defs>
        <g transform="rotate(-34 24 24)" stroke="url(#logo)">
          <circle cx="24" cy="24" r="15" strokeWidth="4.4" />
          <ellipse cx="24" cy="24" rx="25" ry="6" strokeWidth="2.8" />
        </g>
        <circle cx="24" cy="24" r="3.3" fill="white" />
      </svg>
      CODEVERSE
    </a>
  )
}
export function useMotion() {
  const [motion, set] = useState(false)
  useEffect(() => {
    const m = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => set(!m.matches)
    update()
    m.addEventListener('change', update)
    return () => m.removeEventListener('change', update)
  }, [])
  return motion
}
export function supportsGL() {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}
export function Scan({ name }: { name: string }) {
  return (
    <div className="scan center" role="status">
      <StarFlight warp />
      <div className="scanner">
        <i />
        <i />
        <i />
        <span />
      </div>
      <h2>Mapping your universe</h2>
      <p>{name}</p>
      <div className="track">
        <b />
      </div>
    </div>
  )
}
