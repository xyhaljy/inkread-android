import {
  DEFAULT_CHAPTER_REGEX,
  type DecodedChapter,
  type DecodedChapterBook,
  type TocItem,
} from '@/types/book'
import { decodeBuffer } from './encoding'

const MAX_FALLBACK_CHUNK_CHARS = 12000

export function cleanTextContent(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u2029/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function extractTitleAndAuthor(
  fileName: string,
  firstText: string
): { title: string; author: string } {
  const baseName = fileName
    .replace(/\.(txt|log|umd|pdb|updb|rtf|md|markdown|html?|xhtml|mht|mhtml|docx|odt|zip|gz)$/i, '')
    .trim()

  let title = baseName || '未命名书籍'
  let author = '佚名'

  // Pattern: 《书名》作者：xxx or 《书名》- xxx
  const bracketMatch = baseName.match(/[《【\[]([^》】\]]+)[》】\]][\s\-_—]*(?:作者[:：]?)?(.*)/)
  if (bracketMatch) {
    title = bracketMatch[1].trim()
    if (bracketMatch[2]?.trim()) {
      author = bracketMatch[2].replace(/^(?:作者[:：\s]*|by\s+)/i, '').trim() || author
    }
  } else {
    const dashMatch = baseName.match(/^(.+?)\s*[-—_]\s*(?:作者[:：]?)?(.+)$/)
    if (dashMatch && dashMatch[1].length >= 1 && dashMatch[2].length <= 24) {
      title = dashMatch[1].trim()
      author = dashMatch[2].trim()
    }
  }

  // Inspect first 25 lines for explicit metadata
  const headLines = firstText.slice(0, 1500).split('\n').slice(0, 25)
  for (const rawLine of headLines) {
    const line = rawLine.trim()
    if (!line || line.length > 60) continue
    const authorMatch = line.match(/^(?:作者|著|Author)[:：\s]+(.+)$/i)
    if (authorMatch && author === '佚名') {
      author = authorMatch[1].trim().slice(0, 32)
    }
    const titleMatch = line.match(/^(?:书名|書名|Title)[:：\s]+(.+)$/i)
    if (titleMatch) {
      title = titleMatch[1].replace(/[《》]/g, '').trim().slice(0, 60)
    }
  }

  return { title, author }
}

function splitLongTextIntoSections(
  text: string,
  baseTitle: string,
  startIdx: number
): DecodedChapter[] {
  const paragraphs = text.split('\n')
  const chapters: DecodedChapter[] = []
  let buf: string[] = []
  let len = 0
  let part = 1

  for (const para of paragraphs) {
    buf.push(para)
    len += para.length + 1
    if (len >= MAX_FALLBACK_CHUNK_CHARS) {
      const content = buf.join('\n').trim()
      if (content) {
        chapters.push({
          id: `ch-${startIdx + chapters.length}`,
          title: part === 1 && baseTitle ? baseTitle : `${baseTitle || '正文'}（${part}）`,
          text: content,
          charCount: content.length,
        })
        part++
      }
      buf = []
      len = 0
    }
  }
  const rest = buf.join('\n').trim()
  if (rest) {
    chapters.push({
      id: `ch-${startIdx + chapters.length}`,
      title:
        chapters.length === 0
          ? baseTitle || '正文'
          : `${baseTitle || '正文'}（${part}）`,
      text: rest,
      charCount: rest.length,
    })
  }
  return chapters
}

export function splitTextIntoChapters(
  cleanText: string,
  regexSource?: string
): DecodedChapter[] {
  const lines = cleanText.split('\n')
  let chapterRe: RegExp
  try {
    chapterRe = new RegExp(regexSource?.trim() || DEFAULT_CHAPTER_REGEX)
  } catch {
    chapterRe = new RegExp(DEFAULT_CHAPTER_REGEX)
  }

  const hits: { lineIndex: number; title: string }[] = []

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim()
    if (!trimmed || trimmed.length > 68) continue
    if (chapterRe.test(trimmed)) {
      hits.push({ lineIndex: i, title: trimmed })
    }
  }

  // Fallback when no chapter markers were found
  if (hits.length === 0) {
    return splitLongTextIntoSections(cleanText, '正文', 0)
  }

  const chapters: DecodedChapter[] = []

  // Front matter before first chapter
  if (hits[0].lineIndex > 0) {
    const preface = lines.slice(0, hits[0].lineIndex).join('\n').trim()
    if (preface.length > 20) {
      chapters.push({
        id: 'ch-0',
        title: '简介 / 序言',
        text: preface,
        charCount: preface.length,
      })
    }
  }

  for (let idx = 0; idx < hits.length; idx++) {
    const start = hits[idx].lineIndex + 1
    const end = idx + 1 < hits.length ? hits[idx + 1].lineIndex : lines.length
    const body = lines.slice(start, end).join('\n').trim()
    const title = hits[idx].title

    // Skip empty duplicate table-of-contents lines at top of TXT files
    if (!body && idx + 1 < hits.length && hits[idx + 1].lineIndex - hits[idx].lineIndex <= 2) {
      continue
    }

    if (body.length > 60000) {
      chapters.push(...splitLongTextIntoSections(body, title, chapters.length))
    } else {
      chapters.push({
        id: `ch-${chapters.length}`,
        title,
        text: body || title,
        charCount: (body || title).length,
      })
    }
  }

  if (chapters.length === 0) {
    return splitLongTextIntoSections(cleanText, '正文', 0)
  }

  return chapters
}

export function buildTocFromChapters(chapters: DecodedChapter[]): TocItem[] {
  return chapters.map((ch, idx) => ({
    id: ch.id,
    label: ch.title,
    index: idx,
  }))
}

export function decodeTxtNovel(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string,
  options?: { encoding?: string; chapterRegex?: string }
): DecodedChapterBook {
  const { text, encoding } = decodeBuffer(buffer, options?.encoding)
  const cleaned = cleanTextContent(text)
  const { title, author } = extractTitleAndAuthor(fileName, cleaned)
  const chapters = splitTextIntoChapters(cleaned, options?.chapterRegex)
  const totalChars = chapters.reduce((sum, c) => sum + c.charCount, 0)

  return {
    title,
    author,
    encoding,
    chapters,
    toc: buildTocFromChapters(chapters),
    totalChars,
    rawText: cleaned,
  }
}
