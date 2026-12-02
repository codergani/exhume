import { useEffect, useState } from 'react'
import { getStarCount } from '../github/stars'
import { LICENSE_NAME, REPO_URL } from '../lib/project'

type Props = { loadStars?: () => Promise<number | null> }

export function ProjectBar({ loadStars: loadStarsProp }: Props) {
  const loadStars = loadStarsProp ?? getStarCount
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    loadStars()
      .then((n) => {
        if (alive) setCount(n)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
    // Load once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="project-bar">
      <span>{`Open source · ${LICENSE_NAME}`}</span>
      <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
        ★ Star on GitHub
      </a>
      {typeof count === 'number' && (
        <span className="star-count" aria-label={`${count} stars on GitHub`}>
          {`★ ${count}`}
        </span>
      )}
    </div>
  )
}
