// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { AutopsyAiError, AutopsySchemaError, GitHubRateLimitError } from '../src/errors'
import type { RepoVitals } from '../src/github/client'
import type { DepRotReport } from '../src/github/deps'

vi.mock('../src/github/client', () => ({ fetchRepoVitals: vi.fn() }))
vi.mock('../src/ai/provider', () => ({ runAutopsy: vi.fn() }))
vi.mock('../src/github/forks', () => ({ fetchForks: vi.fn() }))
vi.mock('../src/github/readme', () => ({ fetchReadme: vi.fn() }))
vi.mock('../src/github/stars', () => ({ getStarCount: vi.fn(() => Promise.resolve(null)) }))
vi.mock('../src/github/deps', () => ({ fetchDepRot: vi.fn() }))

import App from '../src/App'
import { fetchRepoVitals } from '../src/github/client'
import { runAutopsy } from '../src/ai/provider'
import { fetchForks } from '../src/github/forks'
import { fetchReadme } from '../src/github/readme'
import { fetchDepRot } from '../src/github/deps'

const vitalsMock = vi.mocked(fetchRepoVitals)
const autopsyMock = vi.mocked(runAutopsy)
const depRotMock = vi.mocked(fetchDepRot)

const vitals: RepoVitals = {
  lastPushDate: '2021-03-15T10:22:00Z',
  archived: false,
  openIssueCount: 142,
  starCount: 831,
  monthsSinceLastPush: 50,
}

const report = {
  causeOfDeath: 'Neglect and dependency rot.',
  severity: 'critical' as const,
  steps: [
    { order: 1, action: 'Assess community interest', rationale: 'Stars indicate demand.' },
    { order: 2, action: 'Upgrade deps', rationale: 'Old deps block modern tooling.' },
    { order: 3, action: 'Fork or archive', rationale: 'No maintainer response expected.' },
  ],
  generatedAt: '2025-01-01T00:00:00.000Z',
}

const measured: DepRotReport = {
  packageName: 'demo',
  dependenciesChecked: 5,
  outdatedDeps: [
    { name: 'a', current: '^1.0.0', latest: '4.0.0', majorsBehind: 3 },
    { name: 'b', current: '^2.0.0', latest: '3.0.0', majorsBehind: 1 },
  ],
  skipped: false,
  skipReason: undefined,
}

const URL1 = 'https://github.com/octocat/hello-world'
const DID_NOT_ANSWER = 'the registry did not answer; the report does not depend on it'

function submit(url: string) {
  fireEvent.change(screen.getByLabelText(/repository url/i), { target: { value: url } })
  fireEvent.click(screen.getByRole('button', { name: /exhume/i }))
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(fetchForks).mockResolvedValue([])
  vi.mocked(fetchReadme).mockResolvedValue(null)
  vitalsMock.mockResolvedValue(vitals)
  autopsyMock.mockResolvedValue(report)
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  })
})

describe('App dependency rot', () => {
  it('shows the measured line and passes the report to the AI', async () => {
    depRotMock.mockResolvedValue(measured)
    render(<App />)
    submit(URL1)

    await screen.findByText(/Neglect and dependency rot/)
    expect(screen.getByText(/dependency rot: 2 of 5 checked are behind, up to 3 majors/)).not.toBeNull()
    expect(autopsyMock.mock.calls[0][1]).toEqual(measured)
    expect(depRotMock).toHaveBeenCalledWith('octocat', 'hello-world')
  })

  it('a rejected lookup is skipped in-theme, with no alert', async () => {
    depRotMock.mockRejectedValue(new Error('boom'))
    render(<App />)
    submit(URL1)

    await screen.findByText(/Neglect and dependency rot/)
    expect(screen.getByText((c) => c.includes(`dependency rot: skipped (${DID_NOT_ANSWER})`))).not.toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(autopsyMock.mock.calls[0][1]).toMatchObject({ skipped: true, skipReason: DID_NOT_ANSWER })
  })

  it('a GitHub rate limit shows the reset time', async () => {
    const resetAt = new Date('2025-01-01T01:00:00Z')
    depRotMock.mockRejectedValue(new GitHubRateLimitError(resetAt))
    render(<App />)
    submit(URL1)

    await screen.findByText(/Neglect and dependency rot/)
    const line = screen.getByText(/the GitHub ledger is sealed until/)
    expect(line.textContent).toContain(resetAt.toLocaleTimeString())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a schema error passes the report to the fallback', async () => {
    depRotMock.mockResolvedValue(measured)
    autopsyMock.mockRejectedValue(new AutopsySchemaError({ bad: true }))
    render(<App />)
    submit(URL1)

    expect(await screen.findByText(/Upgrade 2 outdated dependencies/)).not.toBeNull()
  })

  it('Retry reuses the report without a second lookup', async () => {
    depRotMock.mockResolvedValue(measured)
    autopsyMock
      .mockRejectedValueOnce(new AutopsyAiError('AI request failed: offline'))
      .mockResolvedValueOnce(report)
    render(<App />)
    submit(URL1)

    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: /retry/i }))

    await screen.findByText(/Neglect and dependency rot/)
    expect(depRotMock).toHaveBeenCalledTimes(1)
    expect(autopsyMock).toHaveBeenCalledTimes(2)
    expect(autopsyMock.mock.calls[1][1]).toBe(autopsyMock.mock.calls[0][1])
  })

  it('caches a successful result across letter case', async () => {
    depRotMock.mockResolvedValue(measured)
    render(<App />)
    submit(URL1)
    await screen.findByText(/Neglect and dependency rot/)

    fireEvent.click(screen.getByRole('button', { name: /analyse another/i }))
    submit('https://github.com/Octocat/Hello-World')
    await screen.findByText(/Neglect and dependency rot/)

    expect(autopsyMock).toHaveBeenCalledTimes(2)
    expect(depRotMock).toHaveBeenCalledTimes(1)
  })

  it('does not cache a failure', async () => {
    depRotMock.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(measured)
    render(<App />)
    submit(URL1)
    await screen.findByText(/Neglect and dependency rot/)

    fireEvent.click(screen.getByRole('button', { name: /analyse another/i }))
    submit(URL1)
    await screen.findByText(/dependency rot: 2 of 5 checked are behind, up to 3 majors/)

    expect(depRotMock).toHaveBeenCalledTimes(2)
  })

  it('shows the pending line while the lookup is still running', async () => {
    let resolve!: (r: DepRotReport) => void
    depRotMock.mockReturnValue(new Promise<DepRotReport>((r) => (resolve = r)))
    render(<App />)
    submit(URL1)

    expect(await screen.findByText(/dependency rot: examining\u2026/)).not.toBeNull()
    expect(autopsyMock).not.toHaveBeenCalled()

    resolve(measured)
    await screen.findByText(/Neglect and dependency rot/)
  })
})

