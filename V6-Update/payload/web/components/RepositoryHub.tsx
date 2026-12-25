import { useMemo, useState } from 'react'
import {
  Archive,
  Star,
  Pin,
  ArrowUpRight,
  Grid2x2,
  Rows3,
  ArrowRight,
  FileDown,
  Plus,
} from 'lucide-react'
import { api, download, type Project, diagramText } from '../lib/api'
import {
  fmt,
  tint,
  common,
  deps,
  nameOf,
  major,
  stamp,
  type Props,
  type Snapshot,
  type Meta,
} from '../lib/desk'
import Starmap from './Starmap'

export function DNA({ r }: { r: Snapshot }) {
  return (
    <div
      title={'Code DNA · ' + r.stats.dna}
      className="dDNA"
      aria-label={'Architecture fingerprint ' + r.stats.dna}
    >
      {r.stats.dna.split('').map((n, i) => (
        <i
          key={i}
          style={{
            height: 16 + parseInt(n, 16) * 5 + '%',
            background: tint(r),
            transform: 'translateY(' + Math.sin(i * 0.55) * 5 + 'px)',
          }}
        />
      ))}
    </div>
  )
}
export function Row({ r, details = true }: { r: Snapshot; details?: boolean }) {
  return (
    <a className="dRepoRow" href={details ? '#desk/library/' + r.id : '#p/' + r.id}>
      <i style={{ background: tint(r) }} />
      <span>
        {nameOf(r)}
        <small>
          {major(r).toUpperCase()} · {r.stats.files} files
        </small>
      </span>
      <DNA r={r} />
      <b>{r.stats.health}%</b>
      <ArrowUpRight size={16} />
    </a>
  )
}
function advice(item: Snapshot['stats']['priorities'][0]) {
  return item.syntax
    ? 'Resolve parser errors and verify the grammar.'
    : item.cycle
      ? 'Break the cycle by isolating the shared contract.'
      : item.complexity > 12
        ? 'Extract a decision into a separately tested function.'
        : item.imports
          ? 'Test downstream consumers before editing this dependency.'
          : 'Check entry points and edge cases.'
}
export function Library({ data, fail, reload, focus, preview }: Props & { focus: string }) {
  const [search, find] = useState(''),
    [filter, filterBy] = useState('Active'),
    [sort, order] = useState('Recent'),
    [list, view] = useState(false),
    [selected, pick] = useState<string[]>([]),
    [busy, wait] = useState(false)
  const [versions, latest] = useState<Record<string, string>>()
  const rows = data.rows
    .filter(
      (r) =>
        (filter === 'All' || (filter === 'Archived' ? r.meta.archived : !r.meta.archived)) &&
        (filter !== 'Favorites' || r.meta.favorite) &&
        [
          nameOf(r),
          r.name,
          r.meta.tags,
          r.meta.collection,
          r.meta.notes,
          ...Object.keys(r.stats.langs),
        ]
          .join(' ')
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(!!b.meta.pin) - Number(!!a.meta.pin) ||
        (sort === 'Name'
          ? nameOf(a).localeCompare(nameOf(b))
          : sort === 'Health'
            ? b.stats.health - a.stats.health
            : sort === 'Size'
              ? b.stats.lines - a.stats.lines
              : sort === 'Opened'
                ? b.opened - a.opened
                : b.created - a.created),
    )
  async function change(ids: string[], changes: Meta) {
    wait(true)
    try {
      await api('desk/library', { ids, changes })
      pick([])
      await reload('Library updated.')
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const r = data.rows.find((x) => x.id === focus)
  if (r) {
    const { stats: s, meta: m } = r
    const versionsKeys = Object.keys(s.versions)
    const publicRepo = s.repo && !s.private
    async function report(mode: string) {
      const snap = r!
      wait(true)
      try {
        const p = await api<Project>('projects/' + snap.id)
        const md = [
          '# ' + nameOf(snap),
          m.description || 'Purpose not provided. Add a project description in Library.',
          '## Scope',
          s.files +
            ' files · ' +
            s.lines +
            ' lines · ' +
            s.edges +
            ' imports · ' +
            s.cycles +
            ' cycle groups',
          'Languages: ' + Object.keys(s.langs).join(', '),
          '## Modules',
          ...p.report.nodes.map(
            (n) =>
              '- ' +
              n.id +
              ' · ' +
              n.group +
              ' · ' +
              n.incoming +
              ' incoming · complexity ' +
              n.complexity,
          ),
          '## Architecture',
          '```mermaid',
          diagramText(p.report),
          '```',
          '## Packages',
          ...deps(snap)
            .slice(0, 150)
            .map((k) => '- ' + k),
          '## Review plan',
          ...s.priorities.map((n) => '- ' + n.path + ' — ' + advice(n)),
          '## Next steps',
          'Confirm the setup and test commands with the repository owner. Review unresolved imports and test affected consumers.',
          'Generated from a static Codeverse snapshot. Commands and runtime behavior were not verified.',
        ].join('\n\n')
        download(mode + '.md', md, 'text/markdown')
      } catch (e) {
        fail((e as Error).message)
      } finally {
        wait(false)
      }
    }
    return (
      <>
        <a className="dLink" href="#desk/library">
          ← All snapshots
        </a>
        <div className="dBetween">
          <h1>{nameOf(r)}</h1>
          <div className="dInline">
            <a className="dBtn" href={'#desk/present/' + r.id}>
              Present
            </a>
            <a className="dBtn hot" href={'#p/' + r.id}>
              Explore graph <ArrowUpRight size={16} />
            </a>
          </div>
        </div>
        <div className="dCols">
          <section className="dBox">
            <div className="dBetween">
              <h2>Snapshot details</h2>
              <DNA r={r} />
            </div>
            <form
              key={r.id}
              onSubmit={(e) => {
                e.preventDefault()
                const values = new FormData(e.currentTarget)
                change([r.id], {
                  ...Object.fromEntries(values),
                  pin: values.has('pin'),
                  archived: values.has('archived'),
                  favorite: values.has('favorite'),
                  showcase: values.has('showcase'),
                  autoScan: values.has('autoScan'),
                } as Meta)
              }}
            >
              <div className="dFields">
                {(['alias', 'collection', 'tags'] as const).map((k) => (
                  <label key={k}>
                    {k === 'alias'
                      ? 'Display title'
                      : k === 'collection'
                        ? 'Collection / folder'
                        : 'Tags'}
                    <input name={k} defaultValue={m[k]} placeholder={k === 'alias' ? r.name : ''} />
                  </label>
                ))}
              </div>
              <label>
                Project description for reports and sharing
                <textarea name="description" maxLength={500} defaultValue={m.description} />
              </label>
              <label>
                Private notes
                <textarea name="notes" maxLength={2000} defaultValue={m.notes} />
              </label>
              {(['favorite', 'pin', 'archived', 'showcase', 'autoScan'] as const).map((k, i) =>
                k === 'autoScan' && !publicRepo ? null : (
                  <label key={k} className="dCheck">
                    <input type="checkbox" name={k} defaultChecked={!!m[k]} />
                    {
                      [
                        'Favorite',
                        'Pin to top',
                        'Archive',
                        'Allow title, description and counts on my public portfolio',
                        'Rescan on signed pushes from this snapshot’s webhook',
                      ][i]
                    }
                  </label>
                ),
              )}
              <button className="dBtn hot" disabled={busy}>
                Save details
              </button>
            </form>
          </section>
          <aside className="dBox">
            <div className="dOver">Static analysis</div>
            <h2>{s.health}% health</h2>
            <p>
              {s.problems} flagged modules · {s.cycles} cycles · {s.complexity} mean complexity
            </p>
            <h3>Review first</h3>
            {s.priorities.map((n) => (
              <details key={n.path} className="dStrip">
                <summary>{n.path}</summary>
                <p>
                  {advice(n)} Complexity {n.complexity} · {n.imports} dependents
                </p>
              </details>
            ))}
            <div className="dInline">
              <button className="dBtn" disabled={busy} onClick={() => report('README')}>
                <FileDown size={15} />
                README
              </button>
              <button className="dBtn" onClick={() => window.print()}>
                Print / PDF
              </button>
            </div>
            <p>
              <a href={'#desk/compare/' + r.id} className="dLink">
                Compare snapshots →
              </a>
            </p>
          </aside>
        </div>
        <section className="dBox">
          <h2>Dependencies</h2>
          <p>
            External imports and npm declarations · Versions are captured from new package.json and
            package-lock.json imports. Verify compatibility before upgrades.
          </p>
          {versionsKeys.length > 0 && !preview && (
            <button
              disabled={busy}
              className="dBtn"
              onClick={async () => {
                if (!confirm('Send up to 15 package names to the public npm registry?')) return
                wait(true)
                try {
                  latest(await api<Record<string, string>>('desk/versions/' + r.id))
                } catch (e) {
                  fail((e as Error).message)
                } finally {
                  wait(false)
                }
              }}
            >
              Check npm releases
            </button>
          )}
          {versions && (
            <p>
              {Object.keys(versions).length} registry results. A version difference requires review.
            </p>
          )}
          <div className="dInline">
            {deps(r)
              .slice(0, 300)
              .map((k) => (
                <span key={k} className="dPill">
                  {k} {s.versions[k]?.declared}{' '}
                  {s.versions[k]?.locked && '· locked ' + s.versions[k].locked}{' '}
                  {versions?.[k] && '· latest ' + versions[k]}
                </span>
              ))}
          </div>
          {!deps(r).length && <p>No external package evidence in this snapshot.</p>}
        </section>
      </>
    )
  }
  return (
    <>
      <div className="dBetween">
        <h1>Repository library</h1>
        <a className="dBtn hot" href="#app">
          <Plus size={15} />
          Import
        </a>
      </div>
      <div className="dFilters">
        <input
          type="search"
          aria-label="Search library"
          value={search}
          placeholder="Search names, tags, folders, languages…"
          onChange={(e) => find(e.target.value)}
        />
        <select
          aria-label="Show snapshots"
          value={filter}
          onChange={(e) => filterBy(e.target.value)}
        >
          {['Active', 'Favorites', 'Archived', 'All'].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <select aria-label="Order snapshots" value={sort} onChange={(e) => order(e.target.value)}>
          {['Recent', 'Opened', 'Name', 'Size', 'Health'].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <button className="dBtn" onClick={() => view(!list)} aria-label="Change layout">
          {list ? <Grid2x2 size={17} /> : <Rows3 size={17} />}
        </button>
      </div>
      {!!selected.length && (
        <div className="dInline">
          {selected.length} selected
          <button className="dBtn" onClick={() => change(selected, { archived: true })}>
            Archive
          </button>
          <button className="dBtn" onClick={() => change(selected, { archived: false })}>
            Restore
          </button>
          <button
            className="dBtn"
            onClick={() => {
              const collection = prompt('Collection name')
              if (collection !== null) change(selected, { collection })
            }}
          >
            Move
          </button>
          <button className="dLink" onClick={() => pick([])}>
            Clear
          </button>
        </div>
      )}
      <div className={list ? '' : 'dGrid'}>
        {rows.map((r) => (
          <section className="dBox" key={r.id}>
            <div className="dBetween">
              <div className="dOver">
                <input
                  type="checkbox"
                  checked={selected.includes(r.id)}
                  aria-label={'Select ' + nameOf(r)}
                  onChange={(e) =>
                    pick(
                      e.target.checked ? [...selected, r.id] : selected.filter((x) => x !== r.id),
                    )
                  }
                />
                {r.meta.collection || 'Library'}
              </div>
              <div className="dInline">
                {(['pin', 'favorite', 'archived'] as const).map((k, i) => {
                  const Icon = [Pin, Star, Archive][i]
                  return (
                    <button
                      key={k}
                      title={k}
                      aria-label={k + ' ' + nameOf(r)}
                      aria-pressed={!!r.meta[k]}
                      disabled={busy}
                      onClick={() => change([r.id], { [k]: !r.meta[k] })}
                    >
                      <Icon size={16} />
                    </button>
                  )
                })}
              </div>
            </div>
            <Row r={r} />
            <p>
              {r.meta.tags || stamp(r.created)} · {fmt(r.stats.lines)} lines
            </p>
            <div className="dBetween">
              <a href={'#desk/library/' + r.id} className="dLink">
                Edit details
              </a>
              <a className="dLink" href={'#p/' + r.id}>
                Open graph ↗
              </a>
            </div>
          </section>
        ))}
      </div>
      {!rows.length && (
        <div className="dBox">
          No matching snapshots.{' '}
          <a href="#app" className="dLink">
            Import a repository →
          </a>
        </div>
      )}
      <p>Archive keeps the original. Manage permanent deletions on the import page.</p>
    </>
  )
}
export function Universe({ data }: Props) {
  const [search, set] = useState(''),
    [selected, pick] = useState('')
  const rows = useMemo(
    () =>
      data.rows.filter(
        (r) => !r.meta.archived && nameOf(r).toLowerCase().includes(search.toLowerCase()),
      ),
    [data.rows, search],
  )
  const active = rows.find((r) => r.id === selected) || rows[0]
  return (
    <>
      <div className="dBetween">
        <h1>Multiverse</h1>
        <input
          type="search"
          aria-label="Find a planet"
          placeholder="Find a planet…"
          value={search}
          onChange={(e) => set(e.target.value)}
        />
      </div>
      <div className="dWide">
        {rows.length ? (
          <Starmap rows={rows} active={active.id} choose={pick} />
        ) : (
          <p>No active planets. Import a repository or try another search.</p>
        )}
        <div className="dFoot">Drag to orbit · Scroll to zoom · Double-click to open</div>
      </div>
      <p>
        Size follows file count. Color represents the most common language. Moons represent up to
        seven folders. Lines connect snapshots with shared package names.
      </p>
      <div className="dCols">
        <div className="dBox">
          {rows.map((r) => (
            <button
              className="dRepoRow"
              aria-pressed={active === r}
              key={r.id}
              onClick={() => pick(r.id)}
            >
              <i style={{ background: tint(r) }} />
              {nameOf(r)} · {major(r).toUpperCase()}
              <DNA r={r} />
            </button>
          ))}
        </div>
        {active && (
          <div className="dBox">
            <h2>{nameOf(active)}</h2>
            <p>
              {active.stats.files} files · {active.stats.health}% health
            </p>
            {rows
              .filter((r) => r !== active && common(r, active).length)
              .map((r) => (
                <p key={r.id}>
                  {nameOf(r)} · {common(r, active).slice(0, 6).join(', ')}
                </p>
              ))}
            <a className="dBtn hot" href={'#p/' + active.id}>
              Enter planet <ArrowRight size={16} />
            </a>
          </div>
        )}
      </div>
    </>
  )
}
type Match = { id: string; path: string; line: number; end: number }
export function Battle({ data, focus, fail, preview }: Props & { focus: string }) {
  const rows = data.rows,
    [one, A] = useState(focus || rows[0]?.id),
    [two, B] = useState(rows.find((r) => r.id !== (focus || rows[0]?.id))?.id)
  const a = rows.find((r) => r.id === one),
    b = rows.find((r) => r.id === two),
    [matches, set] = useState<{ groups: Match[][]; partial: boolean }>(),
    [busy, wait] = useState(false)
  if (!a)
    return (
      <a href="#app" className="dBtn">
        Import a snapshot first
      </a>
    )
  const exact = b ? Object.keys(a.stats.hashes).filter((k) => b.stats.hashes[k]) : []
  return (
    <>
      <h1>Compare snapshots</h1>
      <div className="dFields">
        {[a, b].map((r, i) => (
          <label key={i}>
            {i ? 'Candidate' : 'Baseline'}
            <select
              value={r?.id || ''}
              onChange={(e) => {
                set(undefined)
                ;(i ? B : A)(e.target.value)
              }}
            >
              {!b && i === 1 && <option value="">Import another snapshot</option>}
              {rows.map((x) => (
                <option key={x.id} value={x.id}>
                  {nameOf(x)}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      {b && a.id !== b.id ? (
        <section className="dBox">
          <div className="dBetween">
            <DNA r={a} />
            <DNA r={b} />
          </div>
          {(
            ['health', 'files', 'lines', 'cycles', 'complexity', 'edges', 'duplicates'] as const
          ).map((k) => (
            <div key={k} className="dCompare">
              <b>{a.stats[k]}</b>
              <span>
                {k} · Δ {+(b.stats[k] - a.stats[k]).toFixed(2)}
              </span>
              <b>{b.stats[k]}</b>
            </div>
          ))}
          <h3>Shared packages</h3>
          <p>{common(a, b).join(', ') || 'None detected'}</p>
          <h3>Identical files</h3>
          {exact.map((k) => (
            <p key={k}>
              {a.stats.hashes[k].join(', ')} ↔ {b.stats.hashes[k].join(', ')}
            </p>
          ))}
          {!exact.length && <p>No matching source files of at least 80 characters.</p>}
        </section>
      ) : (
        <p>Choose two distinct snapshots to compare.</p>
      )}
      <section className="dBox">
        <h2>Repeated code</h2>
        <p>
          Tree-sitter tokens across five consecutive code lines, excluding comments. Matching blocks
          can overlap.
        </p>
        <button
          className="dBtn"
          disabled={busy || preview}
          onClick={async () => {
            wait(true)
            try {
              set(
                await api<{ groups: Match[][]; partial: boolean }>('desk/clones', {
                  ids: b ? [one, two] : [one],
                }),
              )
            } catch (e) {
              fail((e as Error).message)
            } finally {
              wait(false)
            }
          }}
        >
          {preview ? 'Full app required' : busy ? 'Checking…' : 'Find matching blocks'}
        </button>
        {matches && (
          <p>
            {matches.groups.length} groups shown · limit 60{' '}
            {matches.partial && '· partial scan due to node cap'}
          </p>
        )}
        {matches?.groups.map((group, i) => (
          <div key={i} className="dStrip">
            {group.map((m, j) => (
              <p key={j}>
                {m.id === a.id ? nameOf(a) : b && nameOf(b)} · {m.path} L{m.line}–{m.end}
              </p>
            ))}
          </div>
        ))}
      </section>
    </>
  )
}
export function Present({ r }: { r: Snapshot }) {
  const [i, step] = useState(0),
    row = useMemo(() => [r], [r])
  if (!r) return <a href="#desk/library">Select a repository</a>
  const s = r.stats
  const slides = [
    [nameOf(r), r.meta.description || 'Static repository walkthrough'],
    ['Architecture', s.groups + ' groups · ' + s.files + ' files · ' + s.edges + ' imports'],
    [
      'Code health',
      s.health + '% · ' + s.cycles + ' circular groups · ' + s.complexity + ' mean complexity',
    ],
    [
      'Next steps',
      s.priorities
        .slice(0, 3)
        .map((n) => n.path + ' — ' + advice(n))
        .join('\n'),
    ],
  ]
  return (
    <div className="dBox dTalk">
      <Starmap rows={row} active={r.id} choose={() => {}} hero />
      <div className="dTalkText" key={i}>
        <div className="dOver">Presentation / 0{i + 1} of 04</div>
        <h1>{slides[i][0]}</h1>
        <p>{slides[i][1]}</p>
        <div className="dInline">
          <button className="dBtn" onClick={() => step((i + 3) % 4)}>
            Previous
          </button>
          <button className="dBtn hot" onClick={() => step((i + 1) % 4)}>
            Next →
          </button>
          <a href={'#p/' + r.id} className="dLink">
            Graph ↗
          </a>
        </div>
      </div>
    </div>
  )
}
