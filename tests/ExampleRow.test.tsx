// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ExampleRow } from '../src/ui/ExampleRow'
import { savedCases } from '../src/cases'

describe('ExampleRow', () => {
  it('shows the heading and the live example button', () => {
    render(<ExampleRow cases={savedCases} onOpenCase={() => {}} onLiveExample={() => {}} />)
    expect(screen.getByRole('heading', { name: 'Try an example' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'magenta/magenta · live analysis' })).not.toBeNull()
  })

  it('calls onLiveExample once when the live button is clicked', () => {
    const onLiveExample = vi.fn()
    render(<ExampleRow cases={savedCases} onOpenCase={() => {}} onLiveExample={onLiveExample} />)
    fireEvent.click(screen.getByRole('button', { name: 'magenta/magenta · live analysis' }))
    expect(onLiveExample).toHaveBeenCalledTimes(1)
  })

  it('renders the saved case buttons and opens the clicked case', () => {
    expect(savedCases.length).toBeGreaterThan(0)
    const onOpenCase = vi.fn()
    render(<ExampleRow cases={savedCases} onOpenCase={onOpenCase} onLiveExample={() => {}} />)
    const caseButton = screen.getByRole('button', { name: /lanternworks\/lantern/ })
    fireEvent.click(caseButton)
    expect(onOpenCase).toHaveBeenCalledTimes(1)
    expect(onOpenCase.mock.calls[0][0].repo).toBe('lantern')
  })

  it('has no button whose accessible name matches /exhume/i', () => {
    render(<ExampleRow cases={savedCases} onOpenCase={() => {}} onLiveExample={() => {}} />)
    expect(screen.queryAllByRole('button', { name: /exhume/i })).toHaveLength(0)
  })
})
