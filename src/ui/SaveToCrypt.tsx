import { useState } from 'react'

type SaveOutcome = 'saved' | 'full' | 'unavailable'

interface SaveToCryptProps {
  onSave: (note: string) => SaveOutcome
}

const LINES: Record<SaveOutcome, string> = {
  saved: 'laid to rest in your crypt.',
  full: 'your crypt is full (20 of 20). delete an entry first.',
  unavailable: 'this browser will not keep a crypt; the report is still here.',
}

export function SaveToCrypt({ onSave }: SaveToCryptProps) {
  const [note, setNote] = useState('')
  const [outcome, setOutcome] = useState<SaveOutcome | null>(null)

  return (
    <div className="crypt-save">
      <label>
        Note (optional)
        <input
          type="text"
          value={note}
          maxLength={300}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <button type="button" disabled={outcome === 'saved'} onClick={() => setOutcome(onSave(note))}>
        Save to my crypt
      </button>
      {outcome ? <p className="crypt-note-line">{LINES[outcome]}</p> : null}
    </div>
  )
}
