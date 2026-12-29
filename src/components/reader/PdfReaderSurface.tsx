import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import { ZoomIn, ZoomOut, FileText, FileImage } from 'lucide-react'
import type { BookRecord, ReaderSettings, TocItem } from '@/types/book'
import { FONT_FAMILIES, THEMES } from '@/styles/themes'
import {
  extractPdfOutline,
  extractPdfPageText,
  loadPdfDocument,
  type PdfDocumentProxy,
} from '@/decoders/pdfDecoder'
import { convertChineseSync } from '@/services/chineseConverter'
import type {
  ReaderEngineHandle,
  ReaderLocationUpdate,
  SearchHit,
  TextSelectionPayload,
} from './types'

interface PdfReaderSurfaceProps {
  book: BookRecord
  buffer: ArrayBuffer
  settings: ReaderSettings
  reflowMode: boolean
  onToggleReflowMode: () => void
  initialPage?: number
  onTocLoaded: (toc: TocItem[]) => void
  onLocationChange: (loc: ReaderLocationUpdate) => void
  onToggleHud: () => void
  onTextSelect: (payload: TextSelectionPayload) => void
  onError: (msg: string) => void
}

export const PdfReaderSurface = forwardRef<ReaderEngineHandle, PdfReaderSurfaceProps>(
  function PdfReaderSurface(
    {
      book,
      buffer,
      settings,
      reflowMode,
      onToggleReflowMode,
      initialPage = 1,
      onTocLoaded,
      onLocationChange,
      onToggleHud,
      onTextSelect,
      onError,
    },
    ref
  ) {
    const [doc, setDoc] = useState<PdfDocumentProxy | null>(null)
    const [totalPages, setTotalPages] = useState(book.totalPages || 1)
    const [pageNum, setPageNum] = useState(Math.max(1, initialPage || 1))
    const [zoom, setZoom] = useState(1.0)
    const [loading, setLoading] = useState(true)
    const [reflowText, setReflowText] = useState('')

    const canvasRef = useRef<HTMLCanvasElement>(null)
    const containerRef = useRef<HTMLDivElement>(null)
    const renderTaskRef = useRef<{ cancel: () => void } | null>(null)
    const touchStartRef = useRef<{ x: number; y: number } | null>(null)

    const theme = THEMES[settings.theme]

    // Load PDF document once
    useEffect(() => {
      let cancelled = false
      let loadedDoc: PdfDocumentProxy | null = null
      setLoading(true)

      loadPdfDocument(buffer)
        .then(async (pdfDoc) => {
          if (cancelled) {
            pdfDoc.destroy()
            return
          }
          loadedDoc = pdfDoc
          setDoc(pdfDoc)
          setTotalPages(pdfDoc.numPages)
          setPageNum((p) => Math.max(1, Math.min(pdfDoc.numPages, p)))
          const outline = await extractPdfOutline(pdfDoc)
          if (!cancelled) {
            onTocLoaded(
              outline.length > 0
                ? outline
                : Array.from({ length: Math.min(pdfDoc.numPages, 200) }, (_, idx) => ({
                    id: `pdf-p-${idx + 1}`,
                    label: `第 ${idx + 1} 页`,
                    page: idx + 1,
                  }))
            )
            setLoading(false)
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setLoading(false)
            onError(`PDF 解码失败：${err instanceof Error ? err.message : '文件损坏或受密码保护'}`)
          }
        })

      return () => {
        cancelled = true
        loadedDoc?.destroy()
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [book.id, buffer])

    // Render current page (either canvas or reflow text)
    useEffect(() => {
      if (!doc) return
      let cancelled = false

      if (reflowMode) {
        extractPdfPageText(doc, pageNum)
          .then((txt) => {
            if (!cancelled) setReflowText(txt)
          })
          .catch(() => {
            if (!cancelled) setReflowText('（当前页面为扫描图片，暂无可提取文本，请切换回原版页面模式查看）')
          })
      } else {
        const canvas = canvasRef.current
        const container = containerRef.current
        if (!canvas || !container) return

        doc.getPage(pageNum).then((page) => {
          if (cancelled) return
          const baseViewport = page.getViewport({ scale: 1 })
          const availWidth = Math.max(240, container.clientWidth - 16)
          const fitScale = availWidth / baseViewport.width
          const finalScale = fitScale * zoom
          const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
          const viewport = page.getViewport({ scale: finalScale * dpr })

          canvas.width = Math.floor(viewport.width)
          canvas.height = Math.floor(viewport.height)
          canvas.style.width = `${Math.floor(viewport.width / dpr)}px`
          canvas.style.height = `${Math.floor(viewport.height / dpr)}px`

          const ctx = canvas.getContext('2d')
          if (!ctx) return

          try {
            renderTaskRef.current?.cancel()
          } catch {
            // Ignore
          }
          const task = page.render({ canvasContext: ctx, viewport })
          renderTaskRef.current = task
          task.promise.catch(() => {})
        })
      }

      onLocationChange({
        progress: totalPages > 0 ? pageNum / totalPages : 0,
        chapterTitle: `第 ${pageNum} 页 / 共 ${totalPages} 页`,
        page: pageNum,
        totalPages,
        subPageLabel: `${pageNum}/${totalPages}`,
      })

      return () => {
        cancelled = true
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [doc, pageNum, zoom, reflowMode, totalPages])

    const goNext = useCallback(() => {
      setPageNum((p) => Math.min(totalPages, p + 1))
    }, [totalPages])

    const goPrev = useCallback(() => {
      setPageNum((p) => Math.max(1, p - 1))
    }, [])

    useImperativeHandle(ref, () => ({
      prev: goPrev,
      next: goNext,
      goToProgress: (fraction: number) => {
        const target = Math.max(1, Math.min(totalPages, Math.round(fraction * totalPages) || 1))
        setPageNum(target)
      },
      goToTocItem: (item: TocItem) => {
        if (item.page) setPageNum(Math.max(1, Math.min(totalPages, item.page)))
      },
      goToLocation: (loc) => {
        if (loc.page) setPageNum(Math.max(1, Math.min(totalPages, loc.page)))
      },
      search: async (query: string): Promise<SearchHit[]> => {
        if (!doc || !query.trim()) return []
        const q = query.trim().toLowerCase()
        const hits: SearchHit[] = []
        const scanLimit = Math.min(doc.numPages, 300)
        for (let p = 1; p <= scanLimit; p++) {
          const text = await extractPdfPageText(doc, p).catch(() => '')
          const idx = text.toLowerCase().indexOf(q)
          if (idx >= 0) {
            const start = Math.max(0, idx - 22)
            const end = Math.min(text.length, idx + q.length + 38)
            hits.push({
              id: `pdfhit-${p}`,
              chapterTitle: `第 ${p} 页`,
              excerpt: text.slice(start, end).replace(/\s+/g, ' '),
              page: p,
            })
            if (hits.length >= 60) break
          }
        }
        return hits
      },
      getCurrentTextForTts: async () => {
        if (!doc) return ''
        const text = await extractPdfPageText(doc, pageNum).catch(() => '')
        return convertChineseSync(text, settings.chineseConvert)
      },
      advanceForTts: async () => {
        if (!doc || pageNum >= totalPages) return null
        const nextP = pageNum + 1
        setPageNum(nextP)
        const text = await extractPdfPageText(doc, nextP).catch(() => '')
        return convertChineseSync(text, settings.chineseConvert)
      },
      clearSelection: () => {
        window.getSelection()?.removeAllRanges()
      },
    }))

    const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
      const sel = window.getSelection()?.toString().trim()
      if (sel && sel.length >= 2) {
        onTextSelect({ quote: sel.slice(0, 400), page: pageNum })
        return
      }
      const rect = e.currentTarget.getBoundingClientRect()
      const ratio = (e.clientX - rect.left) / Math.max(1, rect.width)
      if (ratio < 0.28) goPrev()
      else if (ratio > 0.72) goNext()
      else onToggleHud()
    }

    const handleTouchStart = (e: React.TouchEvent) => {
      if (e.touches.length === 1) {
        touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
      }
    }

    const handleTouchEnd = (e: React.TouchEvent) => {
      const start = touchStartRef.current
      touchStartRef.current = null
      if (!start || e.changedTouches.length !== 1) return
      const dx = e.changedTouches[0].clientX - start.x
      const dy = e.changedTouches[0].clientY - start.y
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        if (dx < 0) goNext()
        else goPrev()
      }
    }

    return (
      <div
        ref={containerRef}
        onClick={handleClick}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="w-full h-full overflow-auto relative flex flex-col items-center"
      >
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3">
            <div
              className="w-7 h-7 rounded-full border-2 border-t-transparent animate-spin"
              style={{ borderColor: 'var(--accent)', borderTopColor: 'transparent' }}
            />
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              正在离线解码 PDF 文档...
            </span>
          </div>
        ) : reflowMode ? (
          <div
            className="w-full max-w-2xl px-5 py-6 novel-prose"
            style={{
              fontFamily: FONT_FAMILIES[settings.fontFamily].css,
              fontSize: `${settings.fontSize}px`,
              lineHeight: settings.lineHeight,
              letterSpacing: `${settings.letterSpacing}px`,
              textAlign: settings.textAlign,
              color: 'var(--text)',
            }}
          >
            <div className="text-xs mb-4 font-sans" style={{ color: 'var(--text-muted)' }}>
              PDF 纯文本重排模式 · 第 {pageNum} / {totalPages} 页
            </div>
            {(convertChineseSync(reflowText, settings.chineseConvert) || '（此页无文本层）')
              .split('\n')
              .filter((l) => l.trim())
              .map((line, i) => (
                <p key={i}>{line}</p>
              ))}
          </div>
        ) : (
          <div className="py-3 px-2 flex justify-center">
            <canvas
              ref={canvasRef}
              className="rounded-md shadow-md transition-all"
              style={{
                filter: theme.isDark ? 'invert(0.88) hue-rotate(180deg) contrast(0.95)' : 'none',
              }}
            />
          </div>
        )}

        {/* Compact floating PDF quick controls */}
        {!loading && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed bottom-12 right-3 z-20 flex items-center gap-1 p-1 rounded-full soft-float"
          >
            {!reflowMode && (
              <>
                <button
                  onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.15).toFixed(2)))}
                  className="p-1.5 rounded-full"
                  style={{ color: 'var(--text)' }}
                  title="缩小"
                >
                  <ZoomOut size={15} />
                </button>
                <span className="text-[10px] tabular-nums px-1" style={{ color: 'var(--text-muted)' }}>
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  onClick={() => setZoom((z) => Math.min(2.0, +(z + 0.15).toFixed(2)))}
                  className="p-1.5 rounded-full"
                  style={{ color: 'var(--text)' }}
                  title="放大"
                >
                  <ZoomIn size={15} />
                </button>
              </>
            )}
            <button
              onClick={onToggleReflowMode}
              className="px-2.5 py-1 rounded-full text-[11px] font-medium flex items-center gap-1"
              style={{
                backgroundColor: reflowMode ? 'var(--accent)' : 'var(--accent-soft)',
                color: reflowMode ? '#FBF8F1' : 'var(--accent)',
              }}
              title="切换 PDF 原版/纯文本小说重排"
            >
              {reflowMode ? <FileImage size={13} /> : <FileText size={13} />}
              <span>{reflowMode ? '原版' : '重排'}</span>
            </button>
          </div>
        )}
      </div>
    )
  }
)
