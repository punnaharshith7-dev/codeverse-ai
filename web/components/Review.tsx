import { useDeferredValue, useEffect, useMemo, useState, useRef } from 'react'
import {
  Activity,
  ArrowDown,
  ArrowUpRight,
  ArrowLeftRight,
  Check,
  GitCompare,
  Route,
  Download,
  X,
  Search,
  Waypoints,
  ShieldCheck,
  ChevronRight,
  FileCode2,
} from 'lucide-react'
import { diffLines } from 'diff'
import { api, download, leaf, Project, Session } from '../lib/api'
import { blocked, contrast, findText, isTest, markdown, Quality, visit } from '../lib/review'
const tabs = [
  ['Changes', Waypoints],
  ['Trace', Route],
  ['Compare', GitCompare],
  ['Quality', Activity],
  ['Rules', ShieldCheck],
  ['Search', Search],
] as const
type Context = { p: Project; source: (id: string, line?: number) => void }
type Props = Context & { session: Session; selected: string; close: () => void; initial: string }
function Picker({
  p,
  value,
  set,
  label,
}: {
  p: Project
  value: string
  set: (s: string) => void
  label: string
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => set(e.target.value)}>
        {p.report.nodes.map((n) => (
          <option key={n.id}>{n.id}</option>
        ))}
      </select>
    </label>
  )
}
function LinkList({ ids, source }: { ids: string[]; source: Context['source'] }) {
  return (
    <div className="reviewList">
      {ids.map((id) => (
        <button key={id} onClick={() => source(id)}>
          <FileCode2 size={15} />
          {id}
          <ArrowUpRight size={14} />
        </button>
      ))}
    </div>
  )
}
function Trace({ p, source, selected }: Context & { selected: string }) {
  const [from, setFrom] = useState(p.id === 'demo' ? 'ui/cart.tsx' : selected)
  const [to, setTo] = useState(
    p.id === 'demo'
      ? 'store/orders.ts'
      : p.report.edges.find((e) => e.source === selected)?.target || p.report.nodes[0].id,
  )
  const route = useMemo(() => visit(p.report, [from]).pathTo(to), [p, from, to])
  return (
    <>
      <h2>Trace an import</h2>
      <p>
        Find the shortest directed path between two files. Open a step to see the import in context.
      </p>
      <div className="pickers">
        <Picker label="From" p={p} value={from} set={setFrom} />
        <button
          className="iconBtn"
          aria-label="Reverse direction"
          onClick={() => {
            setTo(from)
            setFrom(to)
          }}
        >
          <ArrowLeftRight size={17} />
        </button>
        <Picker label="To" p={p} value={to} set={setTo} />
      </div>
      {!route ? (
        <div className="notice">No resolved path in this direction. Try reversing the files.</div>
      ) : (
        <>
          <h4>
            {route.length} import {route.length === 1 ? 'step' : 'steps'}
          </h4>
          <div className="chain">
            {route.map((e, i) => (
              <div key={e.source}>
                <button onClick={() => source(e.source, e.line)}>
                  <b>0{i + 1}</b>
                  {e.source}
                  <span>L{e.line} ↗</span>
                </button>
                <ArrowDown size={16} />
              </div>
            ))}
            <button onClick={() => source(to)}>
              <Check size={18} />
              {to}
              <span>Target ↗</span>
            </button>
          </div>
        </>
      )}
    </>
  )
}
function Changes({
  p,
  source,
  roots,
  set,
}: {
  p: Project
  source: Context['source']
  roots: string[]
  set: (v: string[]) => void
}) {
  const [term, search] = useState(''),
    [tests, toggle] = useState(false)
  const run = useMemo(() => visit(p.report, roots, true), [p, roots])
  const direct = run.affected.filter((id) => run.distance.get(id) === 1)
  const candidates = [...roots, ...run.affected].filter(isTest)
  return (
    <>
      <h2>Plan a change</h2>
      <p>
        Select multiple files. Codeverse traces back to every importer and counts shared consumers
        once.
      </p>
      <div className="measure">
        {[
          [roots.length, 'Selected'],
          [direct.length, 'Direct'],
          [run.affected.length - direct.length, 'Indirect'],
          [candidates.length, 'Test candidates'],
        ].map(([n, l]) => (
          <section key={l}>
            <strong>{n}</strong>
            <small>{l}</small>
          </section>
        ))}
      </div>
      <div className="changeGrid">
        <div>
          <div className="row">
            <h4>Change set</h4>
            <button className="textBtn" onClick={() => set([])}>
              Clear all
            </button>
          </div>
          <input
            aria-label="Narrow modules"
            value={term}
            onChange={(e) => search(e.target.value)}
            placeholder="Find modules…"
          />
          <div className="selectors">
            {p.report.nodes
              .filter((n) => n.id.toLowerCase().includes(term.toLowerCase()))
              .map((n) => (
                <label key={n.id}>
                  <input
                    type="checkbox"
                    checked={roots.includes(n.id)}
                    onChange={(e) =>
                      set(e.target.checked ? [...roots, n.id] : roots.filter((id) => id !== n.id))
                    }
                  />
                  {n.id}
                </label>
              ))}
          </div>
        </div>
        <div>
          <div className="row">
            <h4>Review queue</h4>
            <button className="textBtn" onClick={() => toggle(!tests)}>
              {tests ? 'Show everyone' : 'Tests only'}
            </button>
          </div>
          {tests ? (
            <>
              <p>Tests are identified by path and static imports. No tests were run.</p>
              {candidates.length ? (
                <LinkList ids={candidates} source={source} />
              ) : (
                <div className="notice">
                  No matching tests found. Consider adding coverage for the selected modules.
                </div>
              )}
            </>
          ) : run.affected.length ? (
            <div className="evidence">
              {run.affected.map((id) => (
                <details key={id}>
                  <summary>
                    <ChevronRight size={15} />
                    <span>{id}</span>
                    <b>
                      {run.distance.get(id)} hop{run.distance.get(id) === 1 ? '' : 's'}
                    </b>
                  </summary>
                  {run.pathTo(id)!.map((e) => (
                    <button key={e.source} onClick={() => source(e.source, e.line)}>
                      {e.source} · L{e.line} imports {e.target} ↗
                    </button>
                  ))}
                </details>
              ))}
            </div>
          ) : (
            <div className="notice">
              {roots.length ? 'No additional importers found.' : 'Choose one or more modules.'}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
function Diff({ base, p, source }: Context & { base: Project }) {
  const result = useMemo(() => contrast(base, p), [base, p])
  const [path, choose] = useState(result.modified[0] || result.changed[0])
  const chunks = useMemo(
    () =>
      path
        ? diffLines(base.sources[path] || '', p.sources[path] || '', {
            maxEditLength: 1200,
            timeout: 130,
          })
        : undefined,
    [base, p, path],
  )
  return (
    <>
      <div className="measure">
        {[
          [result.added.length, 'Added'],
          [result.modified.length, 'Modified'],
          [result.removed.length, 'Removed'],
          [result.review.length, 'Review next'],
        ].map(([n, l]) => (
          <section key={l}>
            <strong>{n}</strong>
            <small>{l}</small>
          </section>
        ))}
      </div>
      {result.newGroups.length > 0 && (
        <div className="warn">
          {result.newGroups.length} new or changed circular groups ·{' '}
          {result.newGroups.map((g) => g.join(' ↔ ')).join(', ')}
        </div>
      )}
      {result.changed.length ? (
        <>
          <h4>Source changes · current vs baseline</h4>
          <select aria-label="Changed file" value={path} onChange={(e) => choose(e.target.value)}>
            {result.changed.map((id) => (
              <option value={id} key={id}>
                {result.modified.includes(id)
                  ? 'Modified'
                  : result.added.includes(id)
                    ? 'Added'
                    : 'Removed'}{' '}
                · {id} · complexity Δ {result.delta(id)}
              </option>
            ))}
          </select>
          <pre className="diffCode">
            {chunks
              ? chunks.map((chunk, i) => (
                  <span key={i} className={chunk.added ? 'plus' : chunk.removed ? 'minus' : ''}>
                    {chunk.value
                      .replace(/\n$/, '')
                      .split('\n')
                      .map((line) => (chunk.added ? '+ ' : chunk.removed ? '- ' : '  ') + line)
                      .join('\n') + '\n'}
                  </span>
                ))
              : 'Inline diff exceeded the display budget. Open the source to review.'}
          </pre>
        </>
      ) : (
        <div className="notice">No source files changed.</div>
      )}
      <h4>
        Imports · +{result.addedLinks.length} / −{result.removedLinks.length}
      </h4>
      {[...result.addedLinks, ...result.removedLinks].slice(0, 100).map((e, i) => (
        <div className="edgeChange" key={i}>
          {i < result.addedLinks.length ? '+ ' : '− '}
          {e.source} → {e.target}
        </div>
      ))}
      {result.review.length > 0 && (
        <>
          <h4>Potential dependents across both snapshots</h4>
          <LinkList ids={result.review} source={source} />
        </>
      )}
      <button
        className="btn glass small"
        onClick={() =>
          download(
            'snapshot-delta.json',
            JSON.stringify(
              {
                base: base.name,
                current: p.name,
                ...result,
                complexityChanges: result.changed.map((id) => ({ id, delta: result.delta(id) })),
              },
              null,
              2,
            ),
            'application/json',
          )
        }
      >
        <Download size={15} /> Export changes
      </button>
    </>
  )
}
function Compare({ p, session, source }: Context & { session: Session }) {
  const list = session.projects.filter((r) => r.id !== p.id)
  const options = [
    ...list.map((r) => ({
      id: r.id,
      title: r.name + ' · ' + new Date(r.created * 1000).toLocaleString(),
    })),
    { id: 'demo', title: 'Sample storefront' },
    { id: 'reference', title: 'Sample storefront · design baseline' },
  ].filter((r) => r.id !== p.id)
  const [id, set] = useState(p.id === 'demo' ? 'reference' : options[0].id),
    [base, store] = useState<Project>(),
    [error, fail] = useState('')
  useEffect(() => {
    let live = true
    fail('')
    store(undefined)
    api<Project>('projects/' + id)
      .then((v) => {
        if (live) store(v)
      })
      .catch((e) => {
        if (live) fail(e.message)
      })
    return () => {
      live = false
    }
  }, [id])
  return (
    <>
      <h2>Compare snapshots</h2>
      <p>Review the saved version of {p.name} against a baseline. Matching is by file path.</p>
      <label className="baseline">
        Baseline
        <select value={id} onChange={(e) => set(e.target.value)}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.title}
            </option>
          ))}
        </select>
      </label>
      {id === 'reference' && (
        <small>The sample baseline is a designed code variant for this comparison.</small>
      )}
      {base && base.id === id ? (
        <Diff key={id} p={p} source={source} base={base} />
      ) : (
        <p role="status">{error || 'Reading baseline…'}</p>
      )}
    </>
  )
}
function Signals({ p, source, q }: Context & { q: Quality }) {
  const [limit, set] = useState(12)
  const order = [...p.report.nodes].sort(
    (a, b) => q.reach[b.id] - q.reach[a.id] || b.complexity - a.complexity,
  )
  return (
    <>
      <h2>Quality checks</h2>
      <p>Static checks for this snapshot. The same defaults run in the Python command line tool.</p>
      <div className="checklist">
        {q.checks.map((c, i) => {
          const target = i === 3 ? limit : c.limit
          return (
            <div key={c.name}>
              <span className={c.value > target ? 'risk' : 'ok'}>
                {c.value > target ? 'Review' : 'Pass'}
              </span>
              {c.name}
              <b>
                {c.value} / {target}
              </b>
            </div>
          )
        })}
      </div>
      <label className="slider">
        Complexity threshold
        <input
          aria-label="Complexity threshold"
          min={1}
          max={100}
          value={limit}
          type="range"
          onChange={(e) => set(+e.target.value)}
        />
        {limit}
      </label>
      <h4>Most depended on · unique consumers</h4>
      <div className="reach">
        {order.slice(0, 15).map((n) => (
          <button key={n.id} onClick={() => source(n.id)}>
            <span>{n.id}</span>
            <i>
              <b
                style={{
                  width: (100 * q.reach[n.id]) / Math.max(1, p.report.nodes.length - 1) + '%',
                }}
              />
            </i>
            <em>{q.reach[n.id]}</em>
          </button>
        ))}
      </div>
      <h4>Disconnected components · {q.components.length}</h4>
      <p>
        Connected when ignoring import direction. Entry candidates have outgoing imports but no
        resolved importers.
      </p>
      {q.components.length > 1 &&
        q.components.map((group, i) => (
          <details key={i}>
            <summary>
              Group {i + 1} · {group.length} files
            </summary>
            <LinkList ids={group} source={source} />
          </details>
        ))}
      <h4>Entry candidates · {q.entries.length}</h4>
      <LinkList ids={q.entries} source={source} />
      <h4>Isolated files · {q.isolated.length}</h4>
      <LinkList ids={q.isolated} source={source} />
      <h4>Duplicate file groups · {q.duplicateGroups.length}</h4>
      <p>Equal text after trimming and normalizing CRLF, at least 80 characters.</p>
      {q.duplicateGroups.map((group, i) => (
        <LinkList key={i} ids={group} source={source} />
      ))}
    </>
  )
}
function Rules({ p, source }: Context) {
  const groups = [...new Set(p.report.nodes.map((n) => n.group))]
  const [from, a] = useState(groups.includes('ui') ? 'ui' : groups[0]),
    [to, b] = useState(groups.includes('services') ? 'services' : groups.at(-1)!)
  const hits = blocked(p.report, from, to)
  return (
    <>
      <h2>Architecture rules</h2>
      <p>
        Test a proposed boundary. Flag every direct import from the first directory into the second.
        Folder rules include subdirectories.
      </p>
      <div className="pickers">
        {[from, to].map((value, i) => (
          <label key={i}>
            {i ? 'Must not import' : 'Folder'}
            <select value={value} onChange={(e) => (i ? b : a)(e.target.value)}>
              {groups.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <h4>{hits.length} matching imports</h4>
      {!hits.length && <div className="notice">No resolved imports cross this boundary.</div>}
      <div className="results">
        {hits.map((e) => (
          <button key={JSON.stringify(e)} onClick={() => source(e.source, e.line)}>
            {e.source} · L{e.line} → {e.target}
            <ArrowUpRight size={14} />
          </button>
        ))}
      </div>
      <button
        className="btn glass small"
        onClick={() =>
          download(
            'architecture-rule.json',
            JSON.stringify({ from, to, violations: hits }, null, 2),
            'application/json',
          )
        }
      >
        <Download size={15} /> Export rule results
      </button>
    </>
  )
}
function CodeSearch({ p, source }: Context) {
  const [value, set] = useState(''),
    [sensitive, toggle] = useState(false),
    [mode, select] = useState<'Text' | 'Symbols'>('Text')
  const query = useDeferredValue(value)
  const hits = useMemo(() => findText(p, query, sensitive, mode), [p, query, sensitive, mode])
  return (
    <>
      <h2>Search code</h2>
      <p>Search saved file contents or definitions collected by Tree-sitter.</p>
      <input
        type="search"
        aria-label="Search code"
        autoFocus
        placeholder="Try checkout or publish…"
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      <div className="row">
        <div className="tabs">
          {(['Text', 'Symbols'] as const).map((m) => (
            <button key={m} className={mode === m ? 'chosen' : ''} onClick={() => select(m)}>
              {m}
            </button>
          ))}
        </div>
        <label className="match">
          <input type="checkbox" checked={sensitive} onChange={() => toggle(!sensitive)} /> Match
          case
        </label>
      </div>
      {query && <h4>{hits.length === 200 ? 'First 200' : hits.length} results</h4>}
      <div className="hits">
        {hits.map((h, i) => (
          <button key={i} onClick={() => source(h.path, h.line)}>
            {h.path} · L{h.line}
            <code>{h.snippet}</code>
          </button>
        ))}
      </div>
    </>
  )
}
export default function Review({ p, source, session, selected, close, initial }: Props) {
  const [active, set] = useState(initial),
    [roots, choose] = useState([selected]),
    [q, store] = useState<Quality>(),
    [error, fail] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const ctx = {
    p,
    source: (id: string, line?: number) => {
      close()
      source(id, line)
    },
  }
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    let live = true
    api<Quality>('projects/' + p.id + '/quality')
      .then((r) => {
        if (live) store(r)
      })
      .catch((e) => {
        if (live) fail(e.message)
      })
    return () => {
      live = false
    }
  }, [p])
  return (
    <dialog
      className="review"
      aria-label="Review workspace"
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="reviewBox">
        <div className="reviewTop">
          <span>
            <GitCompare size={17} /> Review
          </span>
          <small>{p.name}</small>
          <button aria-label="Close review" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <div className="reviewDesk">
          <nav>
            {tabs.map(([name, Icon]) => (
              <button
                className={active === name ? 'chosen' : ''}
                key={name}
                onClick={() => set(name)}
              >
                <Icon size={16} />
                {name}
              </button>
            ))}
            <button
              className="md"
              disabled={!q}
              onClick={() => q && download('codeverse-review.md', markdown(p, q, roots))}
            >
              <Download size={16} />
              Report .md
            </button>
          </nav>
          <section key={active} className="reviewBody">
            {active === 'Changes' ? (
              <Changes {...ctx} roots={roots} set={choose} />
            ) : active === 'Trace' ? (
              <Trace {...ctx} selected={selected} />
            ) : active === 'Compare' ? (
              <Compare {...ctx} session={session} />
            ) : active === 'Rules' ? (
              <Rules {...ctx} />
            ) : active === 'Search' ? (
              <CodeSearch {...ctx} />
            ) : q ? (
              <Signals {...ctx} q={q} />
            ) : (
              <p>{error || 'Computing reachability…'}</p>
            )}
          </section>
        </div>
      </div>
    </dialog>
  )
}
