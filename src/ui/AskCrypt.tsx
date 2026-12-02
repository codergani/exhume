import { useEffect, useRef, useState } from 'react'
import type { CryptEntry } from '../lib/crypt'
import { askAboutCrypt } from '../ai/provider'
import {
  ADVISOR_MAX,
  QUESTION_MAX,
  buildAdvisorPayload,
  canAsk,
  formatAdvisorLines,
  toggleSelection,
  validateAsk,
} from '../lib/advisor'
import type { AdvisorAnswer, AdvisorPayload } from '../lib/advisor'

interface AskCryptProps {
  entries: CryptEntry[]
  ask?: (payload: AdvisorPayload) => Promise<AdvisorAnswer>
}

const QUOTA_LINE = 'the spirits are resting for today; ask again tomorrow.'
const RIDDLES_LINE = 'the oracle answered in riddles; try a plainer question.'
const GENERIC_LINE = 'the crypt did not answer; try again in a moment.'

function errorLine(err: unknown): string {
  if ((err as { quotaExhausted?: unknown } | null)?.quotaExhausted === true) return QUOTA_LINE
  if (err instanceof Error && err.message === 'the oracle answered in riddles') return RIDDLES_LINE
  return GENERIC_LINE
}

export function AskCrypt({ entries, ask }: AskCryptProps) {
  const [selected, setSelected] = useState<string[]>([])
  const [question, setQuestion] = useState('')
  const [running, setRunning] = useState(false)
  const [answer, setAnswer] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Increments on every ask, every change and on unmount; a response with an old id is dropped.
  const requestRef = useRef(0)

  useEffect(() => {
    const request = requestRef
    return () => {
      request.current++
    }
  }, [])

  if (!canAsk(entries)) return null

  // Ids that no longer exist in the crypt are dropped, the order chosen is kept.
  const chosen = selected
    .map((id) => entries.find((e) => e.id === id))
    .filter((e): e is CryptEntry => e !== undefined)
  const chosenIds = chosen.map((e) => e.id)
  const full = chosenIds.length >= ADVISOR_MAX
  const reason = validateAsk(chosenIds.length, question)

  function invalidate() {
    requestRef.current++
    setRunning(false)
    setAnswer(null)
    setError(null)
  }

  function handleToggle(id: string) {
    invalidate()
    setSelected(toggleSelection(chosenIds, id))
  }

  function handleQuestion(value: string) {
    invalidate()
    setQuestion(value)
  }

  async function handleAsk() {
    if (running || reason !== null) return
    const id = ++requestRef.current
    setRunning(true)
    setAnswer(null)
    setError(null)
    try {
      const reply = await (ask ?? askAboutCrypt)(buildAdvisorPayload(chosen, question))
      if (requestRef.current !== id) return
      setAnswer(formatAdvisorLines(reply.items, reply.overall).join('\n'))
      setRunning(false)
    } catch (err) {
      if (requestRef.current !== id) return
      setError(errorLine(err))
      setRunning(false)
    }
  }

  return (
    <section className="advisor" aria-labelledby="advisor-title">
      <h2 id="advisor-title">Ask about my crypt</h2>
      <fieldset>
        <legend>Pick two or three graves</legend>
        {entries.map((e) => {
          const checked = chosenIds.includes(e.id)
          return (
            <label key={e.id}>
              <input
                type="checkbox"
                checked={checked}
                disabled={!checked && full}
                onChange={() => handleToggle(e.id)}
              />
              {`${e.owner}/${e.repo} · saved ${e.savedAt.slice(0, 10)}`}
            </label>
          )
        })}
      </fieldset>
      <label htmlFor="advisor-question">Your question</label>
      <textarea
        id="advisor-question"
        value={question}
        maxLength={QUESTION_MAX}
        onChange={(ev) => handleQuestion(ev.target.value)}
      />
      <p className="advisor-count">{`${question.length}/${QUESTION_MAX}`}</p>
      <button type="button" disabled={running || reason !== null} onClick={() => void handleAsk()}>
        Ask the crypt
      </button>
      <div aria-live="polite">
        {running && <p className="advisor-thinking">the crypt is thinking…</p>}
        {error && <p className="advisor-error">{error}</p>}
        {answer !== null && <pre className="advisor-answer">{answer}</pre>}
      </div>
    </section>
  )
}
