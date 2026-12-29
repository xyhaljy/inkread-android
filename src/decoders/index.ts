import type {
  BookFormat,
  BookRecord,
  DecodedChapterBook,
  EngineType,
} from '@/types/book'
import { pickCoverPalette } from '@/styles/themes'
import { detectFormatByName, unwrapArchiveIfNeeded } from './archiveDecoder'
import { decodeTxtNovel } from './txtDecoder'
import { decodeUmdNovel } from './umdDecoder'
import { decodePdbNovel } from './pdbDecoder'
import { decodeRtfNovel } from './rtfDecoder'
import {
  decodeDocxNovel,
  decodeHtmlNovel,
  decodeMarkdownNovel,
  decodeOdtNovel,
} from './markupDecoders'

const FOLIATE_FORMATS = new Set<BookFormat>([
  'epub',
  'mobi',
  'azw3',
  'azw',
  'prc',
  'fb2',
  'cbz',
])

export function getEngineForFormat(format: BookFormat): EngineType {
  if (FOLIATE_FORMATS.has(format)) return 'foliate'
  if (format === 'pdf') return 'pdf'
  return 'chapter'
}

function readAsciiSlice(bytes: Uint8Array, start: number, len: number): string {
  if (start + len > bytes.length) return ''
  let s = ''
  for (let i = 0; i < len; i++) {
    s += String.fromCharCode(bytes[start + i])
  }
  return s
}

/**
 * Magic-byte sniffer so even misnamed files (e.g. .bin or wrong extension)
 * are accurately identified and decoded.
 */
export function sniffFormatByMagic(bytes: Uint8Array, nameFormat: BookFormat): BookFormat {
  if (bytes.length >= 5) {
    if (
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d
    ) {
      return 'pdf'
    }
  }
  if (bytes.length >= 4) {
    const u32 = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true)
    if (u32 === 0xde9a9b89) return 'umd'
    const head5 = readAsciiSlice(bytes, 0, 5)
    if (head5 === '{\\rtf') return 'rtf'
  }
  if (bytes.length >= 68) {
    const typeCreator = readAsciiSlice(bytes, 60, 8)
    if (typeCreator === 'BOOKMOBI') {
      return nameFormat === 'azw3' || nameFormat === 'azw' || nameFormat === 'prc'
        ? nameFormat
        : 'mobi'
    }
    if (typeCreator === 'TEXtREAd' || typeCreator === 'BOOKMTIU' || typeCreator === 'BOOKMTIT') {
      return 'pdb'
    }
  }
  if (bytes.length >= 32) {
    const head = readAsciiSlice(bytes, 0, 128).trimStart()
    if (head.includes('<FictionBook')) return 'fb2'
  }
  return nameFormat
}

function formatLanguageMap(x: unknown): string {
  if (!x) return ''
  if (typeof x === 'string') return x.trim()
  if (typeof x === 'object') {
    const obj = x as Record<string, unknown>
    const preferred = obj['zh-CN'] || obj['zh'] || obj['en'] || Object.values(obj)[0]
    return typeof preferred === 'string' ? preferred.trim() : ''
  }
  return ''
}

function formatFoliateAuthor(author: unknown): string {
  if (!author) return '佚名'
  if (typeof author === 'string') return author.trim() || '佚名'
  if (Array.isArray(author)) {
    const names = author
      .map((a) =>
        typeof a === 'string'
          ? a.trim()
          : formatLanguageMap((a as { name?: unknown })?.name)
      )
      .filter(Boolean)
    return names.join('、') || '佚名'
  }
  if (typeof author === 'object') {
    return formatLanguageMap((author as { name?: unknown }).name) || '佚名'
  }
  return '佚名'
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export async function decodeChapterBook(
  buffer: ArrayBuffer,
  fileName: string,
  format: BookFormat,
  options?: { encoding?: string; chapterRegex?: string }
): Promise<DecodedChapterBook> {
  switch (format) {
    case 'umd':
      return decodeUmdNovel(buffer, fileName)
    case 'pdb':
      return decodePdbNovel(buffer, fileName)
    case 'rtf':
      return decodeRtfNovel(buffer, fileName)
    case 'md':
      return decodeMarkdownNovel(buffer, fileName)
    case 'html':
      return decodeHtmlNovel(buffer, fileName, false)
    case 'mhtml':
      return decodeHtmlNovel(buffer, fileName, true)
    case 'docx':
      return decodeDocxNovel(buffer, fileName)
    case 'odt':
      return decodeOdtNovel(buffer, fileName)
    case 'txt':
    default:
      return decodeTxtNovel(buffer, fileName, options)
  }
}

export interface ImportedBookBundle {
  record: BookRecord
  buffer: ArrayBuffer
  mimeType: string
  importNote?: string
}

/**
 * Master entry point: takes any local File, detects & unwraps archive if needed,
 * validates decoding & extracts metadata/cover offline, and returns a ready BookRecord + binary buffer.
 */
export async function importLocalBookFile(
  rawFile: File,
  options?: { category?: string; chapterRegex?: string; isSample?: boolean }
): Promise<ImportedBookBundle> {
  const unwrapped = await unwrapArchiveIfNeeded(rawFile)
  const workingFile = unwrapped.file
  const buffer = await workingFile.arrayBuffer()
  const bytes = new Uint8Array(buffer)

  let format = detectFormatByName(workingFile.name)
  if (unwrapped.format !== 'zip') format = unwrapped.format
  format = sniffFormatByMagic(bytes, format)

  const engine = getEngineForFormat(format)
  const id = `book_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
  const now = Date.now()

  let title = workingFile.name.replace(/\.[^.]+$/, '') || '未命名书籍'
  let author = '佚名'
  let description: string | undefined
  let coverDataUrl: string | undefined
  let encoding: string | undefined
  let chapterCount: number | undefined
  let totalChars: number | undefined
  let totalPages: number | undefined

  if (engine === 'foliate') {
    const { makeBook } = await import('@/vendor/foliate-js/view.js')
    const fileForFoliate = new File([buffer], workingFile.name, {
      type: workingFile.type || 'application/octet-stream',
    })
    const foliateBook = await makeBook(fileForFoliate)
    try {
      title = formatLanguageMap(foliateBook.metadata?.title) || title
      author = formatFoliateAuthor(foliateBook.metadata?.author)
      description = formatLanguageMap(foliateBook.metadata?.description) || undefined
      chapterCount = foliateBook.toc?.length || foliateBook.sections?.length || 1
      encoding = format.toUpperCase()
      if (typeof foliateBook.getCover === 'function') {
        const coverBlob = await foliateBook.getCover().catch(() => null)
        if (coverBlob && coverBlob.size > 0) {
          coverDataUrl = await blobToDataUrl(coverBlob).catch(() => undefined)
        }
      }
    } finally {
      foliateBook.destroy?.()
    }
  } else if (engine === 'pdf') {
    const { inspectPdfMetadata } = await import('./pdfDecoder')
    const meta = await inspectPdfMetadata(buffer, workingFile.name)
    title = meta.title
    author = meta.author
    totalPages = meta.totalPages
    chapterCount = meta.totalPages
    coverDataUrl = meta.coverDataUrl
    encoding = 'PDF'
  } else {
    const decoded = await decodeChapterBook(buffer, workingFile.name, format, {
      chapterRegex: options?.chapterRegex,
    })
    title = decoded.title || title
    author = decoded.author || author
    description = decoded.description
    coverDataUrl = decoded.coverDataUrl
    encoding = decoded.encoding
    chapterCount = decoded.chapters.length
    totalChars = decoded.totalChars
  }

  const record: BookRecord = {
    id,
    title,
    author,
    format,
    engine,
    fileName: workingFile.name,
    fileSize: buffer.byteLength,
    coverDataUrl,
    coverAccent: pickCoverPalette(`${title}-${format}`),
    description,
    encoding,
    chapterCount,
    totalChars,
    totalPages,
    progress: 0,
    currentChapterIndex: 0,
    currentPage: engine === 'pdf' ? 1 : undefined,
    category: options?.category || '默认书架',
    addedAt: now,
    totalReadSeconds: 0,
    isSample: options?.isSample,
  }

  return {
    record,
    buffer,
    mimeType: workingFile.type || 'application/octet-stream',
    importNote: unwrapped.note,
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function formatReadDuration(seconds: number): string {
  if (!seconds || seconds < 60) return `${Math.max(0, Math.round(seconds || 0))} 秒`
  const mins = Math.floor(seconds / 60)
  if (mins < 60) return `${mins} 分钟`
  const hrs = Math.floor(mins / 60)
  const rem = mins % 60
  return rem > 0 ? `${hrs} 小时 ${rem} 分` : `${hrs} 小时`
}
