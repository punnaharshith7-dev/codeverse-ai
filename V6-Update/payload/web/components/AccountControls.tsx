import { useState, useEffect } from 'react'
import { api, download } from '../lib/api'
import type { Props } from '../lib/desk'
import Sessions from './Sessions'
import { Brand } from './Common'
export function Factor() {
  const [error, fail] = useState(''),
    [busy, set] = useState(false)
  return (
    <main className="cv6">
      <div className="dAuth">
        <Brand />
        <form
          className="dBox"
          onSubmit={async (e) => {
            e.preventDefault()
            set(true)
            try {
              await api('auth/factor', { code: new FormData(e.currentTarget).get('code') })
              location.replace('/#desk')
              location.reload()
            } catch (e) {
              fail((e as Error).message)
            } finally {
              set(false)
            }
          }}
        >
          <h2>Two-step sign-in</h2>
          <p>Use your authenticator or a one-time recovery code.</p>
          <input
            required
            autoFocus
            autoComplete="one-time-code"
            aria-label="Authenticator code"
            name="code"
          />
          <p role="alert">{error}</p>
          <button className="dBtn hot" disabled={busy}>
            Verify
          </button>{' '}
          <a href="#login">Start again</a>
        </form>
      </div>
    </main>
  )
}
export function AccountControls({ preview, fail }: Props) {
  const [active, setActive] = useState(false),
    [mode, choose] = useState('password'),
    [secret, pair] = useState(''),
    [codes, store] = useState<string[]>([]),
    [waiting, wait] = useState(false),
    [sent, mark] = useState(false)
  useEffect(() => {
    if (!preview)
      api<{ enabled: boolean }>('auth/security')
        .then((r) => setActive(r.enabled))
        .catch((e) => fail(e.message))
  }, [preview])
  const factor = mode === 'setup' && !!secret
  return (
    <>
      <h1>Account security</h1>
      <div className="dCols">
        <div className="dBox">
          <nav className="dTabs">
            {Object.entries({
              password: 'Password',
              email: 'Email',
              setup: 'Authenticator',
              export: 'Export',
              delete: 'Delete',
            }).map(([k, v]) => (
              <button
                key={k}
                aria-pressed={mode === k}
                onClick={() => {
                  choose(k)
                  mark(false)
                  pair('')
                }}
              >
                {v}
              </button>
            ))}
          </nav>
          {preview ? (
            <p>
              Account controls require the full app. Do not enter real credentials in the preview.
            </p>
          ) : (
            <form
              key={mode}
              onSubmit={async (e) => {
                e.preventDefault()
                const body = Object.fromEntries(new FormData(e.currentTarget))
                if (
                  mode === 'delete' &&
                  !confirm(
                    'Permanently delete this account, its repositories and all stored personal information?',
                  )
                )
                  return
                wait(true)
                try {
                  const action =
                    mode === 'setup' ? (active ? 'disable' : factor ? 'activate' : 'setup') : mode
                  const res = await api<{
                    codes?: string[]
                    secret?: string
                    signedOut?: boolean
                    pending?: boolean
                  }>('auth/security/' + action, body)
                  if (res.signedOut) {
                    location.hash = 'login'
                    location.reload()
                    return
                  }
                  if (mode === 'export')
                    download(
                      'codeverse-private.json',
                      JSON.stringify(res, null, 2),
                      'application/json',
                    )
                  if (res.secret) pair(res.secret)
                  if (res.pending) mark(true)
                  if (res.codes) {
                    store(res.codes)
                    setActive(true)
                    pair('')
                  }
                  if (action === 'disable') {
                    setActive(false)
                    store([])
                  }
                } catch (e) {
                  fail((e as Error).message)
                } finally {
                  wait(false)
                }
              }}
            >
              <p>
                {
                  (
                    {
                      password: 'Changing your password ends all sessions.',
                      email: 'Verify your new address by email. You will need to sign in again.',
                      setup: active
                        ? 'A second factor is active. Use a fresh code to disable it.'
                        : 'Pair an authenticator app. Save your recovery codes offline.',
                      export:
                        'Your JSON export includes private files and source code. Store it securely.',
                      delete: 'This deletes your account and all owned snapshots permanently.',
                    } as Record<string, string>
                  )[mode]
                }
              </p>
              <label>
                Current password
                <input type="password" autoComplete="current-password" name="password" required />
              </label>
              {mode === 'password' && (
                <label>
                  New password
                  <input
                    type="password"
                    name="newPassword"
                    autoComplete="new-password"
                    minLength={10}
                    required
                  />
                </label>
              )}
              {(mode === 'email' || mode === 'delete') && (
                <label>
                  {mode === 'delete' ? 'Type your email to confirm' : 'New email address'}
                  <input type="email" name="email" required readOnly={sent} />
                </label>
              )}
              {factor && (
                <>
                  <img width={190} src="/api/auth/security/qr" alt="Authenticator pairing QR" />
                  <code>{secret}</code>
                </>
              )}
              {(sent || factor || (active && ['delete', 'setup'].includes(mode))) && (
                <label>
                  {sent ? 'Code sent to your new email' : 'Authenticator code'}
                  <input name="code" required autoComplete="one-time-code" />
                </label>
              )}
              <button className="dBtn hot" disabled={waiting}>
                {waiting
                  ? 'Working…'
                  : factor
                    ? 'Enable authenticator'
                    : sent
                      ? 'Verify email'
                      : mode === 'setup' && active
                        ? 'Disable authenticator'
                        : mode === 'delete'
                          ? 'Delete account'
                          : 'Continue'}
              </button>
            </form>
          )}
          {codes.length > 0 && (
            <div className="dStrip">
              <b>Save these recovery codes now</b>
              <pre>{codes.join('\n')}</pre>
              <button className="dLink" onClick={() => store([])}>
                I saved them
              </button>
            </div>
          )}
        </div>
        <aside className="dBox">
          <h2>Sessions</h2>
          <p>OAuth users can set a password through the password reset flow after signing out.</p>
          {!preview && <Sessions />}
          <a href="#app" className="dLink">
            Open email preferences →
          </a>
        </aside>
      </div>
    </>
  )
}
