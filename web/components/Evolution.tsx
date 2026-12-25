import { useEffect, useState, useRef } from 'react'
import { Pause, Play, GitCommitHorizontal } from 'lucide-react'
import { api, Commit, Project } from '../lib/api'
import { Overlay, WorkProps } from './Studio'
import Graph from './Graph'
type Frame = Pick<Project, 'report' | 'sources' | 'skipped'> & { sha: string }
export function Evolution({ p, close }: { p: Project; close: () => void }) {
  const [commits, list] = useState(p.history),
    [sha, goto] = useState(p.history.at(-1)!.sha),
    [frame, show] = useState<Frame>(),
    [play, run] = useState(false),
    [error, fail] = useState(''),
    [mode, view] = useState('Architecture'),
    [file, pick] = useState(''),
    [more, enable] = useState(!!p.repo && p.history.length === 40),
    [loading, wait] = useState(false),
    [retry, attempt] = useState(0)
  const cache = useRef(new Map<string, Frame>()),
    page = useRef(2),
    stop = useRef(false)
  const index = commits.findIndex((c) => c.sha === sha),
    commit = commits[index],
    root = 'projects/' + p.id
  const ready = sha === frame?.sha,
    chosen = frame?.report.nodes.find((n) => n.id === file) || frame?.report.nodes[0]
  useEffect(
    () => () => {
      stop.current = true
    },
    [],
  )
  useEffect(() => {
    let active = true
    fail('')
    const timer = setTimeout(async () => {
      try {
        const pool = cache.current
        const next = pool.get(sha) || (await api<Frame>(root + '/frame/' + sha))
        if (!active) return
        pool.set(sha, next)
        if (pool.size > 4) pool.delete(pool.keys().next().value!)
        show(next)
      } catch (e) {
        if (active) {
          fail((e as Error).message)
          run(false)
        }
      }
    }, 130)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [root, sha, retry])
  useEffect(() => {
    if (!play || !ready) return
    if (index === commits.length - 1) {
      run(false)
      return
    }
    const timer = setTimeout(() => goto(commits[index + 1].sha), 1500)
    return () => clearTimeout(timer)
  }, [play, ready, index, commits])
  async function older(all: boolean) {
    wait(true)
    run(false)
    stop.current = false
    fail('')
    try {
      do {
        const rows = await api<Commit[]>(root + '/history?page=' + page.current)
        page.current++
        list((old) => [...rows, ...old])
        if (rows.length < 40) {
          enable(false)
          break
        }
      } while (all && !stop.current)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <Overlay title="Time machine" close={close}>
      <div className="labTabs">
        {['Architecture', '2D', '3D'].map((m) => (
          <button key={m} aria-pressed={mode === m} onClick={() => view(m)}>
            {m}
          </button>
        ))}
      </div>
      <div className="chrono">
        <div className="viewport">
          {frame && chosen && (
            <Graph
              report={frame.report}
              visible={frame.report.nodes}
              mode={mode}
              selected={chosen}
              pick={(id) => {
                pick(id)
                run(false)
              }}
            />
          )}
          {!ready && (
            <div className="loadingFrame" role="status">
              {error ? 'Revision unavailable' : 'Analyzing revision…'}
            </div>
          )}
        </div>
        <section className="labOutput">
          <h4>
            <GitCommitHorizontal size={16} /> {commit.sha.slice(0, 8)} ·{' '}
            {new Date(commit.date).toLocaleDateString()}
          </h4>
          <h2>{commit.message}</h2>
          <p>{commit.author}</p>
          {error && (
            <div role="alert" className="error">
              {error} <button onClick={() => attempt((x) => x + 1)}>Retry revision</button>
            </div>
          )}
          {frame && ready && chosen && (
            <>
              <p>
                {frame.report.nodes.length} files · {frame.report.edges.length} imports ·{' '}
                {frame.report.cycles.length} cycles · {frame.skipped} skipped
              </p>
              <select
                aria-label="Historical file"
                value={chosen.id}
                onChange={(e) => {
                  pick(e.target.value)
                  run(false)
                }}
              >
                {frame.report.nodes.map((n) => (
                  <option key={n.id}>{n.id}</option>
                ))}
              </select>
              <pre>{frame.sources[chosen.id]}</pre>
            </>
          )}
        </section>
      </div>
      <div className="scrub">
        <button
          className="btn primary small"
          aria-label={play ? 'Pause playback' : 'Play revisions'}
          disabled={loading}
          onClick={() => {
            if (!play && index === commits.length - 1) goto(commits[0].sha)
            run(!play)
          }}
        >
          {play ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <input
          type="range"
          min={0}
          max={commits.length - 1}
          value={index}
          aria-label="Revision"
          onChange={(e) => {
            run(false)
            goto(commits[Number(e.target.value)].sha)
          }}
        />
        <small>
          {index + 1} / {commits.length}
        </small>
      </div>
      {more && (
        <div className="older">
          {loading ? (
            <button onClick={() => (stop.current = true)}>Stop after this page</button>
          ) : (
            <>
              <button onClick={() => older(false)}>Load older commits</button>
              <button onClick={() => older(true)}>Load all pages</button>
            </>
          )}
          <small>Each page and uncached frame uses GitHub quota.</small>
        </div>
      )}
    </Overlay>
  )
}
type HookState = { enabled: boolean; events: { event: string; detail: string; sent: number }[] }
export function Hooks({ p, onOpen, dirty }: WorkProps) {
  const [status, show] = useState<HookState>(),
    [secret, set] = useState<{ url: string; secret: string }>(),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const path = 'projects/' + p.id + '/hook'
  async function act(action: string) {
    wait(true)
    fail('')
    try {
      if (action === 'import') {
        onOpen(await api<Project>('github', { url: p.repo, private: p.private, ref: p.ref }))
        return
      }
      if (action !== 'read') {
        if (status?.enabled && !confirm('Invalidate the current webhook secret?')) return
        const reply = await api<{ url: string; secret: string }>(
          path + (action === 'disable' ? '?disable=true' : ''),
          {},
        )
        set(reply.secret ? reply : undefined)
      }
      show(await api<HookState>(path))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <details
      className="hook"
      onToggle={(e) => {
        if (e.currentTarget.open && !status && !busy) act('read')
      }}
    >
      <summary>GitHub webhooks</summary>
      <p>
        Receive push and pull request alerts for this repository. Each analysis stays pinned to its
        revision.
      </p>
      {status && (
        <>
          <button disabled={busy} onClick={() => act('enable')}>
            {status.enabled ? 'Rotate secret' : 'Enable webhook'}
          </button>
          {status.enabled && (
            <button disabled={busy} onClick={() => act('disable')}>
              Disable
            </button>
          )}
        </>
      )}
      {secret && (
        <div>
          <p>
            Copy both values now. In GitHub add a JSON webhook for push and pull request events.
          </p>
          <code>{secret.url}</code>
          <p>Secret · shown once</p>
          <code>{secret.secret}</code>
          <button onClick={() => set(undefined)}>Hide secret</button>
        </div>
      )}
      <button disabled={busy} onClick={() => act('read')}>
        Refresh events
      </button>
      <button disabled={busy || dirty} onClick={() => act('import')}>
        Reimport as snapshot
      </button>
      {error && <p role="alert">{error}</p>}
      {status?.events.map((e, i) => (
        <p key={i}>
          {e.event} · {e.detail}
          <br />
          {new Date(e.sent * 1000).toLocaleString()}
        </p>
      ))}
    </details>
  )
}
