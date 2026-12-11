export type Route =
  | { name: 'home' }
  | { name: 'world'; id: string }
  | { name: 'lesson'; id: string }
  | { name: 'challenge'; id: string; daily?: boolean }
  | { name: 'sandbox' }
  | { name: 'settings' }

export function parseRoute(): Route {
  const [name, a, b] = location.hash.replace(/^#\/?/, '').split('/')
  switch (name) {
    case 'w': return { name: 'world', id: a }
    case 'l': return { name: 'lesson', id: a }
    case 'c': return { name: 'challenge', id: a, daily: b === 'daily' }
    case 'sandbox': case 'lab': return { name: 'sandbox' }
    case 'settings': return { name: 'settings' }
    default: return { name: 'home' }
  }
}

export function href(r: Route): string {
  switch (r.name) {
    case 'home': return '#/'
    case 'world': return `#/w/${r.id}`
    case 'lesson': return `#/l/${r.id}`
    case 'challenge': return `#/c/${r.id}${r.daily ? '/daily' : ''}`
    case 'sandbox': return '#/sandbox'
    case 'settings': return '#/settings'
  }
}

export const go = (r: Route) => { location.hash = href(r) }
