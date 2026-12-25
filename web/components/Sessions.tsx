import { useState } from 'react'
import { Laptop, RefreshCw } from 'lucide-react'
import { api } from '../lib/api'

type Device = { id: string; label: string; current: boolean; created: number; expires: number }

export default function Sessions() {
  const [rows, show] = useState<Device[]>([]),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  async function refresh(key?: string) {
    if (
      key &&
      !confirm(
        key === 'others'
          ? 'Sign out all other sessions and remove their GitHub connections?'
          : 'Sign this session out and remove its GitHub connection?',
      )
    )
      return
    wait(true)
    fail('')
    try {
      if (key) await api('sessions/' + key, undefined, 'DELETE')
      show(await api<Device[]>('sessions'))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <details
      className="infoBox devices"
      onToggle={(e) => {
        if (e.currentTarget.open) refresh()
      }}
    >
      <summary>Active sessions</summary>
      <div className="row">
        <small>Device names are estimated from the browser.</small>
        <button aria-label="Refresh sessions" disabled={busy} onClick={() => refresh()}>
          <RefreshCw size={15} />
        </button>
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {rows.map((r) => (
        <div className="device" key={r.id}>
          <Laptop size={18} />
          <div>
            {r.label}
            {r.current ? ' · This session' : ''}
            <small>
              Started {new Date(r.created * 1000).toLocaleString()} · Expires{' '}
              {new Date(r.expires * 1000).toLocaleDateString()}
            </small>
          </div>
          {!r.current && (
            <button className="linkAction" onClick={() => refresh(r.id)} disabled={busy}>
              Sign out
            </button>
          )}
        </div>
      ))}
      {rows.length > 1 && (
        <button className="btn glass small" disabled={busy} onClick={() => refresh('others')}>
          Sign out other sessions
        </button>
      )}
      {busy && <small role="status">Updating sessions…</small>}
    </details>
  )
}
