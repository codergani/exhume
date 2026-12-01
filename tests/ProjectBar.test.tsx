// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { ProjectBar } from '../src/ui/ProjectBar'

describe('ProjectBar', () => {
  it('shows the license text and a safe star link', async () => {
    const loadStars = vi.fn(() => Promise.resolve(null))
    render(<ProjectBar loadStars={loadStars} />)
    await act(async () => {})

    expect(screen.getByText('Open source · Apache-2.0')).not.toBeNull()
    const link = screen.getByRole('link', { name: '★ Star on GitHub' })
    expect(link.getAttribute('href')).toBe('https://github.com/codergani/exhume')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
    expect(link.getAttribute('rel')).toContain('noreferrer')
  })

  it('shows the star count when loadStars resolves a number', async () => {
    const { container } = render(<ProjectBar loadStars={() => Promise.resolve(42)} />)

    const count = await screen.findByText('★ 42')
    expect(count.getAttribute('aria-label')).toBe('42 stars on GitHub')
    expect(container.querySelector('.star-count')).not.toBeNull()
  })

  it('shows no count and no error text when loadStars resolves null', async () => {
    const { container } = render(<ProjectBar loadStars={() => Promise.resolve(null)} />)
    await act(async () => {})

    expect(container.querySelector('.star-count')).toBeNull()
    expect(container.textContent).not.toMatch(/error|fail|unavailable|null/i)
  })

  it('shows no count and does not throw when loadStars rejects', async () => {
    const { container } = render(<ProjectBar loadStars={() => Promise.reject(new Error('boom'))} />)
    await act(async () => {})

    expect(container.querySelector('.star-count')).toBeNull()
    expect(screen.getByText('Open source · Apache-2.0')).not.toBeNull()
  })

  it('calls loadStars once', async () => {
    const loadStars = vi.fn(() => Promise.resolve(7))
    const { rerender } = render(<ProjectBar loadStars={loadStars} />)
    await screen.findByText('★ 7')
    rerender(<ProjectBar loadStars={loadStars} />)
    await act(async () => {})

    expect(loadStars).toHaveBeenCalledTimes(1)
  })

  it('contains no img or svg element', async () => {
    const { container } = render(<ProjectBar loadStars={() => Promise.resolve(3)} />)
    await screen.findByText('★ 3')

    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('svg')).toBeNull()
  })
})
