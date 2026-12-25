import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  UserRound,
  Orbit,
  LibraryBig,
  GitCompare,
  ChartNoAxesCombined,
  AudioLines,
  Trophy,
  Globe2,
  ShieldCheck,
  Bell,
  ArrowUpRight,
  Plus,
  Pencil,
  LogOut,
  ChevronDown,
} from 'lucide-react'
import { api, type Session } from '../lib/api'
import { split, complete, stamp, fileUrl, type Props, type Desk } from '../lib/desk'
import { Brand, Scan } from './Common'
import { Photo, Edit, SkillMap, Portfolio, type PublicData } from './Identity'
import { AccountControls } from './AccountControls'
import { Universe, Library, Battle, Present, Row } from './RepositoryHub'
import { Stats, Analytics, Interview } from './Practice'
import Starmap from './Starmap'
const links = [
  ['', UserRound, 'Overview'],
  ['library', LibraryBig, 'My repositories'],
  ['universe', Orbit, 'Multiverse'],
  ['compare', GitCompare, 'Compare'],
  ['analytics', ChartNoAxesCombined, 'Analytics'],
  ['practice', AudioLines, 'Interview lab'],
  ['awards', Trophy, 'Achievements'],
  ['portfolio', Globe2, 'Public portfolio'],
  ['alerts', Bell, 'Notifications'],
  ['security', ShieldCheck, 'Security'],
] as const
function Overview({ data, session, reload, fail, preview }: Props) {
  const f = data.fields,
    name = f.name || session.name || 'Explorer',
    fill = complete(f, data.handle)
  const recent = useMemo(
    () =>
      data.rows
        .filter((r) => !r.meta.archived)
        .sort(
          (a, b) =>
            Number(!!b.meta.pin) - Number(!!a.meta.pin) ||
            Math.max(b.created, b.opened) - Math.max(a.created, a.opened),
        )
        .slice(0, 5),
    [data],
  )
  const hero = useMemo(() => recent.slice(0, 1), [recent])
  return (
    <>
      <section className="dBox dTalk">
        {data.assets.includes('cover') && (
          <img className="dBackdrop" src={fileUrl('cover')} alt="" />
        )}
        <Starmap
          rows={hero}
          active={hero[0]?.id || ''}
          choose={() => (location.hash = 'desk/universe')}
          hero
        />
        <div className="dTalkText">
          <div className="dInline">
            <Photo
              name={name}
              avatar={data.assets.includes('avatar') ? fileUrl('avatar') : undefined}
            />
            <div>
              <div className="dOver">Developer profile</div>
              <small>{data.handle ? '@' + data.handle : 'Private · Set a username'}</small>
            </div>
          </div>
          <h1>{name}</h1>
          <h3>
            {f.role || 'Developer'}
            {f.city && '  /  ' + f.city}
          </h3>
          <p>
            {f.bio ||
              'Make this space yours. Add your skills and goals, then explore your projects.'}
          </p>
          <div className="dInline">
            <a className="dBtn hot" href="#desk/edit">
              <Pencil size={14} />
              Edit profile
            </a>
            <a className="dBtn" href="#desk/portfolio">
              {data.options.publish ? 'Manage public page' : 'Portfolio preview'}
              <ArrowUpRight size={15} />
            </a>
          </div>
        </div>
        <a className="dPlanetLink" href="#desk/universe">
          Explore multiverse ↗
        </a>
      </section>
      {!data.options.complete && (
        <div className="dBox dBetween">
          <b>Welcome aboard · {fill}% complete</b>
          <a href="#desk/edit" className="dLink">
            Set up your profile →
          </a>
          <button
            className="dLink"
            onClick={async () => {
              try {
                await api('desk/profile', {
                  ...data.options,
                  handle: data.handle,
                  fields: data.fields,
                  complete: true,
                })
                await reload()
              } catch (e) {
                fail((e as Error).message)
              }
            }}
          >
            Skip for now
          </button>
        </div>
      )}
      <Stats data={data} />
      <div className="dCols">
        <section className="dBox">
          <div className="dBetween">
            <h2>Pinned & recent</h2>
            <a className="dLink" href="#desk/library">
              View all →
            </a>
          </div>
          {recent.map((r) => (
            <Row r={r} key={r.id} />
          ))}
          {!recent.length && <p>Import a GitHub project or ZIP to start your collection.</p>}
          <a className="dLaunch" href={preview ? '#p/demo' : '#app'}>
            {preview ? 'Open a sample graph' : 'Import a repository'} <Plus size={16} />
          </a>
        </section>
        <aside className="dBox">
          <div className="dBetween">
            <h2>Skill map</h2>
            <a className="dLink" href="#desk/edit">
              {fill}% profile
            </a>
          </div>
          <SkillMap skills={split(f.skills)} />
        </aside>
      </div>
    </>
  )
}
function Awards({ data }: { data: Desk }) {
  const rules = {
    'Developer identity': 'Set a username, skills and bio',
    'First universe': 'Import one project',
    'Polyglot developer': 'Analyze three language labels',
    'Repository explorer': 'Analyze three different structural fingerprints',
    'Repository architect': 'Import a cycle-free project with at least ten files and ten edges',
    'Interview challenger': 'Respond with a source term and 25+ words',
  }
  return (
    <>
      <h1>Achievements</h1>
      <p>{data.awards.length * 100} XP · 100 per milestone</p>
      <div className="dGrid">
        {Object.entries(rules).map(([title, rule]) => {
          const a = data.awards.find((i) => i.title === title)
          return (
            <div className="dBox" key={title}>
              <Trophy color={a ? '#ffc573' : '#827d96'} />
              <h2>{title}</h2>
              <p>{rule}</p>
              <small>{a ? stamp(a.created) : 'Locked'}</small>
            </div>
          )
        })}
      </div>
    </>
  )
}
export default function Developer({
  route,
  session,
  logout,
  preview = false,
}: {
  route: string
  session: Session
  logout: () => void
  preview?: boolean
}) {
  const [data, put] = useState<Desk>(),
    [err, fail] = useState(''),
    [note, say] = useState(''),
    [menu, toggle] = useState(false)
  const [, part = '', focus = ''] = route.split('/')
  const reload = useCallback(async (msg = '') => {
    try {
      const next = await api<Desk>('desk')
      put(next)
      fail('')
      say(msg)
    } catch (e) {
      fail((e as Error).message)
    }
  }, [])
  useEffect(() => {
    reload()
  }, [reload])
  useEffect(() => {
    toggle(false)
    fail('')
  }, [route])
  useEffect(() => {
    if (note) {
      const t = setTimeout(() => say(''), 4500)
      return () => clearTimeout(t)
    }
  }, [note])
  if (!data)
    return err ? (
      <main className="cv6">
        <div className="dAuth" role="alert">
          {err}
          <button className="dBtn" onClick={() => reload()}>
            Retry
          </button>{' '}
          <a href="#login">Sign in</a>
        </div>
      </main>
    ) : (
      <Scan name="Opening your universe" />
    )
  const props = { data, session, fail, reload, preview }
  const count = data.alerts.filter((a) => !a.seen).length,
    name = data.fields.name || session.name || 'Developer'
  const snap = data.rows.find((r) => r.id === focus)
  return (
    <main className="cv6" data-tone={data.fields.accent}>
      <div className="dHeader">
        <Brand />
        <div className="dInline">
          <a href={preview ? '#login' : '#app'} className="dBtn hot">
            {preview ? (
              'Sign-in preview'
            ) : (
              <>
                <Plus size={15} />
                Import
              </>
            )}
          </a>
          <a
            href="#desk/alerts"
            className="dBell"
            aria-label={'Notifications, ' + count + ' unread'}
          >
            <Bell size={18} />
            {count > 0 && <i />}
          </a>
          <button
            className="dInline"
            aria-label="Profile menu"
            aria-expanded={menu}
            onClick={() => toggle(!menu)}
          >
            <Photo
              name={name}
              avatar={data.assets.includes('avatar') ? fileUrl('avatar') : undefined}
            />
            <ChevronDown size={14} />
          </button>
        </div>
        {menu && (
          <div className="dMenu" onClick={() => toggle(false)}>
            <a href="#desk/edit">Edit profile</a>
            <a href="#desk/security">Account settings</a>
            <button onClick={logout}>
              <LogOut size={14} /> {preview ? 'Exit preview' : 'Log out'}
            </button>
          </div>
        )}
      </div>
      <div className="dLayout">
        <nav className="dSide" aria-label="Developer workspace">
          <div className="dOver">Workspace</div>
          {links.map(([id, Icon, label]) => (
            <a
              key={id}
              href={'#desk' + (id ? '/' + id : '')}
              aria-current={id === part ? 'page' : undefined}
            >
              <Icon size={17} />
              {label}
              {id === 'alerts' && count > 0 && <b>{count}</b>}
            </a>
          ))}
          <div className="dRank">
            <Trophy size={17} />
            {data.awards.length * 100} XP
          </div>
        </nav>
        <div className="dMain" key={route}>
          {preview && (
            <div className="dDemo">
              Offline preview · Fictional profile · Changes reset on reload · Use sample data only
            </div>
          )}
          {err && (
            <button className="dToast bad" role="alert" onClick={() => fail('')}>
              {err} ×
            </button>
          )}
          {note && (
            <div className="dToast" role="status">
              {note}
            </div>
          )}
          {part === 'edit' || part === 'portfolio' ? (
            <Edit {...props} share={part === 'portfolio'} />
          ) : part === 'library' ? (
            <Library {...props} focus={focus} />
          ) : part === 'universe' ? (
            <Universe {...props} />
          ) : part === 'compare' ? (
            <Battle {...props} focus={focus} />
          ) : part === 'practice' ? (
            <Interview {...props} />
          ) : part === 'analytics' ? (
            <Analytics data={data} />
          ) : part === 'awards' ? (
            <Awards data={data} />
          ) : part === 'security' ? (
            <AccountControls {...props} />
          ) : part === 'present' && snap ? (
            <Present r={snap} />
          ) : part === 'alerts' ? (
            <>
              <div className="dBetween">
                <h1>Notifications</h1>
                <button
                  className="dBtn"
                  onClick={async () => {
                    try {
                      await api('desk/read', {})
                      await reload('Marked as read.')
                    } catch (e) {
                      fail((e as Error).message)
                    }
                  }}
                >
                  Mark all read
                </button>
              </div>
              {!data.alerts.length && <p>No notifications yet.</p>}
              {data.alerts.map((a) => (
                <div key={a.id} className="dBox">
                  <small>
                    {!a.seen && '● Unread · '}
                    {stamp(a.created)}
                  </small>
                  <h3>{a.title}</h3>
                  <p>{a.text}</p>
                </div>
              ))}
            </>
          ) : (
            <Overview {...props} />
          )}
        </div>
      </div>
    </main>
  )
}
export function PublicProfile({ handle }: { handle: string }) {
  const [item, set] = useState<PublicData>(),
    [message, note] = useState('Loading profile…')
  useEffect(() => {
    api<PublicData>('portfolio/' + encodeURIComponent(handle))
      .then(set)
      .catch(() => note('Profile unavailable.'))
  }, [handle])
  return (
    <main className="cv6">
      <div className="dAuth">
        <Brand />
        {item ? <Portfolio item={item} /> : <p>{message}</p>}
      </div>
    </main>
  )
}
