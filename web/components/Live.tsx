import { useEffect, useRef, useState } from 'react'
import { Mic, Volume2, Users, Send } from 'lucide-react'
import { api, Project, Session, leaf } from '../lib/api'
type Live = {
  people: { email: string; path: string; mode: string }[]
  chat: { id: number; email: string; content: string }[]
  owner: boolean
  invited: string[]
}
export function Team({
  p,
  path,
  mode,
  session,
  follow,
}: {
  p: Project
  path: string
  mode: string
  session: Session
  follow: (path: string, mode: string) => void
}) {
  const [data, show] = useState<Live>(),
    [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [watch, track] = useState('')
  const current = useRef({ mode, path }),
    seq = useRef(0)
  const saved = !['demo', 'reference'].includes(p.id) && !!session.email
  const endpoint = 'projects/' + p.id
  async function sync(message = '') {
    const n = ++seq.current
    const next = await api<Live>(endpoint + '/live', { ...current.current, message })
    if (n === seq.current) show(next)
  }
  useEffect(() => {
    current.current = { mode, path }
  }, [mode, path])
  useEffect(() => {
    if (!saved) return
    let stopped = false,
      timer: number
    async function poll() {
      try {
        if (!document.hidden) await sync()
      } catch (e) {
        fail((e as Error).message)
      }
      if (!stopped) timer = window.setTimeout(poll, 2000)
    }
    poll()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [endpoint, saved])
  useEffect(() => {
    const who = data?.people.find((x) => x.email === watch)
    if (who && Object.hasOwn(p.sources, who.path) && (who.path !== path || who.mode !== mode))
      follow(who.path, who.mode)
  }, [data, watch])
  async function send(form?: HTMLFormElement, remove?: string) {
    fail('')
    wait(true)
    try {
      const body = form ? Object.fromEntries(new FormData(form)) : { email: remove }
      if ('message' in body) await sync(String(body.message))
      else {
        await api(endpoint + '/members' + (remove ? '?remove=true' : ''), body)
        await sync()
      }
      form?.reset()
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  if (!saved)
    return <p>Open a saved repository to invite teammates, follow their selections and chat.</p>
  return (
    <div className="live">
      <p>
        While this panel is open, participants see your email, file and view. Changes sync every two
        seconds.
      </p>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {data?.owner && (
        <details>
          <summary>Share this snapshot</summary>
          <p>Give another registered account read access to all source files and chat.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              send(e.currentTarget)
            }}
          >
            <input
              type="email"
              name="email"
              placeholder="Teammate email"
              aria-label="Teammate email"
              required
            />
            <button disabled={busy}>Invite</button>
          </form>
          {data.invited.map((m) => (
            <button
              key={m}
              disabled={busy}
              className="linkAction"
              onClick={() => {
                if (confirm('Revoke access for ' + m + '?')) send(undefined, m)
              }}
            >
              Revoke · {m}
            </button>
          ))}
        </details>
      )}
      <h4>
        <Users size={15} /> In this room · {data?.people.length ?? 0}
      </h4>
      {data?.people.map((u) => (
        <button
          className="labFile"
          key={u.email}
          disabled={u.email === session.email}
          onClick={() => track(watch === u.email ? '' : u.email)}
        >
          {u.email}
          <small>
            {u.email === session.email ? 'You' : watch === u.email ? 'Following' : 'Follow'} ·{' '}
            {u.mode} / {leaf(u.path)}
          </small>
        </button>
      ))}
      {watch && (
        <button className="linkAction" onClick={() => track('')}>
          Stop following
        </button>
      )}
      <h4>Chat</h4>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send(e.currentTarget)
        }}
      >
        <input
          maxLength={500}
          name="message"
          aria-label="Message"
          placeholder="Write a message"
          required
        />
        <button aria-label="Send message" disabled={busy}>
          <Send size={16} />
        </button>
      </form>
      <div aria-live="polite">
        {data?.chat
          .slice()
          .reverse()
          .map((m) => (
            <p key={m.id}>
              <small>{m.email}</small>
              <br />
              {m.content}
            </p>
          ))}
      </div>
    </div>
  )
}

interface Recognition {
  start(): void
  abort(): void
  onresult: (e: { results: { transcript: string }[][] }) => void
  onend: () => void
  onerror: () => void
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition
  webkitSpeechRecognition?: new () => Recognition
}
export function Voice({ set, text }: { set: (q: string) => void; text: string }) {
  const w = window as SpeechWindow,
    Recognizer = w.SpeechRecognition || w.webkitSpeechRecognition
  const [listening, listen] = useState(false),
    [talking, talk] = useState(false),
    [error, fail] = useState('')
  const rec = useRef<Recognition | null>(null)
  useEffect(
    () => () => {
      rec.current?.abort()
      window.speechSynthesis?.cancel()
    },
    [],
  )
  function start() {
    if (!Recognizer) return
    if (listening) {
      rec.current?.abort()
      return
    }
    fail('')
    listen(true)
    try {
      const r = (rec.current = new Recognizer())
      r.onresult = (e) => set(e.results[0][0].transcript.slice(0, 800))
      r.onend = () => listen(false)
      r.onerror = () => {
        listen(false)
        fail('No speech received. Check microphone access or type your question.')
      }
      r.start()
    } catch {
      listen(false)
      fail('Dictation unavailable.')
    }
  }
  function read() {
    speechSynthesis.cancel()
    if (talking) {
      talk(false)
      return
    }
    const words = new SpeechSynthesisUtterance(text)
    words.onend = () => talk(false)
    words.onerror = () => talk(false)
    talk(true)
    speechSynthesis.speak(words)
  }
  return (
    <div>
      <div className="voice">
        <button type="button" onClick={start} disabled={!Recognizer || talking}>
          <Mic size={14} />
          {listening ? 'Cancel' : 'Dictate'}
        </button>
        {text && (
          <button type="button" onClick={read} disabled={!window.speechSynthesis || listening}>
            <Volume2 size={14} />
            {talking ? 'Stop' : 'Read aloud'}
          </button>
        )}
      </div>
      <small>
        {error ||
          (!Recognizer
            ? 'Dictation unavailable in this browser.'
            : 'Your browser may send voice data to its speech provider. Review before submitting.')}
      </small>
    </div>
  )
}
