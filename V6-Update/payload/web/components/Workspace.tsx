import { useDepth } from './Depth'
import { useEffect, useState, useMemo, useRef } from 'react'
import dynamic from 'next/dynamic'
import {
  ChartNoAxesCombined,
  Search,
  FileCode2,
  ArrowLeft,
  Orbit,
  Box,
  Network,
  Layers,
  Code2,
  X,
  Download,
  ChevronDown,
  Command,
  Activity,
  Users,
  History,
  Sparkles,
  PanelLeft,
  PanelRight,
  GitFork,
  Waypoints,
  FileJson,
  Plus,
  GitCompare,
} from 'lucide-react'
import { api, Project, Session, Impact, exportDiagram, download, leaf } from '../lib/api'
import Graph from './Graph'
import Insights from './Insights'
import Studio from './Studio'
import { Evolution, Hooks } from './Evolution'
import { Team } from './Live'
import Review from './Review'
import { Details, Health, History as Timeline, Assistant, Effects } from './Panels'
import { Scan } from './Common'
const Source = dynamic(() => import('./Source'), { ssr: false })
const modes = [
  ['3D', Box],
  ['2D', Network],
  ['Architecture', Layers],
  ['Code', Code2],
] as const
const panels = [
  ['Inspect', FileCode2],
  ['Impact', Waypoints],
  ['Health', Activity],
  ['History', History],
  ['Ask', Sparkles],
  ['Live', Users],
] as const

type Props = {
  project: Project
  session: Session
  onOpen: (p: Project) => void
  startImpact: boolean
  startReview?: string
}
export default function Workspace({
  project: p,
  session,
  onOpen,
  startImpact,
  startReview,
}: Props) {
  useDepth()
  const [tool, screen] = useState('')
  const [review, launch] = useState(startReview || '')
  const { nodes, edges } = p.report
  const [path, select] = useState(() => [...nodes].sort((a, b) => b.incoming - a.incoming)[0].id)
  const [mode, setMode] = useState('3D'),
    [panel, show] = useState(startImpact ? 'Impact' : 'Inspect')
  const [left, toggleLeft] = useState(() => innerWidth > 1050),
    [right, toggleRight] = useState(() => innerWidth > 780 || startImpact)
  const [search, filter] = useState(''),
    [kind, limit] = useState('All')
  const [impact, setImpact] = useState<Impact>(),
    [line, setLine] = useState(1),
    [revision, refresh] = useState(0)
  const [drafts, edit] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    [error, fail] = useState('')
  const [palette, open] = useState(''),
    [query, setQuery] = useState('')
  const modal = useRef<HTMLDialogElement>(null)
  const node = nodes.find((n) => n.id === path)!
  const visible = useMemo(
    () =>
      nodes.filter(
        (n) =>
          (kind === 'All' || (kind === 'Cycles' ? n.cycle : n.lang === kind)) &&
          n.id.toLowerCase().includes(search.toLowerCase()),
      ),
    [nodes, kind, search],
  )
  const dirty = Object.keys(drafts).some((k) => drafts[k] !== p.sources[k])
  function pick(id: string) {
    select(id)
    setLine(1)
    if (!visible.some((n) => n.id === id)) {
      filter('')
      limit('All')
    }
    if (innerWidth <= 1050) toggleLeft(false)
    if (innerWidth > 780) toggleRight(true)
    if (panel !== 'Impact' && panel !== 'Inspect' && panel !== 'Live') show('Inspect')
  }
  function source(id: string, at = 1) {
    pick(id)
    setLine(at)
    refresh((v) => v + 1)
    setMode('Code')
    if (innerWidth <= 780) toggleRight(false)
  }
  function switchPanel(label: string) {
    show(label)
    toggleRight(true)
    if (innerWidth <= 1050) toggleLeft(false)
    if (label === 'Impact') {
      if (!['3D', '2D'].includes(mode)) setMode('3D')
      filter('')
      limit('All')
    }
  }
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [dirty])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (review || tool) return
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        open('')
        launch('Search')
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        open((v) => (v ? '' : 'Search'))
      }
      if (e.key === 'Escape' && innerWidth <= 780 && !palette) {
        toggleRight(false)
        toggleLeft(false)
      }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [palette, review, tool])
  useEffect(() => {
    if (palette) {
      modal.current?.showModal()
      modal.current?.querySelector('input')?.focus()
    } else {
      modal.current?.close()
      setQuery('')
    }
  }, [palette])
  useEffect(() => {
    setImpact(undefined)
    fail('')
    if (panel !== 'Impact') return
    let live = true
    api<Impact>('projects/' + p.id + '/impact', { path })
      .then((data) => {
        if (live) setImpact(data)
      })
      .catch((e) => {
        if (live) fail(e.message)
      })
    return () => {
      live = false
    }
  }, [panel, path, p.id])
  async function save() {
    const changes = Object.fromEntries(
      Object.entries(drafts).filter(([k, v]) => v !== p.sources[k]),
    )
    if (new TextEncoder().encode(JSON.stringify({ changes })).length > 1000000) {
      fail('The batch is larger than 1 MB. Reduce the size of your edits.')
      return
    }
    setBusy(true)
    try {
      onOpen(await api<Project>('projects/' + p.id + '/edits', { changes }))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const actions = [
    {
      name: 'Insights · Hotspots, matrix, cycles, tests & activity',
      run: () => screen('insights'),
    },
    { name: 'AI Studio', run: () => screen('ai') },
    ...(p.history.length && !p.shared && (p.repo || p.id === 'demo')
      ? [{ name: 'Time machine', run: () => screen('history') }]
      : []),
    ...['Changes', 'Compare', 'Trace', 'Quality', 'Search', 'Rules'].map((name) => ({
      name: 'Review · ' + name,
      run: () => launch(name),
    })),
    ...nodes
      .flatMap((n) =>
        n.symbols.map((s) => ({
          name: s.name + '  ·  ' + n.id + ' L' + s.line,
          run: () => source(n.id, s.line),
        })),
      )
      .filter((a) => query.length >= 2 && a.name.toLowerCase().includes(query.toLowerCase()))
      .slice(0, 35),
    ...modes.map(([name]) => ({ name: 'View ' + name, run: () => setMode(name) })),
    ...panels.map(([name]) => ({ name, run: () => switchPanel(name) })),
    ...nodes.map((n) => ({ name: n.id, run: () => pick(n.id) })),
  ].filter((x) => x.name.toLowerCase().includes(query.toLowerCase()))
  const context = { p, node, pick, source }
  const json = () =>
    download(
      'codeverse-analysis.json',
      JSON.stringify(
        {
          name: p.name,
          skipped: p.skipped,
          ...p.report,
          history: p.history,
          simulation: impact ? { origin: path, ...impact } : null,
        },
        null,
        2,
      ),
      'application/json',
    )
  return (
    <main className="studio">
      <header
        onClickCapture={(e) => {
          if (
            dirty &&
            (e.target as Element).closest('a') &&
            !confirm('Discard unsaved edits and leave?')
          )
            e.preventDefault()
        }}
      >
        <div className="leftTitle">
          <a href="#home" aria-label="Codeverse home">
            <Orbit size={27} />
          </a>
          <span className="divider" />
          {session.email && (
            <a href="#desk" aria-label="Developer profile">
              Profile
            </a>
          )}
          <a href={session.email ? '#app' : '#home'} aria-label="Back">
            <ArrowLeft size={16} />
          </a>
          <strong title={p.name}>{p.name}</strong>
          {p.id === 'demo' && <small>Sample</small>}
        </div>
        <div className="toolRow">
          <button title="Insights" aria-label="Insights" onClick={() => screen('insights')}>
            <ChartNoAxesCombined size={16} />
            <span>Insights</span>
          </button>
          <button title="AI Studio" aria-label="AI Studio" onClick={() => screen('ai')}>
            <Sparkles size={16} />
            <span>AI Studio</span>
          </button>
          <button
            className="reviewLaunch"
            onClick={() => launch('Changes')}
            aria-label="Review"
            title="Review"
          >
            <GitCompare size={16} />
            <span>Review</span>
          </button>
          <button
            onClick={() => open('Search')}
            title="Command palette"
            aria-label="Command palette"
          >
            <Search size={16} />
            <span>Search</span>
            <kbd>{/Mac/i.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd>
          </button>
          <button onClick={() => open('Export')} aria-label="Export" title="Export">
            <Download size={16} />
            <span>Export</span>
            <ChevronDown size={13} />
          </button>
          <a href="#app" className="btn primary small">
            <Plus size={16} />
            <span>Import</span>
          </a>
        </div>
      </header>
      <div className="desk">
        {left && (
          <aside className="explorer">
            <div className="row">
              <h3>Explorer</h3>
              <button
                title="Hide explorer"
                aria-label="Hide explorer"
                onClick={() => toggleLeft(false)}
              >
                <X size={16} />
              </button>
            </div>
            <input
              placeholder="Filter files…"
              aria-label="Filter files"
              value={search}
              onChange={(e) => filter(e.target.value)}
            />
            <select
              value={kind}
              onChange={(e) => limit(e.target.value)}
              aria-label="Filter language or cycles"
            >
              {['All', 'ts', 'tsx', 'js', 'py', 'java', 'cpp', 'Cycles'].map((k) => (
                <option key={k} value={k}>
                  {k === 'All' ? 'All modules' : k.toUpperCase()}
                </option>
              ))}
            </select>
            <h4>Files · {visible.length}</h4>
            <div className="files">
              {visible.map((n) => (
                <button
                  key={n.id}
                  onClick={() => pick(n.id)}
                  className={n.id === path ? 'chosen' : ''}
                  title={n.id}
                >
                  <i className={n.lang}>
                    {n.lang === 'js'
                      ? 'JS'
                      : n.lang === 'tsx'
                        ? 'TX'
                        : n.lang === 'cpp'
                          ? 'C+'
                          : n.lang === 'java'
                            ? 'JV'
                            : n.lang.toUpperCase()}
                  </i>
                  <span>
                    {leaf(n.id)}
                    <small>{n.group}</small>
                  </span>
                  {n.cycle && <b title="Circular dependency" />}
                </button>
              ))}
            </div>
          </aside>
        )}
        <div className="work">
          <div className="modebar">
            <button
              className="drawerBtn"
              title="Toggle explorer"
              aria-label="Toggle explorer"
              onClick={() => {
                toggleLeft(!left)
                if (innerWidth <= 1050) toggleRight(false)
              }}
            >
              <PanelLeft size={18} />
            </button>
            <div className="tabs">
              {modes.map(([name, Icon]) => (
                <button
                  key={name}
                  className={mode === name ? 'chosen' : ''}
                  title={name}
                  aria-label={name}
                  onClick={() => setMode(name)}
                >
                  <Icon size={15} />
                  <span>{name}</span>
                </button>
              ))}
            </div>
            <button
              className="drawerBtn"
              title="Toggle inspector"
              aria-label="Toggle inspector"
              onClick={() => {
                toggleRight(!right)
                if (innerWidth <= 1050) toggleLeft(false)
              }}
            >
              <PanelRight size={18} />
            </button>
          </div>
          <div className="viewport">
            {mode === 'Code' ? (
              <Source
                file={node}
                text={drafts[path] ?? p.sources[path]}
                update={(s) => edit((d) => ({ ...d, [path]: s }))}
                line={line}
                save={save}
                dirty={dirty}
                logged={!!session.email && !p.shared}
                shared={p.shared}
                revision={revision}
              />
            ) : (
              <Graph
                report={p.report}
                visible={visible}
                selected={node}
                pick={pick}
                mode={mode}
                impact={panel === 'Impact' ? impact : undefined}
              />
            )}
            {mode === '3D' && (
              <div className="legend">
                {panel === 'Impact' ? (
                  <>
                    <i className="direct" />
                    Direct
                    <i className="indirect" />
                    Indirect
                  </>
                ) : (
                  <>
                    {Array.from(new Set(nodes.map((n) => n.lang))).map((lang) => (
                      <span key={lang}>
                        <i className={lang} /> {lang === 'cpp' ? 'C++' : lang.toUpperCase()}
                      </span>
                    ))}
                    <i className="indirect" />
                    Cycle
                  </>
                )}
              </div>
            )}
          </div>
          <div className="status">
            <span>
              {nodes.length} files · {edges.length} imports
            </span>
            <span>
              {mode === '3D'
                ? 'Drag to orbit · Scroll to zoom'
                : mode === 'Code'
                  ? 'Local editor'
                  : mode === 'Architecture'
                    ? 'Folder → folder · all files'
                    : 'Importer → dependency'}
            </span>
          </div>
        </div>
        {right && (
          <aside className="inspector">
            <div className="panelBar">
              {panels.map(([name, Icon]) => (
                <button
                  key={name}
                  onClick={() => switchPanel(name)}
                  className={name === panel ? 'chosen' : ''}
                  title={name}
                >
                  <Icon size={17} />
                  {name}
                </button>
              ))}
              <button
                className="hideRight"
                aria-label="Hide inspector"
                onClick={() => toggleRight(false)}
              >
                <X size={16} />
              </button>
            </div>
            <div className="scrollPanel">
              <div className="eyebrow">
                {
                  (
                    {
                      Inspect: 'File inspector',
                      Impact: 'Butterfly Effect',
                      Health: 'Code health',
                      History: 'Git timeline',
                      Ask: 'Code assistant',
                      Live: 'Live exploration',
                    } as Record<string, string>
                  )[panel]
                }
              </div>
              {['Inspect', 'Impact', 'Ask'].includes(panel) && (
                <div className="pathTitle">
                  <h3>{leaf(path)}</h3>
                  <small>{node.group}</small>
                </div>
              )}
              {panel === 'Inspect' && (
                <>
                  <div className="panelBtns">
                    <button className="btn primary small" onClick={() => switchPanel('Impact')}>
                      <Waypoints size={15} />
                      Simulate
                    </button>
                    <button className="btn glass small" onClick={() => source(path)}>
                      <Code2 size={15} />
                      Source
                    </button>
                  </div>
                  <Details {...context} />
                </>
              )}
              {panel === 'Impact' &&
                (impact ? (
                  <Effects impact={impact} p={p} pick={pick} />
                ) : (
                  <p role="status">{error || 'Tracing dependencies…'}</p>
                ))}
              {panel === 'Health' && <Health {...context} />}
              {panel === 'Live' && (
                <Team
                  session={session}
                  p={p}
                  path={path}
                  mode={mode}
                  follow={(id, m) => {
                    select(id)
                    setLine(1)
                    setMode(m)
                    filter('')
                    limit('All')
                  }}
                />
              )}
              {panel === 'History' && (
                <>
                  {!!p.history.length && !p.shared && (p.repo || p.id === 'demo') && (
                    <button className="btn primary small" onClick={() => screen('history')}>
                      <History size={15} />
                      Open time machine
                    </button>
                  )}
                  {p.repo && !p.shared && <Hooks p={p} onOpen={onOpen} dirty={dirty} />}
                  <Timeline p={p} />
                </>
              )}
              {panel === 'Ask' && <Assistant {...context} session={session} />}
            </div>
          </aside>
        )}
      </div>
      {tool === 'insights' && (
        <Insights p={p} path={path} source={source} close={() => screen('')} />
      )}
      {tool === 'ai' && (
        <Studio
          p={p}
          path={path}
          session={session}
          onOpen={onOpen}
          dirty={dirty}
          source={source}
          close={() => screen('')}
        />
      )}
      {tool === 'history' && <Evolution p={p} close={() => screen('')} />}
      {review && (
        <Review
          p={p}
          initial={review}
          selected={path}
          source={source}
          session={session}
          close={() => launch('')}
        />
      )}
      {error && (
        <button className="toast error" role="alert" onClick={() => fail('')}>
          {error} ×
        </button>
      )}
      {busy && <Scan name="Analyzing edited snapshot" />}
      <dialog
        ref={modal}
        className="palette"
        onCancel={() => open('')}
        onClick={(e) => {
          if (e.currentTarget === e.target) open('')
        }}
        aria-label={palette || 'Commands'}
      >
        <div>
          <div className="row">
            <h3>{palette === 'Export' ? 'Export snapshot' : 'Command palette'}</h3>
            <button aria-label="Close" onClick={() => open('')}>
              <X size={18} />
            </button>
          </div>
          {palette === 'Search' ? (
            <>
              <input
                autoFocus
                aria-label="Search files and commands"
                placeholder="Search files and commands…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && actions[0]) {
                    actions[0].run()
                    open('')
                  }
                }}
              />
              <div className="results">
                {actions.map((a, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      a.run()
                      open('')
                    }}
                  >
                    <Command size={14} />
                    {a.name}
                  </button>
                ))}
                {!actions.length && <p>No results</p>}
              </div>
            </>
          ) : (
            <div className="results">
              <button
                onClick={() => {
                  open('')
                  launch('Quality')
                }}
              >
                <GitCompare size={17} />
                Review &amp; reports · Markdown
              </button>
              <button onClick={json}>
                <FileJson size={17} /> Analysis report · JSON
              </button>
              <button onClick={() => exportDiagram(p.report)}>
                <GitFork size={17} /> Architecture diagram · Mermaid
              </button>
            </div>
          )}
        </div>
      </dialog>
    </main>
  )
}
