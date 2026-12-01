import { describe, it, expect } from 'vitest'
import {
  MAX_DEPS_CHECKED,
  buildDepRotReport,
  describeDepRot,
  isRegistryName,
  parseMajor,
  selectDependencies,
  skippedReport,
} from '../src/lib/depRot'

describe('parseMajor', () => {
  it.each([
    ['^17.0.2', 17],
    ['~1.2', 1],
    ['>=2.0.0', 2],
    ['1.x', 1],
    ['v3', 3],
    ['=4.0.0', 4],
    ['1 || 2', 1],
    ['  ^5.1.0 ', 5],
  ])('%s -> %s', (range, major) => {
    expect(parseMajor(range)).toBe(major)
  })

  it.each(['*', 'latest', 'x', '', 'file:../x', 'github:a/b', 'workspace:*', 'npm:react@18', 'https://x'])(
    '%j -> null',
    (range) => {
      expect(parseMajor(range)).toBeNull()
    },
  )
})

describe('isRegistryName', () => {
  it('accepts plain and scoped names', () => {
    expect(isRegistryName('react')).toBe(true)
    expect(isRegistryName('@types/node')).toBe(true)
    expect(isRegistryName('left-pad.js')).toBe(true)
  })

  it('rejects invalid names', () => {
    expect(isRegistryName('')).toBe(false)
    expect(isRegistryName('React')).toBe(false)
    expect(isRegistryName('a b')).toBe(false)
    expect(isRegistryName('../x')).toBe(false)
    expect(isRegistryName('@scope')).toBe(false)
  })
})

describe('selectDependencies', () => {
  it('lists dependencies before devDependencies in file order', () => {
    const r = selectDependencies({
      name: 'app',
      devDependencies: { vitest: '^1.0.0' },
      dependencies: { zed: '^2.0.0', alpha: '~3.1' },
    })
    expect(r?.packageName).toBe('app')
    expect(r?.picks.map((p) => p.name)).toEqual(['zed', 'alpha', 'vitest'])
    expect(r?.picks[0]).toEqual({ name: 'zed', current: '^2.0.0', currentMajor: 2 })
  })

  it('dedups and skips invalid names, non-string and unparsable ranges', () => {
    const r = selectDependencies({
      dependencies: { a: '^1.0.0', 'Bad Name': '^1.0.0', b: 'latest', c: 5, d: 'file:../d' },
      devDependencies: { a: '^9.0.0', e: '2' },
    })
    expect(r?.picks.map((p) => p.name)).toEqual(['a', 'e'])
    expect(r?.picks[0].currentMajor).toBe(1)
  })

  it('caps at 15 when 20 are listed', () => {
    const dependencies: Record<string, string> = {}
    for (let i = 0; i < 20; i++) dependencies[`dep${i}`] = '^1.0.0'
    expect(MAX_DEPS_CHECKED).toBe(15)
    expect(selectDependencies({ dependencies })?.picks).toHaveLength(15)
  })

  it('returns null for non-objects', () => {
    for (const v of [null, undefined, 'x', 3, [], [1]]) expect(selectDependencies(v)).toBeNull()
  })
})

describe('buildDepRotReport', () => {
  const checked = [
    { name: 'b', current: '^1.0.0', currentMajor: 1, latest: '3.0.0' },
    { name: 'a', current: '^1.0.0', currentMajor: 1, latest: '3.1.0' },
    { name: 'c', current: '^2.0.0', currentMajor: 2, latest: '3.0.0' },
    { name: 'd', current: '^4.0.0', currentMajor: 4, latest: '4.2.0' },
    { name: 'e', current: '^5.0.0', currentMajor: 5, latest: '4.9.0' },
  ]

  it('keeps only positive majorsBehind, sorted by behind desc then name', () => {
    const r = buildDepRotReport('pkg', checked)
    expect(r.outdatedDeps.map((d) => [d.name, d.majorsBehind])).toEqual([
      ['a', 2],
      ['b', 2],
      ['c', 1],
    ])
    expect(r.outdatedDeps[0]).toEqual({ name: 'a', current: '^1.0.0', latest: '3.1.0', majorsBehind: 2 })
    expect(r.dependenciesChecked).toBe(5)
    expect(r.packageName).toBe('pkg')
    expect(r.skipped).toBe(false)
    expect(r.skipReason).toBeUndefined()
  })

  it('is deterministic', () => {
    expect(buildDepRotReport('pkg', checked)).toEqual(buildDepRotReport('pkg', [...checked].reverse()))
  })
})

describe('skippedReport and describeDepRot', () => {
  it('builds a skipped report', () => {
    expect(skippedReport('why')).toEqual({
      packageName: '',
      dependenciesChecked: 0,
      outdatedDeps: [],
      skipped: true,
      skipReason: 'why',
    })
  })

  it('describes skipped, none behind and k of n', () => {
    expect(describeDepRot(skippedReport('why'))).toBe('  dependency rot: skipped (why)')
    expect(describeDepRot(buildDepRotReport('p', [{ name: 'a', current: '1', currentMajor: 1, latest: '1.2.0' }]))).toBe(
      '  dependency rot: none of 1 checked are behind',
    )
    const one = buildDepRotReport('p', [
      { name: 'a', current: '1', currentMajor: 1, latest: '2.0.0' },
      { name: 'b', current: '1', currentMajor: 1, latest: '1.0.0' },
    ])
    expect(describeDepRot(one)).toBe('  dependency rot: 1 of 2 checked are behind, up to 1 major')
    const many = buildDepRotReport('p', [{ name: 'a', current: '1', currentMajor: 1, latest: '4.0.0' }])
    expect(describeDepRot(many)).toBe('  dependency rot: 1 of 1 checked are behind, up to 3 majors')
  })
})
