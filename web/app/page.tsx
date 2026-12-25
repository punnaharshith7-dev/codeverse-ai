'use client'
import { useState, useEffect, useLayoutEffect } from 'react'
import dynamic from 'next/dynamic'
import { Factor } from '../components/AccountControls'
import Developer, { PublicProfile } from '../components/Developer'
import Landing from '../components/Landing'
import { Brand, Scan } from '../components/Common'
import { api, Project, Session } from '../lib/api'
import { Account, Imports } from '../components/Access'
const Workspace = dynamic(() => import('../components/Workspace'), {
  ssr: false,
  loading: () => <Scan name="Preparing workspace" />,
})
export default function Page() {
  const [route, setRoute] = useState('home'),
    [session, setSession] = useState<Session>(),
    [error, setError] = useState(''),
    [project, setProject] = useState<Project>()
  useLayoutEffect(() => {
    function update() {
      setRoute(location.hash.slice(1) || 'home')
      window.scrollTo(0, 0)
    }
    update()
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  const [type, key, action] = route.split('/')
  useEffect(() => {
    let live = true
    setError('')
    // The auth shell persists across hash changes. Avoid racing a fresh login
    // with redundant reads of the previous signed-out session.
    const authRoute = ['register', 'login', 'forgot', 'verify', 'code'].includes(type)
    if (!session || !authRoute)
      api<Session>('session')
        .then((s) => {
          if (live) setSession(s)
        })
        .catch((e) => {
          if (live) setError(e.message)
        })
    if (type === 'p' && key && project?.id !== key)
      api<Project>('projects/' + encodeURIComponent(key))
        .then((p) => {
          if (live) setProject(p)
        })
        .catch((e) => {
          if (live) setError(e.message)
        })
    if (type !== 'p') setProject(undefined)
    return () => {
      live = false
    }
  }, [route])
  const enter = (p: Project) => {
    setProject(p)
    location.hash = 'p/' + p.id
  }
  const logout = async () => {
    try {
      await api('logout', {})
      setSession(undefined)
      setProject(undefined)
      location.hash = 'home'
    } catch (e) {
      setError((e as Error).message)
    }
  }
  if (type === 'home') return <Landing logged={!!session?.email} />
  if (error)
    return (
      <main className="center failure">
        <Brand />
        <h2>Connection interrupted</h2>
        <p role="alert">{error}</p>
        <button className="btn primary" onClick={() => location.reload()}>
          Try again
        </button>
        <a href="#home">Return home</a>
      </main>
    )
  if (type === 'u' && key) return <PublicProfile key={key} handle={key} />
  if (type === 'factor') return <Factor />
  if (!session) return <Scan name="Connecting to Codeverse" />
  if (type === 'p' && key)
    return project?.id === key ? (
      <Workspace
        key={route}
        project={project}
        session={session}
        onOpen={enter}
        startImpact={action === 'impact'}
        startReview={action === 'trace' ? 'Trace' : action === 'compare' ? 'Compare' : undefined}
      />
    ) : (
      <Scan name="Reading snapshot" />
    )
  if (session.email && type === 'desk')
    return <Developer key={session.email} route={route} session={session} logout={logout} />
  if (session.email) return <Imports session={session} onOpen={enter} logout={logout} />
  return (
    <Account
      route={route}
      session={session}
      onAuth={(s) => {
        setSession(s)
        location.hash = 'desk'
      }}
    />
  )
}
