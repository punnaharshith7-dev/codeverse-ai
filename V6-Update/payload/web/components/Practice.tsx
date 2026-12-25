import { useEffect, useState } from 'react'
import { nameOf, stamp, fmt, langs, type Props, type Practice, type Desk } from '../lib/desk'
import { api, download } from '../lib/api'

export function Interview({ data, session, reload, fail, preview }: Props) {
  const [q, set] = useState<Practice>(),
    [busy, wait] = useState(false),
    [left, tick] = useState(0)
  useEffect(() => {
    const end = Date.now() + (q?.seconds || 0) * 1000
    tick(q?.seconds || 0)
    const timer =
      q?.seconds && !q.answer
        ? setInterval(() => tick(Math.max(0, Math.ceil((end - Date.now()) / 1000))), 500)
        : undefined
    return () => {
      clearInterval(timer)
      window.speechSynthesis?.cancel()
    }
  }, [q])
  const history = data.interviews.filter((i) => i.record.answer)
  return (
    <>
      <h1>Interview lab</h1>
      <div className="dCols">
        <div className="dBox">
          {q ? (
            <>
              <div className="dBetween">
                <div className="dOver">
                  {q.track} / {q.level} · {q.ai ? 'AI generated' : 'Local prompt'}
                </div>
                {q.seconds > 0 && !q.answer && <b>{left ? left + 's' : 'Target reached'}</b>}
              </div>
              <h2>{q.question}</h2>
              <p>
                <a className="dLink" href={'#p/' + q.project}>
                  {q.evidence.path} · L{q.evidence.line} ↗
                </a>{' '}
                · {q.evidence.incoming} dependents · complexity {q.evidence.complexity}
              </p>
              {q.excerpt && <pre>{q.excerpt}</pre>}
              {'speechSynthesis' in window && (
                <button
                  className="dLink"
                  onClick={() => {
                    speechSynthesis.cancel()
                    speechSynthesis.speak(new SpeechSynthesisUtterance(q.question))
                  }}
                >
                  Read question aloud
                </button>
              )}
              {q.answer ? (
                <>
                  <p>{q.answer}</p>
                  <h3>Response checklist · {q.elapsed}s</h3>
                  <p>Checks wording, not technical accuracy.</p>
                  {Object.entries(q.checks || {}).map(([key, ok]) => (
                    <div className="dStrip" key={key}>
                      {ok ? '✓' : '○'} {key}
                    </div>
                  ))}
                  {q.feedback && (
                    <>
                      <h3>AI feedback</h3>
                      <p>{q.feedback}</p>
                    </>
                  )}
                  <button
                    className="dBtn"
                    onClick={() =>
                      download('interview.json', JSON.stringify(q, null, 2), 'application/json')
                    }
                  >
                    Export practice
                  </button>
                </>
              ) : (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    wait(true)
                    try {
                      set(
                        await api<Practice>('desk/practice/' + q.id, {
                          answer: new FormData(e.currentTarget).get('answer'),
                        }),
                      )
                      await reload()
                    } catch (e) {
                      fail((e as Error).message)
                    } finally {
                      wait(false)
                    }
                  }}
                >
                  <label>
                    Your response
                    <textarea name="answer" required minLength={2} maxLength={4000} />
                  </label>
                  <button className="dBtn hot" disabled={busy}>
                    {busy ? 'Checking…' : 'Review answer'}
                  </button>
                </form>
              )}
              <button className="dBtn" disabled={busy} onClick={() => set(undefined)}>
                New round
              </button>
            </>
          ) : !data.rows.length ? (
            <a className="dLink" href="#app">
              Import a repository to begin →
            </a>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                const f = Object.fromEntries(new FormData(e.currentTarget))
                wait(true)
                try {
                  set(
                    await api<Practice>('desk/practice', {
                      ...f,
                      ai: !!f.ai,
                      seconds: Number(f.seconds),
                    }),
                  )
                } catch (e) {
                  fail((e as Error).message)
                } finally {
                  wait(false)
                }
              }}
            >
              <h2>Defend your decisions</h2>
              <p>
                Practice with a real file in your snapshot. The timer is a guide. Nothing submits
                automatically.
              </p>
              <label>
                Snapshot
                <select name="project">
                  {data.rows.map((r) => (
                    <option value={r.id} key={r.id}>
                      {nameOf(r)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="dFields">
                {Object.entries({
                  track: [
                    'Architecture',
                    'Code',
                    'Frameworks',
                    'Database',
                    'System design',
                    'Debugging',
                    'Viva',
                    'HR',
                  ],
                  level: ['Beginner', 'Intermediate', 'Advanced'],
                }).map(([k, v]) => (
                  <label key={k}>
                    {k}
                    <select name={k}>
                      {v.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                ))}
                <label>
                  Practice time
                  <select name="seconds" defaultValue="180">
                    {[0, 60, 180, 300].map((t) => (
                      <option key={t} value={t}>
                        {t ? t / 60 + ' min' : 'Untimed'}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="dCheck">
                <input type="checkbox" name="ai" disabled={!session.ai} />
                Gemini questions and feedback · sends a source excerpt, metrics and your answer to
                the configured AI provider{!session.ai && ' (unavailable)'}
              </label>
              <button className="dBtn hot" disabled={busy}>
                {busy ? 'Preparing…' : 'Start practice'}
              </button>
              {preview && <p>Preview uses one sample question per repository.</p>}
            </form>
          )}
        </div>
        <aside className="dBox">
          <h2>Recent practice</h2>
          {!history.length && <p>Completed rounds appear here.</p>}
          {history.map((i) => (
            <button
              className="dStrip"
              disabled={busy}
              key={i.id}
              onClick={() => set({ ...i.record, id: i.id })}
            >
              {i.record.track} · {stamp(i.created)}
              <small>{i.record.evidence.path}</small>
            </button>
          ))}
        </aside>
      </div>
    </>
  )
}
export function Stats({ data }: { data: Desk }) {
  const rs = data.rows
  return (
    <div className="dStats">
      {[
        ['Snapshots', rs.length],
        ['Source files', rs.reduce((n, r) => n + r.stats.files, 0)],
        ['Lines analyzed', rs.reduce((n, r) => n + r.stats.lines, 0)],
        ['Dependencies', rs.reduce((n, r) => n + r.stats.edges, 0)],
      ].map(([k, n]) => (
        <div key={k}>
          <small>{k}</small>
          <strong>{fmt(Number(n))}</strong>
        </div>
      ))}
    </div>
  )
}
export function Analytics({ data }: { data: Desk }) {
  const rs = data.rows,
    files: Record<string, number> = {},
    authors = new Map<string, number>(),
    seen = new Set<string>(),
    days = new Map<string, number>()
  for (const { stats } of rs) {
    for (const [l, n] of Object.entries(stats.langs)) files[l] = (files[l] || 0) + n
    for (const c of stats.commits) {
      if (seen.has(c.sha)) continue
      seen.add(c.sha)
      authors.set(c.author, (authors.get(c.author) || 0) + 1)
      const day = c.date.slice(0, 10)
      days.set(day, (days.get(day) || 0) + 1)
    }
  }
  const total = Object.values(files).reduce((a, b) => a + b, 0)
  const end = [...days.keys()].sort().at(-1)
  return (
    <>
      <h1>Analytics</h1>
      <Stats data={data} />
      <div className="dCols">
        <div className="dBox">
          <h2>Health by snapshot</h2>
          <p>
            Share of files without a flagged cycle, parse error or complexity above 12. Oldest
            import first. Counts include archived and repeated snapshots.
          </p>
          {[...rs].reverse().map((r) => (
            <a className="dStrip" href={'#desk/library/' + r.id} key={r.id}>
              {nameOf(r)} · {stamp(r.created)} · {r.stats.health}%
              <div className="dBar">
                <i style={{ width: r.stats.health + '%' }} />
              </div>
            </a>
          ))}
        </div>
        <div className="dBox">
          <h2>Language mix</h2>
          {Object.entries(files)
            .sort((a, b) => b[1] - a[1])
            .map(([l, n]) => (
              <div key={l} className="dStrip">
                {l.toUpperCase()} · {n} files
                <div className="dBar">
                  <i style={{ background: langs[l], width: (n / total) * 100 + '%' }} />
                </div>
              </div>
            ))}
        </div>
      </div>
      <div className="dBox">
        <h2>Imported history</h2>
        <p>
          {seen.size} unique commits · all authors · up to 100 per snapshot. ZIP imports may have no
          history.
        </p>
        {end && Number.isFinite(Date.parse(end)) && (
          <>
            <small>12 weeks ending {end}</small>
            <div className="dHeat">
              {Array.from({ length: 84 }, (_, i) => {
                const date = new Date(Date.parse(end) - (83 - i) * 86400000)
                    .toISOString()
                    .slice(0, 10),
                  n = days.get(date) || 0
                return (
                  <i
                    key={date}
                    title={date + ' · ' + n + ' commits'}
                    style={{ opacity: n ? Math.min(1, 0.35 + n * 0.13) : 0.08 }}
                  />
                )
              })}
            </div>
          </>
        )}
        {[...authors]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 12)
          .map(([a, n]) => (
            <span className="dPill" key={a}>
              {a} · {n}
            </span>
          ))}
      </div>
    </>
  )
}
