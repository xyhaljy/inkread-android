import { gunzipSync, unzipSync } from 'fflate'
import type { BookFormat } from '@/types/book'

export interface UnwrappedFile {
  file: File
  format: BookFormat
  note?: string
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|avif)$/i

const NOVEL_PRIORITY: { re: RegExp; format: BookFormat }[] = [
  { re: /\.epub$/i, format: 'epub' },
  { re: /\.azw3$/i, format: 'azw3' },
  { re: /\.mobi$/i, format: 'mobi' },
  { re: /\.azw$/i, format: 'azw' },
  { re: /\.prc$/i, format: 'prc' },
  { re: /\.fb2$/i, format: 'fb2' },
  { re: /\.pdf$/i, format: 'pdf' },
  { re: /\.docx$/i, format: 'docx' },
  { re: /\.umd$/i, format: 'umd' },
  { re: /\.u?pdb$/i, format: 'pdb' },
  { re: /\.odt$/i, format: 'odt' },
  { re: /\.rtf$/i, format: 'rtf' },
  { re: /\.mhtml?$/i, format: 'mhtml' },
  { re: /\.xhtml?$/i, format: 'html' },
  { re: /\.html?$/i, format: 'html' },
  { re: /\.(md|markdown)$/i, format: 'md' },
  { re: /\.txt$/i, format: 'txt' },
]

export function detectFormatByName(fileName: string): BookFormat {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.fb2.zip')) return 'fb2'
  if (lower.endsWith('.epub')) return 'epub'
  if (lower.endsWith('.mobi')) return 'mobi'
  if (lower.endsWith('.azw3') || lower.endsWith('.kf8')) return 'azw3'
  if (lower.endsWith('.azw')) return 'azw'
  if (lower.endsWith('.prc')) return 'prc'
  if (lower.endsWith('.fb2')) return 'fb2'
  if (lower.endsWith('.cbz')) return 'cbz'
  if (lower.endsWith('.pdf')) return 'pdf'
  if (lower.endsWith('.docx')) return 'docx'
  if (lower.endsWith('.umd')) return 'umd'
  if (lower.endsWith('.pdb') || lower.endsWith('.updb')) return 'pdb'
  if (lower.endsWith('.rtf')) return 'rtf'
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'md'
  if (lower.endsWith('.mht') || lower.endsWith('.mhtml')) return 'mhtml'
  if (lower.endsWith('.html') || lower.endsWith('.htm') || lower.endsWith('.xhtml')) return 'html'
  if (lower.endsWith('.odt')) return 'odt'
  if (lower.endsWith('.zip') || lower.endsWith('.gz')) return 'zip'
  return 'txt'
}

/**
 * Inspects .zip / .gz containers and either detects EPUB / FB2.ZIP / CBZ
 * or extracts the inner novel file(s) seamlessly offline.
 */
export async function unwrapArchiveIfNeeded(file: File): Promise<UnwrappedFile> {
  const lower = file.name.toLowerCase()

  if (lower.endsWith('.fb2.zip')) {
    return { file, format: 'fb2' }
  }

  if (lower.endsWith('.gz') && !lower.endsWith('.tar.gz')) {
    const buf = new Uint8Array(await file.arrayBuffer())
    const inflated = gunzipSync(buf)
    const innerName = file.name.replace(/\.gz$/i, '') || 'novel.txt'
    const innerFormat = detectFormatByName(innerName)
    return {
      file: new File([inflated], innerName),
      format: innerFormat === 'zip' ? 'txt' : innerFormat,
      note: '已从 GZ 压缩包自动解压',
    }
  }

  if (!lower.endsWith('.zip')) {
    return { file, format: detectFormatByName(file.name) }
  }

  const buf = new Uint8Array(await file.arrayBuffer())
  const entries = unzipSync(buf)
  const names = Object.keys(entries).filter(
    (n) => !n.endsWith('/') && !n.startsWith('__MACOSX/') && !n.includes('/._')
  )

  // Detect misnamed EPUB or ODT or DOCX
  if (names.some((n) => n === 'META-INF/container.xml')) {
    return {
      file: new File([buf], file.name.replace(/\.zip$/i, '.epub'), {
        type: 'application/epub+zip',
      }),
      format: 'epub',
    }
  }
  if (names.includes('word/document.xml')) {
    return {
      file: new File([buf], file.name.replace(/\.zip$/i, '.docx')),
      format: 'docx',
    }
  }
  if (names.includes('content.xml') && names.includes('mimetype')) {
    return {
      file: new File([buf], file.name.replace(/\.zip$/i, '.odt')),
      format: 'odt',
    }
  }

  // Detect FB2.ZIP
  if (names.some((n) => /\.fb2$/i.test(n))) {
    return {
      file: new File([buf], file.name.replace(/\.zip$/i, '.fb2.zip')),
      format: 'fb2',
    }
  }

  // Check if archive contains multiple .txt chapter files -> merge into one TXT
  const txtNames = names.filter((n) => /\.txt$/i.test(n)).sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }))
  const otherNovel = NOVEL_PRIORITY.filter((p) => p.format !== 'txt').find((p) =>
    names.some((n) => p.re.test(n))
  )

  if (otherNovel) {
    const entryName = names.find((n) => otherNovel.re.test(n))!
    const baseName = entryName.split('/').pop() || entryName
    const extractedBytes = entries[entryName]
    return {
      file: new File([extractedBytes], baseName),
      format: otherNovel.format,
      note: `已从 ZIP 提取 ${baseName}`,
    }
  }

  if (txtNames.length === 1) {
    const entryName = txtNames[0]
    const baseName = entryName.split('/').pop() || entryName
    return {
      file: new File([entries[entryName]], baseName, { type: 'text/plain' }),
      format: 'txt',
      note: `已从 ZIP 提取 ${baseName}`,
    }
  }

  if (txtNames.length > 1) {
    const chunks: Uint8Array[] = []
    const enc = new TextEncoder()
    for (const name of txtNames) {
      const title = (name.split('/').pop() || name).replace(/\.txt$/i, '')
      chunks.push(enc.encode(`\n\n${title}\n\n`))
      chunks.push(entries[name])
    }
    const total = chunks.reduce((s, c) => s + c.length, 0)
    const merged = new Uint8Array(total)
    let pos = 0
    for (const c of chunks) {
      merged.set(c, pos)
      pos += c.length
    }
    const baseTitle = file.name.replace(/\.zip$/i, '.txt')
    return {
      file: new File([merged], baseTitle, { type: 'text/plain' }),
      format: 'txt',
      note: `已合并 ZIP 内 ${txtNames.length} 个文本文件`,
    }
  }

  // Image-only archive -> treat as CBZ comic book!
  const imageCount = names.filter((n) => IMAGE_EXT_RE.test(n)).length
  if (imageCount > 0) {
    return {
      file: new File([buf], file.name.replace(/\.zip$/i, '.cbz')),
      format: 'cbz',
      note: `已识别为 CBZ 漫画图集（${imageCount} 页）`,
    }
  }

  throw new Error('压缩包中未检测到支持的小说或电子书文件')
}
