import { REPO_API_URL } from '../lib/project'

let cached: Promise<number | null> | null = null

async function loadStarCount(): Promise<number | null> {
  try {
    const res = await fetch(REPO_API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
    })
    if (!res.ok) return null
    const body = (await res.json()) as { stargazers_count?: unknown } | null
    const n = body?.stargazers_count
    return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null
  } catch {
    return null
  }
}

/** Returns the repository star count, or null on any failure. One request per page load; failures are cached too. */
export function getStarCount(): Promise<number | null> {
  if (cached === null) cached = loadStarCount()
  return cached
}

/** Test-only: clears the cached promise. */
export function resetStarCountCache(): void {
  cached = null
}
