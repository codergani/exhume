// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { ProjectFooter } from '../src/ui/ProjectFooter'

describe('ProjectFooter', () => {
  it('shows the exact sentence', () => {
    const { container } = render(<ProjectFooter />)

    expect(container.querySelector('p')?.textContent).toContain(
      'Built with Kiro for Kiroween. Fork it, add a case file, open a PR.',
    )
  })

  it('has no links: they live in the site header', () => {
    const { container } = render(<ProjectFooter />)

    expect(container.querySelectorAll('a')).toHaveLength(0)
  })

  it('contains no img or svg element', () => {
    const { container } = render(<ProjectFooter />)

    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('svg')).toBeNull()
  })
})
