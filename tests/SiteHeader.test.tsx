// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import { SiteHeader } from '../src/ui/SiteHeader'

describe('SiteHeader', () => {
  it('is one banner with the title link, Projects, Add project and the GitHub icon link', () => {
    render(<SiteHeader onAddProject={() => {}} />)
    const header = screen.getByRole('banner')
    expect(within(header).getByRole('heading', { level: 1, name: 'EXHUME' })).not.toBeNull()
    expect(within(header).getByRole('link', { name: 'EXHUME' }).getAttribute('href')).toBe('#/')
    expect(within(header).getByRole('link', { name: 'Projects' }).getAttribute('href')).toBe('#/projects')
    expect(within(header).getByRole('button', { name: 'Add project' })).not.toBeNull()
    const gh = within(header).getByRole('link', { name: 'Project source on GitHub' })
    expect(gh.getAttribute('href')).toBe('https://github.com/codergani/exhume')
    expect(gh.getAttribute('target')).toBe('_blank')
    expect(gh.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it('shows only the icon for GitHub: no GitHub text or star count, and only the title, Projects and GitHub links', () => {
    const { container } = render(<SiteHeader onAddProject={() => {}} />)
    expect(container.textContent).not.toMatch(/github|star|open source|apache|contributing|issues|license/i)
    expect(container.querySelectorAll('a')).toHaveLength(3)
    const svg = container.querySelector('a svg')
    expect(svg?.getAttribute('aria-hidden')).toBe('true')
    expect(container.querySelector('img')).toBeNull()
  })

  it('calls onAddProject once per click', () => {
    const onAdd = vi.fn()
    render(<SiteHeader onAddProject={onAdd} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add project' }))
    expect(onAdd).toHaveBeenCalledTimes(1)
  })

  it('has no button whose name matches /exhume/i', () => {
    render(<SiteHeader onAddProject={() => {}} />)
    expect(screen.queryAllByRole('button', { name: /exhume/i })).toHaveLength(0)
  })

  it('renders the title as a link, not a button', () => {
    render(<SiteHeader onAddProject={() => {}} />)
    expect(screen.getByRole('link', { name: 'EXHUME' })).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'EXHUME' })).toBeNull()
  })
})