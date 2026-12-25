import { useState, useRef } from 'react'
import { Check } from 'lucide-react'
import {
  tabs,
  labels,
  complete,
  split,
  fileUrl,
  initials,
  type Fields,
  type Props,
} from '../lib/desk'
import { api } from '../lib/api'

export function Photo({ name, avatar }: { name: string; avatar?: string }) {
  return (
    <div className="dPhoto">{avatar ? <img alt="" src={avatar} /> : initials(name) || 'CV'}</div>
  )
}
export function SkillMap({ skills }: { skills: string[] }) {
  const list = skills.slice(0, 12)
  if (!list.length)
    return (
      <a href="#desk/edit" className="dLink">
        Add your skills →
      </a>
    )
  const pts = list.map((name, i) => {
    const a = (2 * Math.PI * i) / list.length - 0.9
    return { name, x: 50 + Math.cos(a) * 34, y: 50 + Math.sin(a) * 39 }
  })
  return (
    <div className="dSkills">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <ellipse
          cx="50"
          cy="50"
          rx="34"
          ry="39"
          fill="none"
          stroke="currentColor"
          strokeWidth=".22"
          strokeDasharray="1 2"
        />
        {pts.map((p, i) => (
          <line key={i} x1={50} y1={50} x2={p.x} y2={p.y} stroke="currentColor" strokeWidth=".23" />
        ))}
      </svg>
      <strong>{skills.length}</strong>
      {pts.map((p, i) => (
        <span key={i} style={{ left: p.x + '%', top: p.y + '%' }} title={p.name}>
          {p.name}
        </span>
      ))}
    </div>
  )
}
const privacy = [
  'name',
  'avatar',
  'cover',
  'role',
  'bio',
  'skills',
  'languages',
  'frameworks',
  'degree',
  'university',
  'experience',
  'employment',
  'availability',
  ...Object.keys(tabs.Links),
  'projects',
  'awards',
  'resume',
]
export type PublicData = {
  fields: Fields
  handle: string
  projects: { name: string; description: string; files: number; langs: Record<string, number> }[]
  awards: string[]
  assets: string[]
}
export function Portfolio({ item, local = false }: { item: PublicData; local?: boolean }) {
  const { fields: f, handle, assets } = item
  const media = (kind: string) => fileUrl(kind, local ? '' : handle)
  return (
    <article className="dBox dPublic">
      {assets.includes('cover') && (
        <img className="dCover" src={media('cover')} alt="Profile cover" />
      )}
      <Photo
        name={f.name || handle}
        avatar={assets.includes('avatar') ? media('avatar') : undefined}
      />
      <div className="dOver">@{handle}</div>
      <h1>{f.name || handle}</h1>
      <h3>{f.role}</h3>
      <p>{f.bio}</p>
      <div className="dInline">
        {Object.keys(tabs.Links).map(
          (k) =>
            f[k] && (
              <a key={k} href={f[k]} target="_blank" rel="noreferrer" className="dPill">
                {labels[k]} ↗
              </a>
            ),
        )}
        {assets.includes('resume') && (
          <a className="dBtn" href={media('resume')}>
            Download resume
          </a>
        )}
      </div>
      {[
        'university',
        'degree',
        'experience',
        'employment',
        'availability',
        'skills',
        'languages',
        'frameworks',
      ].map(
        (k) =>
          f[k] && (
            <p key={k}>
              <b>{labels[k]}</b> · {f[k]}
            </p>
          ),
      )}
      {f.skills && <SkillMap skills={split(f.skills)} />}
      {item.projects.length > 0 && <h2>Selected work</h2>}
      {item.projects.map((r, i) => (
        <details key={i} className="dStrip">
          <summary>
            {r.name} · {r.files} files
          </summary>
          <p>{r.description}</p>
          {Object.entries(r.langs).map(([l, n]) => (
            <span key={l} className="dPill">
              {l.toUpperCase()} · {n}
            </span>
          ))}
        </details>
      ))}
      <div className="dInline">
        {item.awards.map((a) => (
          <span key={a} className="dPill">
            {a}
          </span>
        ))}
      </div>
    </article>
  )
}
function Media({ data, preview, fail, reload }: Props) {
  const [crop, setCrop] = useState<{ img: HTMLImageElement; kind: string }>(),
    [zoom, setZoom] = useState(1),
    [x, setX] = useState(50),
    [y, setY] = useState(50),
    [busy, wait] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  function paint(ctx: HTMLCanvasElement, img: HTMLImageElement) {
    const w = ctx.width,
      h = ctx.height,
      s = Math.max(w / img.width, h / img.height) * zoom
    ctx
      .getContext('2d')
      ?.drawImage(
        img,
        ((w - img.width * s) * x) / 100,
        ((h - img.height * s) * y) / 100,
        img.width * s,
        img.height * s,
      )
  }
  async function send(kind: string, file?: File) {
    wait(true)
    try {
      await api('desk/media/' + kind, file, file ? 'POST' : 'DELETE')
      setCrop(undefined)
      await reload('Files updated.')
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  async function upload(kind: string, file: File) {
    if (kind === 'resume') {
      if (file.size > 1048576) return fail('Choose a PDF under 1 MiB.')
      return send(kind, file)
    }
    if (
      !['image/jpeg', 'image/webp', 'image/png'].includes(file.type) ||
      file.size > 6 * 1024 * 1024
    )
      return fail('Use a JPG, PNG or WebP under 6 MiB.')
    const img = new Image(),
      url = URL.createObjectURL(file)
    try {
      img.src = url
      await img.decode()
      if (img.width * img.height > 24000000) throw Error()
      setX(50)
      setY(50)
      setZoom(1)
      setCrop({ img, kind })
    } catch {
      fail('Choose a valid image up to 24 megapixels.')
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  if (preview) return <p>File uploads need a signed-in server account.</p>
  return (
    <>
      <p>
        Images are cropped before upload. Resume files must be plain PDFs up to 1 MiB and 12 pages.
      </p>
      {['avatar', 'cover', 'resume'].map((k) => (
        <div className="dStrip" key={k}>
          <div className="dBetween">
            <b>{k.toUpperCase()}</b>
            {data.assets.includes(k) && (
              <div className="dInline">
                <a href={fileUrl(k)} target="_blank" rel="noreferrer">
                  View ↗
                </a>
                <button className="dLink" disabled={busy} onClick={() => send(k)}>
                  Remove
                </button>
              </div>
            )}
          </div>
          <input
            type="file"
            disabled={busy}
            aria-label={k}
            accept={k === 'resume' ? 'application/pdf' : 'image/png,image/jpeg,image/webp'}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) upload(k, f)
              e.target.value = ''
            }}
          />
        </div>
      ))}
      {crop && (
        <div className="dStrip">
          <canvas
            width={crop.kind === 'cover' ? 1440 : 420}
            height={crop.kind === 'cover' ? 480 : 420}
            className="dCrop"
            ref={(n) => {
              canvas.current = n
              if (n) paint(n, crop.img)
            }}
          />
          <label>
            Zoom
            <input
              type="range"
              min={1}
              max={3}
              step={0.01}
              value={zoom}
              onChange={(e) => setZoom(+e.target.value)}
            />
          </label>
          <label>
            Horizontal position
            <input type="range" value={x} onChange={(e) => setX(+e.target.value)} />
          </label>
          <label>
            Vertical position
            <input type="range" value={y} onChange={(e) => setY(+e.target.value)} />
          </label>
          <button
            className="dBtn hot"
            disabled={busy}
            onClick={() =>
              canvas.current?.toBlob(
                (blob) => {
                  if (blob) send(crop.kind, new File([blob], 'crop.jpg', { type: 'image/jpeg' }))
                },
                'image/jpeg',
                0.86,
              )
            }
          >
            Save crop
          </button>
        </div>
      )}
    </>
  )
}
export function Edit(props: Props & { share: boolean }) {
  const { data, session, reload, fail, share, preview } = props
  const [handle, setHandle] = useState(data.handle),
    [f, set] = useState<Fields>({ name: session.name || '', ...data.fields }),
    [tab, open] = useState(share ? 'Visibility' : 'Basics'),
    [busy, wait] = useState(false)
  const [visible, select] = useState(data.options.visible || []),
    [publish, toggle] = useState(data.options.publish || false),
    [digest, weekly] = useState(data.options.digest || false)
  const names = [...Object.keys(tabs), 'Files', 'Visibility'],
    i = names.indexOf(tab)
  const change = (k: string, v: string) => set((prev) => ({ ...prev, [k]: v }))
  async function save() {
    wait(true)
    try {
      if (
        !preview &&
        publish &&
        !data.options.publish &&
        !confirm('Publish the selected details to anyone with your portfolio URL?')
      )
        return
      await api('desk/profile', { handle, fields: f, visible, publish, digest, complete: true })
      await reload(preview ? 'Preview changes are temporary.' : 'Profile saved.')
      if (tab !== 'Visibility') location.hash = 'desk'
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const safe = Object.fromEntries(
    Object.entries(f).filter(
      ([k, v]) => visible.includes(k) && (!(k in tabs.Links) || /^https:\/\//i.test(v)),
    ),
  )
  const item: PublicData = {
    fields: safe,
    handle: handle || 'your-handle',
    assets: data.assets.filter((k) => visible.includes(k)),
    awards: visible.includes('awards') ? data.awards.map((a) => a.title) : [],
    projects: visible.includes('projects')
      ? data.rows
          .filter((r) => r.meta.showcase && !r.meta.archived)
          .map((r) => ({
            name: r.meta.alias!,
            description: r.meta.description || '',
            files: r.stats.files,
            langs: r.stats.langs,
          }))
      : [],
  }
  return (
    <>
      <div className="dBetween">
        <h1>{share ? 'Public portfolio' : 'Edit profile'}</h1>
        <a className="dLink" href="#desk">
          Back to identity
        </a>
      </div>
      <nav className="dTabs">
        {names.map((n) => (
          <button key={n} aria-pressed={n === tab} onClick={() => open(n)}>
            {n}
          </button>
        ))}
      </nav>
      <div className="dCols">
        <section className="dBox" key={tab}>
          <h2>{tab}</h2>
          {tab === 'Visibility' ? (
            <>
              <p>
                Your portfolio is private by default. Select exactly what others can see. Add
                showcase titles in your library.
              </p>
              <label className="dCheck">
                <input
                  type="checkbox"
                  checked={publish}
                  onChange={(e) => toggle(e.target.checked)}
                />
                Publish my profile at /#u/{handle || 'username'}
              </label>
              {!handle && (
                <a href="#desk/edit" onClick={() => open('Basics')} className="dLink">
                  Choose a username in Basics →
                </a>
              )}
              <div className="dFields">
                {privacy.map((k) => (
                  <label className="dCheck" key={k}>
                    <input
                      type="checkbox"
                      checked={visible.includes(k)}
                      onChange={(e) =>
                        select(e.target.checked ? [...visible, k] : visible.filter((x) => x !== k))
                      }
                    />
                    {labels[k] || k}
                  </label>
                ))}
              </div>
              {data.options.publish && !preview && (
                <div className="dStrip">
                  <img
                    width="112"
                    height="112"
                    src={'/api/portfolio/' + data.handle + '/qr'}
                    alt="Portfolio QR"
                  />
                  <a href={'#u/' + data.handle} target="_blank" rel="noreferrer">
                    View published profile ↗
                  </a>
                  <p>
                    Sharing beyond this computer requires a public deployment and a matching
                    APP_ORIGIN.
                  </p>
                </div>
              )}
            </>
          ) : tab === 'Files' ? (
            <Media {...props} />
          ) : (
            <>
              {tab === 'Basics' && (
                <>
                  <div className="dFields">
                    <label>
                      Username
                      <input
                        name="handle"
                        value={handle}
                        placeholder="your-handle"
                        maxLength={30}
                        onChange={(e) => setHandle(e.target.value.toLowerCase())}
                      />
                    </label>
                    <label>
                      Verified email
                      <input readOnly value={session.email || ''} />
                    </label>
                  </div>
                  <div className="dInline">
                    {['violet', 'cyan', 'rose', 'amber'].map((ac) => (
                      <button
                        className="dPill"
                        aria-pressed={(f.accent || 'violet') === ac}
                        key={ac}
                        onClick={() => change('accent', ac)}
                      >
                        {ac}
                      </button>
                    ))}
                  </div>
                  <label className="dCheck">
                    <input
                      type="checkbox"
                      checked={digest}
                      onChange={(e) => weekly(e.target.checked)}
                    />
                    Weekly email summary with activity mail enabled
                  </label>
                </>
              )}
              {tab === 'Links' && (
                <p>
                  Verified sign-in providers · {data.linked.join(', ') || 'None'}. Links below are
                  self-reported.
                </p>
              )}
              {tab === 'Career' && <p>Separate skills and technologies with commas.</p>}
              <div className="dFields">
                {Object.entries(tabs[tab as keyof typeof tabs]).map(([k, v]) =>
                  [
                    'employment',
                    'bio',
                    'internships',
                    'achievements',
                    'courses',
                    'certificates',
                  ].includes(k) ? (
                    <label key={k} className="full">
                      {v}
                      <textarea
                        value={f[k] || ''}
                        maxLength={1800}
                        onChange={(e) => change(k, e.target.value)}
                      />
                    </label>
                  ) : (
                    <label key={k}>
                      {String(v)}
                      <input
                        type={k === 'birthday' ? 'date' : tab === 'Links' ? 'url' : 'text'}
                        placeholder={tab === 'Links' ? 'https://' : ''}
                        maxLength={k === 'name' ? 80 : 350}
                        value={f[k] || ''}
                        onChange={(e) => change(k, e.target.value)}
                      />
                    </label>
                  ),
                )}
              </div>
            </>
          )}
          <div className="dBetween bottom">
            <button onClick={save} className="dBtn hot" disabled={busy}>
              <Check size={16} />
              {busy ? 'Saving…' : tab === 'Visibility' ? 'Save visibility' : 'Save profile'}
            </button>
            {i < 5 && (
              <button className="dLink" onClick={() => open(names[i + 1])}>
                Next · {names[i + 1]} →
              </button>
            )}
          </div>
        </section>
        {tab === 'Visibility' ? (
          <div>
            <div className="dOver">Public preview</div>
            <Portfolio item={item} local />
          </div>
        ) : (
          <aside className="dBox">
            <Photo
              name={f.name || handle}
              avatar={data.assets.includes('avatar') ? fileUrl('avatar') : undefined}
            />
            <h2>{f.name || 'Your identity'}</h2>
            <p>
              {f.role || 'Developer'} · @{handle || 'username'}
            </p>
            <div className="dBar">
              <i style={{ width: complete(f, handle) + '%' }} />
            </div>
            <p>{complete(f, handle)}% complete · All personal details are optional.</p>
            <SkillMap skills={split(f.skills)} />
            <p>Save before leaving. File changes take effect immediately.</p>
          </aside>
        )}
      </div>
    </>
  )
}
