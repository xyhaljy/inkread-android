import type { DecodedChapterBook } from '@/types/book'
import {
  buildTocFromChapters,
  cleanTextContent,
  extractTitleAndAuthor,
  splitTextIntoChapters,
} from './txtDecoder'

const SKIP_DESTINATIONS = new Set([
  'fonttbl',
  'colortbl',
  'stylesheet',
  'info',
  'pict',
  'object',
  'header',
  'footer',
  'headerl',
  'headerr',
  'headerf',
  'footerl',
  'footerr',
  'footerf',
  'footnote',
  'xe',
  'tc',
  'rxe',
  'bkmkstart',
  'bkmkend',
  'listtable',
  'listoverridetable',
  'revtbl',
  'rsidtbl',
  'generator',
  'mmathPr',
  'themedata',
  'colorschememapping',
  'latentstyles',
  'datastore',
])

function codePageToEncoding(cpg: number): string {
  switch (cpg) {
    case 936:
    case 54936:
      return 'gb18030'
    case 950:
      return 'big5'
    case 932:
      return 'shift_jis'
    case 949:
      return 'euc-kr'
    case 65001:
      return 'utf-8'
    default:
      return 'windows-1252'
  }
}

/**
 * Pure-JS RTF decoder with Chinese codepage (\ansicpg936 / \ansicpg950),
 * Unicode (\uN), and hex byte (\'hh) multi-byte stream decoding.
 */
export function decodeRtfNovel(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string
): DecodedChapterBook {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  const raw = new TextDecoder('latin1').decode(bytes)

  const cpgMatch = raw.match(/\\ansicpg(\d+)/)
  const encoding = cpgMatch ? codePageToEncoding(parseInt(cpgMatch[1], 10)) : 'gb18030'
  const hexDecoder = new TextDecoder(encoding, { fatal: false })

  const stack: { uc: number; skip: boolean }[] = [{ uc: 1, skip: false }]
  const out: string[] = []
  let hexBytes: number[] = []
  let skipChars = 0

  const flushHex = () => {
    if (hexBytes.length === 0) return
    out.push(hexDecoder.decode(new Uint8Array(hexBytes)))
    hexBytes = []
  }

  let i = 0
  const len = raw.length

  while (i < len) {
    const ch = raw[i]
    const state = stack[stack.length - 1]

    if (ch === '{') {
      flushHex()
      stack.push({ uc: state.uc, skip: state.skip })
      i++
      continue
    }

    if (ch === '}') {
      flushHex()
      if (stack.length > 1) stack.pop()
      i++
      continue
    }

    if (ch === '\r' || ch === '\n') {
      i++
      continue
    }

    if (ch === '\\') {
      i++
      if (i >= len) break
      const next = raw[i]

      // Escaped literal characters
      if (next === '\\' || next === '{' || next === '}') {
        flushHex()
        if (!state.skip) {
          if (skipChars > 0) skipChars--
          else out.push(next)
        }
        i++
        continue
      }

      if (next === '~') {
        flushHex()
        if (!state.skip) out.push(' ')
        i++
        continue
      }

      if (next === '_' || next === '-') {
        flushHex()
        if (!state.skip) out.push('-')
        i++
        continue
      }

      if (next === '*') {
        flushHex()
        state.skip = true
        i++
        continue
      }

      if (next === "'") {
        // Hex escape \'hh
        const hex = raw.slice(i + 1, i + 3)
        i += 3
        if (!state.skip) {
          if (skipChars > 0) {
            skipChars--
          } else {
            const val = parseInt(hex, 16)
            if (!Number.isNaN(val)) hexBytes.push(val)
          }
        }
        continue
      }

      if (next === '\r' || next === '\n') {
        flushHex()
        if (!state.skip) out.push('\n')
        i++
        continue
      }

      // Control word
      let word = ''
      while (i < len && /[a-zA-Z]/.test(raw[i])) {
        word += raw[i++]
      }

      let paramStr = ''
      if (i < len && (raw[i] === '-' || /[0-9]/.test(raw[i]))) {
        if (raw[i] === '-') paramStr += raw[i++]
        while (i < len && /[0-9]/.test(raw[i])) {
          paramStr += raw[i++]
        }
      }

      // Consume optional single space delimiter
      if (i < len && raw[i] === ' ') i++

      if (word === 'u' && paramStr) {
        flushHex()
        let codePoint = parseInt(paramStr, 10)
        if (codePoint < 0) codePoint += 65536
        if (!state.skip) {
          out.push(String.fromCharCode(codePoint))
        }
        skipChars = state.uc
        continue
      }

      flushHex()

      if (word === 'uc' && paramStr) {
        state.uc = Math.max(0, parseInt(paramStr, 10))
      } else if (SKIP_DESTINATIONS.has(word)) {
        state.skip = true
      } else if (!state.skip) {
        if (word === 'par' || word === 'line' || word === 'sect' || word === 'page') {
          out.push('\n')
        } else if (word === 'tab') {
          out.push('\t')
        } else if (word === 'emdash') {
          out.push('—')
        } else if (word === 'endash') {
          out.push('–')
        } else if (word === 'lquote') {
          out.push('‘')
        } else if (word === 'rquote') {
          out.push('’')
        } else if (word === 'ldblquote') {
          out.push('“')
        } else if (word === 'rdblquote') {
          out.push('”')
        }
      }
      continue
    }

    flushHex()
    if (!state.skip) {
      if (skipChars > 0) {
        skipChars--
      } else {
        out.push(ch)
      }
    }
    i++
  }

  flushHex()

  const cleaned = cleanTextContent(out.join(''))
  const { title, author } = extractTitleAndAuthor(fileName, cleaned)
  const chapters = splitTextIntoChapters(cleaned)
  const totalChars = chapters.reduce((sum, c) => sum + c.charCount, 0)

  return {
    title,
    author,
    encoding: `${encoding} (RTF)`,
    chapters,
    toc: buildTocFromChapters(chapters),
    totalChars,
    rawText: cleaned,
  }
}
