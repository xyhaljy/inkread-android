import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { TocItem } from '@/types/book'

// Configure bundled offline worker (zero network requests!)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

export type PdfDocumentProxy = pdfjsLib.PDFDocumentProxy

export async function loadPdfDocument(buffer: ArrayBuffer): Promise<PdfDocumentProxy> {
  const data = new Uint8Array(buffer.slice(0))
  const task = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
    isEvalSupported: false,
  })
  return task.promise
}

export async function inspectPdfMetadata(
  buffer: ArrayBuffer,
  fileName: string
): Promise<{
  title: string
  author: string
  totalPages: number
  coverDataUrl?: string
}> {
  const doc = await loadPdfDocument(buffer)
  try {
    const meta = await doc.getMetadata().catch(() => null)
    const info = (meta?.info as Record<string, unknown> | undefined) || {}
    const title =
      (typeof info.Title === 'string' && info.Title.trim()) ||
      fileName.replace(/\.pdf$/i, '')
    const author =
      (typeof info.Author === 'string' && info.Author.trim()) || '佚名'

    let coverDataUrl: string | undefined
    if (typeof document !== 'undefined') {
      try {
        const page = await doc.getPage(1)
        const viewport = page.getViewport({ scale: 0.45 })
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.floor(viewport.width))
        canvas.height = Math.max(1, Math.floor(viewport.height))
        const ctx = canvas.getContext('2d')
        if (ctx) {
          await page.render({ canvasContext: ctx, viewport }).promise
          coverDataUrl = canvas.toDataURL('image/jpeg', 0.78)
        }
      } catch {
        // Optional cover generation failure
      }
    }

    return {
      title,
      author,
      totalPages: doc.numPages,
      coverDataUrl,
    }
  } finally {
    await doc.destroy()
  }
}

export async function extractPdfOutline(doc: PdfDocumentProxy): Promise<TocItem[]> {
  try {
    const outline = await doc.getOutline()
    if (!outline || outline.length === 0) return []

    const convert = async (items: typeof outline, prefix = 'pdf-toc'): Promise<TocItem[]> => {
      const result: TocItem[] = []
      for (let i = 0; i < items.length; i++) {
        const item = items[i]
        let pageNum: number | undefined
        try {
          let dest = item.dest
          if (typeof dest === 'string') {
            dest = await doc.getDestination(dest)
          }
          if (Array.isArray(dest) && dest[0]) {
            const pageIndex = await doc.getPageIndex(dest[0])
            pageNum = pageIndex + 1
          }
        } catch {
          // Ignore invalid outline destinations
        }
        const subitems =
          item.items && item.items.length > 0
            ? await convert(item.items, `${prefix}-${i}`)
            : undefined
        result.push({
          id: `${prefix}-${i}`,
          label: item.title || `第 ${pageNum ?? i + 1} 页`,
          page: pageNum,
          subitems,
        })
      }
      return result
    }

    return convert(outline)
  } catch {
    return []
  }
}

export async function extractPdfPageText(
  doc: PdfDocumentProxy,
  pageNumber: number
): Promise<string> {
  const page = await doc.getPage(pageNumber)
  const content = await page.getTextContent()
  const lines: string[] = []
  let currentLine = ''
  let lastY: number | null = null

  for (const rawItem of content.items) {
    if (!('str' in rawItem)) continue
    const y = Array.isArray(rawItem.transform) ? rawItem.transform[5] : null
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
      if (currentLine.trim()) lines.push(currentLine.trim())
      currentLine = rawItem.str
    } else {
      currentLine += rawItem.str
    }
    if (rawItem.hasEOL) {
      if (currentLine.trim()) lines.push(currentLine.trim())
      currentLine = ''
    }
    if (y !== null) lastY = y
  }
  if (currentLine.trim()) lines.push(currentLine.trim())

  return lines.join('\n')
}
