import type { DecodedChapter, DecodedChapterBook } from '@/types/book'
import { decodeBuffer } from './encoding'
import { buildTocFromChapters, cleanTextContent, splitTextIntoChapters } from './txtDecoder'

/**
 * PalmDOC LZ77 decompressor used by .pdb / PalmDOC e-books.
 */
function decompressPalmDoc(src: Uint8Array): Uint8Array {
  const out: number[] = []
  let i = 0
  while (i < src.length) {
    const c = src[i++]
    if (c === 0x00 || (c >= 0x09 && c <= 0x7f)) {
      out.push(c)
    } else if (c >= 0x01 && c <= 0x08) {
      // Copy next `c` bytes verbatim
      for (let k = 0; k < c && i < src.length; k++) {
        out.push(src[i++])
      }
    } else if (c >= 0x80 && c <= 0xbf) {
      // LZ77 back-reference pair
      if (i >= src.length) break
      const next = src[i++]
      const pair = ((c << 8) | next) & 0x3fff
      const distance = pair >> 3
      const length = (pair & 0x07) + 3
      if (distance > 0 && distance <= out.length) {
        for (let k = 0; k < length; k++) {
          out.push(out[out.length - distance])
        }
      }
    } else {
      // 0xC0..0xFF: space followed by (c ^ 0x80)
      out.push(0x20, c ^ 0x80)
    }
  }
  return new Uint8Array(out)
}

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  let s = ''
  for (let i = start; i < start + len && i < bytes.length; i++) {
    if (bytes[i] === 0) break
    s += String.fromCharCode(bytes[i])
  }
  return s
}

/**
 * Decodes PalmDB (.pdb) and Haodoo Chinese UPDB (.updb / BOOKMTIU / BOOKMTIT) novels.
 */
export function decodePdbNovel(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string
): DecodedChapterBook {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  if (bytes.length < 86) {
    throw new Error('PDB 文件头不完整')
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const rawNameBytes = bytes.subarray(0, 32)
  let nameEnd = rawNameBytes.indexOf(0)
  if (nameEnd < 0) nameEnd = 32
  const dbName = decodeBuffer(rawNameBytes.subarray(0, nameEnd)).text.trim()

  const typeStr = readAscii(bytes, 60, 4)
  const creatorStr = readAscii(bytes, 64, 4)
  const numRecords = view.getUint16(76, false)

  if (numRecords === 0 || 78 + numRecords * 8 > bytes.length) {
    throw new Error('PDB 记录索引损坏')
  }

  const recordOffsets: number[] = []
  for (let i = 0; i < numRecords; i++) {
    recordOffsets.push(view.getUint32(78 + i * 8, false))
  }

  const getRecord = (index: number): Uint8Array => {
    const start = recordOffsets[index]
    const end = index + 1 < numRecords ? recordOffsets[index + 1] : bytes.length
    if (start >= bytes.length || end <= start) return new Uint8Array(0)
    return bytes.subarray(start, Math.min(end, bytes.length))
  }

  const fallbackTitle = dbName || fileName.replace(/\.(u?pdb)$/i, '')

  // Case 1: Haodoo Chinese UPDB (BOOKMTIU = UTF-16LE, BOOKMTIT = Big5)
  if (typeStr === 'BOOK' && (creatorStr === 'MTIU' || creatorStr === 'MTIT')) {
    const isUnicode = creatorStr === 'MTIU'
    const enc = isUnicode ? 'utf-16le' : 'big5'
    const decoder = new TextDecoder(enc, { fatal: false })

    const rec0 = getRecord(0)
    const headerText = decoder.decode(rec0)
    const parts = headerText.split('\x1b').map((s) => s.trim())
    const chapterTitles = parts.length > 3 ? parts.slice(3).filter(Boolean) : []

    const chapters: DecodedChapter[] = []
    for (let i = 1; i < numRecords; i++) {
      const rec = getRecord(i)
      if (rec.length === 0) continue
      const text = cleanTextContent(decoder.decode(rec))
      if (!text) continue
      const title = chapterTitles[i - 1] || `第 ${chapters.length + 1} 章`
      chapters.push({
        id: `pdb-ch-${chapters.length}`,
        title,
        text,
        charCount: text.length,
      })
    }

    if (chapters.length > 0) {
      const totalChars = chapters.reduce((acc, c) => acc + c.charCount, 0)
      return {
        title: fallbackTitle,
        author: '佚名',
        encoding: isUnicode ? 'utf-16le (UPDB)' : 'big5 (UPDB)',
        chapters,
        toc: buildTocFromChapters(chapters),
        totalChars,
      }
    }
  }

  // Case 2: Standard PalmDOC (TEXtREAd)
  if (typeStr === 'TEXt' && creatorStr === 'REAd') {
    const rec0 = getRecord(0)
    if (rec0.length >= 16) {
      const rec0View = new DataView(rec0.buffer, rec0.byteOffset, rec0.byteLength)
      const compression = rec0View.getUint16(0, false) // 1 = none, 2 = PalmDOC LZ77
      const textRecordCount = Math.min(rec0View.getUint16(8, false), numRecords - 1)
      const chunks: Uint8Array[] = []
      for (let i = 1; i <= textRecordCount; i++) {
        const rec = getRecord(i)
        chunks.push(compression === 2 ? decompressPalmDoc(rec) : rec)
      }
      const totalLen = chunks.reduce((s, c) => s + c.length, 0)
      const merged = new Uint8Array(totalLen)
      let pos = 0
      for (const c of chunks) {
        merged.set(c, pos)
        pos += c.length
      }
      const { text, encoding } = decodeBuffer(merged)
      const cleaned = cleanTextContent(text)
      const chapters = splitTextIntoChapters(cleaned)
      return {
        title: fallbackTitle,
        author: '佚名',
        encoding: `${encoding} (PalmDOC)`,
        chapters,
        toc: buildTocFromChapters(chapters),
        totalChars: chapters.reduce((s, c) => s + c.charCount, 0),
        rawText: cleaned,
      }
    }
  }

  // Case 3: Generic fallback for other text-based PDB files
  const allChunks: Uint8Array[] = []
  for (let i = 1; i < numRecords; i++) {
    allChunks.push(getRecord(i))
  }
  const totalLen = allChunks.reduce((s, c) => s + c.length, 0)
  const merged = new Uint8Array(totalLen)
  let offset = 0
  for (const c of allChunks) {
    merged.set(c, offset)
    offset += c.length
  }
  const { text, encoding } = decodeBuffer(merged)
  const cleaned = cleanTextContent(text)
  const chapters = splitTextIntoChapters(cleaned)
  return {
    title: fallbackTitle,
    author: '佚名',
    encoding: `${encoding} (PDB)`,
    chapters,
    toc: buildTocFromChapters(chapters),
    totalChars: chapters.reduce((s, c) => s + c.charCount, 0),
    rawText: cleaned,
  }
}
