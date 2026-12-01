import { useState } from 'react'
import { buildRequirementsMd, buildTasksMd } from '../lib/specExport'
import type { ExportInput } from '../lib/specExport'
import { downloadTextFile } from './download'

interface ExportButtonsProps {
  input: ExportInput
  download?: (name: string, content: string) => void
}

export function ExportButtons({ input, download = downloadTextFile }: ExportButtonsProps) {
  const [last, setLast] = useState<string | null>(null)

  function run(name: 'requirements.md' | 'tasks.md') {
    const content = name === 'requirements.md' ? buildRequirementsMd(input) : buildTasksMd(input)
    download(name, content)
    setLast(name)
  }

  return (
    <section className="export" aria-label="Export as Kiro spec">
      <button type="button" onClick={() => run('requirements.md')}>
        Export requirements.md
      </button>
      <button type="button" onClick={() => run('tasks.md')}>
        Export tasks.md
      </button>
      {last && (
        <p role="status" className="export-note">
          {`exported ${last}.`}
        </p>
      )}
    </section>
  )
}
