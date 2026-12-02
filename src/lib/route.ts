export type Route = 'home' | 'projects'

const PROJECTS_HASH = '#/projects'
const HOME_HASH = '#/'

/** '#/projects' is the projects page; every other string is the home page. */
export function parseRoute(hash: string): Route {
  return hash === PROJECTS_HASH ? 'projects' : 'home'
}

export function routeHash(route: Route): string {
  return route === 'projects' ? PROJECTS_HASH : HOME_HASH
}
