// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import { AskCrypt } from '../src/ui/AskCrypt'
import { AutopsyAiError } from '../src/errors'
import { buildAdvisorPayload } from '../src/lib/advisor'
import type { AdvisorAnswer, AdvisorPayload } from '../src/lib/advisor'
import type { CryptEntry } from '../src/lib/crypt'

afterEach(cleanup)

function makeEntry(n: number): CryptEntry {
  return {
    id: `id-${n}`,
    owner: 'owner',
    repo: `repo${n}`,
    savedAt: `2025-02-0${n}T04:05:06.000Z`,
    note: `note ${n}`,
    vitals: {
      lastPushDate: '2021-03-15T10:22:00Z',
      archived: false,
      openIssueCount: 3,
      starCount: 10,
      monthsSinceLastPush: 50,
    },
    forks: { status: 'skipped' },
    report: {
      causeOfDeath: 'Neglect.',
      severity: 'critical',
      steps: [{ order: 1, action: 'Fork it', rationale: 'Because.' }],
      generatedAt: '2025-01-01T00:00:00.000Z',
    },
  }
}

const entries = [1, 2, 3, 4].map(makeEntry)

function answerFor(text = 'fine'): AdvisorAnswer {
  return {
    items: [
      { repo: 'owner/repo1', verdict: 'use', alreadyExists: text, risks: 'r1', nextStep: 'n1' },
      { repo: 'owner/repo2', verdict: 'skip', alreadyExists: 'a2', risks: 'r2', nextStep: 'n2' },
    ],
    overall: 'o',
  }
}

function box(n: number): HTMLInputElement {
  return screen.getByRole('checkbox', { name: `owner/repo${n} · saved 2025-02-0${n}` }) as HTMLInputElement
}

function setup(ask: (p: AdvisorPayload) => Promise<AdvisorAnswer>, list = entries) {
  render(<AskCrypt entries={list} ask={ask} />)
}

function pickTwoAndType(text = 'which one?') {
  fireEvent.click(box(1))
  fireEvent.click(box(2))
  fireEvent.change(screen.getByLabelText('Your question'), { target: { value: text } })
}

const askButton = () => screen.getByRole('button', { name: 'Ask the crypt' }) as HTMLButtonElement

describe('AskCrypt', () => {
  it('renders nothing with 0 or 1 entries', () => {
    const ask = vi.fn()
    const { container, rerender } = render(<AskCrypt entries={[]} ask={ask} />)
    expect(container.innerHTML).toBe('')
    rerender(<AskCrypt entries={[makeEntry(1)]} ask={ask} />)
    expect(container.innerHTML).toBe('')
  })

  it('shows heading, legend and one labelled checkbox per entry', () => {
    setup(vi.fn())
    expect(screen.getByRole('heading', { name: 'Ask about my crypt' })).not.toBeNull()
    expect(screen.getByText('Pick two or three graves')).not.toBeNull()
    expect(screen.getAllByRole('checkbox')).toHaveLength(4)
    for (const n of [1, 2, 3, 4]) expect(box(n)).not.toBeNull()
  })

  it('disables the fourth box at three picks and re-enables it on uncheck', () => {
    setup(vi.fn())
    fireEvent.click(box(1))
    fireEvent.click(box(2))
    fireEvent.click(box(3))
    expect(box(4).disabled).toBe(true)
    expect(box(1).disabled).toBe(false)
    fireEvent.click(box(2))
    expect(box(4).disabled).toBe(false)
  })

  it('limits the question to 300 characters and shows the count', () => {
    setup(vi.fn())
    const area = screen.getByLabelText('Your question') as HTMLTextAreaElement
    expect(area.maxLength).toBe(300)
    expect(screen.getByText('0/300')).not.toBeNull()
    fireEvent.change(area, { target: { value: 'abcd' } })
    expect(screen.getByText('4/300')).not.toBeNull()
  })

  it('keeps the button disabled until two are picked and a question is typed', () => {
    setup(vi.fn())
    expect(askButton().disabled).toBe(true)
    fireEvent.click(box(1))
    fireEvent.change(screen.getByLabelText('Your question'), { target: { value: 'q' } })
    expect(askButton().disabled).toBe(true)
    fireEvent.click(box(2))
    expect(askButton().disabled).toBe(false)
  })

  it('calls ask once with the built payload and shows the plain text answer', async () => {
    const ask = vi.fn().mockResolvedValue(answerFor())
    setup(ask)
    fireEvent.click(box(2))
    fireEvent.click(box(1))
    fireEvent.change(screen.getByLabelText('Your question'), { target: { value: 'which one?' } })
    fireEvent.click(askButton())
    expect(screen.getByText('the crypt is thinking…')).not.toBeNull()
    await waitFor(() => expect(document.querySelector('.advisor-answer')).not.toBeNull())
    expect(ask).toHaveBeenCalledTimes(1)
    expect(ask).toHaveBeenCalledWith(buildAdvisorPayload([entries[1], entries[0]], 'which one?'))
    const pre = document.querySelector('.advisor-answer') as HTMLElement
    expect(pre.textContent).toContain('owner/repo1: USE')
    expect(pre.textContent).toContain('overall: o')
  })

  it('renders HTML-looking answer text literally', async () => {
    setup(vi.fn().mockResolvedValue(answerFor('<b>x</b>')))
    pickTwoAndType()
    fireEvent.click(askButton())
    await waitFor(() => expect(document.querySelector('.advisor-answer')).not.toBeNull())
    const pre = document.querySelector('.advisor-answer') as HTMLElement
    expect(pre.textContent).toContain('<b>x</b>')
    expect(pre.querySelector('b')).toBeNull()
  })

  const cases: Array<[string, Error, string]> = [
    [
      'quota',
      Object.assign(new AutopsyAiError('quota'), { quotaExhausted: true }),
      'the spirits are resting for today; ask again tomorrow.',
    ],
    [
      'riddles',
      new AutopsyAiError('the oracle answered in riddles'),
      'the oracle answered in riddles; try a plainer question.',
    ],
    ['generic', new Error('boom'), 'the crypt did not answer; try again in a moment.'],
  ]
  it.each(cases)('shows one line for a %s failure', async (_name, err, line) => {
    setup(vi.fn().mockRejectedValue(err))
    pickTwoAndType()
    fireEvent.click(askButton())
    await waitFor(() => expect(document.querySelectorAll('.advisor-error')).toHaveLength(1))
    expect(document.querySelector('.advisor-error')?.textContent).toBe(line)
    expect(document.querySelector('.advisor-answer')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('ignores an answer that arrives after the question changed', async () => {
    let resolve: (a: AdvisorAnswer) => void = () => {}
    const ask = vi.fn().mockReturnValue(new Promise<AdvisorAnswer>((r) => (resolve = r)))
    setup(ask)
    pickTwoAndType()
    fireEvent.click(askButton())
    fireEvent.change(screen.getByLabelText('Your question'), { target: { value: 'another?' } })
    resolve(answerFor())
    await new Promise((r) => setTimeout(r, 0))
    expect(document.querySelector('.advisor-answer')).toBeNull()
    expect(screen.queryByText('the crypt is thinking…')).toBeNull()
  })

  it('has no button whose name matches /exhume/i', () => {
    setup(vi.fn())
    const bad = screen.getAllByRole('button').filter((b) => /exhume/i.test(b.textContent ?? ''))
    expect(bad).toHaveLength(0)
  })
})
