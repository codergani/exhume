// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { downloadTextFile } from '../src/ui/download'

describe('downloadTextFile', () => {
  const originalCreate = URL.createObjectURL
  const originalRevoke = URL.revokeObjectURL

  afterEach(() => {
    URL.createObjectURL = originalCreate
    URL.revokeObjectURL = originalRevoke
    vi.restoreAllMocks()
  })

  it('makes one markdown blob, clicks one anchor, revokes the URL and leaves no anchor', () => {
    const create = vi.fn<(blob: Blob) => string>(() => 'blob:x')
    const revoke = vi.fn()
    URL.createObjectURL = create as unknown as typeof URL.createObjectURL
    URL.revokeObjectURL = revoke
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const anchors: HTMLAnchorElement[] = []
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        anchors.push(this)
        expect(document.body.contains(this)).toBe(true)
      })

    downloadTextFile('tasks.md', '# hello')

    expect(create).toHaveBeenCalledTimes(1)
    const blob = create.mock.calls[0][0]
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.type).toBe('text/markdown;charset=utf-8')
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(anchors[0].download).toBe('tasks.md')
    expect(anchors[0].getAttribute('href')).toBe('blob:x')
    expect(revoke).toHaveBeenCalledTimes(1)
    expect(revoke).toHaveBeenCalledWith('blob:x')
    expect(document.querySelector('a')).toBeNull()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('uses the given MIME type for the blob', () => {
    const create = vi.fn<(blob: Blob) => string>(() => 'blob:y')
    URL.createObjectURL = create as unknown as typeof URL.createObjectURL
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    downloadTextFile('crypt.json', '{}', 'application/json;charset=utf-8')

    expect(create.mock.calls[0][0].type).toBe('application/json;charset=utf-8')
  })})
