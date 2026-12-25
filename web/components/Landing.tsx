import { useDepth } from './Depth'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Play,
  Mouse,
  AudioLines,
  Menu,
  X,
  Orbit,
  Waypoints,
  Layers3,
  Braces,
  GitCompare,
  Route,
} from 'lucide-react'
import gsap from 'gsap'
import { Brand, useMotion } from './Common'
import { chapters, progress, ease } from '../lib/story'
import Cosmos from './Cosmos'

export function Orbital() {
  return (
    <div className="orbital" aria-hidden="true">
      <svg viewBox="-390 -390 780 780" fill="none">
        <g transform="rotate(-18)" stroke="#b496fa">
          <ellipse rx="354" ry="156" opacity=".32" strokeWidth=".8" />
          <ellipse rx="406" ry="191" opacity=".28" strokeDasharray="2 6" />
          <ellipse rx="309" ry="296" opacity=".16" strokeWidth=".7" />
          <ellipse rx="300" ry="288" opacity=".21" strokeDasharray="1 8" />
          <ellipse rx="257" ry="244" opacity=".21" strokeWidth=".65" />
          <ellipse rx="390" ry="86" opacity=".23" />
        </g>
        <g stroke="#ccafff" opacity=".34" strokeWidth=".7">
          <path
            d="M-238 -132L-145 -228 5 -247 125 -209 243 -145 318 -42 263 121 155 205 18 260 -126 210 -241 137 -319 31Z"
            strokeDasharray="3 6"
          />
          <path d="M-238 -132L-145 -228 125 -209 243 -145 263 121 155 205 -126 210 -241 137" />
        </g>
        {[
          [285, -93],
          [5, -247],
          [-241, 137],
          [243, -145],
          [-145, -228],
          [-126, 210],
          [155, 205],
          [263, 121],
          [18, 260],
          [-238, -132],
          [-319, 31],
          [318, -42],
          [125, -209],
        ].map(([x, y], i) => (
          <g key={i} transform={'translate(' + x + ' ' + y + ')'}>
            <circle r={i % 3 === 0 ? 5 : 3} fill="#be9dff" className="spark" />
            <circle r={i % 3 === 0 ? 2.8 : 1.6} fill="white" />
          </g>
        ))}
      </svg>
      {['TS', 'react', 'JS', 'node'].map((k, i) => (
        <span key={k} className={'sat s' + i}>
          <span>
            {k === 'react' ? (
              <svg viewBox="-26 -26 52 52" fill="none" stroke="currentColor" strokeWidth="2.1">
                {[0, 60, 120].map((a) => (
                  <ellipse key={a} rx="24" ry="9" transform={'rotate(' + a + ')'} />
                ))}
                <circle r="4" fill="currentColor" />
              </svg>
            ) : k === 'node' ? (
              <svg viewBox="0 0 40 40" stroke="currentColor" strokeWidth="2" fill="none">
                <path d="M20 2 36 11V29L20 38 4 29V11Z" />
                <text
                  x="8"
                  y="26"
                  fill="currentColor"
                  fontWeight="600"
                  strokeWidth="0"
                  fontSize="17"
                >
                  JS
                </text>
              </svg>
            ) : (
              <b>{k}</b>
            )}
          </span>
        </span>
      ))}
    </div>
  )
}
const scenes = [
  {
    kicker: '01   /   Dependency map',
    title: 'Every module,',
    accent: 'in orbit.',
    body: 'See which files hold your project together. Rotate the map, switch to 2D, or step back to see how entire folders connect.',
    icon: Orbit,
    cta: 'Explore the map',
    link: '#p/demo',
    legend: 'Module graph',
  },
  {
    kicker: '02   /   Butterfly Effect',
    title: 'One change.',
    accent: 'Every ripple.',
    body: 'Start with a shared type in the sample storefront. Five files import it directly. Three more depend on it through other modules.',
    icon: Waypoints,
    cta: 'Simulate a change',
    link: '#p/demo/impact',
    legend: 'Impact radius',
  },
  {
    kicker: '03   /   Path finder',
    title: 'Follow the',
    accent: 'connection.',
    body: 'How does a button reach your data store? Follow the shortest chain of imports, then open the exact line behind each step.',
    icon: Route,
    cta: 'Trace a path',
    link: '#p/demo/trace',
    legend: 'Import paths',
  },
  {
    kicker: '04   /   Snapshot review',
    title: 'See what',
    accent: 'shifted.',
    body: 'Compare two snapshots. Find new dependencies, changes in complexity and the files that deserve another look before you merge.',
    icon: GitCompare,
    cta: 'Compare snapshots',
    link: '#p/demo/compare',
    legend: 'Architecture',
  },
  {
    kicker: '05   /   Your workspace',
    title: 'Bring your',
    accent: 'code to life.',
    body: 'Import GitHub repositories or ZIPs. Explore JavaScript, TypeScript, Python, Java and C++ without running the code.',
    icon: Braces,
    cta: 'Launch app',
    link: '#app',
    legend: 'Ready for import',
  },
]
function AudioButton() {
  const ctx = useRef<AudioContext | null>(null)
  const [on, set] = useState(false)
  useEffect(
    () => () => {
      ctx.current?.close()
    },
    [],
  )
  function toggle() {
    if (ctx.current) {
      ctx.current.close()
      ctx.current = null
      set(false)
      return
    }
    const c = (ctx.current = new AudioContext())
    for (const hz of [55, 82.41, 110, 164.81, 220.4]) {
      const osc = c.createOscillator(),
        g = c.createGain()
      osc.frequency.value = hz
      g.gain.value = 0
      g.gain.linearRampToValueAtTime(0.024, c.currentTime + 1)
      osc.connect(g).connect(c.destination)
      osc.start()
    }
    set(true)
  }
  return (
    <button className="sound" aria-pressed={on} onClick={toggle}>
      <AudioLines size={18} />
      Sound {on ? 'on' : 'off'}
    </button>
  )
}
export default function Landing({ logged }: { logged: boolean }) {
  useDepth()
  const motion = useMotion(),
    root = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false),
    [scene, setScene] = useState(0)
  useEffect(() => {
    const stage = root.current!
    const sections = Array.from(stage.querySelectorAll<HTMLElement>('.hero'))
    let frame = 0
    function draw() {
      frame = 0
      const pos = progress(),
        index = Math.round(pos)
      setScene(index)
      stage.style.setProperty('--read', String(pos / 5))
      const overlay = stage.querySelector<HTMLElement>('.orbitWrap')!
      overlay.style.opacity = String(1 - ease(pos / 0.55))
      overlay.style.transform = motion
        ? 'scale(' + (1 + pos * 0.93) + ') rotate(' + -24 * pos + 'deg)'
        : 'none'
      sections.forEach((section, i) => {
        const d = i - pos,
          a = Math.abs(d)
        section.inert = index !== i
        section.style.visibility = a < 0.84 ? 'visible' : 'hidden'
        if (a >= 0.84) return
        const opacity = 1 - ease((a - 0.16) / 0.66)
        const copy = section.querySelector<HTMLElement>('.copy')!
        copy.style.opacity = String(motion ? opacity : +(i === index))
        copy.style.transform = motion
          ? 'perspective(1100px) translate3d(' +
            d * (i === 1 || i === 3 ? 10 : -10) +
            '%, ' +
            d * 64 +
            '%, ' +
            -125 * a +
            'px) rotateX(' +
            d * -18 +
            'deg)'
          : 'none'
        copy.style.filter =
          motion && a > 0.2 ? 'blur(' + Math.min(9, (a - 0.2) * 15) + 'px)' : 'none'
        const mark = section.querySelector<HTMLElement>('.mark')
        if (mark) {
          mark.style.opacity = String(opacity)
          mark.style.transform = 'translate(-50%,-50%) scale(' + (1 - a * 0.22) + ')'
        }
      })
    }
    const change = () => {
      if (!frame) frame = requestAnimationFrame(draw)
    }
    draw()
    window.addEventListener('scroll', change, { passive: true })
    window.addEventListener('resize', change)
    const ctx = gsap.context(() => {
      if (!motion) return
      gsap.from('.reveal', {
        opacity: 0,
        y: 22,
        stagger: 0.09,
        duration: 0.85,
        ease: 'power3.out',
        clearProps: 'all',
      })
      gsap.from('.orbital', {
        scale: 1.17,
        rotation: -9,
        opacity: 0,
        duration: 1.55,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      })
    }, root)
    return () => {
      ctx.revert()
      window.removeEventListener('scroll', change)
      window.removeEventListener('resize', change)
      cancelAnimationFrame(frame)
    }
  }, [motion])
  const jump = (i: number) => {
    setOpen(false)
    window.scrollTo({
      top: ((document.documentElement.scrollHeight - innerHeight) * i) / 5,
      behavior: motion ? 'smooth' : 'instant',
    })
  }
  return (
    <main className="landing journey" ref={root} data-scene={scene}>
      <Cosmos />
      <div className="readout" />
      <header className="topbar">
        <div onClick={() => jump(0)}>
          <Brand />
        </div>
        <nav className={open ? 'open' : ''}>
          {chapters.map((title, i) => (
            <button key={title} className={scene === i ? 'active' : ''} onClick={() => jump(i)}>
              {title}
            </button>
          ))}
        </nav>
        <div className="actions">
          {!logged && (
            <a className="login" href="#login">
              Log in
            </a>
          )}
          <a className="btn white small" href="#app">
            Launch app <ArrowUpRight size={17} />
          </a>
          <button
            aria-expanded={open}
            aria-label="Toggle navigation"
            className="hamb"
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <section className="hero">
        <div className="orbitWrap">
          <Orbital />
        </div>
        <div className="copy">
          <div className="eyebrow reveal">
            <span className="pin" /> AI-powered code intelligence
          </div>
          <h1 className="reveal">
            See Beyond
            <br />
            <em>the Code.</em>
          </h1>
          <p className="reveal">
            Explore your repository in 3D. Trace dependencies and see where a change could spread.
          </p>
          <div className="cta reveal">
            <a className="btn primary" href="#app">
              Launch app <ArrowRight size={19} />
            </a>
            <a className="btn glass" href="#p/demo">
              <Play size={15} fill="currentColor" /> Explore demo
            </a>
          </div>
        </div>
      </section>
      {scenes.map(({ kicker, title, accent, body, icon: Icon, cta, link, legend }, i) => (
        <section
          className={'hero scene step' + (i + 1) + (i % 2 === 0 && i < 4 ? ' rightCopy' : '')}
          key={kicker}
        >
          <div className="copy">
            <div className="eyebrow">
              <Icon size={17} />
              {kicker}
            </div>
            <h2>
              {title}
              <br />
              <em>{accent}</em>
            </h2>
            <p>{body}</p>
            <a href={link} className="btn primary">
              {cta}
              <ArrowRight size={18} />
            </a>
          </div>
          <div className="mark" aria-hidden="true">
            <span>+</span>
            <span>+</span>
            <span>+</span>
            <span>+</span>
            <small>
              {legend} / 0{i + 1}
            </small>
          </div>
        </section>
      ))}
      <div className="landingFoot">
        <button className="scrollBtn" onClick={() => jump((scene + 1) % 6)}>
          <Mouse size={19} />
          {scene < 5 ? 'Scroll to explore' : 'Back to top'}
          <ChevronDown size={14} className={scene === 5 ? 'rotate-180' : ''} />
        </button>
        <div className="progressNav">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <button
              aria-label={'Scene ' + (i + 1)}
              key={i}
              onClick={() => jump(i)}
              className={i === scene ? 'selected' : ''}
            />
          ))}
        </div>
        <AudioButton />
      </div>
    </main>
  )
}
