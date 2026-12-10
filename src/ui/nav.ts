export type Route = { name: 'home' } | { name: 'lab' }

export function parseRoute(): Route {
  const [name] = location.hash.replace(/^#\/?/, '').split('/')
  return name === 'lab' ? { name: 'lab' } : { name: 'home' }
}

export const href = (r: Route) => (r.name === 'lab' ? '#/lab' : '#/')
export const go = (r: Route) => { location.hash = href(r) }
