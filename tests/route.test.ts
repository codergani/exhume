import { describe, it, expect } from 'vitest'
import { parseRoute, routeHash } from '../src/lib/route'
import type { Route } from '../src/lib/route'

describe('parseRoute', () => {
  it.each(['', '#', '#/'])('returns home for %j', (hash) => {
    expect(parseRoute(hash)).toBe('home')
  })

  it('returns projects for #/projects', () => {
    expect(parseRoute('#/projects')).toBe('projects')
  })

  it.each(['#/projects/', '#/other', '#projects', 'zq8!x random'])('returns home for %j', (hash) => {
    expect(parseRoute(hash)).toBe('home')
  })
})

describe('routeHash', () => {
  it('maps home to #/ and projects to #/projects', () => {
    expect(routeHash('home')).toBe('#/')
    expect(routeHash('projects')).toBe('#/projects')
  })

  it.each<Route>(['home', 'projects'])('round-trips %s', (route) => {
    expect(parseRoute(routeHash(route))).toBe(route)
  })
})
