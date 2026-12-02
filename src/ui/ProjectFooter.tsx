import { CONTRIBUTING_URL, ISSUES_URL, LICENSE_URL } from '../lib/project'

export function ProjectFooter() {
  return (
    <footer className="project-footer">
      <p>
        Built with Kiro for Kiroween. Fork it, add a case file, open a PR.{' '}
        <a href={CONTRIBUTING_URL} target="_blank" rel="noopener noreferrer">
          Contributing guide
        </a>{' '}
        ·{' '}
        <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
          Issues
        </a>{' '}
        ·{' '}
        <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer">
          License
        </a>
      </p>
    </footer>
  )
}