// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import { ProjectsPanel } from '../src/ui/ProjectsPanel'
import { AutopsyAiError } from '../src/errors'
import { DISCLAIMER, PROJECTS_KEY } from '../src/lib/projects'
import type { Assessment, ProjectPayload } from '../src/lib/projects'
import type { CryptEntry } from '../src/lib/crypt'

beforeEach(() => window.localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  document.body.classList.remove('printing-project')
  window.localStorage.clear()
})

function makeEntry(n: number, over: Partial<CryptEntry> = {}): CryptEntry {
  return {
    id: `id-${n}`,
    owner: 'owner',
    repo: `repo${n}`,
    savedAt: `2025-02-${String(n).padStart(2, '0')}T04:05:06.000Z`,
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
      steps: [1, 2, 3].map((order) => ({ order, action: `Step ${order}`, rationale: 'Because.' })),
      generatedAt: '2025-01-01T00:00:00.000Z',
    },
    ...over,
  }
}

function assessmentFor(labels: string[], text = 'fine'): Assessment {
  return {
    readiness: 'start-with-caution',
    readinessReason: 'why',
    firstSteps: ['one', 'two', 'three'],
    repos: labels.map((repo) => ({
      repo,
      verdict: 'use',
      alreadyExists: text,
      fitsIdea: 'fits',
      doesNotFit: 'nope',
    })),
    missing: [],
    checkOut: [],
    beforeYouDecide: [],
    overall: 'o',
  }
}

type Ask = (p: ProjectPayload) => Promise<Assessment>

function okAsk(text = 'fine') {
  return vi.fn<Ask>(async (p) => assessmentFor(p.repos.map((r) => r.repo), text))
}

const crypt = [1, 2, 3].map((n) => makeEntry(n))

interface Props {
  entries?: CryptEntry[]
  ask?: Ask
  download?: (f: string, c: string | Uint8Array, m?: string) => void
  print?: () => void
}

function setup({ entries = crypt, ask = okAsk(), download, print }: Props = {}) {
  return render(<ProjectsPanel cryptEntries={entries} ask={ask} download={download} print={print} />)
}

function create(name: string, idea: string) {
  fireEvent.click(screen.getByRole('button', { name: 'New project' }))
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: name } })
  fireEvent.change(screen.getByLabelText('Idea'), { target: { value: idea } })
  fireEvent.click(screen.getByRole('button', { name: 'Save project' }))
}

function openProject(name: string) {
  fireEvent.click(screen.getByRole('button', { name: `Open project ${name}` }))
}

function box(n: number): HTMLInputElement {
  return screen.getByRole('checkbox', { name: `owner/repo${n} · saved 2025-02-0${n}` }) as HTMLInputElement
}

function askButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: 'Ask the crypt about this project' }) as HTMLButtonElement
}

function readyProject(name = 'Plan', idea = 'build a lantern') {
  create(name, idea)
  openProject(name)
  fireEvent.click(box(1))
  fireEvent.click(box(2))
}

function answerPre(): HTMLElement | null {
  return document.querySelector('.project-answer')
}

function stored() {
  return JSON.parse(window.localStorage.getItem(PROJECTS_KEY) ?? '{"projects":[]}').projects as Array<
    Record<string, unknown> & { repos: unknown[]; lastAnswer?: Record<string, unknown> }
  >
}

describe('ProjectsPanel basics', () => {
  it('shows the panel and New project with an empty crypt, without any alert role', () => {
    setup({ entries: [] })
    expect(screen.getByRole('heading', { name: 'Projects' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'New project' })).not.toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps the save button disabled until name and idea are both non-empty', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'New project' }))
    const save = screen.getByRole('button', { name: 'Save project' }) as HTMLButtonElement
    expect(save.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '   ' } })
    fireEvent.change(screen.getByLabelText('Idea'), { target: { value: 'idea' } })
    expect(save.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Plan ' } })
    expect(save.disabled).toBe(false)
  })

  it('creates a project with cleaned values and stores it', () => {
    setup()
    create('  Lantern   plan ', ' an idea ')
    expect(screen.getByText('Lantern plan')).not.toBeNull()
    expect(screen.getByText('0 of 10 repos')).not.toBeNull()
    const [p] = stored()
    expect(p.name).toBe('Lantern plan')
    expect(p.idea).toBe('an idea')
    expect(p.repos).toEqual([])
    expect(p.lastAnswer).toBeUndefined()
  })

  it('edits name and idea and keeps the repos', () => {
    setup()
    create('Plan', 'idea')
    openProject('Plan')
    fireEvent.click(box(1))
    fireEvent.click(screen.getByRole('button', { name: 'Edit project' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Renamed' } })
    fireEvent.change(screen.getByLabelText('Idea'), { target: { value: 'new idea' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save project' }))
    expect(screen.getByRole('button', { name: 'Open project Renamed' })).not.toBeNull()
    const [p] = stored()
    expect(p.name).toBe('Renamed')
    expect(p.idea).toBe('new idea')
    expect(p.repos).toHaveLength(1)
    expect((screen.getByLabelText('Your idea') as HTMLTextAreaElement).value).toBe('new idea')
  })

  it('deletes a project and leaves the crypt alone', () => {
    setup()
    create('Plan', 'idea')
    fireEvent.click(screen.getByRole('button', { name: 'Delete project Plan' }))
    expect(screen.queryByText('Plan')).toBeNull()
    expect(stored()).toHaveLength(0)
  })

  it('lists newest first', async () => {
    setup()
    create('First', 'idea')
    await new Promise((r) => setTimeout(r, 5))
    create('Second', 'idea')
    const names = Array.from(document.querySelectorAll('.project-name')).map((n) => n.textContent)
    expect(names).toEqual(['Second', 'First'])
  })

  it('disables New project at ten projects and shows the limit line', () => {
    setup()
    for (let i = 1; i <= 10; i++) create(`P${i}`, 'idea')
    expect((screen.getByRole('button', { name: 'New project' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('ten projects is the limit. delete one first.')).not.toBeNull()
  })
})

describe('ProjectsPanel repos', () => {
  it('adds a repo, hides its checkbox and removes it again', () => {
    setup()
    create('Plan', 'idea')
    openProject('Plan')
    fireEvent.click(box(1))
    expect(screen.queryByRole('checkbox', { name: 'owner/repo1 · saved 2025-02-01' })).toBeNull()
    expect(screen.getByText('owner/repo1 · saved 2025-02-01')).not.toBeNull()
    expect(screen.getByText('1 of 10 repos')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Remove from project owner/repo1' }))
    expect(box(1)).not.toBeNull()
    expect(stored()[0].repos).toHaveLength(0)
  })

  it('disables the checkboxes at ten repos and shows the limit line', () => {
    const many = Array.from({ length: 11 }, (_, i) => makeEntry(i + 1, { savedAt: `2025-03-${String(i + 1).padStart(2, '0')}T00:00:00.000Z` }))
    setup({ entries: many })
    create('Plan', 'idea')
    openProject('Plan')
    for (let i = 0; i < 10; i++) fireEvent.click(screen.getAllByRole('checkbox')[0])
    expect(screen.getByText('ten repos is the limit for one project.')).not.toBeNull()
    const boxes = screen.getAllByRole('checkbox') as HTMLInputElement[]
    expect(boxes).toHaveLength(1)
    expect(boxes[0].disabled).toBe(true)
  })

  it('shows the empty-offer line once every entry is added', () => {
    setup({ entries: [makeEntry(1)] })
    create('Plan', 'idea')
    openProject('Plan')
    expect(screen.queryByText('save more reports to your crypt to add them here.')).toBeNull()
    fireEvent.click(box(1))
    expect(screen.getByText('save more reports to your crypt to add them here.')).not.toBeNull()
  })

  it('offers the same repo saved again under another entry', () => {
    const again = makeEntry(1, { id: 'other', savedAt: '2025-04-01T00:00:00.000Z' })
    setup({ entries: [makeEntry(1), again] })
    create('Plan', 'idea')
    openProject('Plan')
    fireEvent.click(box(1))
    expect(screen.getByRole('checkbox', { name: 'owner/repo1 · saved 2025-04-01' })).not.toBeNull()
  })

  it('tags duplicates, shows the count line and sends distinct labels', async () => {
    const again = makeEntry(1, { id: 'other', savedAt: '2025-04-01T00:00:00.000Z' })
    const ask = okAsk()
    setup({ entries: [makeEntry(1), again], ask })
    create('Plan', 'idea')
    openProject('Plan')
    fireEvent.click(box(1))
    expect(screen.queryByText('duplicate')).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: 'owner/repo1 · saved 2025-04-01' }))
    expect(screen.getAllByText('duplicate')).toHaveLength(2)
    expect(screen.getByText('owner/repo1 appears 2 times in this project.')).not.toBeNull()
    fireEvent.click(askButton())
    await waitFor(() => expect(answerPre()).not.toBeNull())
    expect(ask.mock.calls[0][0].repos.map((r) => r.repo)).toEqual(['owner/repo1', 'owner/repo1 (2)'])
  })
})

describe('ProjectsPanel ask', () => {
  it('disables ask with the gate line until two repos and an idea exist', () => {
    setup()
    create('Plan', 'idea')
    openProject('Plan')
    expect(askButton().disabled).toBe(true)
    expect(screen.getByText('add at least two repos and describe your idea.')).not.toBeNull()
    fireEvent.click(box(1))
    expect(askButton().disabled).toBe(true)
    fireEvent.click(box(2))
    expect(askButton().disabled).toBe(false)
    expect(screen.queryByText('add at least two repos and describe your idea.')).toBeNull()
    fireEvent.change(screen.getByLabelText('Your idea'), { target: { value: '  ' } })
    expect(askButton().disabled).toBe(true)
  })

  it('limits idea and question and shows the counts', () => {
    setup()
    create('Plan', 'abc')
    openProject('Plan')
    expect((screen.getByLabelText('Your idea') as HTMLTextAreaElement).maxLength).toBe(1000)
    expect((screen.getByLabelText('Your question (optional)') as HTMLTextAreaElement).maxLength).toBe(300)
    expect(screen.getByText('3/1000')).not.toBeNull()
    expect(screen.getByText('0/300')).not.toBeNull()
    fireEvent.change(screen.getByLabelText('Your question (optional)'), { target: { value: 'abcd' } })
    expect(screen.getByText('4/300')).not.toBeNull()
  })

  it('shows the answer as plain text, the disclaimer right under it, and stores it', async () => {
    const ask = okAsk()
    setup({ ask })
    readyProject()
    fireEvent.click(askButton())
    expect(screen.getByText('the crypt is thinking…')).not.toBeNull()
    expect(askButton().disabled).toBe(true)
    await waitFor(() => expect(answerPre()).not.toBeNull())
    expect(ask).toHaveBeenCalledTimes(1)
    const pre = answerPre() as HTMLElement
    expect(pre.textContent).toContain('can you start: START WITH CAUTION')
    expect(pre.textContent).toContain('owner/repo1: USE')
    expect(pre.nextElementSibling?.textContent).toBe(DISCLAIMER)
    const today = new Date().toISOString().slice(0, 10)
    expect(screen.getByText(`answered ${today}`)).not.toBeNull()
    expect(screen.queryByText('the crypt is thinking…')).toBeNull()
    expect(screen.queryByText(/^stale:/)).toBeNull()
    const last = stored()[0].lastAnswer as { repoIds: string[]; idea: string; answeredAt: string }
    expect(last.idea).toBe('build a lantern')
    expect(last.repoIds).toHaveLength(2)
    expect(last.answeredAt.slice(0, 10)).toBe(today)
  })

  it('sends the default question when none is typed', async () => {
    const ask = okAsk()
    setup({ ask })
    readyProject()
    fireEvent.click(askButton())
    await waitFor(() => expect(ask).toHaveBeenCalled())
    expect(ask.mock.calls[0][0].question).toBe('Can I start developing this idea with these repos now?')
    expect(ask.mock.calls[0][0].idea).toBe('build a lantern')
  })

  it('marks the answer stale after an idea or repo change and clears it when equal again', async () => {
    setup()
    readyProject()
    fireEvent.click(askButton())
    await waitFor(() => expect(answerPre()).not.toBeNull())
    const stale = 'stale: the idea or the repos changed since this answer.'
    fireEvent.change(screen.getByLabelText('Your idea'), { target: { value: 'something else' } })
    expect(screen.getByText(stale)).not.toBeNull()
    expect(answerPre()).not.toBeNull()
    fireEvent.change(screen.getByLabelText('Your idea'), { target: { value: 'build a lantern' } })
    expect(screen.queryByText(stale)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Remove from project owner/repo2' }))
    expect(screen.getByText(stale)).not.toBeNull()
    fireEvent.click(box(2))
    expect(screen.getByText(stale)).not.toBeNull()
  })

  it('shows a restored answer without calling ask', async () => {
    setup()
    readyProject()
    fireEvent.click(askButton())
    await waitFor(() => expect(answerPre()).not.toBeNull())
    cleanup()
    const ask = okAsk()
    setup({ ask })
    openProject('Plan')
    expect(answerPre()?.textContent).toContain('owner/repo1: USE')
    expect(screen.getByText(DISCLAIMER)).not.toBeNull()
    expect(screen.queryByText(/^stale:/)).toBeNull()
    expect(ask).not.toHaveBeenCalled()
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
      'the oracle answered in riddles; try a plainer idea or question.',
    ],
    ['timeout', new Error('timed out'), 'the crypt did not answer; try again in a moment.'],
  ]
  it.each(cases)('shows one line for a %s failure and keeps the earlier answer', async (_n, err, line) => {
    const ask = vi.fn<Ask>().mockRejectedValue(err)
    setup({ ask })
    readyProject()
    fireEvent.click(askButton())
    await waitFor(() => expect(document.querySelectorAll('.project-error')).toHaveLength(1))
    expect(document.querySelector('.project-error')?.textContent).toBe(line)
    expect(answerPre()).toBeNull()
    expect(stored()[0].lastAnswer).toBeUndefined()
    expect(askButton().disabled).toBe(false)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('ignores a late answer after the question, the idea or the project changed', async () => {
    const changes: Array<() => void> = [
      () => fireEvent.change(screen.getByLabelText('Your question (optional)'), { target: { value: 'x' } }),
      () => fireEvent.change(screen.getByLabelText('Your idea'), { target: { value: 'another idea' } }),
      () => fireEvent.click(screen.getByRole('button', { name: 'Close project' })),
    ]
    for (const change of changes) {
      let resolve: (a: Assessment) => void = () => {}
      const ask = vi.fn<Ask>().mockReturnValue(new Promise<Assessment>((r) => (resolve = r)))
      setup({ ask })
      readyProject()
      fireEvent.click(askButton())
      change()
      resolve(assessmentFor(['owner/repo1', 'owner/repo2']))
      await new Promise((r) => setTimeout(r, 0))
      expect(answerPre()).toBeNull()
      expect(screen.queryByText('the crypt is thinking…')).toBeNull()
      expect(stored()[0].lastAnswer).toBeUndefined()
      cleanup()
      window.localStorage.clear()
    }
  })

  it('renders HTML-looking text literally', async () => {
    setup({ ask: okAsk('<b>x</b>') })
    readyProject('<i>Name</i>', '<img src=x onerror=alert(1)>')
    expect(document.querySelector('img')).toBeNull()
    expect(document.querySelector('i')).toBeNull()
    fireEvent.click(askButton())
    await waitFor(() => expect(answerPre()).not.toBeNull())
    expect((answerPre() as HTMLElement).textContent).toContain('<b>x</b>')
    expect(answerPre()?.querySelector('b')).toBeNull()
  })
})

describe('ProjectsPanel storage', () => {
  it('shows the unavailable line when reading throws, and still allows a project', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    setup()
    expect(screen.getByText('this browser will not keep projects; the app still works.')).not.toBeNull()
    create('Plan', 'idea')
    expect(screen.getByText('Plan')).not.toBeNull()
    expect(screen.queryByText('this browser will not keep this project; it is lost on reload.')).toBeNull()
  })

  it('shows the write failure line and keeps the change on screen', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    setup()
    create('Plan', 'idea')
    expect(screen.getByText('this browser will not keep this project; it is lost on reload.')).not.toBeNull()
    expect(screen.getByText('Plan')).not.toBeNull()
    expect(screen.queryByText('this browser will not keep projects; the app still works.')).toBeNull()
  })
})

describe('ProjectsPanel export', () => {
  it('downloads one zip with the slug name, zip MIME and no network request', () => {
    const download = vi.fn()
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    setup({ download })
    create('Lantern Plan!', 'idea')
    openProject('Lantern Plan!')
    fireEvent.click(screen.getByRole('button', { name: 'Download project (.zip)' }))
    expect(download).toHaveBeenCalledTimes(1)
    const [name, content, mime] = download.mock.calls[0]
    expect(name).toBe('exhume-project-lantern-plan.zip')
    expect(content).toBeInstanceOf(Uint8Array)
    expect(Array.from((content as Uint8Array).slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04])
    expect(mime).toBe('application/zip')
    expect(fetchSpy).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('Save as PDF prints once with the body class set, then clears it', () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    let during = false
    const print = vi.fn(() => {
      during = document.body.classList.contains('printing-project')
    })
    setup({ print })
    create('Plan', 'idea')
    openProject('Plan')
    fireEvent.click(screen.getByRole('button', { name: 'Save as PDF' }))
    expect(print).toHaveBeenCalledTimes(1)
    expect(during).toBe(true)
    expect(document.body.classList.contains('printing-project')).toBe(false)
    window.dispatchEvent(new Event('afterprint'))
    expect(document.body.classList.contains('printing-project')).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(document.querySelector('.print-project')).not.toBeNull()
    vi.unstubAllGlobals()
  })
})

describe('ProjectsPanel buttons', () => {
  it('has no button named exhume or export', () => {
    setup()
    readyProject()
    const names = screen
      .getAllByRole('button')
      .map((b) => `${b.getAttribute('aria-label') ?? ''} ${b.textContent ?? ''}`)
    expect(names.filter((n) => /exhume/i.test(n))).toHaveLength(0)
    expect(names.filter((n) => /export/i.test(n))).toHaveLength(0)
  })
})
