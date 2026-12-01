import { describe, it, expect } from 'vitest'
import {
  REPO_URL,
  CONTRIBUTING_URL,
  ISSUES_URL,
  REPO_API_URL,
  LICENSE_NAME,
} from '../src/lib/project'

describe('project constants', () => {
  it('has the exact expected values', () => {
    expect(REPO_URL).toBe('https://github.com/codergani/exhume')
    expect(CONTRIBUTING_URL).toBe('https://github.com/codergani/exhume/blob/main/CONTRIBUTING.md')
    expect(ISSUES_URL).toBe('https://github.com/codergani/exhume/issues')
    expect(REPO_API_URL).toBe('https://api.github.com/repos/codergani/exhume')
    expect(LICENSE_NAME).toBe('Apache-2.0')
  })

  it('derives the page URLs from REPO_URL', () => {
    expect(CONTRIBUTING_URL.startsWith(REPO_URL)).toBe(true)
    expect(ISSUES_URL.startsWith(REPO_URL)).toBe(true)
  })
})
