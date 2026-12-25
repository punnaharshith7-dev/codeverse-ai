import { useMemo, useState } from 'react'
import {
  ArrowUpRight,
  ChartNoAxesCombined,
  Download,
  Flame,
  Grid2X2,
  Network,
  TestTubeDiagonal,
} from 'lucide-react'
import { download, leaf, type Project, type Edge } from '../lib/api'
import { activity, experiment, matrix, matrixSvg, rankFiles, tileFiles } from '../lib/insights'
import { isTest } from '../lib/review'
import { Overlay } from './Studio'

type Props = {
  p: Project
  close: () => void
  source: (id: string, line?: number) => void
  path: string
}
const tabs = [
  ['Hotspots', Flame],
  ['Import matrix', Grid2X2],
  ['Cycle lab', Network],
  ['Test paths', TestTubeDiagonal],
  ['Activity', ChartNoAxesCombined],
] as const
type Rows = ReturnType<typeof rankFiles>
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function Evidence({ edges, source }: { edges: Edge[]; source: Props['source'] }) {
  const [count, more] = useState(24)
  return (
    <>
      {edges.slice(0, count).map((edge, i) => (
        <button className="evidenceEdge" key={i} onClick={() => source(edge.source, edge.line)}>
          <span>
            {edge.source} · L{edge.line} <ArrowUpRight size={13} />
          </span>
          <small>→ {edge.target}</small>
        </button>
      ))}
      {edges.length > count && (
        <button className="linkAction" onClick={() => more(count + 24)}>
          Show more
        </button>
      )}
    </>
  )
}

function Hotspots({ rank, source }: { rank: Rows; source: Props['source'] }) {
  const [group, focus] = useState(''),
    [scale, size] = useState('score'),
    [chosen, select] = useState(rank[0].id)
  const groups = Array.from(new Set(rank.map((n) => n.group))).sort()
  const files = rank.filter((n) => !group || n.group === group)
  const boxes = tileFiles(files)
  const selected = files.find((n) => n.id === chosen) || files[0]
  const max = Math.max(...rank.map((n) => (scale === 'score' ? n.score : n.complexity)))
  return (
    <>
      <section className="plot">
        <h2>Where to review first</h2>
        <p>
          Area shows lines of code. Brighter tiles have a higher{' '}
          {scale === 'score' ? 'review score' : 'complexity count'}.
        </p>
        <div className="plotFilters">
          <select value={group} aria-label="Folder" onChange={(e) => focus(e.target.value)}>
            <option value="">All folders</option>
            {groups.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
          <select value={scale} onChange={(e) => size(e.target.value)} aria-label="Color by">
            <option value="score">Review score</option>
            <option value="complexity">Complexity</option>
          </select>
        </div>
        <div className="treemap">
          {boxes.map((b, i) => {
            const n = files[i],
              value = scale === 'score' ? n.score : n.complexity,
              t = Math.sqrt(value / max)
            return (
              <button
                key={n.id}
                aria-pressed={n.id === selected.id}
                aria-label={n.id + ' · ' + value}
                title={n.id + ' · ' + value}
                onClick={() => select(n.id)}
                style={{
                  left: b.x + '%',
                  top: b.y + '%',
                  width: b.w + '%',
                  height: b.h + '%',
                  background:
                    'linear-gradient(145deg,hsl(' +
                    (260 + 55 * t) +
                    ' 62% ' +
                    (18 + 31 * t) +
                    '%),hsl(' +
                    (247 + 51 * t) +
                    ' 60% ' +
                    (10 + 22 * t) +
                    '%))',
                }}
              >
                {b.w > 10 && b.h > 8 && (
                  <span>
                    {leaf(n.id)}
                    {b.h > 17 && <strong>{value}</strong>}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </section>
      <aside className="insightDetail">
        <h4>Selected file</h4>
        <button className="selectedSource" onClick={() => source(selected.id)}>
          {selected.id} <ArrowUpRight size={16} />
        </button>
        <div className="readings">
          {[
            [selected.score, 'Score'],
            [selected.reach, 'Reach'],
            [selected.complexity, 'Complexity'],
          ].map(([v, k]) => (
            <div key={k}>
              <strong>{v}</strong>
              {k}
            </div>
          ))}
        </div>
        <p>
          Score = complexity × (1 + reachable importers). This prioritizes review and does not
          predict failure.
        </p>
        <h4>Ranked by review score</h4>
        {files.map((n) => (
          <button
            key={n.id}
            className="labFile"
            aria-pressed={n.id === selected.id}
            onClick={() => select(n.id)}
          >
            {n.id}
            <small>{n.score}</small>
          </button>
        ))}
      </aside>
    </>
  )
}

function MatrixPanel({ p, source }: Pick<Props, 'p' | 'source'>) {
  const data = useMemo(() => matrix(p.report), [p.report]),
    { names, cells, max } = data
  const [cell, pick] = useState(
    [...cells.entries()].sort((a, b) => b[1].edges.length - a[1].edges.length)[0]?.[0] ?? -1,
  )
  const [row, setRow] = useState(0),
    [col, setCol] = useState(0)
  const size = 10,
    records = cells.get(cell)
  const pages = Array.from({ length: Math.ceil(names.length / size) }, (_, i) => i * size)
  return (
    <>
      <section className="plot">
        <h2>Folder coupling</h2>
        <p>
          Rows import columns. Each cell counts distinct file pairs. The diagonal stays inside a
          folder.
        </p>
        {names.length > size && (
          <div className="plotFilters">
            {[row, col].map((value, i) => (
              <select
                key={i}
                aria-label={i ? 'Column page' : 'Row page'}
                value={value}
                onChange={(e) => {
                  ;(i ? setCol : setRow)(Number(e.target.value))
                  pick(-1)
                }}
              >
                {pages.map((v) => (
                  <option value={v} key={v}>
                    {i ? 'Columns' : 'Rows'} {v + 1}–{Math.min(v + size, names.length)}
                  </option>
                ))}
              </select>
            ))}
          </div>
        )}
        <div className="matrixScroll">
          <table className="matrixGrid">
            <thead>
              <tr>
                <th aria-label="From to" />
                {names.slice(col, col + size).map((g) => (
                  <th scope="col" key={g} title={g}>
                    <span>{g}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {names.slice(row, row + size).map((name, i) => (
                <tr key={name}>
                  <th scope="row" title={name}>
                    {name}
                  </th>
                  {names.slice(col, col + size).map((target, j) => {
                    const k = (row + i) * names.length + col + j,
                      n = cells.get(k)?.edges.length || 0
                    return (
                      <td key={target}>
                        <button
                          disabled={!n}
                          aria-label={name + ' imports ' + target + ' · ' + n}
                          aria-pressed={k === cell}
                          style={{
                            background:
                              'rgba(140,87,255,' +
                              (n ? 0.2 + 0.62 * Math.sqrt(n / max) : 0.16) +
                              ')',
                          }}
                          onClick={() => pick(k)}
                        >
                          {n || '·'}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button
          className="btn glass small"
          onClick={() =>
            download('codeverse-imports.svg', matrixSvg(p.name, data, row, col), 'image/svg+xml')
          }
        >
          <Download size={14} />
          Save visible matrix · SVG
        </button>
      </section>
      <aside className="insightDetail">
        <h4>Import evidence</h4>
        {records ? (
          <>
            <h3>
              {names[records.from]} → {names[records.to]}
            </h3>
            <p>{records.edges.length} file pairs. Select a source line to open it.</p>
            <Evidence key={cell} edges={records.edges} source={source} />
          </>
        ) : (
          <p>
            {cells.size
              ? 'Select a highlighted cell.'
              : 'No resolved local imports in this snapshot.'}
          </p>
        )}
      </aside>
    </>
  )
}

function TestPaths({ p, rank, source }: Pick<Props, 'p' | 'source'> & { rank: Rows }) {
  const [start, setStart] = useState(''),
    [gaps, only] = useState(false),
    [id, select] = useState('')
  const items = useMemo(
    () => (start ? rankFiles(p.report, (k) => k === start) : rank),
    [start, p.report, rank],
  )
  const modules = items.filter((n) => !n.test),
    matches = modules.filter((n) => n.route.length)
  const visible = modules.filter((n) => !gaps || !n.route.length),
    current = visible.find((n) => n.id === id) || visible[0]
  return (
    <>
      <section className="plot">
        <h2>Test reachability</h2>
        <p>
          Follow imports from likely test files, or try a specific entry point. This is static
          evidence, independent of runtime coverage.
        </p>
        <select
          aria-label="Start tracing from"
          value={start}
          onChange={(e) => {
            setStart(e.target.value)
            only(false)
            select('')
          }}
        >
          <option value="">Auto · {rank.filter((n) => n.test).length} test candidates</option>
          {rank.map((n) => (
            <option key={n.id}>{n.id}</option>
          ))}
        </select>
        <div className="testSummary">
          <b>
            {matches.length} / {modules.length} files reached
          </b>
          <label>
            <input type="checkbox" checked={gaps} onChange={(e) => only(e.target.checked)} /> Gaps
            only
          </label>
        </div>
        <div className="gauge">
          <i style={{ width: (100 * matches.length) / Math.max(1, modules.length) + '%' }} />
        </div>
        {!start && !rank.some((n) => n.test) && (
          <p>No recognized test filenames. Choose a file above to explore its dependencies.</p>
        )}
        {visible.map((n) => (
          <button
            key={n.id}
            className="labFile"
            aria-pressed={n.id === current?.id}
            onClick={() => select(n.id)}
          >
            {n.id}
            <small>{n.route.length ? n.route.length + ' hops' : 'No path'}</small>
          </button>
        ))}
        {!visible.length && <p>No matching files.</p>}
      </section>
      <aside className="insightDetail">
        <h4>Shortest known path</h4>
        {current && (
          <>
            <button className="selectedSource" onClick={() => source(current.id)}>
              {current.id} <ArrowUpRight size={16} />
            </button>
            {current.route.length ? (
              <>
                <p>
                  Reachable from {current.witnesses.length}{' '}
                  {start ? 'entry point' : 'test candidates'}.
                </p>
                <Evidence edges={current.route} source={source} />
              </>
            ) : (
              <p>
                No resolved path. Check indirect loading and unrecognized test names before deciding
                to add tests.
              </p>
            )}
          </>
        )}
      </aside>
    </>
  )
}

function HistoryPanel({ p }: { p: Project }) {
  const [author, choose] = useState(''),
    [cell, pick] = useState(-1)
  const all = activity(p.history)
  const filtered = p.history.filter((c) => !author || c.author === author)
  const { grid } = activity(filtered),
    peak = Math.max(1, ...grid.flat().map((c) => c.length))
  const show = cell < 0 ? filtered : grid.flat()[cell]
  return (
    <>
      <section className="plot">
        <h2>Commit activity</h2>
        <p>
          {p.history.length} commits in the imported window · {all.authors.length} author names ·
          four-hour UTC intervals.
        </p>
        <select
          value={author}
          aria-label="Author"
          onChange={(e) => {
            choose(e.target.value)
            pick(-1)
          }}
        >
          <option value="">All authors</option>
          {all.authors.map(([name, n]) => (
            <option key={name} value={name}>
              {name} · {n}
            </option>
          ))}
        </select>
        {p.history.length ? (
          <div className="pulseGrid">
            <span />
            {['00', '04', '08', '12', '16', '20'].map((h) => (
              <span key={h}>{h}h</span>
            ))}
            {grid.flatMap((hours, d) => [
              <span key={days[d]}>{days[d]}</span>,
              ...hours.map((items, h) => (
                <button
                  aria-label={days[d] + ' ' + h * 4 + 'h UTC · ' + items.length + ' commits'}
                  key={d * 6 + h}
                  aria-pressed={cell === d * 6 + h}
                  disabled={!items.length}
                  onClick={() => pick(cell === d * 6 + h ? -1 : d * 6 + h)}
                  style={{
                    background: 'rgba(126,88,255,' + (0.15 + (0.77 * items.length) / peak) + ')',
                  }}
                >
                  {items.length || '·'}
                </button>
              )),
            ])}
          </div>
        ) : (
          <p>
            Choose an imported GitHub snapshot or the sample to see activity. ZIPs and drafts carry
            no commit data.
          </p>
        )}
      </section>
      <aside className="insightDetail">
        <h4>Commit list · {show.length}</h4>
        {cell >= 0 && (
          <button className="linkAction" onClick={() => pick(-1)}>
            Clear time filter
          </button>
        )}
        {show
          .slice()
          .reverse()
          .map((c) => (
            <div key={c.sha} className="evidenceEdge">
              <span>{c.message}</span>
              <small>
                {c.author} · {c.sha.slice(0, 7)} · {new Date(c.date).toUTCString()}
              </small>
            </div>
          ))}
      </aside>
    </>
  )
}

export default function Insights({ p, source, close, path }: Props) {
  const [tab, open] = useState(0),
    [removed, change] = useState(new Set<number>()),
    [limit, extend] = useState(32)
  const report = p.report,
    rank = useMemo(() => rankFiles(report, isTest), [report])
  const impact = useMemo(() => experiment(report, removed), [report, removed])
  const groups = new Map(
    report.cycles.flatMap((group, i) => group.map((name) => [name, i] as const)),
  )
  const candidates = report.edges
    .map((e, i) => ({ ...e, i }))
    .filter((e) => groups.has(e.source) && groups.get(e.source) === groups.get(e.target))
    .sort((a, b) => Number(b.source === path) - Number(a.source === path))
  function jump(id: string, line = 1) {
    close()
    source(id, line)
  }
  function save() {
    const analysis = {
      snapshot: p.name,
      method:
        'score = file complexity × (1 + unique reachable importers). Test paths show static relationships only.',
      files: rank.map(({ id, score, complexity, reach, witnesses, route }) => ({
        id,
        score,
        complexity,
        reach,
        tests: witnesses,
        nearestPath: route,
      })),
      original: report.cycles,
      simulation: { excluded: [...removed].map((i) => report.edges[i]), ...impact },
    }
    download('codeverse-insights.json', JSON.stringify(analysis, null, 2), 'application/json')
  }
  return (
    <Overlay title="Insights" close={close}>
      <nav className="labTabs">
        {tabs.map(([label, Icon], i) => (
          <button key={label} aria-pressed={tab === i} onClick={() => open(i)}>
            <Icon size={16} />
            {label}
          </button>
        ))}
      </nav>
      <div className="insightGrid" key={tab}>
        {tab === 0 && <Hotspots rank={rank} source={jump} />}
        {tab === 1 && <MatrixPanel p={p} source={jump} />}
        {tab === 2 && (
          <>
            <section className="plot">
              <h2>Break an import cycle</h2>
              <p>
                Exclude imports below to recompute circular groups. This experiment leaves your code
                untouched.
              </p>
              {candidates.length > 0 ? (
                <>
                  <div className="cycleHead">
                    <b>Imports inside circular groups</b>
                    <button
                      className="linkAction"
                      disabled={!removed.size}
                      onClick={() => change(new Set())}
                    >
                      Reset
                    </button>
                  </div>
                  {candidates.slice(0, limit).map(({ i, source, target, line }) => (
                    <label className="cutRow" key={i}>
                      <input
                        type="checkbox"
                        checked={removed.has(i)}
                        onChange={() => {
                          const s = new Set(removed)
                          if (!s.delete(i)) s.add(i)
                          change(s)
                        }}
                      />
                      <span>
                        {source} · L{line}
                        <small>→ {target}</small>
                      </span>
                    </label>
                  ))}
                  {candidates.length > limit && (
                    <button className="linkAction" onClick={() => extend(limit + 32)}>
                      Show more
                    </button>
                  )}
                </>
              ) : (
                <p>No circular imports detected in this snapshot.</p>
              )}
            </section>
            <aside className="insightDetail" aria-live="polite">
              <h4>Simulated graph</h4>
              <h3>{impact.files ? impact.files + ' files still in cycles' : 'No cycles remain'}</h3>
              {[
                [report.cycles.length, impact.cycles.length, 'Circular groups'],
                [groups.size, impact.files, 'Files in cycles'],
                [report.edges.length, impact.imports, 'Imports'],
              ].map(([a, b, label]) => (
                <div className="cycleMetric" key={label}>
                  {label}
                  <strong>
                    {a} → {b}
                  </strong>
                </div>
              ))}
              {removed.size > 0 && (
                <>
                  <h4>Excluded imports · {removed.size}</h4>
                  <Evidence edges={[...removed].map((i) => report.edges[i])} source={jump} />
                  <p>
                    Check every use before refactoring. Removing a dependency can change behavior.
                  </p>
                </>
              )}
              {impact.cycles.map((c, i) => (
                <div className="evidenceEdge" key={i}>
                  Group {i + 1}
                  <small>{c.join(' · ')}</small>
                </div>
              ))}
            </aside>
          </>
        )}
        {tab === 3 && <TestPaths p={p} rank={rank} source={jump} />}
        {tab === 4 && <HistoryPanel p={p} />}
      </div>
      <footer className="insightFoot">
        <small>
          Saved snapshot · {report.nodes.length} files · {removed.size} simulated exclusions
        </small>
        <button className="btn glass small" onClick={save}>
          <Download size={14} />
          Export insights
        </button>
      </footer>
    </Overlay>
  )
}
