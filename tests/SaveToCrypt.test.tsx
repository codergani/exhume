// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SaveToCrypt } from '../src/ui/SaveToCrypt'

afterEach(cleanup)

describe('SaveToCrypt', () => {
  it('has a labelled note input capped at 300 characters', () => {
    render(<SaveToCrypt onSave={() => 'saved'} />)
    const input = screen.getByLabelText('Note (optional)') as HTMLInputElement
    expect(input.maxLength).toBe(300)
  })

  it('passes the typed note to onSave', () => {
    const onSave = vi.fn(() => 'saved' as const)
    render(<SaveToCrypt onSave={onSave} />)
    fireEvent.change(screen.getByLabelText('Note (optional)'), { target: { value: 'keep this' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save to my crypt' }))
    expect(onSave).toHaveBeenCalledWith('keep this')
  })

  it('shows the saved line and disables the button after a save', () => {
    render(<SaveToCrypt onSave={() => 'saved'} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save to my crypt' }))
    expect(screen.getByText('laid to rest in your crypt.')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Save to my crypt' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('shows the full line and keeps the button enabled', () => {
    render(<SaveToCrypt onSave={() => 'full'} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save to my crypt' }))
    expect(screen.getByText('your crypt is full (20 of 20). delete an entry first.')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Save to my crypt' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('shows the storage line when storage is unavailable', () => {
    render(<SaveToCrypt onSave={() => 'unavailable'} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save to my crypt' }))
    expect(
      screen.getByText('this browser will not keep a crypt; the report is still here.'),
    ).toBeTruthy()
  })
})
