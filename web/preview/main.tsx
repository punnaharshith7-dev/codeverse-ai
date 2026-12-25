import Developer from '../components/Developer'
import React from 'react'
import { createRoot } from 'react-dom/client'
import Page from '../app/page'
import { Account } from '../components/Access'

import { useState, useEffect } from 'react'
function Demo() {
  const [hash, set] = useState(location.hash || '#desk')
  useEffect(() => {
    const update = () => {
      set(location.hash || '#desk')
      scrollTo(0, 0)
    }
    window.addEventListener('hashchange', update)
    return () => removeEventListener('hashchange', update)
  }, [])
  if (hash.startsWith('#desk'))
    return (
      <Developer
        route={hash.slice(1)}
        preview
        session={{ email: 'nova@example.org', ai: false, projects: [] }}
        logout={() => (location.hash = 'login')}
      />
    )
  if (['#app', '#login', '#register', '#forgot', '#code'].includes(hash))
    return <Account preview route={hash.slice(1)} />
  return (
    <>
      <Page />
      {hash.startsWith('#p/') && (
        <a
          style={{ position: 'fixed', right: 18, bottom: 18, zIndex: 60 }}
          className="btn primary small"
          href="#desk"
        >
          Back to profile
        </a>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Demo />)
