import { Voice } from './Live'
import { useState, useEffect } from 'react'
import {
  Pause,
  Play,
  ArrowUpRight,
  Send,
  GitCommitHorizontal,
  ChevronRight,
  Sparkles,
  FileCode2,
} from 'lucide-react'
import { api, Project, FileNode, Impact, Reply, leaf, Session } from '../lib/api'
type Context = {
  p: Project
  node: FileNode
  pick: (path: string) => void
  source: (path: string, line?: number) => void
}
function Paths({ list, pick }: { list: string[]; pick: (path: string) => void }) {
  return list.length ? (
    <div className="paths">
      {list.map((id) => (
        <button key={id} onClick={() => pick(id)}>
          <FileCode2 size={14} />
          <span>{id}</span>
          <ChevronRight size={13} />
        </button>
      ))}
    </div>
  ) : (
    <p>No resolved files</p>
  )
}
export function Details({ p, node: n, pick, source }: Context) {
  const { edges } = p.report
  const deps = edges.filter((e) => e.source === n.id)
  return (
    <>
      <div className="stats">
        {[
          [n.lines, 'Lines'],
          [n.complexity, 'Complexity'],
          [n.incoming, 'Importers'],
        ].map(([value, label]) => (
          <div key={label}>
            <b>{value}</b>
            {label}
          </div>
        ))}
      </div>
      {n.cycle && <div className="warn">Part of a circular dependency</div>}
      {n.syntaxError && (
        <div className="warn">Syntax errors detected. Results may be incomplete.</div>
      )}
      <h4>Imports · {deps.length}</h4>
      {deps.length ? (
        deps.map((e) => (
          <div className="connection" key={e.target}>
            <button onClick={() => pick(e.target)}>{e.target}</button>
            <button title="Go to import" onClick={() => source(e.source, e.line)}>
              L{e.line}
            </button>
          </div>
        ))
      ) : (
        <p>No local imports</p>
      )}
      <h4>Imported by · {n.incoming}</h4>
      <Paths list={edges.filter((e) => e.target === n.id).map((e) => e.source)} pick={pick} />
      <h4>Symbols</h4>
      {n.symbols.map((s, i) => (
        <button className="symbol" key={i} onClick={() => source(n.id, s.line)}>
          {s.name} <span>L{s.line}</span>
        </button>
      ))}
      {!n.symbols.length && <p>No named definitions</p>}
    </>
  )
}
export function Effects({
  impact,
  p,
  pick,
}: {
  impact: Impact
  p: Project
  pick: Context['pick']
}) {
  const total = impact.direct + impact.indirect
  return (
    <>
      <div className="impactCard">
        <b>
          {total}
          <small> / {p.report.nodes.length - 1}</small>
        </b>
        <p>Potentially affected files</p>
        <div className="bar">
          <i style={{ width: (100 * total) / Math.max(1, p.report.nodes.length - 1) + '%' }} />
        </div>
      </div>
      <p>Static reachability through imports. Actual behavior depends on what changes.</p>
      <div className="stats">
        {[
          [impact.direct, 'Direct'],
          [impact.indirect, 'Indirect'],
          [impact.depth, 'Max hops'],
        ].map(([value, label]) => (
          <div key={label}>
            <b>{value}</b>
            {label}
          </div>
        ))}
      </div>
      {Array.from({ length: impact.depth }, (_, i) => (
        <div key={i}>
          <h4>{i === 0 ? 'Direct dependents' : i + 1 + ' hops away'}</h4>
          <Paths
            list={Object.keys(impact.distance).filter((k) => impact.distance[k] === i + 1)}
            pick={pick}
          />
        </div>
      ))}
      {!total && <p>No other files in this snapshot depend on this module.</p>}
    </>
  )
}
export function Health({ p, pick, source }: Context) {
  const { nodes, cycles, unresolved, packages } = p.report
  const ranked = [...nodes].sort((a, b) => b.complexity - a.complexity)
  const errors = nodes.filter((n) => n.syntaxError)
  return (
    <>
      <div className="stats">
        {[
          [cycles.length, 'Cycle groups'],
          [errors.length, 'Parse issues'],
          [unresolved.length, 'Unresolved'],
        ].map(([v, l]) => (
          <div key={l}>
            <b>{v}</b>
            {l}
          </div>
        ))}
      </div>
      <p>
        {nodes.length} files analyzed · {p.skipped} oversized, generated or unreadable sources
        skipped.
      </p>
      {cycles.map((group, i) => (
        <div key={group[0]}>
          <h4>Circular group {i + 1}</h4>
          <Paths list={group} pick={pick} />
        </div>
      ))}
      <h4>Complexity by file</h4>
      <p>
        One plus branch points, including logical operators. Higher values suggest more paths to
        test.
      </p>
      {ranked.slice(0, 12).map((n) => (
        <button className="symbol" key={n.id} onClick={() => pick(n.id)}>
          {n.id}
          <span>{n.complexity}</span>
        </button>
      ))}
      {errors.length > 0 && (
        <>
          <h4>Check syntax</h4>
          <Paths list={errors.map((n) => n.id)} pick={pick} />
        </>
      )}
      {unresolved.length > 0 && (
        <>
          <h4>Unresolved imports</h4>
          {unresolved.slice(0, 100).map((e, i) => (
            <button className="symbol" key={i} onClick={() => source(e.source, e.line)}>
              {e.spec}
              <span>
                {leaf(e.source)}:{e.line}
              </span>
            </button>
          ))}
        </>
      )}
      <h4>External specifiers · {packages.length}</h4>
      <p>{packages.slice(0, 100).join(' · ') || 'None'}</p>
    </>
  )
}
export function History({ p }: { p: Project }) {
  const commits = p.history
  const [idx, set] = useState(commits.length - 1),
    [play, toggle] = useState(false)
  useEffect(() => {
    if (!play) return
    if (idx === commits.length - 1) {
      toggle(false)
      return
    }
    const id = setTimeout(() => set(idx + 1), 1000)
    return () => clearTimeout(id)
  }, [idx, play, commits])
  if (!commits.length)
    return (
      <p>
        ZIP uploads and draft snapshots have no commit metadata. Import a GitHub repository to
        explore its commit history.
      </p>
    )
  const c = commits[idx]
  return (
    <>
      <p>
        {p.id === 'demo' ? 'Sample repository history' : 'Recent commits · imported revision'} ·{' '}
        {commits.length} commits. Graph shows the imported snapshot.
      </p>
      <div className="timeline">
        <div className="actions">
          <button
            aria-label={play ? 'Pause history' : 'Play history'}
            onClick={() => {
              if (idx === commits.length - 1) set(0)
              toggle(!play)
            }}
          >
            {play ? <Pause size={17} /> : <Play size={17} />}
          </button>
          <input
            aria-label="Commit"
            type="range"
            value={idx}
            onChange={(e) => {
              toggle(false)
              set(+e.target.value)
            }}
            min="0"
            max={commits.length - 1}
          />
        </div>
        <small>
          {idx + 1} / {commits.length} · {c.sha.slice(0, 7)} ·{' '}
          {new Date(c.date).toLocaleDateString()}
        </small>
        <h3>{c.message}</h3>
        <p>{c.author}</p>
        {p.id !== 'demo' && (
          <a
            target="_blank"
            rel="noreferrer"
            href={'https://github.com/' + p.name + '/commit/' + c.sha}
          >
            Open commit <ArrowUpRight size={13} />
          </a>
        )}
      </div>
      {commits.map((c, i) => (
        <button
          key={c.sha}
          className={'commit ' + (i === idx ? 'current' : '')}
          onClick={() => {
            toggle(false)
            set(i)
          }}
        >
          <GitCommitHorizontal size={19} />
          {c.message}
        </button>
      ))}
    </>
  )
}
export function Assistant({ node, p, source, session }: Context & { session: Session }) {
  const [prompt, set] = useState(''),
    [result, show] = useState<Reply>(),
    [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [ai, toggle] = useState(false)
  const available = !p.shared && session.ai && !!session.email
  async function ask(query: string) {
    if (!query.trim() || busy) return
    fail('')
    wait(true)
    set(query)
    try {
      show(await api<Reply>('projects/' + p.id + '/ask', { query, path: node.id, generate: ai }))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <p>Search the saved snapshot for source references and import facts.</p>
      <form
        className="ask"
        onSubmit={(e) => {
          e.preventDefault()
          ask(prompt)
        }}
      >
        <Voice
          set={set}
          text={
            result
              ? [
                  result.facts,
                  result.explanation ? 'AI explanation. ' + result.explanation : '',
                ].join(' ')
              : ''
          }
        />
        <textarea
          aria-label="Question"
          required
          maxLength={800}
          rows={3}
          value={prompt}
          placeholder={'Ask about ' + leaf(node.id) + '…'}
          onChange={(e) => set(e.target.value)}
        />
        <label>
          <input
            type="checkbox"
            disabled={!available}
            checked={ai}
            onChange={(e) => toggle(e.target.checked)}
          />{' '}
          Use Gemini
        </label>
        <small>
          {available
            ? 'When enabled, your question, import facts and up to five source excerpts go to Google.'
            : 'Local search only. Gemini needs server configuration and a signed-in account.'}
        </small>
        <button className="btn primary small" disabled={busy}>
          {busy ? 'Searching…' : ai ? 'Ask Gemini' : 'Find references'}
          <Send size={14} />
        </button>
      </form>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {!result &&
        ['Where are the cycles?', 'Which file is most complex?'].map((s) => (
          <button key={s} className="suggestion" onClick={() => ask(s)}>
            {s}
          </button>
        ))}
      {result && (
        <div aria-live="polite">
          <h4>Verified · Static analysis</h4>
          <p className="pre">{result.facts}</p>
          {result.explanation && (
            <>
              <h4>
                <Sparkles size={14} /> AI explanation · verify claims
              </h4>
              <p className="pre">{result.explanation}</p>
            </>
          )}
          <h4>Source excerpts</h4>
          {result.refs.map((r, i) => (
            <button key={r.path} className="ref" onClick={() => source(r.path, r.line)}>
              [{i + 1}] {r.path} · L{r.line}–{r.end}
              <code>{r.text.slice(0, 155)}</code>
            </button>
          ))}
        </div>
      )}
    </>
  )
}
