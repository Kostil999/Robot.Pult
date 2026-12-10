import { useEffect, useState } from 'react'
import { Home } from './Home'
import { type Route, parseRoute } from './nav'
import { PendantLab } from './PendantLab'

export function App() {
  const [route, setRoute] = useState<Route>(parseRoute)
  useEffect(() => {
    const on = () => setRoute(parseRoute())
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  return route.name === 'lab' ? <PendantLab /> : <Home />
}
