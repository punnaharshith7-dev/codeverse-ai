import { useEffect, useRef, useState, useMemo, type ReactNode } from 'react'
import {
  X,
  Sparkles,
  BookOpen,
  Wrench,
  GitPullRequest,
  Timer,
  Download,
  ArrowUpRight,
} from 'lucide-react'
import { diffLines } from 'diff'
import { api, Project, Session, download } from '../lib/api'

export function Overlay({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const modal = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = modal.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      className="lab"
      aria-label={title}
      ref={modal}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <header>
        <span className="eyebrow">
          <Sparkles size={16} /> Codeverse / {title}
        </span>
        <button aria-label="Close window" onClick={close}>
          <X size={20} />
        </button>
      </header>
      {children}
    </dialog>
  )
}

const tools = [
  [
    'guide',
    'Onboarding',
    BookOpen,
    'Get a guided reading order, a dependency walkthrough and a first exercise.',
  ],
  [
    'fix',
    'Bug fix',
    Wrench,
    'Describe a bug or leave this blank to look for one. Review the proposed replacement before saving.',
  ],
  [
    'pr',
    'PR review',
    GitPullRequest,
    'Review up to 30 changed files and 24,000 patch characters from the current GitHub pull request. No review is posted.',
  ],
  [
    'debt',
    'Tech debt',
    Timer,
    'Estimate effort in hours, rank maintenance risks and plan repairs. Estimates depend on the model’s assumptions.',
  ],
] as const
type Output = {
  text: string
  refs: string[]
  replacement?: string
  coverage?: { path: string; partial: boolean }[]
}
export type WorkProps = { p: Project; dirty: boolean; onOpen: (p: Project) => void }
export default function Studio({
  p,
  session,
  path,
  onOpen,
  dirty,
  close,
  source,
}: WorkProps & { session: Session; path: string; close: () => void; source: (s: string) => void }) {
  const [tab, select] = useState(0),
    [issue, describe] = useState(''),
    [pr, choose] = useState(''),
    [result, show] = useState<Output>(),
    [error, fail] = useState(''),
    [busy, wait] = useState('')
  const [kind, label, , description] = tools[tab]
  const file = p.report.nodes.find((n) => n.id === path)!
  const reason = p.shared
    ? 'Only the snapshot owner can request AI analysis.'
    : !session.email
      ? 'Sign in to the full app to use Gemini.'
      : !session.ai
        ? 'Set GEMINI_API_KEY on your server to enable generation.'
        : kind === 'pr' && !p.repo
          ? 'Import a GitHub repository to review its pull requests.'
          : kind === 'fix' && dirty
            ? 'Save your local edits before requesting a fix.'
            : ''
  const chunks = useMemo(
    () =>
      result?.replacement
        ? diffLines(p.sources[path], result.replacement, { maxEditLength: 1600, timeout: 160 })
        : undefined,
    [p, path, result],
  )
  const root = 'projects/' + p.id
  async function run(save = false) {
    fail('')
    wait(save ? 'Saving snapshot…' : 'Generating…')
    try {
      if (save && result?.replacement && chunks && !dirty)
        onOpen(await api<Project>(root + '/edits', { changes: { [path]: result.replacement } }))
      else if (!save) {
        show(undefined)
        show(await api<Output>(root + '/generate', { kind, path, issue, number: Number(pr) }))
      }
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait('')
    }
  }
  return (
    <Overlay
      title="AI Studio"
      close={() => {
        if (!busy) close()
      }}
    >
      <nav className="labTabs">
        {tools.map(([k, t, Icon], i) => (
          <button
            key={k}
            disabled={!!busy}
            aria-pressed={i === tab}
            onClick={() => {
              select(i)
              show(undefined)
              fail('')
            }}
          >
            <Icon size={16} />
            {t}
          </button>
        ))}
      </nav>
      <div className="labGrid">
        <form
          className="labSide"
          onSubmit={(e) => {
            e.preventDefault()
            run()
          }}
        >
          <h2>{label}</h2>
          <p>{description}</p>
          {kind === 'fix' && (
            <>
              <code>{path}</code>
              <textarea
                rows={4}
                aria-label="Describe the bug"
                value={issue}
                onChange={(e) => {
                  describe(e.target.value)
                  show(undefined)
                }}
                placeholder="What went wrong?"
                maxLength={900}
                disabled={!!busy}
              />
            </>
          )}
          {kind === 'pr' && (
            <input
              type="number"
              min={1}
              max={1000000000}
              aria-label="Pull request number"
              value={pr}
              onChange={(e) => {
                choose(e.target.value)
                show(undefined)
              }}
              placeholder="Pull request number"
              required
              disabled={!!busy}
            />
          )}
          <small>
            Generate sends{' '}
            {kind === 'fix'
              ? 'the selected file and issue'
              : kind === 'pr'
                ? 'patches and filenames'
                : 'metrics, paths, imports and up to six source excerpts'}{' '}
            to Google Gemini. Only send content you can share.
          </small>
          <button className="btn primary small" disabled={!!busy || !!reason}>
            <Sparkles size={15} />
            {busy || 'Generate with Gemini'}
          </button>
          {reason && <small>{reason}</small>}
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
        </form>
        <section className="labOutput" aria-live="polite">
          {result ? (
            <>
              <h4>AI output · verify before use</h4>
              <p className="pre">{result.text}</p>
              {result.replacement && (
                <>
                  <h4>Parsed with Tree-sitter · untested</h4>
                  {result.replacement === p.sources[path] ? (
                    <p>No changes proposed.</p>
                  ) : chunks ? (
                    <>
                      <pre className="diffCode">
                        {chunks.map((c, i) => (
                          <span
                            key={i}
                            className={c.added ? 'addLine' : c.removed ? 'delLine' : ''}
                          >
                            {c.value}
                          </span>
                        ))}
                      </pre>
                      <button
                        className="btn primary small"
                        onClick={() => run(true)}
                        disabled={!!busy || dirty}
                      >
                        Apply as new snapshot
                      </button>
                    </>
                  ) : (
                    <p>Diff too large for inline review. Download and review locally.</p>
                  )}
                  <button
                    className="btn glass small"
                    onClick={() =>
                      download('proposed-' + path.split('/').pop() + '.txt', result.replacement!)
                    }
                  >
                    Download proposal
                  </button>
                </>
              )}
              <h4>Model inputs</h4>
              {result.refs.map((f, i) => (
                <div key={f}>
                  {Object.hasOwn(p.sources, f) ? (
                    <button
                      className="linkAction"
                      disabled={!!busy}
                      onClick={() => {
                        close()
                        source(f)
                      }}
                    >
                      {f} <ArrowUpRight size={13} />
                    </button>
                  ) : (
                    f
                  )}
                  {result.coverage?.[i]?.partial ? ' · partial or missing patch' : ''}
                </div>
              ))}
              <button
                className="btn glass small"
                onClick={() =>
                  download(
                    'codeverse-' + kind + '.txt',
                    'AI-generated · verify before use\n' +
                      result.text +
                      '\n\nInputs\n' +
                      result.refs.join('\n'),
                  )
                }
              >
                <Download size={15} />
                Export notes
              </button>
            </>
          ) : (
            <>
              <h4>Verified · Saved snapshot</h4>
              <h2>{p.name}</h2>
              <div className="readings">
                {[
                  [p.report.nodes.length, 'Files'],
                  [p.report.edges.length, 'Imports'],
                  [p.report.cycles.length, 'Cycles'],
                ].map(([n, t]) => (
                  <div key={t}>
                    <strong>{n}</strong>
                    {t}
                  </div>
                ))}
              </div>
              <h4>
                {kind === 'fix'
                  ? 'Selected file'
                  : kind === 'debt'
                    ? 'Highest branch complexity'
                    : 'Most imported modules'}
              </h4>
              {(kind === 'fix'
                ? [file]
                : [...p.report.nodes]
                    .sort((a, b) =>
                      kind === 'debt' ? b.complexity - a.complexity : b.incoming - a.incoming,
                    )
                    .slice(0, 6)
              ).map((n) => (
                <button
                  className="labFile"
                  disabled={!!busy}
                  key={n.id}
                  onClick={() => {
                    close()
                    source(n.id)
                  }}
                >
                  {n.id}
                  <small>
                    {kind === 'debt' ? n.complexity + ' complexity' : n.incoming + ' importers'}
                  </small>
                </button>
              ))}
            </>
          )}
        </section>
      </div>
    </Overlay>
  )
}
