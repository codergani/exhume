import { useState } from 'react'
import type { CryptEntry } from '../lib/crypt'

interface CryptListProps {
  entries: CryptEntry[]
  available: boolean
  onOpen: (entry: CryptEntry) => void
  onSaveNote: (id: string, note: string) => void
  onDelete: (id: string) => void
  onExport: () => void
}

export function CryptList({
  entries,
  available,
  onOpen,
  onSaveNote,
  onDelete,
  onExport,
}: CryptListProps) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')

  if (!available) {
    return (
      <p className="crypt-note-line">this browser will not keep a crypt; the app still works.</p>
    )
  }
  if (entries.length === 0) return null

  return (
    <section className="crypt" aria-labelledby="crypt-title">
      <h2 id="crypt-title">My crypt</h2>
      <p className="crypt-local">stored in this browser only</p>
      <ul>
        {entries.map((e) => {
          const name = `${e.owner}/${e.repo}`
          return (
            <li key={e.id}>
              <button type="button" onClick={() => onOpen(e)}>
                {`${name} · saved ${e.savedAt.slice(0, 10)}`}
              </button>
              {e.note ? <p className="crypt-note">{e.note}</p> : null}
              {editingId === e.id ? (
                <div>
                  <textarea
                    aria-label={`Note for ${name}`}
                    value={draft}
                    maxLength={300}
                    onChange={(ev) => setDraft(ev.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onSaveNote(e.id, draft)
                      setEditingId(null)
                    }}
                  >
                    Save note
                  </button>
                  <button type="button" onClick={() => setEditingId(null)}>
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  aria-label={`Edit note ${name}`}
                  onClick={() => {
                    setDraft(e.note)
                    setEditingId(e.id)
                  }}
                >
                  Edit note
                </button>
              )}
              <button type="button" aria-label={`Delete ${name}`} onClick={() => onDelete(e.id)}>
                Delete
              </button>
            </li>
          )
        })}
      </ul>
      <button type="button" onClick={onExport}>
        Export my crypt
      </button>
    </section>
  )
}
