// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useElapsedSeconds } from '../src/ui/useElapsedSeconds'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useElapsedSeconds', () => {
  it('returns 0 and starts no timer while inactive', () => {
    const { result } = renderHook(() => useElapsedSeconds(false))
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(result.current).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('counts whole seconds while active', () => {
    const { result } = renderHook(() => useElapsedSeconds(true))
    expect(result.current).toBe(0)
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(result.current).toBe(1)
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(result.current).toBe(3)
  })

  it('returns 0 and stops the interval when turned inactive, then restarts from 0', () => {
    const { result, rerender } = renderHook(({ on }) => useElapsedSeconds(on), {
      initialProps: { on: true },
    })
    act(() => {
      vi.advanceTimersByTime(3000)
    })
    expect(result.current).toBe(3)

    rerender({ on: false })
    expect(result.current).toBe(0)
    expect(vi.getTimerCount()).toBe(0)

    rerender({ on: true })
    expect(result.current).toBe(0)
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(result.current).toBe(1)
  })

  it('clears the interval on unmount', () => {
    const { unmount } = renderHook(() => useElapsedSeconds(true))
    expect(vi.getTimerCount()).toBe(1)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
