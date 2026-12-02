import type { CaseFile } from '../lib/caseFile'
import { CaseFileList } from './CaseFileList'
import { LIVE_EXAMPLE_LABEL } from './examples'

interface ExampleRowProps {
  cases: CaseFile[]
  onOpenCase: (c: CaseFile) => void
  onLiveExample: () => void
}

export function ExampleRow({ cases, onOpenCase, onLiveExample }: ExampleRowProps) {
  return (
    <section className="examples" aria-labelledby="examples-title">
      <h2 id="examples-title">Try an example</h2>
      <button type="button" className="example-live" onClick={onLiveExample}>
        {LIVE_EXAMPLE_LABEL}
      </button>
      <CaseFileList cases={cases} onOpen={onOpenCase} />
    </section>
  )
}
