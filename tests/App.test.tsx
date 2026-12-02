// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { AutopsyAiError, AutopsySchemaError, GitHubRateLimitError } from '../src/errors'
import type { RepoVitals } from '../src/github/client'

vi.mock('../src/github/client', () => ({ fetchRepoVitals: vi.fn() }))
vi.mock('../src/ai/provider', () => ({ runAutopsy: vi.fn() }))
vi.mock('../src/github/forks', () => ({ fetchForks: vi.fn() }))
vi.mock('../src/github/readme', () => ({ fetchReadme: vi.fn() }))
vi.mock('../src/github/stars', () => ({ getStarCount: vi.fn(() => Promise.resolve(null)) }))

import App from '../src/App'
import { fetchRepoVitals } from '../src/github/client'
import { runAutopsy } from '../src/ai/provider'
import { fetchForks } from '../src/github/forks'
import { fetchReadme } from '../src/github/readme'
import type { ForkCandidate } from '../src/lib/forks'
import { CRYPT_KEY, serializeCrypt } from '../src/lib/crypt'
import type { CryptEntry } from '../src/lib/crypt'

const fetchMock = vi.mocked(fetchRepoVitals)
const autopsyMock = vi.mocked(runAutopsy)
const forksMock = vi.mocked(fetchForks)
const readmeMock = vi.mocked(fetchReadme)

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

function submit(url: string) {
  fireEvent.change(screen.getByLabelText(/repository url/i), { target: { value: url } })
  fireEvent.click(screen.getByRole('button', { name: /exhume/i }))
}

afterEach(() => {
  window.location.hash = ''
})

function goTo(hash: string) {
  window.location.hash = hash
  fireEvent(window, new HashChangeEvent('hashchange'))
}

beforeEach(() => {
  vi.clearAllMocks()
  forksMock.mockResolvedValue([])
  readmeMock.mockResolvedValue(null)
  // Reduced motion: no stage pause, results shown instantly.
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

describe('App state machine', () => {
  it('IDLE -> RESULTS: shows vitals, progress lines and the autopsy', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockResolvedValue(report)
    render(<App />)

    submit('https://github.com/octocat/hello-world.git')

    expect(await screen.findByText(/Neglect and dependency rot/)).not.toBeNull()
    expect(fetchMock).toHaveBeenCalledWith('octocat', 'hello-world')
    expect(screen.getByText('831')).not.toBeNull()
    expect(screen.getByText('DEAD')).not.toBeNull()
    expect(screen.getByText(/consulting the spirits/)).not.toBeNull()
    expect(screen.getByRole('button', { name: /analyse another/i })).not.toBeNull()
  })

  it('invalid URL: shows an in-theme error and calls no API', () => {
    render(<App />)
    submit('not a url')

    expect(screen.getByRole('alert').textContent).toMatch(/not a grave/i)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(autopsyMock).not.toHaveBeenCalled()
  })

  it('rate limit: shows the reset time and Start over returns to IDLE', async () => {
    const resetAt = new Date('2025-01-01T01:00:00Z')
    fetchMock.mockRejectedValue(new GitHubRateLimitError(resetAt))
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(resetAt.toLocaleString())
    expect(autopsyMock).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /start over/i }))
    expect(screen.getByLabelText(/repository url/i)).not.toBeNull()
  })

  it('AI transport error: keeps vitals, Retry re-consults without re-fetching GitHub', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock
      .mockRejectedValueOnce(new AutopsyAiError('AI request failed: offline'))
      .mockResolvedValueOnce(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('AI request failed: offline')
    expect(screen.getByText('831')).not.toBeNull() // vitals stay on screen

    fireEvent.click(screen.getByRole('button', { name: /retry/i }))

    expect(await screen.findByText(/Neglect and dependency rot/)).not.toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(autopsyMock).toHaveBeenCalledTimes(2)
  })

  it('schema error: shows the deterministic fallback with the marker line', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockRejectedValue(new AutopsySchemaError({ bad: true }))
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    const marker = 'the spirits are silent \u2014 showing instrument readings only.'
    expect(await screen.findByText(new RegExp(marker.replace('.', '\\.')))).not.toBeNull()
    expect(screen.getByText(/No commits in 50 months/)).not.toBeNull()
    expect(screen.getByText('831')).not.toBeNull()
  })
})
describe('App fork finder', () => {
  const recent = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString()
  const stale = new Date(Date.now() - 800 * 24 * 3600 * 1000).toISOString()

  function fork(owner: string, stars: number, overrides: Partial<ForkCandidate> = {}): ForkCandidate {
    return {
      owner,
      name: 'hello-world',
      htmlUrl: `https://github.com/${owner}/hello-world`,
      starCount: stars,
      lastPushDate: recent,
      archived: false,
      ...overrides,
    }
  }

  it('DEAD repo: living forks appear before the report and reach runAutopsy', async () => {
    fetchMock.mockResolvedValue(vitals)
    forksMock.mockResolvedValue([fork('alice', 40), fork('bob', 10)])
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    const reportNode = await screen.findByText(/Neglect and dependency rot/)
    const link = screen.getByRole('link', { name: /alice\/hello-world/ })
    expect(forksMock).toHaveBeenCalledWith('octocat', 'hello-world')
    expect(
      link.compareDocumentPosition(reportNode) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    const summary = autopsyMock.mock.calls[0][2]
    expect(summary).toMatchObject({ status: 'available', livingCount: 2 })
  })

  it('ALIVE repo: fetchForks is not called and the summary is unavailable', async () => {
    fetchMock.mockResolvedValue({ ...vitals, monthsSinceLastPush: 3, lastPushDate: recent })
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    expect(forksMock).not.toHaveBeenCalled()
    expect(autopsyMock.mock.calls[0][2]).toEqual({ status: 'unavailable' })
  })

  it('forks failure: one note line, report still shown, no error banner', async () => {
    fetchMock.mockResolvedValue(vitals)
    forksMock.mockRejectedValue(new Error('boom'))
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    expect(screen.getAllByText(/could not reach the fork registry/)).toHaveLength(1)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(autopsyMock.mock.calls[0][2]).toEqual({ status: 'unavailable' })
  })

  it('forks rate limit: the line shows the reset time and the report still appears', async () => {
    const resetAt = new Date('2025-01-01T01:00:00Z')
    fetchMock.mockResolvedValue(vitals)
    forksMock.mockRejectedValue(new GitHubRateLimitError(resetAt))
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    expect(screen.getByText(new RegExp(resetAt.toLocaleTimeString()))).not.toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('AI Retry reuses the held fork result and never calls fetchForks again', async () => {
    fetchMock.mockResolvedValue(vitals)
    forksMock.mockResolvedValue([fork('alice', 40)])
    autopsyMock
      .mockRejectedValueOnce(new AutopsyAiError('AI request failed: offline'))
      .mockResolvedValueOnce(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByRole('alert')
    expect(screen.getByRole('link', { name: /alice\/hello-world/ })).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /retry/i }))

    expect(await screen.findByText(/Neglect and dependency rot/)).not.toBeNull()
    expect(forksMock).toHaveBeenCalledTimes(1)
    expect(autopsyMock).toHaveBeenCalledTimes(2)
    expect(autopsyMock.mock.calls[1][2]).toEqual(autopsyMock.mock.calls[0][2])
    expect(autopsyMock.mock.calls[1][2]).toMatchObject({ status: 'available', livingCount: 1 })
  })

  it('schema error: the fallback report names the top fork', async () => {
    fetchMock.mockResolvedValue(vitals)
    forksMock.mockResolvedValue([fork('alice', 40), fork('bob', 10)])
    autopsyMock.mockRejectedValue(new AutopsySchemaError({ bad: true }))
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    expect(await screen.findByText(/the spirits are silent/)).not.toBeNull()
    expect(screen.getByText(/living fork alice\/hello-world/)).not.toBeNull()
  })

  it('zero living forks: shows the no-living-forks line and the report', async () => {
    fetchMock.mockResolvedValue(vitals)
    forksMock.mockResolvedValue([fork('alice', 40, { archived: true }), fork('bob', 10, { lastPushDate: stale })])
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    expect(await screen.findByText(/Neglect and dependency rot/)).not.toBeNull()
    expect(screen.getByText(/no living forks found/)).not.toBeNull()
    expect(autopsyMock.mock.calls[0][2]).toMatchObject({ status: 'available', livingCount: 0 })
  })
})

describe('App readme explainer', () => {
  const recent = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString()
  const MISSING = 'no readme was left with these remains.'

  it('DEAD repo: the README panel follows the report and links to the original', async () => {
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockResolvedValue('# Widget\n\nA tiny library.')
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    const reportNode = await screen.findByText(/Neglect and dependency rot/)
    const readmeNode = await screen.findByText(/A tiny library\./)
    expect(readmeMock).toHaveBeenCalledWith('octocat', 'hello-world')
    expect(
      reportNode.compareDocumentPosition(readmeNode) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    const link = screen.getByRole('link', { name: /original readme/i })
    expect(link.getAttribute('href')).toBe('https://github.com/octocat/hello-world#readme')
    expect(link.getAttribute('rel')).toContain('noopener')
  })

  it('the overview is shown inside the report, before CAUSE OF DEATH', async () => {
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockResolvedValue('# Widget\n\nA tiny library.')
    autopsyMock.mockResolvedValue({
      ...report,
      overview: { purpose: 'Parses widgets.', audience: 'Widget authors.', quickStart: ['Install it.'] },
    })
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    const node = await screen.findByText(/Purpose: Parses widgets\./)
    const text = node.textContent ?? ''
    expect(text.indexOf('Purpose: Parses widgets.')).toBeGreaterThanOrEqual(0)
    expect(text.indexOf('Purpose: Parses widgets.')).toBeLessThan(text.indexOf('CAUSE OF DEATH'))
  })

  it('ALIVE repo: fetchReadme is called and fetchForks is not', async () => {
    fetchMock.mockResolvedValue({ ...vitals, monthsSinceLastPush: 3, lastPushDate: recent })
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    expect(readmeMock).toHaveBeenCalledTimes(1)
    expect(forksMock).not.toHaveBeenCalled()
  })

  it('missing README: one line, report still shown, no alert', async () => {
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockResolvedValue(null)
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    expect(screen.getAllByText(MISSING)).toHaveLength(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('fetch failure: one line, report still shown', async () => {
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockRejectedValue(new Error('boom'))
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    expect(screen.getAllByText(/could not read the readme\./)).toHaveLength(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('rate limit: the line shows the reset time and the report appears', async () => {
    const resetAt = new Date('2025-01-01T01:00:00Z')
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockRejectedValue(new GitHubRateLimitError(resetAt))
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    expect(screen.getByText(/readme vault is sealed until/).textContent).toContain(
      resetAt.toLocaleTimeString(),
    )
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('AI Retry reuses the held README: fetchReadme is called once and the payload is equal', async () => {
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockResolvedValue('# Widget\n\nA tiny library.')
    autopsyMock
      .mockRejectedValueOnce(new AutopsyAiError('AI request failed: offline'))
      .mockResolvedValueOnce(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: /retry/i }))

    expect(await screen.findByText(/Neglect and dependency rot/)).not.toBeNull()
    expect(readmeMock).toHaveBeenCalledTimes(1)
    expect(autopsyMock).toHaveBeenCalledTimes(2)
    expect(autopsyMock.mock.calls[1][3]).toEqual(autopsyMock.mock.calls[0][3])
  })

  it('runAutopsy receives an available payload when the README exists', async () => {
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockResolvedValue('# Widget\n\nA tiny library.')
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    expect(autopsyMock.mock.calls[0][3]).toEqual({
      status: 'available',
      truncated: false,
      text: 'Widget\n\nA tiny library.',
    })
  })

  it('runAutopsy receives an unavailable payload when the README failed, and no panel text is shown', async () => {
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockRejectedValue(new Error('boom'))
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    expect(autopsyMock.mock.calls[0][3]).toEqual({ status: 'unavailable' })
    expect(screen.queryByRole('region', { name: /readme text/i })).toBeNull()
    expect(screen.queryByRole('link', { name: /original readme/i })).toBeNull()
  })

  it('ERROR_AI: no README panel text is shown', async () => {
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockResolvedValue('# Widget\n\nA tiny library.')
    autopsyMock.mockRejectedValue(new AutopsyAiError('AI request failed: offline'))
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByRole('alert')
    expect(readmeMock).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/A tiny library/)).toBeNull()
    expect(screen.queryByRole('link', { name: /original readme/i })).toBeNull()
  })

  it('a 7000 character README is shown cut to 6000 with the note and sent cut to 6000', async () => {
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockResolvedValue('a'.repeat(7000))
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    const pane = await screen.findByRole('region', { name: /readme text/i })
    expect(pane.textContent).toHaveLength(6000)
    expect(screen.getByText(/cut at 6000 characters/)).not.toBeNull()
    const payload = autopsyMock.mock.calls[0][3]
    expect(payload).toMatchObject({ status: 'available', truncated: true })
    expect(payload && 'text' in payload ? payload.text : '').toHaveLength(6000)
  })

  it('analysing the same repo again with different letter case reuses the README cache', async () => {
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockResolvedValue('# Widget\n\nA tiny library.')
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    fireEvent.click(screen.getByRole('button', { name: /analyse another/i }))
    submit('https://github.com/Octocat/Hello-World')

    expect(await screen.findByText(/A tiny library\./)).not.toBeNull()
    expect(autopsyMock).toHaveBeenCalledTimes(2)
    expect(readmeMock).toHaveBeenCalledTimes(1)
  })
})

describe('App daily quota fallback', () => {
  const RESTING = 'the spirits are resting for today; instrument readings only.'
  const MARKER = 'the spirits are silent \u2014 showing instrument readings only.'

  const quotaError = () =>
    Object.assign(new AutopsyAiError('AI daily quota exhausted: PerDay', 429), { quotaExhausted: true })

  it('quota error: FALLBACK with the marker line, the resting line, vitals, and no Retry button', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockRejectedValue(quotaError())
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    expect(await screen.findByText(RESTING)).not.toBeNull()
    expect(screen.getByText(new RegExp(MARKER.replace('.', '\\.')))).not.toBeNull()
    expect(screen.getByText(/No commits in 50 months/)).not.toBeNull() // deterministic report
    expect(screen.getByText('831')).not.toBeNull() // vitals stay
    expect(screen.queryByRole('button', { name: /retry/i })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull() // not the ERROR_AI banner
    expect(autopsyMock).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /analyse another/i })).not.toBeNull()
  })

  it('a plain AI transport error still shows the error banner with Retry and no resting line', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockRejectedValue(new AutopsyAiError('AI request failed: offline'))
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    expect((await screen.findByRole('alert')).textContent).toContain('AI request failed: offline')
    expect(screen.getByRole('button', { name: /retry/i })).not.toBeNull()
    expect(screen.queryByText(RESTING)).toBeNull()
  })

  it('a schema error shows the marker line but not the resting line', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockRejectedValue(new AutopsySchemaError({ bad: true }))
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    expect(await screen.findByText(new RegExp(MARKER.replace('.', '\\.')))).not.toBeNull()
    expect(screen.queryByText(RESTING)).toBeNull()
  })

  it('the resting line disappears after Analyse another', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockRejectedValue(quotaError())
    render(<App />)
    submit('https://github.com/octocat/hello-world')
    await screen.findByText(RESTING)

    fireEvent.click(screen.getByRole('button', { name: /analyse another/i }))

    expect(screen.queryByText(RESTING)).toBeNull()
    expect(screen.getByLabelText(/repository url/i)).not.toBeNull()
  })

  it('the resting line does not carry over to the next analysis when it succeeds', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockRejectedValueOnce(quotaError()).mockResolvedValueOnce(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')
    await screen.findByText(RESTING)

    fireEvent.click(screen.getByRole('button', { name: /analyse another/i }))
    submit('https://github.com/octocat/hello-world')

    expect(await screen.findByText(/Neglect and dependency rot/)).not.toBeNull()
    expect(screen.queryByText(RESTING)).toBeNull()
  })
})

describe('App report headings by status', () => {
  async function reportText(): Promise<string> {
    const region = await screen.findByRole('region', { name: /^autopsy report/i })
    return region.textContent ?? ''
  }

  it('DEAD repo: CAUSE OF DEATH and RESURRECTION PLAN', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    const text = await reportText()
    expect(text).toContain('CAUSE OF DEATH')
    expect(text).toContain('RESURRECTION PLAN')
    expect(text).not.toContain('WHAT TO WATCH')
  })

  it('DYING repo keeps the autopsy headings', async () => {
    fetchMock.mockResolvedValue({ ...vitals, monthsSinceLastPush: 14 })
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    const text = await reportText()
    expect(text).toContain('CAUSE OF DEATH')
    expect(text).toContain('RESURRECTION PLAN')
  })

  it('ALIVE repo at 1 month: WHAT TO WATCH and CARE PLAN', async () => {
    fetchMock.mockResolvedValue({ ...vitals, monthsSinceLastPush: 1 })
    autopsyMock.mockResolvedValue({ ...report, severity: 'stable' })
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    const text = await reportText()
    expect(text).toContain('WHAT TO WATCH')
    expect(text).toContain('CARE PLAN')
    expect(text).not.toContain('CAUSE OF DEATH')
    expect(text).not.toContain('RESURRECTION PLAN')
  })

  it('hibernating repo at 7 months: WHAT TO WATCH and WAKE-UP PLAN', async () => {
    fetchMock.mockResolvedValue({ ...vitals, monthsSinceLastPush: 7 })
    autopsyMock.mockResolvedValue({ ...report, severity: 'stable' })
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    const text = await reportText()
    expect(text).toContain('WHAT TO WATCH')
    expect(text).toContain('WAKE-UP PLAN')
    expect(text).not.toContain('CARE PLAN')
    expect(text).not.toContain('CAUSE OF DEATH')
  })

  it('ALIVE fallback report uses the same headings and neutral wording', async () => {
    fetchMock.mockResolvedValue({ ...vitals, monthsSinceLastPush: 0 })
    autopsyMock.mockRejectedValue(new AutopsySchemaError({ bad: true }))
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    const text = await reportText()
    expect(text).toContain('the spirits are silent')
    expect(text).toContain('WHAT TO WATCH')
    expect(text).toContain('CARE PLAN')
    expect(text).toContain('pushed this month')
    expect(text).not.toMatch(/dead|death|abandon|\b0 months?\b/i)
  })

  it('hibernating fallback report uses WAKE-UP PLAN', async () => {
    fetchMock.mockResolvedValue({ ...vitals, monthsSinceLastPush: 7 })
    autopsyMock.mockRejectedValue(new AutopsySchemaError({ bad: true }))
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    const text = await reportText()
    expect(text).toContain('WHAT TO WATCH')
    expect(text).toContain('WAKE-UP PLAN')
    expect(text).not.toMatch(/dead|death|abandon/i)
  })
})

describe('App readme cleanup', () => {
  const BADGE = '[![CI](https://x/b.svg)](https://ci)'

  it('a markup-heavy README is shown cleaned and sent cleaned', async () => {
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockResolvedValue(
      '<p align="center"><img src="logo.png"></p>\n\n' +
        BADGE +
        '\n\n# Widget\n\nSee [the docs](https://docs.example) for more.',
    )
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    const pane = await screen.findByRole('region', { name: /readme text/i })
    const cleaned = 'Widget\n\nSee the docs for more.'
    expect(pane.textContent).toBe(cleaned)
    expect(autopsyMock.mock.calls[0][3]).toEqual({ status: 'available', truncated: false, text: cleaned })
  })

  it('a badges-only README shows the missing line and the report still appears', async () => {
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockResolvedValue(BADGE + '\n\n' + BADGE)
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    expect(screen.getAllByText('no readme was left with these remains.')).toHaveLength(1)
    expect(autopsyMock.mock.calls[0][3]).toEqual({ status: 'unavailable' })
  })

  it('cleaning happens before the 6000 limit', async () => {
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockResolvedValue('a'.repeat(5000) + '\n' + BADGE.repeat(90))
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    const pane = await screen.findByRole('region', { name: /readme text/i })
    expect(pane.textContent).toBe('a'.repeat(5000))
    expect(screen.queryByText(/cut at 6000 characters/)).toBeNull()
    expect(autopsyMock.mock.calls[0][3]).toMatchObject({ status: 'available', truncated: false })
  })

  it('the cache still works after cleaning', async () => {
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockResolvedValue(BADGE + '\n\n# Widget\n\nA tiny library.')
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    fireEvent.click(screen.getByRole('button', { name: /analyse another/i }))
    submit('https://github.com/Octocat/Hello-World')

    expect(await screen.findByText(/A tiny library\./)).not.toBeNull()
    expect(autopsyMock).toHaveBeenCalledTimes(2)
    expect(readmeMock).toHaveBeenCalledTimes(1)
  })
})

describe('App saved case files', () => {
  function openSample() {
    fireEvent.click(screen.getByRole('button', { name: /lanternworks\/lantern/ }))
  }

  it('IDLE shows the case list heading and the sample button', () => {
    render(<App />)

    expect(screen.getByRole('heading', { name: 'Saved case files' })).not.toBeNull()
    expect(screen.getByRole('button', { name: /lanternworks\/lantern/ })).not.toBeNull()
  })

  it('the submit button is still the only button matching /exhume/i', () => {
    render(<App />)

    expect(screen.getByRole('button', { name: /exhume/i })).not.toBeNull()
    const matching = screen
      .getAllByRole('button')
      .filter(
        (b) => /exhume/i.test(b.textContent ?? '') || /exhume/i.test(b.getAttribute('aria-label') ?? ''),
      )
    expect(matching).toHaveLength(1)
  })

  it('opening the sample shows it through the panels and makes no network or AI call', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network'))
    try {
      render(<App />)
      openSample()

      const label = screen.getByRole('note')
      expect(label.textContent).toContain('saved sample')
      expect(label.textContent).toContain('fictional repository')
      expect(screen.getByText('HIBERNATING')).not.toBeNull()
      expect(await screen.findByText(/Still breathing/)).not.toBeNull()
      expect(screen.getByText(/Purpose:/)).not.toBeNull()
      expect(screen.getByText(/WAKE-UP PLAN/)).not.toBeNull()
      const pane = screen.getByRole('region', { name: /readme text/i })
      expect(pane.textContent).toContain('lantern watch')
      expect(screen.getByText('saved excerpt')).not.toBeNull()
      const readme = screen.getByRole('region', { name: /readme excerpt/i })
      const githubLinks = Array.from(readme.querySelectorAll('a')).filter((a) =>
        (a.getAttribute('href') ?? '').includes('github.com'),
      )
      expect(githubLinks).toHaveLength(0)
      expect(screen.getByRole('button', { name: /analyse another/i })).not.toBeNull()

      expect(fetchMock).not.toHaveBeenCalled()
      expect(forksMock).not.toHaveBeenCalled()
      expect(readmeMock).not.toHaveBeenCalled()
      expect(autopsyMock).not.toHaveBeenCalled()
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      fetchSpy.mockRestore()
    }
  })

  it('no alert is shown after opening the sample', () => {
    render(<App />)
    openSample()

    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('the progress region is not shown for a sample', () => {
    render(<App />)
    openSample()

    expect(screen.queryByRole('region', { name: 'Progress' })).toBeNull()
  })

  it('Analyse another clears the label and shows the form and the list again', () => {
    render(<App />)
    openSample()
    fireEvent.click(screen.getByRole('button', { name: /analyse another/i }))

    expect(screen.queryByRole('note')).toBeNull()
    expect(screen.getByLabelText(/repository url/i)).not.toBeNull()
    expect(screen.getByRole('heading', { name: 'Saved case files' })).not.toBeNull()
  })

  it('a real analysis after a sample fetches live data, has no label and keeps the README link', async () => {
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockResolvedValue('# Widget\n\nA tiny library.')
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    openSample()
    fireEvent.click(screen.getByRole('button', { name: /analyse another/i }))
    submit('https://github.com/octocat/hello-world')

    expect(await screen.findByText(/Neglect and dependency rot/)).not.toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('note')).toBeNull()
    expect(screen.getByRole('link', { name: /original readme/i })).not.toBeNull()
    expect(screen.queryByText('saved excerpt')).toBeNull()
  })
})

describe('App open source showcase', () => {
  const SENTENCE = /Built with Kiro for Kiroween\. Fork it, add a case file, open a PR\./

  function expectBarAndFooter() {
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Project source on GitHub' })).not.toBeNull()
    expect(within(screen.getByRole('banner')).getByRole('button', { name: 'Add project' })).not.toBeNull()
    expect(screen.getByText(SENTENCE)).not.toBeNull()
    expect(screen.getByRole('link', { name: 'Contributing guide' })).not.toBeNull()
    expect(screen.getByRole('link', { name: 'Issues' })).not.toBeNull()
  }

  it('IDLE shows the bar and the footer', () => {
    render(<App />)

    expectBarAndFooter()
  })

  it('RESULTS still shows the bar and the footer', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    expectBarAndFooter()
  })

  it('ERROR_AI still shows the bar and the footer', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockRejectedValue(new AutopsyAiError('AI request failed: offline'))
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByRole('alert')
    expectBarAndFooter()
  })

  it('FALLBACK still shows the bar and the footer', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockRejectedValue(new AutopsySchemaError({ bad: true }))
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/the spirits are silent/)
    expectBarAndFooter()
  })

  it('the saved sample still shows the bar and the footer', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /lanternworks\/lantern/ }))

    expect(screen.getByRole('note')).not.toBeNull()
    expectBarAndFooter()
  })

  it('shows no star count and makes no star lookup', async () => {
    const { getStarCount } = await import('../src/github/stars')
    render(<App />)
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(vi.mocked(getStarCount)).not.toHaveBeenCalled()
    expect(document.querySelector('.star-count')).toBeNull()
  })

  it('every target=_blank link carries noopener and noreferrer', async () => {
    fetchMock.mockResolvedValue(vitals)
    readmeMock.mockResolvedValue('# Widget\n\nA tiny library.')
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByText(/Neglect and dependency rot/)
    const links = Array.from(document.querySelectorAll('a[target="_blank"]'))
    expect(links.length).toBeGreaterThan(0)
    for (const a of links) {
      expect(a.getAttribute('rel')).toContain('noopener')
      expect(a.getAttribute('rel')).toContain('noreferrer')
    }
  })

  it('the submit button is the only button matching /exhume/i', () => {
    render(<App />)

    const matching = screen.getAllByRole('button').filter((b) => /exhume/i.test(b.textContent ?? ''))
    expect(matching).toHaveLength(1)
  })
})

describe('App spec export', () => {
  const originalCreate = URL.createObjectURL
  const originalRevoke = URL.revokeObjectURL
  let clickSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:x') as unknown as typeof URL.createObjectURL
    URL.revokeObjectURL = vi.fn()
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    return () => {
      URL.createObjectURL = originalCreate
      URL.revokeObjectURL = originalRevoke
      clickSpy.mockRestore()
    }
  })

  const exportButtons = () => screen.queryByRole('region', { name: 'Export as Kiro spec' })

  it('is absent in IDLE', () => {
    render(<App />)
    expect(exportButtons()).toBeNull()
    expect(screen.queryByRole('button', { name: /export/i })).toBeNull()
  })

  it('is absent in ERROR_GITHUB', async () => {
    fetchMock.mockRejectedValue(new GitHubRateLimitError(new Date('2025-01-01T01:00:00Z')))
    render(<App />)
    submit('https://github.com/octocat/hello-world')
    await screen.findByRole('alert')
    expect(exportButtons()).toBeNull()
  })

  it('is absent in ERROR_AI', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockRejectedValue(new AutopsyAiError('AI request failed: offline'))
    render(<App />)
    submit('https://github.com/octocat/hello-world')
    await screen.findByRole('alert')
    expect(exportButtons()).toBeNull()
  })

  it('is present in RESULTS, and tasks export clicks one anchor with a status line', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')
    await screen.findByText(/Neglect and dependency rot/)
    expect(exportButtons()).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Export tasks.md' }))
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(screen.getByText('exported tasks.md.')).not.toBeNull()
  })

  it('each button once gives exactly two anchor clicks', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')
    await screen.findByText(/Neglect and dependency rot/)
    fireEvent.click(screen.getByRole('button', { name: 'Export requirements.md' }))
    fireEvent.click(screen.getByRole('button', { name: 'Export tasks.md' }))
    expect(clickSpy).toHaveBeenCalledTimes(2)
  })

  it('is present in FALLBACK', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockRejectedValue(new AutopsySchemaError({ bad: true }))
    render(<App />)
    submit('https://github.com/octocat/hello-world')
    await screen.findByText(/the spirits are silent/)
    expect(exportButtons()).not.toBeNull()
  })

  it('is present when a saved sample is open', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /lanternworks\/lantern/ }))
    expect(exportButtons()).not.toBeNull()
  })

  it('is removed after Analyse another, and only one button matches /exhume/i', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /lanternworks\/lantern/ }))
    fireEvent.click(screen.getByRole('button', { name: /analyse another/i }))
    expect(exportButtons()).toBeNull()
    const matching = screen.getAllByRole('button').filter((b) => /exhume/i.test(b.textContent ?? ''))
    expect(matching).toHaveLength(1)
  })
})

describe('App start screen', () => {
  const LIVE = 'magenta/magenta · live analysis'

  it('shows the value prop', () => {
    render(<App />)
    expect(screen.getByText('Paste a dead repo. Get an autopsy and a plan to bring it back.')).not.toBeNull()
  })

  it('shows the examples in IDLE and hides them after starting an analysis', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockResolvedValue(report)
    render(<App />)

    expect(screen.getByRole('heading', { name: 'Try an example' })).not.toBeNull()
    expect(screen.getByRole('button', { name: LIVE })).not.toBeNull()
    expect(screen.getByRole('button', { name: /lanternworks\/lantern/ })).not.toBeNull()

    submit('https://github.com/octocat/hello-world')
    await screen.findByText(/Neglect and dependency rot/)

    expect(screen.queryByRole('heading', { name: 'Try an example' })).toBeNull()
    expect(screen.queryByRole('button', { name: LIVE })).toBeNull()
    expect(screen.queryByRole('button', { name: /lanternworks\/lantern/ })).toBeNull()
  })

  it('the live button fills the URL input and starts an analysis of magenta/magenta', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    const input = screen.getByLabelText(/repository url/i) as HTMLInputElement

    fireEvent.click(screen.getByRole('button', { name: LIVE }))

    expect(input.value).toBe('https://github.com/magenta/magenta')
    expect(fetchMock).toHaveBeenCalledWith('magenta', 'magenta')
    await screen.findByText(/Neglect and dependency rot/)
  })

  it('exactly one button matches /exhume/i in IDLE', () => {
    render(<App />)
    const matching = screen.getAllByRole('button').filter((b) => /exhume/i.test(b.textContent ?? ''))
    expect(matching).toHaveLength(1)
  })
})

describe('App progress polish', () => {
  it('collapses the progress into a closed details after results and keeps it in the DOM', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')
    await screen.findByText(/Neglect and dependency rot/)

    const summary = screen.getByText('analysis complete')
    expect(summary.tagName).toBe('SUMMARY')
    const details = summary.closest('details')
    expect(details).not.toBeNull()
    expect(details?.open).toBe(false)
    expect(details?.contains(screen.getByRole('region', { name: 'Progress', hidden: true }))).toBe(true)
  })

  it('shows the full progress with a seconds counter while consulting', async () => {
    let resolve: (r: typeof report) => void = () => {}
    autopsyMock.mockReturnValue(new Promise<typeof report>((r) => (resolve = r)))
    fetchMock.mockResolvedValue(vitals)
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    const line = await screen.findByText(/consulting the spirits/)
    expect(line.closest('details')).toBeNull()
    expect(screen.queryByText('analysis complete')).toBeNull()
    expect(line.textContent).toContain('0s')

    await new Promise((r) => setTimeout(r, 1100))
    expect(screen.getByText(/consulting the spirits/).textContent).toContain('1s')

    resolve(report)
    await screen.findByText(/Neglect and dependency rot/)
    expect(screen.getByText('analysis complete')).not.toBeNull()
  })

  it('ERROR_AI shows the full progress lines without the summary', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockRejectedValue(new AutopsyAiError('AI request failed: offline'))
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    await screen.findByRole('alert')
    expect(screen.queryByText('analysis complete')).toBeNull()
    expect(screen.getByRole('region', { name: 'Progress' })).not.toBeNull()
  })
})

describe('App my crypt', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => localStorage.clear())

  const SAVED_AT = '2025-02-03T04:05:06.000Z'

  function makeEntry(n: number, overrides: Partial<CryptEntry> = {}): CryptEntry {
    return {
      id: `entry-${n}`,
      owner: 'octocat',
      repo: 'hello-world',
      savedAt: new Date(Date.parse(SAVED_AT) + n * 1000).toISOString(),
      note: '',
      vitals,
      forks: { status: 'skipped' },
      report,
      ...overrides,
    }
  }

  function seed(entries: CryptEntry[]) {
    localStorage.setItem(CRYPT_KEY, serializeCrypt(entries))
  }

  function stored(): { entries: CryptEntry[] } {
    return JSON.parse(localStorage.getItem(CRYPT_KEY) ?? '{"entries":[]}')
  }

  async function runToResults() {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')
    await screen.findByText(/Neglect and dependency rot/)
  }

  const saveButton = () => screen.queryByRole('button', { name: 'Save to my crypt' })

  it('saves from RESULTS with a note and lists it on the start screen', async () => {
    await runToResults()
    fireEvent.change(screen.getByLabelText(/note \(optional\)/i), { target: { value: 'worth saving' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save to my crypt' }))

    expect(screen.getByText('laid to rest in your crypt.')).not.toBeNull()
    expect(stored().entries).toHaveLength(1)
    expect(stored().entries[0].note).toBe('worth saving')

    fireEvent.click(screen.getByRole('button', { name: /analyse another/i }))
    expect(screen.getByText('My crypt')).not.toBeNull()
    expect(screen.getByText('stored in this browser only')).not.toBeNull()
    expect(
      screen.getByRole('button', { name: /^octocat\/hello-world · saved \d{4}-\d{2}-\d{2}$/ }),
    ).not.toBeNull()
  })

  it('saves from FALLBACK', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockRejectedValue(new AutopsySchemaError({ bad: true }))
    render(<App />)
    submit('https://github.com/octocat/hello-world')
    await screen.findByText(/the spirits are silent/)

    fireEvent.click(screen.getByRole('button', { name: 'Save to my crypt' }))

    expect(screen.getByText('laid to rest in your crypt.')).not.toBeNull()
    expect(stored().entries).toHaveLength(1)
  })

  it('has no Save button when the saved sample is open', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /lanternworks\/lantern/ }))

    expect(screen.getByRole('note')).not.toBeNull()
    expect(saveButton()).toBeNull()
  })

  it('saving leaves exactly one report on screen, and none after Analyse another', async () => {
    await runToResults()
    fireEvent.click(screen.getByRole('button', { name: 'Save to my crypt' }))
    expect(screen.getAllByRole('region', { name: /^autopsy report/i })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /analyse another/i }))
    expect(screen.queryAllByRole('region', { name: /^autopsy report/i })).toHaveLength(0)
  })

  it('opening a crypt entry shows it from storage and makes no network or AI call', async () => {
    await runToResults()
    fireEvent.click(screen.getByRole('button', { name: 'Save to my crypt' }))
    fireEvent.click(screen.getByRole('button', { name: /analyse another/i }))
    const counts = [fetchMock, forksMock, readmeMock, autopsyMock].map((m) => m.mock.calls.length)

    fireEvent.click(screen.getByRole('button', { name: /^octocat\/hello-world · saved / }))

    expect(screen.getByText(/saved in your crypt/)).not.toBeNull()
    expect(screen.getByText('831')).not.toBeNull()
    const regions = await screen.findAllByRole('region', { name: /^autopsy report/i })
    expect(regions).toHaveLength(1)
    expect(regions[0].textContent ?? '').toContain('Neglect and dependency rot')
    expect(screen.queryByRole('region', { name: /readme/i })).toBeNull()
    expect(saveButton()).toBeNull()
    expect([fetchMock, forksMock, readmeMock, autopsyMock].map((m) => m.mock.calls.length)).toEqual(counts)
  })

  it('edits a note and shows and stores the new text', () => {
    seed([makeEntry(1, { note: 'old note' })])
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Edit note octocat/hello-world' }))
    fireEvent.change(screen.getByLabelText('Note for octocat/hello-world'), {
      target: { value: 'new note' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }))

    expect(screen.getByText('new note')).not.toBeNull()
    expect(screen.queryByText('old note')).toBeNull()
    expect(stored().entries[0].note).toBe('new note')
  })

  it('deletes an entry from the list and from storage', () => {
    seed([makeEntry(1), makeEntry(2, { owner: 'alice', repo: 'widget' })])
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Delete alice/widget' }))

    expect(screen.queryByRole('button', { name: /^alice\/widget · saved / })).toBeNull()
    expect(screen.getByRole('button', { name: /^octocat\/hello-world · saved / })).not.toBeNull()
    expect(stored().entries.map((e) => e.id)).toEqual(['entry-1'])
  })

  it('Export my crypt triggers exactly one download', () => {
    const originalCreate = URL.createObjectURL
    const originalRevoke = URL.revokeObjectURL
    URL.createObjectURL = vi.fn(() => 'blob:x') as unknown as typeof URL.createObjectURL
    URL.revokeObjectURL = vi.fn()
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
      seed([makeEntry(1)])
      render(<App />)
      fireEvent.click(screen.getByRole('button', { name: 'Export my crypt' }))
      expect(clickSpy).toHaveBeenCalledTimes(1)
    } finally {
      URL.createObjectURL = originalCreate
      URL.revokeObjectURL = originalRevoke
      clickSpy.mockRestore()
    }
  })

  it('a full crypt shows the full line and keeps 20 entries', async () => {
    seed(Array.from({ length: 20 }, (_, i) => makeEntry(i + 1)))
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')
    await screen.findByText(/Neglect and dependency rot/)

    fireEvent.click(screen.getByRole('button', { name: 'Save to my crypt' }))

    expect(screen.getByText('your crypt is full (20 of 20). delete an entry first.')).not.toBeNull()
    expect(stored().entries).toHaveLength(20)
  })

  it('ignores a corrupt stored value and still analyses', async () => {
    localStorage.setItem(CRYPT_KEY, '{nope')
    render(<App />)
    expect(screen.queryByText('My crypt')).toBeNull()

    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockResolvedValue(report)
    submit('https://github.com/octocat/hello-world')

    expect(await screen.findByText(/Neglect and dependency rot/)).not.toBeNull()
  })

  it('unavailable storage shows the line and analysis still works', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage')
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('denied')
      },
    })
    try {
      render(<App />)
      expect(screen.getByText('this browser will not keep a crypt; the app still works.')).not.toBeNull()

      fetchMock.mockResolvedValue(vitals)
      autopsyMock.mockResolvedValue(report)
      submit('https://github.com/octocat/hello-world')

      expect(await screen.findByText(/Neglect and dependency rot/)).not.toBeNull()
    } finally {
      if (original) Object.defineProperty(window, 'localStorage', original)
      else delete (window as unknown as Record<string, unknown>).localStorage
    }
  })

  it('exactly one button matches /exhume/i in IDLE with entries present', () => {
    seed([makeEntry(1), makeEntry(2)])
    render(<App />)

    const matching = screen.getAllByRole('button').filter((b) => /exhume/i.test(b.textContent ?? ''))
    expect(matching).toHaveLength(1)
  })
})

describe('App crypt advisor', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => localStorage.clear())

  function entry(n: number): CryptEntry {
    return {
      id: `adv-${n}`,
      owner: 'octocat',
      repo: `repo-${n}`,
      savedAt: new Date(Date.parse('2025-02-03T04:05:06.000Z') + n * 1000).toISOString(),
      note: '',
      vitals,
      forks: { status: 'skipped' },
      report,
    }
  }

  function seed(entries: CryptEntry[]) {
    localStorage.setItem(CRYPT_KEY, serializeCrypt(entries))
  }

  it('shows the advisor in IDLE with 2 entries', () => {
    seed([entry(1), entry(2)])
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Ask about my crypt' })).not.toBeNull()
  })

  it('hides the advisor with 1 entry', () => {
    seed([entry(1)])
    render(<App />)
    expect(screen.queryByText('Ask about my crypt')).toBeNull()
  })

  it('keeps exactly one button matching /exhume/i with 2 entries present', () => {
    seed([entry(1), entry(2)])
    render(<App />)
    const matching = screen.getAllByRole('button').filter((b) => /exhume/i.test(b.textContent ?? ''))
    expect(matching).toHaveLength(1)
  })
})

describe('App projects', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => localStorage.clear())

  const PROJECTS_KEY = 'exhume.projects.v1'

  function entry(n: number): CryptEntry {
    return {
      id: `proj-${n}`,
      owner: 'octocat',
      repo: `repo-${n}`,
      savedAt: new Date(Date.parse('2025-02-03T04:05:06.000Z') + n * 1000).toISOString(),
      note: '',
      vitals,
      forks: { status: 'skipped' },
      report,
    }
  }

  function seed(entries: CryptEntry[]) {
    localStorage.setItem(CRYPT_KEY, serializeCrypt(entries))
  }

  function createProject(name: string, idea: string) {
    fireEvent.click(screen.getByRole('button', { name: 'Add project' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: name } })
    fireEvent.change(screen.getByLabelText('Idea'), { target: { value: idea } })
    fireEvent.click(screen.getByRole('button', { name: 'Save project' }))
  }

  it('shows the Projects heading, the header Add project and New project on the projects page with an empty crypt', () => {
    window.location.hash = '#/projects'
    render(<App />)

    expect(screen.getByRole('heading', { name: 'Projects' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Add project' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'New project' })).not.toBeNull()
  })

  it('the home page has no Projects panel', () => {
    render(<App />)

    expect(screen.queryByRole('heading', { name: 'Projects' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'New project' })).toBeNull()
  })

  it('creating a project lists it and stores it', () => {
    window.location.hash = '#/projects'
    render(<App />)
    createProject('Lantern revival', 'Combine the lantern forks into one tool.')

    expect(screen.getByText('Lantern revival')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Open project Lantern revival' })).not.toBeNull()
    expect(localStorage.getItem(PROJECTS_KEY) ?? '').toContain('Lantern revival')
  })

  it('adds two crypt entries to a project and enables the Ask button', () => {
    seed([entry(1), entry(2)])
    window.location.hash = '#/projects'
    render(<App />)
    createProject('Pair', 'Merge both repos into one.')
    fireEvent.click(screen.getByRole('button', { name: 'Open project Pair' }))

    const offer = () => within(screen.getByRole('group', { name: 'Add repos from your crypt' }))
    expect(offer().getAllByRole('checkbox')).toHaveLength(2)
    const ask = screen.getByRole('button', { name: 'Ask the crypt about this project' }) as HTMLButtonElement
    expect(ask.disabled).toBe(true)

    fireEvent.click(offer().getAllByRole('checkbox')[0])
    fireEvent.click(offer().getAllByRole('checkbox')[0])

    expect(screen.getAllByRole('button', { name: /remove .* from project/i })).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Remove octocat/repo-1 from project' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Remove octocat/repo-2 from project' })).not.toBeNull()
    expect(
      (screen.getByRole('button', { name: 'Ask the crypt about this project' }) as HTMLButtonElement).disabled,
    ).toBe(false)
  })

  it('adds a repo by URL with an empty crypt: one autopsy, project updated, crypt untouched', async () => {
    fetchMock.mockResolvedValue(vitals)
    forksMock.mockResolvedValue([])
    autopsyMock.mockResolvedValue(report)
    window.location.hash = '#/projects'
    render(<App />)
    createProject('Hello', 'Revive hello-world as a library.')
    fireEvent.click(screen.getByRole('button', { name: 'Open project Hello' }))

    fireEvent.change(screen.getByLabelText('GitHub repo URL'), {
      target: { value: 'https://github.com/octocat/hello-world' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add repo' }))

    const step = await screen.findByRole('heading', { name: /^1\. Repos \(1 of 10\)/ })
    expect(step).not.toBeNull()
    expect(
      within(step.closest('section') as HTMLElement).getByText('octocat/hello-world'),
    ).not.toBeNull()
    expect(autopsyMock).toHaveBeenCalledTimes(1)

    const crypt = localStorage.getItem(CRYPT_KEY)
    expect(crypt === null || JSON.parse(crypt).length === 0).toBe(true)
    const stored = JSON.parse(localStorage.getItem(PROJECTS_KEY) ?? '{}').projects
    expect(stored).toHaveLength(1)
    expect(stored[0].repos).toHaveLength(1)

    goTo('#/')
    const matching = screen.getAllByRole('button').filter((b) => /exhume/i.test(b.textContent ?? ''))
    expect(matching).toHaveLength(1)
  })

  it('the panel is absent once an analysis starts', () => {
    fetchMock.mockReturnValue(new Promise(() => {}))
    render(<App />)
    submit('https://github.com/octocat/hello-world')

    expect(screen.queryByRole('heading', { name: 'Projects' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'New project' })).toBeNull()
  })

  it('exactly one button matches /exhume/i in IDLE', () => {
    render(<App />)
    const matching = screen.getAllByRole('button').filter((b) => /exhume/i.test(b.textContent ?? ''))
    expect(matching).toHaveLength(1)
  })

  it('no button matches /export/i in IDLE with an empty crypt', () => {
    render(<App />)
    const matching = screen.getAllByRole('button').filter((b) => /export/i.test(b.textContent ?? ''))
    expect(matching).toHaveLength(0)
  })
})

describe('App site header', () => {
  it('shows one header with the title link, Projects, Add project and the GitHub icon, and the footer keeps the links', () => {
    render(<App />)
    const headers = screen.getAllByRole('banner')
    expect(headers).toHaveLength(1)
    const header = headers[0]
    expect(within(header).getByRole('heading', { level: 1, name: 'EXHUME' })).not.toBeNull()
    expect(within(header).getByRole('button', { name: 'Add project' })).not.toBeNull()
    expect(within(header).getAllByRole('link')).toHaveLength(3)
    expect(within(header).getByRole('link', { name: 'EXHUME' }).getAttribute('href')).toBe('#/')
    expect(within(header).getByRole('link', { name: 'Projects' }).getAttribute('href')).toBe('#/projects')
    expect(within(header).getByRole('link', { name: 'Project source on GitHub' })).not.toBeNull()
    expect(header.textContent).not.toMatch(/star|open source|apache|contributing|issues|license/i)
    const footer = screen.getByRole('contentinfo')
    for (const name of ['Contributing guide', 'Issues', 'License']) {
      expect(within(footer).getByRole('link', { name })).not.toBeNull()
    }
  })

  it('Add project opens the create form on the projects page', () => {
    window.location.hash = '#/projects'
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Add project' }))
    expect(screen.getByLabelText('Name')).not.toBeNull()
    expect(document.activeElement).toBe(screen.getByLabelText('Name'))
  })

  it('Add project from a results screen opens the form on the projects page and keeps the analysis', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')
    await screen.findByText(/Neglect and dependency rot/)

    fireEvent.click(screen.getByRole('button', { name: 'Add project' }))

    expect(window.location.hash).toBe('#/projects')
    expect(screen.getByLabelText('Name')).not.toBeNull()
    expect(screen.queryByLabelText(/repository url/i)).toBeNull()

    fireEvent.click(screen.getByRole('link', { name: 'Back to start' }))
    goTo('#/')
    expect(screen.getByText(/Neglect and dependency rot/)).not.toBeNull()
  })

  it('keeps the header on a saved sample', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /lanternworks\/lantern/ }))
    expect(within(screen.getByRole('banner')).getByRole('button', { name: 'Add project' })).not.toBeNull()
  })

  it('exactly one button matches /exhume/i with the new header', () => {
    render(<App />)
    const matching = screen.getAllByRole('button').filter((b) => /exhume/i.test(b.textContent ?? ''))
    expect(matching).toHaveLength(1)
  })
})

describe('App routing', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => localStorage.clear())

  it('shows the home page for the empty hash and every other hash', () => {
    window.location.hash = '#/other'
    render(<App />)
    expect(screen.getByLabelText(/repository url/i)).not.toBeNull()
    expect(screen.queryByRole('heading', { name: 'Projects' })).toBeNull()
  })

  it('shows the projects page for #/projects: heading, Back to start, New project, no analysis form', () => {
    window.location.hash = '#/projects'
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Projects' })).not.toBeNull()
    expect(screen.getByRole('link', { name: 'Back to start' }).getAttribute('href')).toBe('#/')
    expect(screen.getByRole('button', { name: 'New project' })).not.toBeNull()
    expect(screen.queryByLabelText(/repository url/i)).toBeNull()
    expect(screen.getByRole('contentinfo')).not.toBeNull()
  })

  it('Add project from the home page sets the hash and opens the new-project form', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Add project' }))
    expect(window.location.hash).toBe('#/projects')
    expect(screen.getByLabelText('Name')).not.toBeNull()
    expect(document.activeElement).toBe(screen.getByLabelText('Name'))
  })

  it('a hashchange event switches pages and Back to start returns home', () => {
    render(<App />)
    goTo('#/projects')
    expect(screen.getByRole('heading', { name: 'Projects' })).not.toBeNull()
    goTo('#/')
    expect(screen.queryByRole('heading', { name: 'Projects' })).toBeNull()
    expect(screen.getByLabelText(/repository url/i)).not.toBeNull()
  })

  it('keeps the analysis result across a visit to the projects page', async () => {
    fetchMock.mockResolvedValue(vitals)
    autopsyMock.mockResolvedValue(report)
    render(<App />)
    submit('https://github.com/octocat/hello-world')
    await screen.findByText(/Neglect and dependency rot/)

    goTo('#/projects')
    expect(screen.queryByText(/Neglect and dependency rot/)).toBeNull()
    goTo('#/')
    expect(screen.getByText(/Neglect and dependency rot/)).not.toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('moves focus to the Projects heading on entering, without scrolling under reduced motion', () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    render(<App />)
    goTo('#/projects')
    const heading = screen.getByRole('heading', { name: 'Projects' })
    expect(heading.getAttribute('tabindex')).toBe('-1')
    expect(document.activeElement).toBe(heading)
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
    focus.mockRestore()
  })

  it('does not move focus on the initial home load', () => {
    render(<App />)
    expect(document.activeElement).toBe(document.body)
  })

  it('removes the hashchange listener on unmount', () => {
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    const { unmount } = render(<App />)
    const added = add.mock.calls.find((c) => c[0] === 'hashchange')
    expect(added).toBeDefined()
    unmount()
    expect(remove).toHaveBeenCalledWith('hashchange', added?.[1])
    add.mockRestore()
    remove.mockRestore()
  })
})