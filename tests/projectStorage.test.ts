// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CRYPT_KEY } from '../src/lib/crypt'
import { PROJECTS_KEY, type Project } from '../src/lib/projects'
import { newProjectId, newRepoId, readProjects, writeProjects } from '../src/ui/projectStorage'

const project: Project = {
  id: 'project-one',
  name: 'Night shift',
  idea: 'A lantern for the dark.',
  createdAt: '2025-06-15T12:00:00Z',
  updatedAt: '2025-06-15T12:00:00Z',
  repos: [
    {
      id: 'repo-one',
      sourceId: 'entry-one',
      owner: 'lanternworks',
      repo: 'lantern',
      savedAt: '2025-06-15T12:00:00Z',
      addedAt: '2025-06-16T12:00:00Z',
      note: 'worth a look',
      vitals: {
        lastPushDate: '2024-11-15T09:30:00Z',
        archived: false,
        openIssueCount: 4,
        starCount: 128,
        monthsSinceLastPush: 7,
      },
      forks: { status: 'skipped' },
      report: {
        causeOfDeath: 'Not dead. Last push 7 months ago.',
        severity: 'stable',
        steps: [
          { order: 1, action: 'Triage 4 issues', rationale: 'Four are open.' },
          { order: 2, action: 'Cut a release', rationale: 'Ends the gap.' },
          { order: 3, action: 'Set a review date', rationale: 'Before 12 months.' },
        ],
        generatedAt: '2025-06-15T12:00:05Z',
      },
    },
  ],
}

const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage')

function restore() {
  if (descriptor) Object.defineProperty(window, 'localStorage', descriptor)
}

describe('projectStorage', () => {
  beforeEach(() => {
    restore()
    window.localStorage.clear()
  })
  afterEach(() => {
    restore()
    window.localStorage.clear()
  })

  it('reads back what it wrote and never touches the crypt key', () => {
    expect(writeProjects([project])).toBe(true)
    expect(readProjects()).toEqual({ projects: [project], available: true })
    expect(window.localStorage.getItem(CRYPT_KEY)).toBeNull()
  })

  it('treats a corrupt stored value as an empty, available list', () => {
    window.localStorage.setItem(PROJECTS_KEY, '{not json')
    expect(readProjects()).toEqual({ projects: [], available: true })
    expect(window.localStorage.getItem(PROJECTS_KEY)).toBe('{not json')
  })

  it('reports unavailable when the localStorage getter throws', () => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('denied')
      },
    })
    expect(readProjects()).toEqual({ projects: [], available: false })
    expect(writeProjects([project])).toBe(false)
  })

  it('returns false when setItem throws a quota error', () => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
    try {
      expect(writeProjects([project])).toBe(false)
    } finally {
      Storage.prototype.setItem = original
    }
  })

  it('makes distinct ids that match the id pattern', () => {
    const ids = [newProjectId(), newProjectId(), newRepoId(), newRepoId()]
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9-]{1,64}$/)
    expect(new Set(ids).size).toBe(4)
  })
})
