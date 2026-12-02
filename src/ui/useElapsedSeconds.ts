import { useEffect, useState } from 'react'

/** Whole seconds since `active` last turned true; 0 while inactive. Ticks once a second. */
export function useElapsedSeconds(active: boolean): number {
  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setSeconds((n) => n + 1), 1000)
    return () => {
      clearInterval(id)
      setSeconds(0)
    }
  }, [active])

  return active ? seconds : 0
}
