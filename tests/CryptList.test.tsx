// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { CryptEntry } from '../src/lib/crypt'
import { CryptList } from '../src/ui/CryptList'

afterEach(cleanup)

function makeEntry(id: string, repo: string, savedAt: string, note = ''): CryptEntry {
  return {
    id,
    owner: 'owner',
    repo,
    savedAt,
    note,
    vitals: {
      lastPushDate: '2024-11-15T09:30:00Z',
      archived: false,
      openIssueCount: 4,
      starCount: 128,
      monthsSinceLastPush: 7,
    },
    forks: { status: 'skipped' },
    report: {
      causeOfDeath: 'Not dead.',
      severity: 'stable',
      steps: [
        { order: 1, action: 'a', rationale: 'r' },
        { order: 2, action: 'b', rationale: 'r' },
        { order: 3, action: 'c', rationale: 'r' },
      ],
      generatedAt: savedAt,
    },
  }
}

function setup(entries: CryptEntry[], available = true) {
  const handlers = {
    onOpen: vi.fn(),
    onSaveNote: vi.fn(),
    onDelete: vi.fn(),
    onExport: vi.fn(),
  }
  const view = render(<CryptList entries={entries} available={available} {...handlers} />)
  return { ...handlers, ...view }
}

const two = [
  makeEntry('b-id', 'newer', '2025-06-15T12:00:00Z', 'a note'),
  makeEntry('a-id', 'older', '2025-01-02T12:00:00Z'),
]

describe('CryptList', () => {
  it('renders nothing for an empty list with storage available', () => {
    const { container } = setup([])
    expect(container.innerHTML).toBe('')
  })

  it('shows the title, the local line and entries in the given order', () => {
    setup(two)
    expect(screen.getByRole('heading', { name: 'My crypt' })).toBeTruthy()
    expect(screen.getByText('stored in this browser only')).toBeTruthy()
    const open = screen.getAllByRole('button').filter((b) => /saved \d{4}-\d{2}-\d{2}$/.test(b.textContent ?? ''))
    expect(open.map((b) => b.textContent)).toEqual([
      'owner/newer · saved 2025-06-15',
      'owner/older · saved 2025-01-02',
    ])
  })

  it('opens an entry on click', () => {
    const { onOpen } = setup(two)
    fireEvent.click(screen.getByRole('button', { name: 'owner/newer · saved 2025-06-15' }))
    expect(onOpen).toHaveBeenCalledWith(two[0])
  })

  it('renders note text literally', () => {
    const html = '<b>bold</b> <img src=x>'
    const { container } = setup([makeEntry('x', 'r', '2025-06-15T12:00:00Z', html)])
    expect(screen.getByText(html)).toBeTruthy()
    expect(container.querySelector('b')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
  })

  it('edits a note and saves it', () => {
    const { onSaveNote } = setup(two)
    fireEvent.click(screen.getByRole('button', { name: 'Edit note owner/newer' }))
    const box = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(box.maxLength).toBe(300)
    fireEvent.change(box, { target: { value: 'updated' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }))
    expect(onSaveNote).toHaveBeenCalledWith('b-id', 'updated')
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('cancels an edit without calling onSaveNote', () => {
    const { onSaveNote } = setup(two)
    fireEvent.click(screen.getByRole('button', { name: 'Edit note owner/newer' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'nope' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onSaveNote).not.toHaveBeenCalled()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('deletes an entry', () => {
    const { onDelete } = setup(two)
    fireEvent.click(screen.getByRole('button', { name: 'Delete owner/older' }))
    expect(onDelete).toHaveBeenCalledWith('a-id')
  })

  it('exports the crypt', () => {
    const { onExport } = setup(two)
    fireEvent.click(screen.getByRole('button', { name: 'Export my crypt' }))
    expect(onExport).toHaveBeenCalledTimes(1)
  })

  it('shows only the unavailable line when storage is unavailable', () => {
    const { container } = setup(two, false)
    expect(screen.getByText('this browser will not keep a crypt; the app still works.')).toBeTruthy()
    expect(container.querySelectorAll('button').length).toBe(0)
    expect(screen.queryByText('My crypt')).toBeNull()
  })

  it('has no button named exhume', () => {
    setup(two)
    for (const b of screen.getAllByRole('button')) {
      expect(b.getAttribute('aria-label') ?? b.textContent ?? '').not.toMatch(/exhume/i)
    }
    expect(screen.queryByRole('button', { name: /exhume/i })).toBeNull()
  })
})
