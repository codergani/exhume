import { CONTRIBUTING_URL, ISSUES_URL } from '../lib/project'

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
        </a>
      </p>
    </footer>
  )
}
