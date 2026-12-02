// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ProjectFooter } from '../src/ui/ProjectFooter'

describe('ProjectFooter', () => {
  it('shows the exact sentence', () => {
    const { container } = render(<ProjectFooter />)

    expect(container.querySelector('p')?.textContent).toContain(
      'Built with Kiro for Kiroween. Fork it, add a case file, open a PR.',
    )
  })

  it('links to the contributing guide, the issues page and the license safely', () => {
    render(<ProjectFooter />)

    const cases: [string, string][] = [
      ['Contributing guide', 'https://github.com/codergani/exhume/blob/main/CONTRIBUTING.md'],
      ['Issues', 'https://github.com/codergani/exhume/issues'],
      ['License', 'https://github.com/codergani/exhume/blob/main/LICENSE'],
    ]
    for (const [name, href] of cases) {
      const a = screen.getByRole('link', { name })
      expect(a.getAttribute('href')).toBe(href)
      expect(a.getAttribute('target')).toBe('_blank')
      expect(a.getAttribute('rel')).toBe('noopener noreferrer')
    }
  })

  it('contains no img or svg element', () => {
    const { container } = render(<ProjectFooter />)

    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('svg')).toBeNull()
  })
})