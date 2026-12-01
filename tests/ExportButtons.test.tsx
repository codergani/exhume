// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ExportButtons } from '../src/ui/ExportButtons'
import type { ExportInput } from '../src/lib/specExport'

const input: ExportInput = {
  owner: 'octocat',
  repo: 'hello-world',
  status: 'DEAD',
  vitals: {
    lastPushDate: '2021-03-15T10:22:00Z',
    archived: false,
    openIssueCount: 142,
    starCount: 831,
    monthsSinceLastPush: 50,
  },
  report: {
    causeOfDeath: 'Neglect.',
    severity: 'critical',
    steps: [
      { order: 1, action: 'Assess interest', rationale: 'Stars indicate demand.' },
      { order: 2, action: 'Upgrade deps', rationale: 'Old deps block tooling.' },
      { order: 3, action: 'Fork or archive', rationale: 'No maintainer response.' },
    ],
    generatedAt: '2025-01-01T00:00:00.000Z',
  },
}

describe('ExportButtons', () => {
  it('requirements button downloads requirements.md once', () => {
    const download = vi.fn()
    render(<ExportButtons input={input} download={download} />)
    fireEvent.click(screen.getByRole('button', { name: 'Export requirements.md' }))
    expect(download).toHaveBeenCalledTimes(1)
    expect(download.mock.calls[0][0]).toBe('requirements.md')
    expect(download.mock.calls[0][1]).toMatch(/^# Requirements Document/)
    expect(screen.getByRole('status').textContent).toBe('exported requirements.md.')
  })

  it('tasks button downloads tasks.md once', () => {
    const download = vi.fn()
    render(<ExportButtons input={input} download={download} />)
    fireEvent.click(screen.getByRole('button', { name: 'Export tasks.md' }))
    expect(download).toHaveBeenCalledTimes(1)
    expect(download.mock.calls[0][0]).toBe('tasks.md')
    expect(download.mock.calls[0][1]).toMatch(/^# Implementation Plan:/)
    expect(screen.getByRole('status').textContent).toBe('exported tasks.md.')
  })

  it('two clicks give two separate single downloads and one status line', () => {
    const download = vi.fn()
    render(<ExportButtons input={input} download={download} />)
    fireEvent.click(screen.getByRole('button', { name: 'Export requirements.md' }))
    fireEvent.click(screen.getByRole('button', { name: 'Export tasks.md' }))
    expect(download).toHaveBeenCalledTimes(2)
    expect(download.mock.calls[0][0]).toBe('requirements.md')
    expect(download.mock.calls[1][0]).toBe('tasks.md')
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getByRole('status').textContent).toBe('exported tasks.md.')
  })

  it('shows no status line before a click and no button name contains exhume', () => {
    render(<ExportButtons input={input} download={vi.fn()} />)
    expect(screen.queryByRole('status')).toBeNull()
    for (const b of screen.getAllByRole('button')) expect(b.textContent).not.toMatch(/exhume/i)
  })
})
