import { CONTRIBUTING_URL, ISSUES_URL, LICENSE_URL } from '../lib/project'
import { ProjectBar } from './ProjectBar'

type Props = { loadStars?: () => Promise<number | null> }

/** The one header: the title on the left, the project links on the right. */
export function SiteHeader({ loadStars }: Props) {
  return (
    <header className="site-header">
      <h1>EXHUME</h1>
      <nav className="site-nav" aria-label="Project links">
        <ProjectBar loadStars={loadStars} />
        <a href={CONTRIBUTING_URL} target="_blank" rel="noopener noreferrer">
          Contributing guide
        </a>
        <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
          Issues
        </a>
        <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer">
          License
        </a>
      </nav>
    </header>
  )
}