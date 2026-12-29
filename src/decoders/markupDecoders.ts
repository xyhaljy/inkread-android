import { unzipSync } from 'fflate'
import mammoth from 'mammoth'
import type { DecodedChapter, DecodedChapterBook } from '@/types/book'
import { decodeBuffer } from './encoding'
import {
  buildTocFromChapters,
  cleanTextContent,
  extractTitleAndAuthor,
  splitTextIntoChapters,
} from './txtDecoder'

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Lightweight offline Markdown -> HTML renderer with automatic heading chapter splitting.
 */
function renderInlineMarkdown(line: string): string {
  let s = escapeHtml(line)
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>')
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>')
  s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>')
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>')
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<span class="underline">$1</span>')
  return s
}

function markdownSectionToHtml(md: string): string {
  const lines = md.split('\n')
  const out: string[] = []
  let inCode = false
  let codeBuf: string[] = []
  let inList = false

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (trimmed.startsWith('```')) {
      if (inCode) {
        out.push(`<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`)
        codeBuf = []
        inCode = false
      } else {
        if (inList) {
          out.push('</ul>')
          inList = false
        }
        inCode = true
      }
      continue
    }

    if (inCode) {
      codeBuf.push(rawLine)
      continue
    }

    if (!trimmed) {
      if (inList) {
        out.push('</ul>')
        inList = false
      }
      continue
    }

    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/)
    if (heading) {
      if (inList) {
        out.push('</ul>')
        inList = false
      }
      const level = Math.min(heading[1].length, 3)
      out.push(`<h${level}>${renderInlineMarkdown(heading[2])}</h${level}>`)
      continue
    }

    if (/^[-*_]{3,}$/.test(trimmed)) {
      if (inList) {
        out.push('</ul>')
        inList = false
      }
      out.push('<hr />')
      continue
    }

    if (trimmed.startsWith('>')) {
      if (inList) {
        out.push('</ul>')
        inList = false
      }
      out.push(`<blockquote>${renderInlineMarkdown(trimmed.replace(/^>\s*/, ''))}</blockquote>`)
      continue
    }

    const listMatch = trimmed.match(/^[-*+]\s+(.+)$/) || trimmed.match(/^\d+\.\s+(.+)$/)
    if (listMatch) {
      if (!inList) {
        out.push('<ul style="padding-left:1.5em;margin:0.8em 0;">')
        inList = true
      }
      out.push(`<li>${renderInlineMarkdown(listMatch[1])}</li>`)
      continue
    }

    if (inList) {
      out.push('</ul>')
      inList = false
    }
    out.push(`<p>${renderInlineMarkdown(trimmed)}</p>`)
  }

  if (inCode && codeBuf.length > 0) {
    out.push(`<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`)
  }
  if (inList) out.push('</ul>')

  return out.join('\n')
}

export function decodeMarkdownNovel(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string
): DecodedChapterBook {
  const { text, encoding } = decodeBuffer(buffer)
  const cleaned = cleanTextContent(text)
  const lines = cleaned.split('\n')

  let docTitle = fileName.replace(/\.(md|markdown)$/i, '')
  const chapters: DecodedChapter[] = []
  let currentTitle = ''
  let currentLines: string[] = []
  let inCode = false

  const flush = () => {
    const rawBody = currentLines.join('\n').trim()
    if (!rawBody && !currentTitle) return
    const title = currentTitle || (chapters.length === 0 ? docTitle : `第 ${chapters.length + 1} 节`)
    const html = markdownSectionToHtml(rawBody)
    chapters.push({
      id: `md-ch-${chapters.length}`,
      title,
      html,
      text: rawBody.replace(/[#*`>_~]/g, ''),
      charCount: rawBody.length,
    })
    currentLines = []
  }

  for (const line of lines) {
    if (line.trim().startsWith('```')) inCode = !inCode
    if (!inCode) {
      const hMatch = line.match(/^(#{1,3})\s+(.+)$/)
      if (hMatch) {
        if (chapters.length === 0 && currentLines.length === 0 && !currentTitle && hMatch[1] === '#') {
          docTitle = hMatch[2].trim()
          currentTitle = hMatch[2].trim()
          continue
        }
        flush()
        currentTitle = hMatch[2].trim()
        continue
      }
    }
    currentLines.push(line)
  }
  flush()

  if (chapters.length <= 1 && cleaned.length > 15000) {
    const fallback = splitTextIntoChapters(cleaned)
    return {
      title: docTitle,
      author: '佚名',
      encoding: `${encoding} (Markdown)`,
      chapters: fallback,
      toc: buildTocFromChapters(fallback),
      totalChars: fallback.reduce((s, c) => s + c.charCount, 0),
      rawText: cleaned,
    }
  }

  const totalChars = chapters.reduce((s, c) => s + c.charCount, 0)
  return {
    title: docTitle,
    author: '佚名',
    encoding: `${encoding} (Markdown)`,
    chapters,
    toc: buildTocFromChapters(chapters),
    totalChars,
    rawText: cleaned,
  }
}

/**
 * Sanitize untrusted HTML safely for offline reading.
 */
function sanitizeHtmlElement(root: HTMLElement): string {
  const forbidden = root.querySelectorAll(
    'script, style, iframe, object, embed, link, meta, noscript, svg, form, button, input'
  )
  forbidden.forEach((el) => el.remove())

  const all = root.querySelectorAll('*')
  all.forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      if (
        name.startsWith('on') ||
        name === 'style' ||
        name === 'class' ||
        name === 'id' ||
        (name === 'href' && attr.value.trim().toLowerCase().startsWith('javascript:'))
      ) {
        el.removeAttribute(attr.name)
      }
    }
  })
  return root.innerHTML
}

function splitHtmlByHeadings(
  rawHtml: string,
  fallbackTitle: string
): DecodedChapter[] {
  if (typeof DOMParser === 'undefined') {
    // Non-DOM Node/test environment fallback
    const plain = cleanTextContent(
      rawHtml
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<(?:\/p|\/div|\/h[1-6]|br\s*\/?|li)>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
    )
    return splitTextIntoChapters(plain)
  }

  const doc = new DOMParser().parseFromString(rawHtml, 'text/html')
  doc.querySelectorAll('script, style, nav, footer, header, aside, iframe, noscript').forEach((n) => n.remove())

  const body = doc.body
  const children = Array.from(body.children)
  const headingTags = new Set(['H1', 'H2', 'H3'])

  const sections: { title: string; nodes: Element[] }[] = []
  let current: { title: string; nodes: Element[] } = { title: '', nodes: [] }

  for (const child of children) {
    if (headingTags.has(child.tagName)) {
      const hText = child.textContent?.trim() || ''
      if (hText) {
        if (current.nodes.length > 0 || current.title) {
          sections.push(current)
        }
        current = { title: hText, nodes: [] }
        continue
      }
    }
    current.nodes.push(child)
  }
  if (current.nodes.length > 0 || current.title) {
    sections.push(current)
  }

  if (sections.length >= 2) {
    const chapters: DecodedChapter[] = []
    for (const sec of sections) {
      const wrapper = doc.createElement('div')
      sec.nodes.forEach((n) => wrapper.appendChild(n.cloneNode(true)))
      const safeHtml = sanitizeHtmlElement(wrapper)
      const plainText = cleanTextContent(wrapper.textContent || '')
      if (!plainText && !safeHtml.includes('<img')) continue
      chapters.push({
        id: `html-ch-${chapters.length}`,
        title: sec.title || (chapters.length === 0 ? fallbackTitle : `第 ${chapters.length + 1} 节`),
        html: safeHtml,
        text: plainText,
        charCount: plainText.length,
      })
    }
    if (chapters.length > 0) return chapters
  }

  // Fallback: extract paragraphs and split via Chinese/English novel chapter regex
  const plainText = cleanTextContent(body.innerText || body.textContent || '')
  const regexChapters = splitTextIntoChapters(plainText)
  if (regexChapters.length > 1) {
    return regexChapters
  }

  const safeAll = sanitizeHtmlElement(body)
  return [
    {
      id: 'html-ch-0',
      title: fallbackTitle,
      html: safeAll,
      text: plainText,
      charCount: plainText.length,
    },
  ]
}

function decodeQuotedPrintable(input: string, charset: string): string {
  const unfolded = input.replace(/=\r?\n/g, '')
  const bytes: number[] = []
  for (let i = 0; i < unfolded.length; i++) {
    if (unfolded[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(unfolded.slice(i + 1, i + 3))) {
      bytes.push(parseInt(unfolded.slice(i + 1, i + 3), 16))
      i += 2
    } else {
      bytes.push(unfolded.charCodeAt(i) & 0xff)
    }
  }
  return decodeBuffer(new Uint8Array(bytes), charset === 'auto' ? undefined : charset).text
}

function extractHtmlFromMhtml(rawMhtml: string): string {
  const boundaryMatch = rawMhtml.match(/boundary=["']?([^"';\r\n]+)["']?/i)
  if (!boundaryMatch) return rawMhtml

  const boundary = boundaryMatch[1]
  const parts = rawMhtml.split(`--${boundary}`)

  for (const part of parts) {
    const splitIdx = part.search(/\r?\n\r?\n/)
    if (splitIdx < 0) continue
    const headers = part.slice(0, splitIdx)
    const body = part.slice(splitIdx).replace(/^\r?\n\r?\n/, '')

    if (/content-type:\s*text\/html/i.test(headers)) {
      const encMatch = headers.match(/content-transfer-encoding:\s*([^\r\n]+)/i)
      const charsetMatch = headers.match(/charset=["']?([^"';\r\n]+)["']?/i)
      const transfer = encMatch?.[1]?.trim().toLowerCase() || ''
      const charset = charsetMatch?.[1]?.trim() || 'auto'

      if (transfer === 'quoted-printable') {
        return decodeQuotedPrintable(body, charset)
      }
      if (transfer === 'base64') {
        try {
          const bin = atob(body.replace(/\s+/g, ''))
          const bytes = new Uint8Array(bin.length)
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
          return decodeBuffer(bytes, charset === 'auto' ? undefined : charset).text
        } catch {
          return body
        }
      }
      return body
    }
  }
  return rawMhtml
}

export function decodeHtmlNovel(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string,
  isMhtml = false
): DecodedChapterBook {
  const { text, encoding } = decodeBuffer(buffer)
  const htmlContent = isMhtml ? extractHtmlFromMhtml(text) : text

  let title = fileName.replace(/\.(html?|xhtml|mht|mhtml)$/i, '')
  const titleTag = htmlContent.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  if (titleTag && titleTag[1].trim()) {
    title = titleTag[1].replace(/\s+/g, ' ').trim().slice(0, 64)
  }

  const chapters = splitHtmlByHeadings(htmlContent, title)
  const totalChars = chapters.reduce((s, c) => s + c.charCount, 0)
  const firstPlain = chapters[0]?.text || ''
  const meta = extractTitleAndAuthor(fileName, firstPlain)

  return {
    title: title || meta.title,
    author: meta.author,
    encoding: `${encoding} (${isMhtml ? 'MHTML' : 'HTML'})`,
    chapters,
    toc: buildTocFromChapters(chapters),
    totalChars,
  }
}

export async function decodeDocxNovel(
  buffer: ArrayBuffer,
  fileName: string
): Promise<DecodedChapterBook> {
  const result = await mammoth.convertToHtml({ arrayBuffer: buffer })
  const html = result.value || ''
  const rawTextResult = await mammoth.extractRawText({ arrayBuffer: buffer })
  const rawText = cleanTextContent(rawTextResult.value || '')
  const { title, author } = extractTitleAndAuthor(fileName, rawText)

  const chapters = splitHtmlByHeadings(html, title)
  const totalChars = chapters.reduce((s, c) => s + c.charCount, 0)

  return {
    title,
    author,
    encoding: 'UTF-8 (DOCX)',
    chapters,
    toc: buildTocFromChapters(chapters),
    totalChars,
    rawText,
  }
}

export function decodeOdtNovel(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string
): DecodedChapterBook {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  const files = unzipSync(bytes)
  const contentBytes = files['content.xml']
  if (!contentBytes) {
    throw new Error('无效的 ODT 文件：缺少 content.xml')
  }

  const contentXml = new TextDecoder('utf-8').decode(contentBytes)
  let title = fileName.replace(/\.odt$/i, '')
  let author = '佚名'

  if (files['meta.xml']) {
    const metaXml = new TextDecoder('utf-8').decode(files['meta.xml'])
    const tMatch = metaXml.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i)
    if (tMatch?.[1]?.trim()) title = tMatch[1].trim()
    const aMatch = metaXml.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i)
    if (aMatch?.[1]?.trim()) author = aMatch[1].trim()
  }

  // Convert ODT headings and paragraphs into clean paragraphs
  const textWithBreaks = contentXml
    .replace(/<text:h[^>]*>([\s\S]*?)<\/text:h>/gi, '\n$1\n')
    .replace(/<text:p[^>]*>([\s\S]*?)<\/text:p>/gi, '$1\n')
    .replace(/<text:line-break\s*\/>/gi, '\n')
    .replace(/<text:tab\s*\/>/gi, '\t')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")

  const cleaned = cleanTextContent(textWithBreaks)
  const chapters = splitTextIntoChapters(cleaned)
  const totalChars = chapters.reduce((s, c) => s + c.charCount, 0)

  return {
    title,
    author,
    encoding: 'UTF-8 (ODT)',
    chapters,
    toc: buildTocFromChapters(chapters),
    totalChars,
    rawText: cleaned,
  }
}
