import { describe, it, expect, vi, afterEach } from 'vitest'
import { fetchDepRot } from '../src/github/deps'
import { describeDepRot } from '../src/lib/depRot'
import { GitHubRateLimitError } from '../src/errors'

const GH = 'https://api.github.com/repos/o/r/contents/package.json'

function res(status: number, body: string) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    headers: new Headers(),
    text: () => Promise.resolve(body),
    json: () => Promise.resolve(JSON.parse(body)),
  }
}

function stubFetch(pkg: string | null, registry: (url: string) => Promise<unknown>) {
  const fn = vi.fn((url: string) => {
    if (url === GH) return Promise.resolve(pkg === null ? res(404, '') : res(200, pkg))
    return registry(url)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

const latest = (v: string) => Promise.resolve(res(200, JSON.stringify({ version: v })))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('fetchDepRot', () => {
  it('reports outdated dependencies and calls the registry once per dependency', async () => {
    const pkg = JSON.stringify({
      name: 'demo',
      dependencies: { alpha: '^1.0.0', beta: '^2.0.0' },
      devDependencies: { gamma: '^3.0.0' },
    })
    const fn = stubFetch(pkg, (url) =>
      latest(url.includes('alpha') ? '4.0.0' : url.includes('beta') ? '3.1.0' : '3.5.0'),
    )
    const r = await fetchDepRot('o', 'r')
    expect(r.packageName).toBe('demo')
    expect(r.dependenciesChecked).toBe(3)
    expect(r.outdatedDeps).toEqual([
      { name: 'alpha', current: '^1.0.0', latest: '4.0.0', majorsBehind: 3 },
      { name: 'beta', current: '^2.0.0', latest: '3.1.0', majorsBehind: 1 },
    ])
    const urls = fn.mock.calls.map((c) => c[0]).filter((u) => u !== GH)
    expect(urls).toEqual([
      'https://registry.npmjs.org/alpha/latest',
      'https://registry.npmjs.org/beta/latest',
      'https://registry.npmjs.org/gamma/latest',
    ])
  })

  it('makes at most 15 registry calls', async () => {
    const dependencies: Record<string, string> = {}
    for (let i = 0; i < 20; i++) dependencies[`dep${i}`] = '^1.0.0'
    const fn = stubFetch(JSON.stringify({ dependencies }), () => latest('1.0.0'))
    await fetchDepRot('o', 'r')
    expect(fn.mock.calls.filter((c) => c[0] !== GH)).toHaveLength(15)
  })

  it('uses scoped names as is', async () => {
    const fn = stubFetch(JSON.stringify({ dependencies: { '@types/node': '^18.0.0' } }), () => latest('22.0.0'))
    await fetchDepRot('o', 'r')
    expect(fn).toHaveBeenCalledWith('https://registry.npmjs.org/@types/node/latest', expect.anything())
  })

  it('skips with a definite answer when there is no package.json', async () => {
    const fn = stubFetch(null, () => latest('1.0.0'))
    const r = await fetchDepRot('o', 'r')
    expect(r.skipped).toBe(true)
    expect(r.skipReason).toBe('no package.json at the root; nothing to measure')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('skips when there are no registry dependencies', async () => {
    const fn = stubFetch(JSON.stringify({ dependencies: { local: 'file:../x' } }), () => latest('1.0.0'))
    const r = await fetchDepRot('o', 'r')
    expect(r.skipped).toBe(true)
    expect(r.skipReason).toBe('no registry dependencies to measure')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('throws on invalid JSON and on non-object JSON', async () => {
    stubFetch('{nope', () => latest('1.0.0'))
    await expect(fetchDepRot('o', 'r')).rejects.toThrow('package.json could not be read')
    stubFetch('[1]', () => latest('1.0.0'))
    await expect(fetchDepRot('o', 'r')).rejects.toThrow('package.json could not be read')
  })

  it('drops a dependency whose lookup fails; the rest are still reported', async () => {
    const pkg = JSON.stringify({ dependencies: { a: '^1.0.0', b: '^1.0.0' } })
    stubFetch(pkg, (url) => (url.includes('/b/') ? Promise.resolve(res(500, '')) : latest('2.0.0')))
    const r = await fetchDepRot('o', 'r')
    expect(r.skipped).toBe(false)
    expect(r.dependenciesChecked).toBe(1)
    expect(r.outdatedDeps.map((d) => d.name)).toEqual(['a'])
  })

  it('one package failing among five: the report covers the four that answered', async () => {
    const pkg = JSON.stringify({
      dependencies: { a: '^1.0.0', b: '^1.0.0', c: '^1.0.0', d: '^2.0.0', e: '^3.0.0' },
    })
    const fn = stubFetch(pkg, (url) => {
      if (url.includes('/c/')) return Promise.reject(new Error('network down'))
      if (url.includes('/a/')) return latest('4.0.0') // 3 majors behind
      if (url.includes('/b/')) return latest('2.1.0') // 1 major behind
      return latest(url.includes('/d/') ? '2.9.0' : '3.0.1') // current
    })
    const r = await fetchDepRot('o', 'r')
    expect(fn.mock.calls.filter((c) => c[0] !== GH)).toHaveLength(5)
    expect(r.dependenciesChecked).toBe(4)
    expect(r.outdatedDeps.map((d) => [d.name, d.majorsBehind])).toEqual([
      ['a', 3],
      ['b', 1],
    ])
    expect(describeDepRot(r)).toBe('  dependency rot: 2 of 4 checked are behind, up to 3 majors')
  })

  it('drops failures of every kind (500, rejected fetch, missing version, bad JSON)', async () => {
    const pkg = JSON.stringify({
      dependencies: { ok: '^1.0.0', http: '^1.0.0', net: '^1.0.0', nover: '^1.0.0', badjson: '^1.0.0' },
    })
    stubFetch(pkg, (url) => {
      if (url.includes('/http/')) return Promise.resolve(res(500, ''))
      if (url.includes('/net/')) return Promise.reject(new Error('offline'))
      if (url.includes('/nover/')) return Promise.resolve(res(200, '{}'))
      if (url.includes('/badjson/')) return Promise.resolve(res(200, '{nope'))
      return latest('1.2.0')
    })
    const r = await fetchDepRot('o', 'r')
    expect(r.dependenciesChecked).toBe(1)
    expect(r.outdatedDeps).toEqual([])
  })

  it('all lookups failing throws, so the caller skips the whole step', async () => {
    const pkg = JSON.stringify({ dependencies: { a: '^1.0.0', b: '^2.0.0', c: '^3.0.0' } })
    stubFetch(pkg, (url) =>
      url.includes('/a/') ? Promise.resolve(res(503, '')) : Promise.reject(new Error('offline')),
    )
    await expect(fetchDepRot('o', 'r')).rejects.toThrow('no registry lookup answered')
  })

  it('none behind: every answering package is current', async () => {
    const pkg = JSON.stringify({ dependencies: { a: '^1.0.0', b: '~2.3.0', c: '>=3.0.0' } })
    stubFetch(pkg, (url) =>
      latest(url.includes('/a/') ? '1.9.9' : url.includes('/b/') ? '2.7.0' : '3.0.0'),
    )
    const r = await fetchDepRot('o', 'r')
    expect(r.skipped).toBe(false)
    expect(r.dependenciesChecked).toBe(3)
    expect(r.outdatedDeps).toEqual([])
    expect(describeDepRot(r)).toBe('  dependency rot: none of 3 checked are behind')
  })

  it('a timed-out lookup is dropped while the others are reported', async () => {
    vi.useFakeTimers()
    const pkg = JSON.stringify({ dependencies: { slow: '^1.0.0', fast: '^1.0.0' } })
    const fn = vi.fn((url: string, init?: { signal?: AbortSignal }) => {
      if (url === GH) return Promise.resolve(res(200, pkg))
      if (url.includes('/fast/')) return latest('3.0.0')
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      })
    })
    vi.stubGlobal('fetch', fn)
    const pending = fetchDepRot('o', 'r')
    await vi.advanceTimersByTimeAsync(8000)
    const r = await pending
    expect(r.dependenciesChecked).toBe(1)
    expect(r.outdatedDeps).toEqual([{ name: 'fast', current: '^1.0.0', latest: '3.0.0', majorsBehind: 2 }])
  })

  it('throws when the registry reply has no version', async () => {
    stubFetch(JSON.stringify({ dependencies: { a: '^1.0.0' } }), () => Promise.resolve(res(200, '{}')))
    await expect(fetchDepRot('o', 'r')).rejects.toThrow()
  })

  it('throws when a registry call times out after 8000 ms', async () => {
    vi.useFakeTimers()
    const pkg = JSON.stringify({ dependencies: { a: '^1.0.0' } })
    // The registry request never resolves and rejects when aborted.
    const fn = vi.fn((url: string, init?: { signal?: AbortSignal }) => {
      if (url === GH) return Promise.resolve(res(200, pkg))
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      })
    })
    vi.stubGlobal('fetch', fn)
    const outcome = fetchDepRot('o', 'r').catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(8000)
    expect(await outcome).toBeInstanceOf(Error)
  })

  it('propagates a GitHub rate limit', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res(429, '')))
    await expect(fetchDepRot('o', 'r')).rejects.toBeInstanceOf(GitHubRateLimitError)
  })
})
