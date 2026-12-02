import { describe, expect, it } from 'vitest'
import { DISCLAIMER, NO_ANSWER_LINE, buildProjectExportFiles, labelRepos, slugify } from '../src/lib/projects'
import type { Project, ProjectRepo } from '../src/lib/projects'
import { buildZip } from '../src/lib/zip'

const T0 = '2025-01-01T00:00:00.000Z'

function pr(id: string, owner: string, repo: string, note = ''): ProjectRepo {
  return {
    id,
    sourceId: `src-${id}`,
    owner,
    repo,
    savedAt: '2024-12-01T00:00:00Z',
    addedAt: T0,
    note,
    vitals: {
      lastPushDate: '2024-01-15T00:00:00Z',
      archived: false,
      openIssueCount: 3,
      starCount: 120,
      monthsSinceLastPush: 10,
    },
    forks: { status: 'skipped' },
    report: {
      causeOfDeath: 'Quiet\nending.',
      severity: 'serious',
      steps: [
        { order: 1, action: 'Pin deps', rationale: 'They rotted.' },
        { order: 2, action: 'Run tests', rationale: 'Unknown state.' },
      ],
      generatedAt: '2024-12-01T00:00:05Z',
    },
  }
}

function project(repos: ProjectRepo[]): Project {
  return { id: 'p1', name: 'My Idea!', idea: 'build ☠ a thing', createdAt: T0, updatedAt: T0, repos }
}

describe('buildProjectExportFiles', () => {
  it('lists project.json, answer.txt, then one file per repo', () => {
    const p = project([pr('r1', 'acme', 'lantern'), pr('r2', 'bob', 'candle')])
    expect(buildProjectExportFiles(p, null).map((f) => f.path)).toEqual([
      'project.json',
      'answer.txt',
      'repos/01-acme-lantern.txt',
      'repos/02-bob-candle.txt',
    ])
  })

  it('project.json is the one-project serialization', () => {
    const p = project([pr('r1', 'acme', 'lantern')])
    const files = buildProjectExportFiles(p, null)
    expect(JSON.parse(files[0].content)).toEqual(p)
  })

  it('answer.txt holds the answer, a blank line and the disclaimer', () => {
    const files = buildProjectExportFiles(project([]), ['can you start: NOT YET', 'overall: x'])
    expect(files[1].content).toBe(`can you start: NOT YET\noverall: x\n\n${DISCLAIMER}`)
  })

  it('answer.txt is the single no-answer line without an answer', () => {
    const files = buildProjectExportFiles(project([]), null)
    expect(files[1].content).toBe(NO_ANSWER_LINE)
  })

  it('repo files hold label, date, vitals, report and note', () => {
    const files = buildProjectExportFiles(project([pr('r1', 'acme', 'lantern', 'keep an eye')]), null)
    const text = files[2].content
    expect(text.split('\n')[0]).toBe('acme/lantern')
    expect(text).toContain('saved: 2024-12-01')
    expect(text).toContain('stars: 120')
    expect(text).toContain('months since last push: 10')
    expect(text).toContain('cause of death: Quiet ending.')
    expect(text).toContain('severity: serious')
    expect(text).toContain('  1. Pin deps')
    expect(text).toContain('  2. Run tests')
    expect(text).toContain('note: keep an eye')
  })

  it('sanitises and lowercases file names', () => {
    const p = project([pr('r1', 'Ac_Me', 'Lan.Tern'), pr('r2', 'a b', 'c/d')])
    const names = buildProjectExportFiles(p, null).slice(2).map((f) => f.path)
    expect(names).toEqual(['repos/01-ac_me-lan.tern.txt', 'repos/02-a-b-c-d.txt'])
  })

  it('gives duplicate repos distinct names through the position number and labels', () => {
    const p = project([pr('r1', 'acme', 'lantern'), pr('r2', 'ACME', 'Lantern')])
    const files = buildProjectExportFiles(p, null).slice(2)
    expect(new Set(files.map((f) => f.path)).size).toBe(2)
    expect(files[0].path).toBe('repos/01-acme-lantern.txt')
    expect(files[1].path).toBe('repos/02-acme-lantern.txt')
    expect(files[1].content.split('\n')[0]).toBe(labelRepos(p.repos)[1])
  })

  it('the zip file name slug follows the Name rule', () => {
    expect(slugify('My Idea!')).toBe('my-idea')
    expect(slugify('!!!')).toBe('project')
  })

  it('the built ZIP contains exactly those files', () => {
    const p = project([pr('r1', 'acme', 'lantern')])
    const files = buildProjectExportFiles(p, ['overall: ok'])
    const bytes = buildZip(files, 0x5a21, 0)
    const text = new TextDecoder().decode(bytes)
    const view = new DataView(bytes.buffer)
    const eocd = bytes.length - 22
    expect(view.getUint16(eocd + 10, true)).toBe(files.length)
    for (const f of files) expect(text).toContain(f.path)
    expect(buildZip(files, 0x5a21, 0)).toEqual(bytes)
  })
})
