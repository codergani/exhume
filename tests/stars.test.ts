import { describe, it, expect, vi, beforeEach } from 'vitest'
import { getStarCount, resetStarCountCache } from '../src/github/stars'

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    json: () => Promise.resolve(body),
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

beforeEach(() => {
  vi.unstubAllGlobals()
  resetStarCountCache()
})

describe('getStarCount', () => {
  it('returns the count on success', async () => {
    mockFetch(200, { stargazers_count: 1234 })
    expect(await getStarCount()).toBe(1234)
  })

  it('requests the repo API URL with only the Accept header', async () => {
    const fn = mockFetch(200, { stargazers_count: 1 })
    await getStarCount()

    const [url, init] = fn.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.github.com/repos/codergani/exhume')
    expect(init.headers).toEqual({ Accept: 'application/vnd.github+json' })
  })

  it.each([403, 429, 500])('returns null on status %i', async (status) => {
    mockFetch(status, { stargazers_count: 5 })
    expect(await getStarCount()).toBeNull()
  })

  it('returns null when fetch rejects', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    expect(await getStarCount()).toBeNull()
  })

  it('returns null when json() throws', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.reject(new SyntaxError('bad json')),
      }),
    )
    expect(await getStarCount()).toBeNull()
  })

  it.each([
    ['missing', {}],
    ['fractional', { stargazers_count: 1.5 }],
    ['negative', { stargazers_count: -1 }],
    ['string', { stargazers_count: '12' }],
  ])('returns null for a %s stargazers_count', async (_name, body) => {
    mockFetch(200, body)
    expect(await getStarCount()).toBeNull()
  })

  it('makes one fetch for two sequential calls', async () => {
    const fn = mockFetch(200, { stargazers_count: 7 })
    expect(await getStarCount()).toBe(7)
    expect(await getStarCount()).toBe(7)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('makes one fetch for two concurrent calls', async () => {
    const fn = mockFetch(200, { stargazers_count: 7 })
    const [a, b] = await Promise.all([getStarCount(), getStarCount()])
    expect(a).toBe(7)
    expect(a).toEqual(b)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('caches a failure', async () => {
    const fn = mockFetch(500, {})
    expect(await getStarCount()).toBeNull()
    expect(await getStarCount()).toBeNull()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('resetStarCountCache allows a new fetch', async () => {
    const fn = mockFetch(200, { stargazers_count: 3 })
    await getStarCount()
    resetStarCountCache()
    await getStarCount()
    expect(fn).toHaveBeenCalledTimes(2)
  })
})
