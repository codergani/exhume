// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { SiteHeader } from '../src/ui/SiteHeader'

const noStars = () => Promise.resolve(null)

describe('SiteHeader', () => {
  it('is one banner with the title and the project links', () => {
    render(<SiteHeader loadStars={noStars} />)
    const header = screen.getByRole('banner')
    expect(within(header).getByRole('heading', { level: 1, name: 'EXHUME' })).not.toBeNull()
    const nav = within(header).getByRole('navigation', { name: 'Project links' })
    expect(within(nav).getByText('Open source · Apache-2.0')).not.toBeNull()
    expect(within(nav).getByRole('link', { name: '★ Star on GitHub' })).not.toBeNull()
  })

  it('links to the contributing guide, issues and license safely', () => {
    render(<SiteHeader loadStars={noStars} />)
    const cases: [string, string][] = [
      ['★ Star on GitHub', 'https://github.com/codergani/exhume'],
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

  it('shows the star count when it loads', async () => {
    render(<SiteHeader loadStars={() => Promise.resolve(42)} />)
    expect(await screen.findByText('★ 42')).not.toBeNull()
  })

  it('contains no button, img or svg', () => {
    const { container } = render(<SiteHeader loadStars={noStars} />)
    expect(container.querySelector('button')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('svg')).toBeNull()
  })
})