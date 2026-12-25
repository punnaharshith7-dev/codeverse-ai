import { useDepth } from './Depth'
import StarFlight from './StarFlight'
import { useState, useEffect } from 'react'
import {
  UserRound,
  ArrowRight,
  ArrowUpRight,
  Eye,
  EyeOff,
  LogOut,
  Trash2,
  Upload,
  FolderGit2,
  FileArchive,
  GitBranch,
  Orbit,
  Mail,
  KeyRound,
  ArrowLeft,
  ShieldCheck,
  Play,
} from 'lucide-react'
import { api, Project, Session } from '../lib/api'
import { Brand, Scan } from './Common'
import OrbitScene from './OrbitScene'
import Sessions from './Sessions'
type AccountProps = {
  route: string
  session?: Session
  onAuth?: (s: Session) => void
  preview?: boolean
}

export function Account(props: AccountProps) {
  useDepth()
  return (
    <main className="gate">
      <OrbitScene register={props.route === 'register'} />
      <section className="gatePane">
        <a className="return" href="#home">
          <ArrowLeft size={16} />
          Back to home
        </a>
        <AccountForm key={props.route} {...props} />
      </section>
    </main>
  )
}

function AccountForm({ route, session, onAuth, preview = false }: AccountProps) {
  const purpose = route.startsWith('verify/') ? route.slice(7) : ''
  const verify = ['register', 'signin', 'reset', 'link'].includes(purpose)
  const stage = verify
    ? purpose === 'register'
      ? 'otp'
      : purpose
    : route.startsWith('login')
      ? 'login'
      : ['code', 'forgot'].includes(route)
        ? route
        : 'register'
  const register = stage === 'register',
    login = stage === 'login',
    forgot = stage === 'forgot',
    reset = stage === 'reset',
    emailOnly = stage === 'code'
  const [digits, enterCode] = useState('')
  const [deadline, setDeadline] = useState(0)
  const [resendAt, allowResend] = useState(0)
  const [now, tick] = useState(Date.now)
  const [checking, check] = useState(verify)
  const [blocked, block] = useState(false)
  const remaining = Math.max(0, Math.ceil((resendAt - now) / 1000))
  const expires = Math.max(0, Math.ceil((deadline - now) / 1000))
  const again =
    purpose === 'register'
      ? '#register'
      : reset
        ? '#forgot'
        : purpose === 'signin'
          ? '#code'
          : '#login'
  const localInbox =
    session?.mailMode === 'local' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  useEffect(() => {
    if (!verify) return
    let live = true
    api<{ purpose: string | null; resendIn: number; expiresIn: number }>('auth/pending')
      .then((info) => {
        if (!live) return
        if (info.purpose !== purpose) {
          block(true)
          fail(
            'No matching request in this browser. Allow cookies and request a new code in the same tab.',
          )
          return
        }
        const t = Date.now()
        tick(t)
        allowResend(t + info.resendIn * 1000)
        setDeadline(t + info.expiresIn * 1000)
      })
      .catch(() => {
        if (live) {
          block(true)
          fail('Could not check the code request. Reload this page to retry.')
        }
      })
      .finally(() => {
        if (live) check(false)
      })
    const timer = setInterval(() => tick(Date.now()), 1000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [verify, purpose])
  useEffect(() => {
    if (verify && !checking && !blocked) document.getElementById('otp')?.focus()
  }, [verify, checking, blocked])
  const [providerError, explainProvider] = useState('')
  const [notice, note] = useState(
    route === 'login/updated' ? 'Password updated. Log in with your new password.' : '',
  )
  async function submit(form: HTMLFormElement) {
    if (busy || checking || blocked) return
    if (preview) {
      location.hash = 'desk'
      return
    }
    note('')
    explainProvider('')
    const data = new FormData(form)
    const invalid = Array.from(form.querySelectorAll('input')).find(
      (field) =>
        !field.disabled &&
        (!field.validity.valid ||
          (field.name === 'password' && field.value.length < 10) ||
          (field.name === 'name' && field.value.trim().length < 2)),
    )
    if (invalid) {
      const messages: Record<string, string> = {
        email: 'Enter a valid email address.',
        name: 'Enter your name using at least two characters.',
        password: 'Enter a password with at least 10 characters.',
        code: 'Enter all six digits of the code from your email.',
      }
      fail(messages[invalid.name] || 'Check the highlighted field.')
      invalid.focus()
      return
    }
    set(true)
    fail('')
    try {
      const result = await api<{ factor?: boolean }>(
        'auth/' + (verify ? 'verify/' + purpose : stage),
        Object.fromEntries(data),
      )
      if (result?.factor) {
        location.hash = 'factor'
        return
      }
      if (register || forgot || emailOnly) {
        location.hash = 'verify/' + (register ? 'register' : emailOnly ? 'signin' : 'reset')
      } else if (reset) {
        location.replace('#login/updated')
      } else {
        const next = await api<Session>('session')
        if (!next?.email)
          throw new Error(
            'The sign-in cookie was not saved. Allow cookies and keep using the same hostname. On local HTTP, set COOKIE_SECURE=false.',
          )
        onAuth?.(next)
      }
    } catch (e) {
      fail(
        e instanceof Error && e.name === 'TimeoutError'
          ? 'The server took too long. Check the connection, then reload to confirm your session.'
          : e instanceof TypeError
            ? 'Could not reach the server. Check that the API is running and try again.'
            : (e as Error).message,
      )
    } finally {
      set(false)
    }
  }
  const [show, toggle] = useState(false),
    [error, fail] = useState(
      route === 'login/mail'
        ? 'Email verification failed. Check the SMTP settings and try again.'
        : route === 'login/error'
          ? 'Sign-in was interrupted. Check provider settings and try again.'
          : '',
    ),
    [busy, set] = useState(false)
  const [caps, setCaps] = useState(false),
    [length, setLength] = useState(0)
  return (
    <form
      key={stage}
      className="gateForm"
      data-stage={stage}
      noValidate
      aria-busy={busy || checking}
      onInput={() => {
        if (providerError) explainProvider('')
        if (error && !blocked) fail('')
      }}
      onSubmit={(e) => {
        e.preventDefault()
        submit(e.currentTarget)
      }}
    >
      <div className="loginTag">
        <ShieldCheck size={15} />{' '}
        {verify
          ? 'Email verification'
          : forgot
            ? 'Account recovery'
            : register
              ? 'New workspace'
              : 'Workspace access'}
      </div>
      <h1>
        {verify
          ? reset
            ? 'New password'
            : 'Check your email'
          : forgot
            ? 'Reset password'
            : emailOnly
              ? 'Email sign-in'
              : register
                ? 'Create account'
                : 'Welcome back'}
        <em>.</em>
      </h1>
      <p>
        {preview
          ? 'Offline demo · Accounts and email require the running server.'
          : verify
            ? checking
              ? 'Checking your request…'
              : blocked
                ? 'Restart verification to continue.'
                : !expires
                  ? 'This code has expired. Request a new one.'
                  : purpose === 'register'
                    ? 'Check your email for a six-digit code. If you already have an account, sign in instead.'
                    : purpose === 'link'
                      ? 'Use the code sent to your provider email.'
                      : 'If this email belongs to an account, check your inbox for a six-digit code.'
            : forgot
              ? 'Enter your account email to request a reset code.'
              : register
                ? 'Create a private workspace for your repositories.'
                : emailOnly
                  ? 'Send a one-time code to your account email.'
                  : 'Sign in to explore your repositories.'}
      </p>
      {preview && (
        <a
          className="mailHint"
          href={'http://localhost:3000/#' + (register ? 'register' : stage)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <ArrowUpRight size={15} /> Open the full app on localhost
        </a>
      )}
      {!preview && !login && session?.mailMode === 'local' && (
        <div className="mailHint">
          <Mail size={17} />
          <span>
            Local test inbox only
            {localInbox && (
              <>
                {' '}
                ·{' '}
                <a href="http://127.0.0.1:8025" rel="noreferrer" target="_blank">
                  Open Mailpit ↗
                </a>
              </>
            )}
          </span>
        </div>
      )}
      {!preview && !login && session?.mailMode === 'missing' && (
        <div className="error" role="alert">
          SMTP is not configured. Set the mail settings in the server environment.
        </div>
      )}
      {verify && !blocked && !checking && expires > 0 && (
        <div className="loginTimer">
          Code expires in {Math.floor(expires / 60)}m {String(expires % 60).padStart(2, '0')}s
        </div>
      )}
      {(login || register) && (
        <>
          <div className="providers">
            {['Google', 'Microsoft', 'GitHub'].map((provider) => (
              <button
                key={provider}
                type="button"
                aria-label={'Continue with ' + provider}
                onClick={() => {
                  const slug = provider.toLowerCase()
                  if (!session?.providers?.includes(slug))
                    explainProvider(
                      preview
                        ? 'Provider login requires the full app.'
                        : provider + ' sign-in needs OAuth keys. Use the email form below.',
                    )
                  else location.assign('/api/oauth/' + slug + '/start')
                }}
              >
                <i aria-hidden="true" className={provider}>
                  {provider === 'Google' ? (
                    'G'
                  ) : provider === 'GitHub' ? (
                    <svg width="17" height="17" viewBox="0 0 16 16" fill="currentColor">
                      <path d="M8 .2A8 8 0 005.47 15.8c.4.08.54-.17.54-.38v-1.5c-2.24.49-2.71-.96-2.71-.96-.36-.93-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.81.06 1.23.83 1.23.83.72 1.23 1.88.87 2.34.67.07-.52.28-.87.51-1.07-1.78-.21-3.65-.9-3.65-3.97 0-.88.31-1.59.82-2.15-.08-.21-.35-1.03.08-2.13 0 0 .67-.22 2.2.82a7.6 7.6 0 014 0c1.53-1.04 2.2-.82 2.2-.82.43 1.1.16 1.92.08 2.13.51.56.82 1.27.82 2.15 0 3.08-1.87 3.76-3.66 3.97.29.25.55.74.55 1.49v2.2c0 .21.14.46.55.38A8 8 0 008 .2Z" />
                    </svg>
                  ) : null}
                </i>
                {provider}
              </button>
            ))}
          </div>
          {providerError && (
            <div className="providerMessage" role="alert">
              {providerError}
            </div>
          )}
          <div className="or">
            <i />
            or use email
            <i />
          </div>
        </>
      )}
      {register && (
        <>
          <label htmlFor="display">Full name</label>
          <div className="gateField">
            <UserRound size={18} />
            <input
              id="display"
              name="name"
              minLength={2}
              maxLength={80}
              autoComplete="name"
              placeholder="Your name"
              readOnly={preview}
              defaultValue={preview ? 'Demo explorer' : ''}
              required
            />
          </div>
        </>
      )}
      {(login || emailOnly) && (
        <div className="authMethod">
          <a aria-current={login ? 'page' : undefined} href="#login">
            <KeyRound size={14} /> Password
          </a>
          <a aria-current={emailOnly ? 'page' : undefined} href="#code">
            <Mail size={14} /> Email code
          </a>
        </div>
      )}
      {verify ? (
        <>
          <label htmlFor="otp">Verification code</label>
          <div className="digitField">
            {Array.from({ length: 6 }, (_, i) => (
              <span aria-hidden="true" key={i} className={digits.length === i ? 'cursorDigit' : ''}>
                {digits[i] || '·'}
              </span>
            ))}
            <input
              value={digits}
              onChange={(e) => enterCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
              onPaste={(e) => {
                e.preventDefault()
                enterCode(
                  e.clipboardData
                    .getData('text')
                    .replace(/[^0-9]/g, '')
                    .slice(0, 6),
                )
              }}
              className="otp"
              name="code"
              id="otp"
              disabled={blocked || checking || !expires}
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              placeholder="000000"
              autoFocus
            />
          </div>
          <button
            type="button"
            className="linkAction"
            disabled={blocked || checking || busy || remaining > 0}
            onClick={async () => {
              set(true)
              fail('')
              note('')
              try {
                await api('auth/resend', {})
                const t = Date.now()
                tick(t)
                allowResend(t + 60000)
                setDeadline(t + 600000)
                enterCode('')
                document.getElementById('otp')?.focus()
                note('A new code was requested. Use the latest email.')
              } catch (e) {
                fail((e as Error).message)
              } finally {
                set(false)
              }
            }}
          >
            {remaining ? 'Resend in ' + remaining + 's' : 'Resend code'}
          </button>
        </>
      ) : (
        <>
          <label htmlFor="email">Email address</label>
          <div className="gateField">
            <Mail size={18} />
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              placeholder="you@example.com"
              readOnly={preview}
              defaultValue={preview ? 'explorer@example.com' : ''}
            />
          </div>
        </>
      )}
      {(login || register || reset) && (
        <>
          <div className="passwordLine">
            <label htmlFor="pass">{reset ? 'New password' : 'Password'}</label>
            {login && <a href="#forgot">Forgot password?</a>}
          </div>
          <div className="gateField">
            <KeyRound size={18} />
            <input
              id="pass"
              name="password"
              type={show ? 'text' : 'password'}
              minLength={10}
              maxLength={128}
              required
              placeholder={register || reset ? 'At least 10 characters' : 'Enter your password'}
              autoComplete={register || reset ? 'new-password' : 'current-password'}
              onKeyUp={(e) => setCaps(e.getModifierState('CapsLock'))}
              onBlur={() => setCaps(false)}
              onChange={(e) => setLength(e.target.value.length)}
              readOnly={preview}
              defaultValue={preview ? 'sample-only' : ''}
            />
            {!preview && (
              <button
                type="button"
                aria-label={show ? 'Hide password' : 'Show password'}
                onClick={() => toggle(!show)}
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            )}
          </div>
          {caps && <small>Caps Lock is on</small>}
          {register && !preview && (
            <div className="lengthMeter">
              <i style={{ width: Math.min(100, length * 10) + '%' }} />
              <small>
                {length === 0
                  ? 'Use 10–128 characters'
                  : length >= 10
                    ? 'Minimum length reached'
                    : 10 - length + ' more characters required'}
              </small>
            </div>
          )}
        </>
      )}

      {notice && <p role="status">{notice}</p>}
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
      <button
        type="submit"
        disabled={busy || checking || blocked || (verify && !expires)}
        className="btn primary"
      >
        {busy && <span className="authSpinner" aria-hidden="true" />}
        {busy
          ? register || emailOnly || forgot
            ? 'Requesting code…'
            : 'Connecting…'
          : preview
            ? 'Enter demo'
            : emailOnly
              ? 'Send sign-in code'
              : register
                ? 'Create account'
                : forgot
                  ? 'Email reset code'
                  : reset
                    ? 'Save new password'
                    : verify
                      ? purpose === 'signin'
                        ? 'Sign in with code'
                        : 'Verify email'
                      : 'Log in'}{' '}
        <ArrowRight size={18} />
      </button>
      {login || register ? (
        <p className="flip">
          {register ? 'Already have an account?' : 'New to Codeverse?'}{' '}
          <a
            onClick={() => {
              fail('')
              toggle(false)
              setLength(0)
            }}
            href={register ? '#login' : '#register'}
          >
            {register ? 'Log in' : 'Create account'}
          </a>
        </p>
      ) : (
        <p className="flip">
          {verify && (
            <>
              <a href={again}>{purpose === 'register' ? 'Change signup details' : 'Start again'}</a>
              {' · '}
            </>
          )}
          <a href="#login">Return to login</a>
        </p>
      )}
      <a href={preview ? '#p/demo/impact' : '#p/demo'} className="sampleLink">
        <Play size={14} />
        {preview ? 'Try the impact simulator' : 'Explore demo'}
      </a>
    </form>
  )
}
export function Imports({
  session,
  onOpen,
  logout,
}: {
  session: Session
  onOpen: (p: Project) => void
  logout: () => void
}) {
  useDepth()
  const [zip, setZip] = useState(false),
    [file, setFile] = useState<File>(),
    [busy, scan] = useState(''),
    [error, fail] = useState(''),
    [rows, setRows] = useState(session.projects)
  const [privateRepo, restrict] = useState(false),
    [ref, branch] = useState(''),
    [github, connect] = useState(session.github),
    [activity, notify] = useState(session.activity ?? true)
  useEffect(() => {
    setRows(session.projects)
    connect(session.github)
    notify(session.activity ?? true)
  }, [session])
  async function run(url: string) {
    fail('')
    if (zip && (!file || file.size > 15 * 1024 ** 2)) return fail('Select a ZIP of up to 15 MiB.')
    scan(zip ? file!.name : url)
    try {
      const [p] = await Promise.all([
        zip
          ? api<Project>('upload?name=' + encodeURIComponent(file!.name), file)
          : api<Project>('github', { url, ref, private: privateRepo }),
        new Promise((r) => setTimeout(r, 1100)),
      ])
      onOpen(p)
    } catch (e) {
      fail((e as Error).message)
      scan('')
    }
  }
  if (busy) return <Scan name={busy} />
  return (
    <main className="imports">
      <StarFlight />
      <header>
        <Brand />
        <div className="actions">
          <a className="btn glass small" href="#desk">
            Profile
          </a>
          <span>{session.email}</span>
          <button className="btn glass small" onClick={logout}>
            <LogOut size={16} /> Log out
          </button>
        </div>
      </header>
      <div className="importWrap">
        <div className="eyebrow">
          <Orbit size={18} />
          Workspace
        </div>
        <h1>Map a repository</h1>
        <p>Analyze JS, TypeScript, Python, Java and C++ without running code.</p>
        <form
          className="importForm panel"
          onSubmit={(e) => {
            e.preventDefault()
            run(String(new FormData(e.currentTarget).get('url')))
          }}
        >
          <div className="tabs">
            {['GitHub', 'Upload ZIP'].map((t, i) => (
              <button
                type="button"
                key={t}
                onClick={() => {
                  setZip(!!i)
                  fail('')
                }}
                className={!!i === zip ? 'chosen' : ''}
              >
                {i ? <Upload size={16} /> : <GitBranch size={16} />}
                {t}
              </button>
            ))}
          </div>
          {zip ? (
            <label
              className="drop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                setFile(e.dataTransfer.files[0])
              }}
            >
              <FileArchive />
              {file?.name || 'Drop a ZIP here or browse files'}
              <input
                aria-label="Choose ZIP"
                className="sr-only"
                type="file"
                accept=".zip"
                onChange={(e) => setFile(e.target.files?.[0])}
              />
            </label>
          ) : (
            <>
              <input
                required
                aria-label="GitHub URL"
                autoFocus
                name="url"
                placeholder="https://github.com/owner/repository"
              />
              <input
                aria-label="Branch, tag or commit"
                placeholder="Branch, tag or commit · optional"
                value={ref}
                maxLength={160}
                onChange={(e) => branch(e.target.value)}
              />
              <label className="switchRow">
                <input
                  type="checkbox"
                  checked={privateRepo}
                  onChange={(e) => restrict(e.target.checked)}
                />
                Private repository
              </label>
              {privateRepo && (
                <div className="infoBox">
                  {github ? (
                    <>
                      <span>Connected as @{github}</span>
                      <button
                        type="button"
                        className="linkAction"
                        onClick={async () => {
                          try {
                            await api('github/access', undefined, 'DELETE')
                            connect(null)
                          } catch (e) {
                            fail((e as Error).message)
                          }
                        }}
                      >
                        Disconnect
                      </button>
                    </>
                  ) : (
                    <>
                      <p>
                        GitHub requires broad repo permission. Codeverse reads repositories and
                        keeps an encrypted token for this session.
                      </p>
                      {session.providers?.includes('github') ? (
                        <a className="linkAction" href="/api/oauth/github/start?private=true">
                          Authorize GitHub access ↗
                        </a>
                      ) : (
                        <small>Configure GitHub OAuth on the server to connect.</small>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          )}
          <small>
            Up to 600 source files · 6 MiB of code · 15 MiB ZIP. Remove secrets before importing.
            Source snapshots are stored on this server.
          </small>
          <button className="btn primary" disabled={!zip && privateRepo && !github}>
            Analyze repository <ArrowRight size={17} />
          </button>
        </form>
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
        <details className="infoBox">
          <summary>{session.name || session.email} · Email preferences</summary>
          <label className="switchRow">
            <input
              type="checkbox"
              checked={activity}
              onChange={async (e) => {
                const next = e.target.checked
                try {
                  await api('preferences', { activity: next })
                  notify(next)
                } catch (e) {
                  fail((e as Error).message)
                }
              }}
            />
            Email me about repository activity and AI tasks
          </label>
          <small>Account and access alerts are always on.</small>
        </details>
        <Sessions />
        {!!session.shared?.length && (
          <>
            <h3>Shared with me</h3>
            {session.shared.map((x) => (
              <a key={x.id} className="saved" href={'#p/' + x.id}>
                <FolderGit2 size={17} />
                {x.name} <small>Read only</small>
              </a>
            ))}
          </>
        )}
        <div className="row">
          <h3>Saved snapshots</h3>
          <span>{rows.length} / 15</span>
        </div>
        {rows.map((r) => (
          <div key={r.id} className="saved">
            <a href={'#p/' + r.id}>
              <FolderGit2 size={17} />
              {r.name}
              <small>{new Date(r.created * 1000).toLocaleString()}</small>
            </a>
            <button
              aria-label={'Delete ' + r.name}
              onClick={async () => {
                if (confirm('Delete this snapshot and its source files?'))
                  try {
                    await api('projects/' + r.id, undefined, 'DELETE')
                    setRows(rows.filter((x) => x !== r))
                  } catch (e) {
                    fail((e as Error).message)
                  }
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        <a href="#p/demo" className="saved">
          <Orbit size={18} />
          Explore sample storefront <ArrowUpRight size={16} />
        </a>
      </div>
    </main>
  )
}
