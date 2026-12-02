// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { CryptLabel } from '../src/ui/CryptLabel'

afterEach(cleanup)

describe('CryptLabel', () => {
  it('shows the date and carries no role attribute', () => {
    render(<CryptLabel savedAt="2025-06-15T12:00:00Z" />)
    const el = screen.getByText('saved in your crypt · 2025-06-15, not live data')
    expect(el.hasAttribute('role')).toBe(false)
    expect(screen.queryByRole('note')).toBeNull()
  })
})
