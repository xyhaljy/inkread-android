import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type {
  BookRecord,
  DecodedChapterBook,
  NoteRecord,
  ReaderSettings,
  TocItem,
} from '@/types/book'
import { FONT_FAMILIES, HIGHLIGHT_COLORS } from '@/styles/themes'
import { convertChineseAsync, convertChineseSync } from '@/services/chineseConverter'
import type {
  ReaderEngineHandle,
  ReaderLocationUpdate,
  SearchHit,
  TextSelectionPayload,
} from './types'

interface ChapterReaderSurfaceProps {
  book: BookRecord
  decoded: DecodedChapterBook
  settings: ReaderSettings
  notes: NoteRecord[]
  initialChapterIndex?: number
  initialScrollRatio?: number
  onLocationChange: (loc: ReaderLocationUpdate) => void
  onToggleHud: () => void
  onTextSelect: (payload: TextSelectionPayload) => void
}

function renderParagraphWithHighlights(
  text: string,
  chapterNotes: NoteRecord[]
): React.ReactNode {
  if (chapterNotes.length === 0) return text
  const validNotes = chapterNotes.filter((n) => n.quote && text.includes(n.quote))
  if (validNotes.length === 0) return text

  // Apply first matching highlight cleanly (avoids broken overlapping spans)
  const note = validNotes[0]
  const idx = text.indexOf(note.quote)
  if (idx < 0) return text
  const colorSpec = HIGHLIGHT_COLORS[note.color] || HIGHLIGHT_COLORS.amber
  return (
    <>
      {text.slice(0, idx)}
      <mark
        className="rounded-sm px-0.5"
        style={{
          backgroundColor: colorSpec.bg,
          color: 'inherit',
          borderBottom: `2px solid ${colorSpec.border}`,
        }}
      >
        {note.quote}
      </mark>
      {text.slice(idx + note.quote.length)}
    </>
  )
}

export const ChapterReaderSurface = forwardRef<ReaderEngineHandle, ChapterReaderSurfaceProps>(
  function ChapterReaderSurface(
    {
      book,
      decoded,
      settings,
      notes,
      initialChapterIndex = 0,
      initialScrollRatio = 0,
      onLocationChange,
      onToggleHud,
      onTextSelect,
    },
    ref
  ) {
    const safeInitialChapter = Math.max(
      0,
      Math.min(decoded.chapters.length - 1, initialChapterIndex || 0)
    )
    const [chapterIdx, setChapterIdx] = useState(safeInitialChapter)
    const [pageIndex, setPageIndex] = useState(0)
    const [totalChapterPages, setTotalChapterPages] = useState(1)
    const [converterReadyTick, setConverterReadyTick] = useState(0)

    const pendingPageTargetRef = useRef<'start' | 'end' | number>('start')
    const viewportRef = useRef<HTMLDivElement>(null)
    const columnsRef = useRef<HTMLDivElement>(null)
    const scrollContainerRef = useRef<HTMLDivElement>(null)
    const [viewportWidth, setViewportWidth] = useState(360)

    const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null)

    const currentChapter = decoded.chapters[chapterIdx] || decoded.chapters[0]

    // Ensure OpenCC converter is ready when S2T / T2S is selected
    useEffect(() => {
      if (settings.chineseConvert !== 'original') {
        convertChineseAsync('测试', settings.chineseConvert).then(() => {
          setConverterReadyTick((t) => t + 1)
        })
      }
    }, [settings.chineseConvert])

    // Track viewport width for crisp CSS multi-column pagination
    useEffect(() => {
      const el = viewportRef.current
      if (!el) return
      let rafId = 0
      const update = () => {
        cancelAnimationFrame(rafId)
        rafId = requestAnimationFrame(() => {
          if (el.clientWidth > 0) setViewportWidth(el.clientWidth)
        })
      }
      update()
      const ro = new ResizeObserver(update)
      ro.observe(el)
      return () => {
        cancelAnimationFrame(rafId)
        ro.disconnect()
      }
    }, [settings.pagingMode])

    const chapterNotes = useMemo(
      () => notes.filter((n) => n.chapterIndex === chapterIdx),
      [notes, chapterIdx]
    )

    const convertedTitle = useMemo(
      () => convertChineseSync(currentChapter?.title || book.title, settings.chineseConvert),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [currentChapter?.title, book.title, settings.chineseConvert, converterReadyTick]
    )

    const convertedParagraphs = useMemo(() => {
      if (!currentChapter || currentChapter.html) return []
      const txt = convertChineseSync(currentChapter.text || '', settings.chineseConvert)
      return txt
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentChapter, settings.chineseConvert, converterReadyTick])

    const convertedHtml = useMemo(() => {
      if (!currentChapter?.html) return undefined
      return convertChineseSync(currentChapter.html, settings.chineseConvert)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentChapter?.html, settings.chineseConvert, converterReadyTick])

    // Measure paginated column count whenever layout, font, or chapter changes
    const colGap = Math.max(24, settings.marginX * 2)
    const innerColWidth = Math.max(180, viewportWidth - settings.marginX * 2)
    const pageStride = innerColWidth + colGap

    const recalculatePages = useCallback(() => {
      if (settings.pagingMode !== 'paginated') return
      const colEl = columnsRef.current
      if (!colEl || pageStride <= 0) return

      const rawScrollWidth = colEl.scrollWidth
      const pages = Math.max(1, Math.round((rawScrollWidth + colGap) / pageStride))
      setTotalChapterPages(pages)

      const target = pendingPageTargetRef.current
      if (target === 'end') {
        setPageIndex(pages - 1)
        pendingPageTargetRef.current = 'start'
      } else if (typeof target === 'number') {
        setPageIndex(Math.max(0, Math.min(pages - 1, target)))
        pendingPageTargetRef.current = 'start'
      } else {
        setPageIndex((p) => Math.max(0, Math.min(pages - 1, p)))
      }
    }, [settings.pagingMode, pageStride, colGap])

    useLayoutEffect(() => {
      const id = requestAnimationFrame(recalculatePages)
      return () => cancelAnimationFrame(id)
    }, [
      recalculatePages,
      chapterIdx,
      settings.fontSize,
      settings.lineHeight,
      settings.letterSpacing,
      settings.paragraphSpacing,
      settings.marginX,
      settings.fontFamily,
      settings.firstLineIndent,
      settings.textAlign,
      settings.chineseConvert,
      viewportWidth,
      converterReadyTick,
    ])

    // Restore initial scroll ratio once when entering scroll mode
    useEffect(() => {
      if (settings.pagingMode === 'scrolled' && scrollContainerRef.current) {
        const el = scrollContainerRef.current
        if (chapterIdx === safeInitialChapter && initialScrollRatio > 0) {
          const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight)
          el.scrollTop = maxScroll * initialScrollRatio
        } else {
          el.scrollTop = 0
        }
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chapterIdx, settings.pagingMode])

    // Emit accurate progress to ReaderScreen
    const computeOverallProgress = useCallback(
      (cIdx: number, inChapterFraction: number) => {
        const total = Math.max(1, decoded.chapters.length)
        return Math.max(0, Math.min(1, (cIdx + inChapterFraction) / total))
      },
      [decoded.chapters.length]
    )

    useEffect(() => {
      const inChapterFrac =
        settings.pagingMode === 'paginated'
          ? (pageIndex + 1) / Math.max(1, totalChapterPages)
          : 0.05
      const excerpt =
        convertedParagraphs[0]?.slice(0, 72) ||
        currentChapter?.text?.slice(0, 72) ||
        convertedTitle
      onLocationChange({
        progress: computeOverallProgress(chapterIdx, inChapterFrac),
        chapterTitle: convertedTitle,
        chapterIndex: chapterIdx,
        scrollRatio: settings.pagingMode === 'paginated' ? pageIndex / Math.max(1, totalChapterPages) : 0,
        subPageLabel:
          settings.pagingMode === 'paginated'
            ? `${pageIndex + 1}/${totalChapterPages}`
            : `${chapterIdx + 1}/${decoded.chapters.length}章`,
        excerpt,
      })
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chapterIdx, pageIndex, totalChapterPages, settings.pagingMode, convertedTitle])

    const goNext = useCallback(() => {
      if (settings.pagingMode === 'paginated') {
        if (pageIndex + 1 < totalChapterPages) {
          setPageIndex((p) => p + 1)
        } else if (chapterIdx + 1 < decoded.chapters.length) {
          pendingPageTargetRef.current = 0
          setChapterIdx((c) => c + 1)
          setPageIndex(0)
        }
      } else {
        const el = scrollContainerRef.current
        if (!el) return
        if (el.scrollTop + el.clientHeight < el.scrollHeight - 24) {
          el.scrollBy({ top: el.clientHeight * 0.85, behavior: 'smooth' })
        } else if (chapterIdx + 1 < decoded.chapters.length) {
          setChapterIdx((c) => c + 1)
        }
      }
    }, [settings.pagingMode, pageIndex, totalChapterPages, chapterIdx, decoded.chapters.length])

    const goPrev = useCallback(() => {
      if (settings.pagingMode === 'paginated') {
        if (pageIndex > 0) {
          setPageIndex((p) => p - 1)
        } else if (chapterIdx > 0) {
          pendingPageTargetRef.current = 'end'
          setChapterIdx((c) => c - 1)
        }
      } else {
        const el = scrollContainerRef.current
        if (!el) return
        if (el.scrollTop > 24) {
          el.scrollBy({ top: -el.clientHeight * 0.85, behavior: 'smooth' })
        } else if (chapterIdx > 0) {
          setChapterIdx((c) => c - 1)
        }
      }
    }, [settings.pagingMode, pageIndex, chapterIdx])

    const checkTextSelection = useCallback(() => {
      const sel = window.getSelection()?.toString().trim()
      if (sel && sel.length >= 2) {
        onTextSelect({
          quote: sel.slice(0, 400),
          chapterIndex: chapterIdx,
        })
        return true
      }
      return false
    }, [chapterIdx, onTextSelect])

    const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
      if (checkTextSelection()) return
      const rect = e.currentTarget.getBoundingClientRect()
      const ratio = (e.clientX - rect.left) / Math.max(1, rect.width)

      if (settings.pagingMode === 'scrolled') {
        if (ratio >= 0.22 && ratio <= 0.78) {
          onToggleHud()
        }
        return
      }

      if (ratio < 0.3) {
        goPrev()
      } else if (ratio > 0.7) {
        goNext()
      } else {
        onToggleHud()
      }
    }

    const handleTouchStart = (e: React.TouchEvent) => {
      if (e.touches.length !== 1) return
      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        time: Date.now(),
      }
    }

    const handleTouchEnd = (e: React.TouchEvent) => {
      if (checkTextSelection()) return
      const start = touchStartRef.current
      touchStartRef.current = null
      if (!start || e.changedTouches.length !== 1) return
      const dx = e.changedTouches[0].clientX - start.x
      const dy = e.changedTouches[0].clientY - start.y
      const elapsed = Date.now() - start.time

      if (
        settings.pagingMode === 'paginated' &&
        Math.abs(dx) > 40 &&
        Math.abs(dx) > Math.abs(dy) * 1.25 &&
        elapsed < 600
      ) {
        if (dx < 0) goNext()
        else goPrev()
      }
    }

    const handleScroll = () => {
      const el = scrollContainerRef.current
      if (!el) return
      const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight)
      const ratio = Math.max(0, Math.min(1, el.scrollTop / maxScroll))
      onLocationChange({
        progress: computeOverallProgress(chapterIdx, ratio),
        chapterTitle: convertedTitle,
        chapterIndex: chapterIdx,
        scrollRatio: ratio,
        subPageLabel: `${chapterIdx + 1}/${decoded.chapters.length}章`,
      })
    }

    useImperativeHandle(ref, () => ({
      prev: goPrev,
      next: goNext,
      goToProgress: (fraction: number) => {
        const clamped = Math.max(0, Math.min(0.9999, fraction))
        const targetChapter = Math.floor(clamped * decoded.chapters.length)
        pendingPageTargetRef.current = 0
        setChapterIdx(Math.min(decoded.chapters.length - 1, targetChapter))
        setPageIndex(0)
      },
      goToTocItem: (item: TocItem) => {
        if (typeof item.index === 'number') {
          pendingPageTargetRef.current = 0
          setChapterIdx(Math.max(0, Math.min(decoded.chapters.length - 1, item.index)))
          setPageIndex(0)
        }
      },
      goToLocation: (loc) => {
        if (typeof loc.chapterIndex === 'number') {
          pendingPageTargetRef.current = 0
          setChapterIdx(Math.max(0, Math.min(decoded.chapters.length - 1, loc.chapterIndex)))
          setPageIndex(0)
        }
      },
      search: async (query: string): Promise<SearchHit[]> => {
        const q = query.trim().toLowerCase()
        if (!q) return []
        const hits: SearchHit[] = []
        for (let i = 0; i < decoded.chapters.length; i++) {
          const ch = decoded.chapters[i]
          const hay = (ch.text || '').toLowerCase()
          let pos = hay.indexOf(q)
          while (pos >= 0 && hits.length < 100) {
            const start = Math.max(0, pos - 24)
            const end = Math.min((ch.text || '').length, pos + q.length + 38)
            hits.push({
              id: `chit-${i}-${pos}`,
              chapterTitle: ch.title,
              excerpt: (ch.text || '').slice(start, end).replace(/\s+/g, ' '),
              chapterIndex: i,
            })
            pos = hay.indexOf(q, pos + q.length)
          }
          if (hits.length >= 100) break
        }
        return hits
      },
      getCurrentTextForTts: async () => {
        const ch = decoded.chapters[chapterIdx]
        if (!ch) return ''
        return convertChineseSync(`${ch.title}\n${ch.text || ''}`, settings.chineseConvert)
      },
      advanceForTts: async () => {
        if (chapterIdx + 1 >= decoded.chapters.length) return null
        const nextIdx = chapterIdx + 1
        pendingPageTargetRef.current = 0
        setChapterIdx(nextIdx)
        setPageIndex(0)
        const nextCh = decoded.chapters[nextIdx]
        return convertChineseSync(`${nextCh.title}\n${nextCh.text || ''}`, settings.chineseConvert)
      },
      clearSelection: () => {
        window.getSelection()?.removeAllRanges()
      },
    }))

    const proseStyle: React.CSSProperties = {
      fontFamily: FONT_FAMILIES[settings.fontFamily].css,
      fontSize: `${settings.fontSize}px`,
      lineHeight: settings.lineHeight,
      letterSpacing: `${settings.letterSpacing}px`,
      textAlign: settings.textAlign,
      color: 'var(--text)',
      ['--reader-para-gap' as string]: `${settings.paragraphSpacing}px`,
    }

    const renderChapterBody = () => (
      <article
        className={`novel-prose ${settings.firstLineIndent ? 'indent-first' : ''}`}
        style={proseStyle}
      >
        <h2
          className="text-[1.28em] font-semibold mb-6 mt-1 leading-snug"
          style={{ color: 'var(--text)', textIndent: 0 }}
        >
          {convertedTitle}
        </h2>

        {convertedHtml ? (
          <div dangerouslySetInnerHTML={{ __html: convertedHtml }} />
        ) : (
          convertedParagraphs.map((para, idx) => (
            <p key={idx}>{renderParagraphWithHighlights(para, chapterNotes)}</p>
          ))
        )}
      </article>
    )

    if (settings.pagingMode === 'paginated') {
      return (
        <div
          ref={viewportRef}
          onClick={handleSurfaceClick}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onMouseUp={() => setTimeout(checkTextSelection, 20)}
          className="w-full h-full overflow-hidden relative select-text"
          style={{
            paddingLeft: `${settings.marginX}px`,
            paddingRight: `${settings.marginX}px`,
            paddingTop: '14px',
            paddingBottom: '10px',
          }}
        >
          <div
            ref={columnsRef}
            className="paginated-columns transition-transform duration-200 ease-out"
            style={{
              height: '100%',
              columnWidth: `${innerColWidth}px`,
              columnGap: `${colGap}px`,
              transform: `translate3d(-${pageIndex * pageStride}px, 0, 0)`,
              willChange: 'transform',
            }}
          >
            {renderChapterBody()}
          </div>
        </div>
      )
    }

    return (
      <div
        ref={scrollContainerRef}
        onClick={handleSurfaceClick}
        onScroll={handleScroll}
        onMouseUp={() => setTimeout(checkTextSelection, 20)}
        className="w-full h-full overflow-y-auto select-text"
        style={{
          paddingLeft: `${settings.marginX}px`,
          paddingRight: `${settings.marginX}px`,
          paddingTop: '18px',
          paddingBottom: '48px',
        }}
      >
        {renderChapterBody()}

        {/* End-of-chapter controls in scroll mode */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-10 pt-5 flex items-center justify-between gap-3"
        >
          <button
            disabled={chapterIdx === 0}
            onClick={() => setChapterIdx((c) => Math.max(0, c - 1))}
            className="flex-1 py-2.5 rounded-full soft-tonal text-xs font-medium disabled:opacity-35"
            style={{ color: 'var(--text)' }}
          >
            上一章
          </button>
          <button
            disabled={chapterIdx + 1 >= decoded.chapters.length}
            onClick={() =>
              setChapterIdx((c) => Math.min(decoded.chapters.length - 1, c + 1))
            }
            className="flex-1 py-2.5 rounded-full text-xs font-medium disabled:opacity-35"
            style={{
              backgroundColor: 'var(--text)',
              color: 'var(--surface-elevated)',
            }}
          >
            下一章
          </button>
        </div>
      </div>
    )
  }
)
