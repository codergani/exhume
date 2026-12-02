import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../src/ui/theme.css', import.meta.url), 'utf8')

function vars(): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of css.matchAll(/(--crypt-[\w-]+):\s*(#[0-9a-fA-F]{6})\b/g)) out[m[1]] = m[2]
  return out
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const v = vars()
const pairs: [string, string, string][] = [
  ['--crypt-text', '--crypt-bg', ''],
  ['--crypt-text', '--crypt-panel', ''],
  ['--crypt-dim', '--crypt-bg', ''],
  ['--crypt-dim', '--crypt-panel', ''],
  ['--crypt-dead', '--crypt-panel', ''],
  ['--crypt-dying', '--crypt-panel', ''],
  ['--crypt-hibernating', '--crypt-panel', ''],
  ['--crypt-alive', '--crypt-panel', ''],
]

describe('theme contrast (WCAG AA 4.5:1)', () => {
  it.each(pairs)('%s on %s', (fg, bg) => {
    expect(v[fg]).toBeDefined()
    expect(v[bg]).toBeDefined()
    expect(contrast(v[fg], v[bg])).toBeGreaterThanOrEqual(4.5)
  })

  it('badge colours are distinct', () => {
    const set = new Set(
      ['--crypt-dead', '--crypt-dying', '--crypt-hibernating', '--crypt-alive'].map((k) => v[k]),
    )
    expect(set.size).toBe(4)
  })

  it('error banner text on its background', () => {
    const rule = /\.error-banner\s*\{([^}]*)\}/.exec(css)![1]
    const fg = /(?:^|[\s;])color:\s*(#[0-9a-fA-F]{6})/.exec(rule)![1]
    const bg = /background:\s*(#[0-9a-fA-F]{6})/.exec(rule)![1]
    const ratio = contrast(fg, bg)
    expect(ratio).toBeGreaterThanOrEqual(4.5)
  })
})

describe('focus and responsive rules in theme.css', () => {
  const focusSelectors = [...css.matchAll(/([^{}]*):focus-visible\s*\{/g)].map((m) => m[0]).join('\n')

  it.each(['button', 'input', 'a', 'summary', '[tabindex]'])(':focus-visible covers %s', (sel) => {
    expect(focusSelectors).toContain(`${sel}:focus-visible`)
  })

  it('has a 480px media block and keeps the reduced-motion block', () => {
    expect(css).toContain('@media (max-width: 480px)')
    expect(css).toContain('@media (prefers-reduced-motion: no-preference)')
  })
})

describe('disabled buttons', () => {
  function blend(fg: string, bg: string, alpha: number): string {
    const ch = (i: number) => {
      const f = parseInt(fg.slice(i, i + 2), 16)
      const b = parseInt(bg.slice(i, i + 2), 16)
      return Math.round(f * alpha + b * (1 - alpha)).toString(16).padStart(2, '0')
    }
    return `#${ch(1)}${ch(3)}${ch(5)}`
  }

  it('keeps text at least 3:1 on its background with the opacity applied over the panel', () => {
    const rule = /(?:^|\n)button:disabled,[^{]*\{([^}]*)\}/.exec(css)![1]
    const opacity = Number(/opacity:\s*([\d.]+)/.exec(rule)![1])
    expect(rule).toContain('var(--crypt-disabled-text)')
    expect(rule).toContain('var(--crypt-disabled-bg)')
    expect(opacity).toBeLessThan(1)
    const text = blend(v['--crypt-disabled-text'], v['--crypt-panel'], opacity)
    const bg = blend(v['--crypt-disabled-bg'], v['--crypt-panel'], opacity)
    expect(contrast(text, bg)).toBeGreaterThanOrEqual(3)
  })
})
