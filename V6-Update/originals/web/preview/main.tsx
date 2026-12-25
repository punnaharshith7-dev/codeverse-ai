import React from 'react'
import { createRoot } from 'react-dom/client'
import Page from '../app/page'
import { Account } from '../components/Access'

import { useState, useEffect } from 'react'
function Demo() {
  const [hash, set] = useState(location.hash || '#login')
  useEffect(() => {
    const update = () => {
      set(location.hash || '#login')
      scrollTo(0, 0)
    }
    window.addEventListener('hashchange', update)
    return () => removeEventListener('hashchange', update)
  }, [])
  if (['#app', '#login', '#register', '#forgot', '#code'].includes(hash))
    return <Account preview route={hash.slice(1)} />
  return <Page />
}
createRoot(document.getElementById('root')!).render(<Demo />)
