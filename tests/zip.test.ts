import { describe, expect, it } from 'vitest'
import { buildZip, crc32 } from '../src/lib/zip'

interface ReadEntry {
  name: string
  content: string
  crc: number
  size: number
  flags: number
  method: number
}

/** Test-only reader: walks the central directory and checks every local header. */
function readZip(bytes: Uint8Array): ReadEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const dec = new TextDecoder()
  const eocd = bytes.length - 22
  expect(view.getUint32(eocd, true)).toBe(0x06054b50)
  const count = view.getUint16(eocd + 10, true)
  expect(view.getUint16(eocd + 8, true)).toBe(count)
  const cdSize = view.getUint32(eocd + 12, true)
  const cdOffset = view.getUint32(eocd + 16, true)
  expect(cdOffset + cdSize).toBe(eocd)

  const out: ReadEntry[] = []
  let p = cdOffset
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(p, true)).toBe(0x02014b50)
    const flags = view.getUint16(p + 8, true)
    const method = view.getUint16(p + 10, true)
    const crc = view.getUint32(p + 16, true)
    const csize = view.getUint32(p + 20, true)
    const size = view.getUint32(p + 24, true)
    const nameLen = view.getUint16(p + 28, true)
    const localOffset = view.getUint32(p + 42, true)
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen))
    expect(csize).toBe(size)

    expect(view.getUint32(localOffset, true)).toBe(0x04034b50)
    expect(view.getUint32(localOffset + 14, true)).toBe(crc)
    expect(view.getUint32(localOffset + 22, true)).toBe(size)
    const lName = view.getUint16(localOffset + 26, true)
    const lExtra = view.getUint16(localOffset + 28, true)
    expect(dec.decode(bytes.subarray(localOffset + 30, localOffset + 30 + lName))).toBe(name)
    const start = localOffset + 30 + lName + lExtra
    const data = bytes.subarray(start, start + size)
    expect(crc32(data)).toBe(crc)
    out.push({ name, content: dec.decode(data), crc, size, flags, method })
    p += 46 + nameLen
  }
  expect(p).toBe(eocd)
  return out
}

const DATE = (2025 - 1980) << 9 | (1 << 5) | 1
const TIME = 0

describe('crc32', () => {
  it('matches the known check value for "123456789"', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })
})

describe('buildZip', () => {
  it('writes one file', () => {
    const [e, ...rest] = readZip(buildZip([{ path: 'a.txt', content: 'hello' }], DATE, TIME))
    expect(rest).toEqual([])
    expect(e).toMatchObject({ name: 'a.txt', content: 'hello', size: 5, method: 0 })
    expect(e.flags & 0x0800).toBe(0x0800)
  })

  it('writes several files in order', () => {
    const files = [
      { path: 'project.json', content: '{}' },
      { path: 'answer.txt', content: 'x\n\ny' },
      { path: 'repos/01-a-b.txt', content: 'repo' },
    ]
    const read = readZip(buildZip(files, DATE, TIME))
    expect(read.map((e) => ({ path: e.name, content: e.content }))).toEqual(files)
  })

  it('writes an empty file', () => {
    const [e] = readZip(buildZip([{ path: 'empty.txt', content: '' }], DATE, TIME))
    expect(e).toMatchObject({ name: 'empty.txt', content: '', size: 0, crc: 0 })
  })

  it('writes an empty archive', () => {
    expect(readZip(buildZip([], DATE, TIME))).toEqual([])
  })

  it('keeps non-ASCII names and contents', () => {
    const files = [{ path: 'repos/01-café-☠.txt', content: 'crypt ☠ 墓 🕯️' }]
    const [e] = readZip(buildZip(files, DATE, TIME))
    expect(e.name).toBe(files[0].path)
    expect(e.content).toBe(files[0].content)
    expect(e.size).toBe(new TextEncoder().encode(files[0].content).length)
  })

  it('is deterministic for the same input', () => {
    const files = [
      { path: 'a.txt', content: 'one' },
      { path: 'b/c.txt', content: 'two ☠' },
    ]
    expect(buildZip(files, DATE, TIME)).toEqual(buildZip(files, DATE, TIME))
  })

  it('records the supplied DOS timestamp', () => {
    const bytes = buildZip([{ path: 'a', content: 'b' }], 0x5a21, 0x1234)
    const view = new DataView(bytes.buffer)
    expect(view.getUint16(10, true)).toBe(0x1234)
    expect(view.getUint16(12, true)).toBe(0x5a21)
  })
})
