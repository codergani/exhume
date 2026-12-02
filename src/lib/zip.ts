/**
 * Pure store-method ZIP writer. No I/O, no clock reads, no randomness.
 * Imports nothing from src/ui, src/github or src/ai.
 */
export interface ZipFile {
  path: string
  content: string
}

function buildCrcTable(): Uint32Array {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
}

const CRC_TABLE = buildCrcTable()

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

const UTF8_FLAG = 0x0800
const VERSION = 20

/**
 * Builds a ZIP archive (method 0, no compression). `dosDate` and `dosTime` are the fixed
 * MS-DOS timestamp written for every file. Same input gives byte-identical output.
 */
export function buildZip(files: ZipFile[], dosDate: number, dosTime: number): Uint8Array {
  const encoder = new TextEncoder()
  const entries = files.map((f) => {
    const name = encoder.encode(f.path)
    const data = encoder.encode(f.content)
    return { name, data, crc: crc32(data) }
  })

  let localSize = 0
  let centralSize = 0
  for (const e of entries) {
    localSize += 30 + e.name.length + e.data.length
    centralSize += 46 + e.name.length
  }
  const out = new Uint8Array(localSize + centralSize + 22)
  const view = new DataView(out.buffer)
  let p = 0
  const u16 = (v: number) => {
    view.setUint16(p, v, true)
    p += 2
  }
  const u32 = (v: number) => {
    view.setUint32(p, v >>> 0, true)
    p += 4
  }

  const offsets: number[] = []
  for (const e of entries) {
    offsets.push(p)
    u32(0x04034b50)
    u16(VERSION)
    u16(UTF8_FLAG)
    u16(0)
    u16(dosTime)
    u16(dosDate)
    u32(e.crc)
    u32(e.data.length)
    u32(e.data.length)
    u16(e.name.length)
    u16(0)
    out.set(e.name, p)
    p += e.name.length
    out.set(e.data, p)
    p += e.data.length
  }

  const centralStart = p
  entries.forEach((e, i) => {
    u32(0x02014b50)
    u16(VERSION)
    u16(VERSION)
    u16(UTF8_FLAG)
    u16(0)
    u16(dosTime)
    u16(dosDate)
    u32(e.crc)
    u32(e.data.length)
    u32(e.data.length)
    u16(e.name.length)
    u16(0)
    u16(0)
    u16(0)
    u16(0)
    u32(0)
    u32(offsets[i])
    out.set(e.name, p)
    p += e.name.length
  })

  const centralLength = p - centralStart
  u32(0x06054b50)
  u16(0)
  u16(0)
  u16(entries.length)
  u16(entries.length)
  u32(centralLength)
  u32(centralStart)
  u16(0)
  return out
}
