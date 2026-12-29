import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import '@/vendor/foliate-js/view.js'
import type { FoliateTocItem, FoliateViewElement } from '@/vendor/foliate-js/view.js'
import { Overlayer } from '@/vendor/foliate-js/overlayer.js'
import type { BookRecord, NoteRecord, ReaderSettings, TocItem } from '@/types/book'
import { FONT_FAMILIES, HIGHLIGHT_COLORS, THEMES } from '@/styles/themes'
import type {
  ReaderEngineHandle,
  ReaderLocationUpdate,
  SearchHit,
  TextSelectionPayload,
} from './types'

interface FoliateReaderSurfaceProps {
  book: BookRecord
  buffer: ArrayBuffer
  settings: ReaderSettings
  notes: NoteRecord[]
  initialCfi?: string
  onTocLoaded: (toc: TocItem[]) => void
  onLocationChange: (loc: ReaderLocationUpdate) => void
  onToggleHud: () => void
  onTextSelect: (payload: TextSelectionPayload) => void
  onError: (msg: string) => void
}

function mapToc(items?: FoliateTocItem[], prefix = 'ftoc'): TocItem[] {
  if (!items || items.length === 0) return []
  return items.map((item, idx) => ({
    id: `${prefix}-${idx}`,
    label: (item.label || `章节 ${idx + 1}`).trim(),
    href: item.href,
    subitems: item.subitems?.length ? mapToc(item.subitems, `${prefix}-${idx}`) : undefined,
  }))
}

function buildFoliateCss(settings: ReaderSettings): string {
  const theme = THEMES[settings.theme]
  const font = FONT_FAMILIES[settings.fontFamily]
  return `
    @namespace epub "http://www.idpf.org/2007/ops";
    html {
      color-scheme: ${theme.isDark ? 'dark' : 'light'};
      background-color: ${theme.readerBg} !important;
      color: ${theme.text} !important;
    }
    body {
      background-color: ${theme.readerBg} !important;
      color: ${theme.text} !important;
      font-family: ${font.css} !important;
      font-size: ${settings.fontSize}px !important;
      line-height: ${settings.lineHeight} !important;
      letter-spacing: ${settings.letterSpacing}px !important;
      -webkit-font-smoothing: antialiased;
    }
    p, div, span, li, blockquote, dd {
      color: inherit !important;
      font-family: ${font.css} !important;
      line-height: ${settings.lineHeight} !important;
    }
    p {
      text-align: ${settings.textAlign} !important;
      text-indent: ${settings.firstLineIndent ? '2em' : '0'} !important;
      margin-bottom: ${settings.paragraphSpacing}px !important;
      margin-top: 0 !important;
    }
    h1, h2, h3, h4 {
      color: ${theme.text} !important;
      text-indent: 0 !important;
      line-height: 1.4 !important;
      margin: 1.2em 0 0.7em !important;
    }
    a:link, a:visited {
      color: ${theme.accent} !important;
    }
    img, svg {
      max-width: 100% !important;
      height: auto !important;
    }
    pre {
      white-space: pre-wrap !important;
    }
    ::selection {
      background: ${theme.accentSoft};
    }
  `
}

export const FoliateReaderSurface = forwardRef<ReaderEngineHandle, FoliateReaderSurfaceProps>(
  function FoliateReaderSurface(
    {
      book,
      buffer,
      settings,
      notes,
      initialCfi,
      onTocLoaded,
      onLocationChange,
      onToggleHud,
      onTextSelect,
      onError,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement>(null)
    const viewRef = useRef<FoliateViewElement | null>(null)
    const [loading, setLoading] = useState(true)

    const settingsRef = useRef(settings)
    settingsRef.current = settings
    const notesRef = useRef(notes)
    notesRef.current = notes
    const onToggleHudRef = useRef(onToggleHud)
    onToggleHudRef.current = onToggleHud
    const onTextSelectRef = useRef(onTextSelect)
    onTextSelectRef.current = onTextSelect
    const onLocationChangeRef = useRef(onLocationChange)
    onLocationChangeRef.current = onLocationChange

    const applyVisualSettings = useCallback((view: FoliateViewElement, s: ReaderSettings) => {
      if (!view.renderer) return
      view.renderer.setAttribute('flow', s.pagingMode === 'scrolled' ? 'scrolled' : 'paginated')
      view.renderer.setAttribute('max-column-count', '1')
      view.renderer.setAttribute('gap', '5%')
      view.renderer.setAttribute('margin', `${Math.max(12, s.marginX)}px`)
      view.renderer.setStyles?.(buildFoliateCss(s))
    }, [])

    const syncAnnotations = useCallback(async (view: FoliateViewElement, noteList: NoteRecord[]) => {
      for (const n of noteList) {
        if (!n.cfi) continue
        const colorSpec = HIGHLIGHT_COLORS[n.color] || HIGHLIGHT_COLORS.amber
        try {
          await view.addAnnotation({ value: n.cfi, color: colorSpec.dot, note: n.note })
        } catch {
          // Annotation section may not be loaded yet
        }
      }
    }, [])

    useEffect(() => {
      let cancelled = false
      const container = containerRef.current
      if (!container) return

      setLoading(true)
      container.innerHTML = ''

      const view = document.createElement('foliate-view') as FoliateViewElement
      view.style.width = '100%'
      view.style.height = '100%'
      view.style.display = 'block'
      container.appendChild(view)
      viewRef.current = view

      const handleDrawAnnotation = (ev: Event) => {
        const detail = (
          ev as CustomEvent<{
            draw: (fn: unknown, opts?: { color?: string }) => void
            annotation: { color?: string }
          }>
        ).detail
        detail.draw(Overlayer.highlight, { color: detail.annotation.color || '#E6A82E' })
      }

      const handleRelocate = (ev: Event) => {
        const detail = (
          ev as CustomEvent<{
            fraction?: number
            cfi?: string
            tocItem?: { label?: string }
            section?: { current?: number; total?: number }
            location?: { current?: number; total?: number }
            range?: Range
          }>
        ).detail
        if (!detail) return
        let excerpt = ''
        try {
          excerpt = detail.range?.toString().replace(/\s+/g, ' ').trim().slice(0, 80) || ''
        } catch {
          // Ignore
        }
        onLocationChangeRef.current({
          progress: typeof detail.fraction === 'number' ? detail.fraction : 0,
          chapterTitle: detail.tocItem?.label?.trim() || book.title,
          cfi: detail.cfi,
          subPageLabel:
            detail.location?.current && detail.location?.total
              ? `${detail.location.current}/${detail.location.total}`
              : undefined,
          excerpt,
        })
      }

      const handleLoad = (ev: Event) => {
        const detail = (ev as CustomEvent<{ doc: Document; index: number }>).detail
        if (!detail?.doc) return
        const { doc, index } = detail

        let touchStartX = 0
        let touchStartY = 0
        let touchStartTime = 0

        doc.addEventListener(
          'touchstart',
          (e: TouchEvent) => {
            if (e.touches.length !== 1) return
            touchStartX = e.touches[0].clientX
            touchStartY = e.touches[0].clientY
            touchStartTime = Date.now()
          },
          { passive: true }
        )

        doc.addEventListener(
          'touchend',
          (e: TouchEvent) => {
            if (e.changedTouches.length !== 1) return
            const sel = doc.getSelection()?.toString().trim()
            if (sel && sel.length >= 2) {
              const range = doc.getSelection()?.getRangeAt(0)
              const cfi = range ? view.getCFI(index, range) : undefined
              onTextSelectRef.current({ quote: sel.slice(0, 400), cfi })
              return
            }

            const dx = e.changedTouches[0].clientX - touchStartX
            const dy = e.changedTouches[0].clientY - touchStartY
            const elapsed = Date.now() - touchStartTime

            if (
              settingsRef.current.pagingMode === 'paginated' &&
              Math.abs(dx) > 42 &&
              Math.abs(dx) > Math.abs(dy) * 1.3 &&
              elapsed < 600
            ) {
              if (dx < 0) view.next()
              else view.prev()
            }
          },
          { passive: true }
        )

        doc.addEventListener('mouseup', () => {
          setTimeout(() => {
            const sel = doc.getSelection()?.toString().trim()
            if (sel && sel.length >= 2) {
              const range = doc.getSelection()?.getRangeAt(0)
              const cfi = range ? view.getCFI(index, range) : undefined
              onTextSelectRef.current({ quote: sel.slice(0, 400), cfi })
            }
          }, 20)
        })

        doc.addEventListener('click', (e: MouseEvent) => {
          const target = e.target as HTMLElement | null
          if (target?.closest('a[href]')) return
          const sel = doc.getSelection()?.toString().trim()
          if (sel && sel.length > 0) return

          // Compute click X relative to the visible outer viewport, because foliate-js
          // paginated iframes can be multiple screen widths wide.
          const hostRect = containerRef.current?.getBoundingClientRect()
          const hostLeft = hostRect?.left ?? 0
          const hostWidth = hostRect?.width || window.innerWidth || 1
          const frameEl = doc.defaultView?.frameElement as HTMLElement | null
          let relX: number
          if (frameEl) {
            const frameRect = frameEl.getBoundingClientRect()
            relX = frameRect.left + e.clientX - hostLeft
          } else {
            relX = ((e.clientX % hostWidth) + hostWidth) % hostWidth
          }
          const ratio = Math.max(0, Math.min(1, relX / hostWidth))

          if (settingsRef.current.pagingMode === 'scrolled') {
            if (ratio >= 0.2 && ratio <= 0.8) {
              onToggleHudRef.current()
            }
            return
          }

          if (ratio < 0.3) {
            view.prev()
          } else if (ratio > 0.7) {
            view.next()
          } else {
            onToggleHudRef.current()
          }
        })

        syncAnnotations(view, notesRef.current)
      }

      view.addEventListener('draw-annotation', handleDrawAnnotation)
      view.addEventListener('relocate', handleRelocate)
      view.addEventListener('load', handleLoad)

      const file = new File([buffer], book.fileName, {
        type: book.format === 'epub' ? 'application/epub+zip' : 'application/octet-stream',
      })

      view
        .open(file)
        .then(async () => {
          if (cancelled) return
          applyVisualSettings(view, settingsRef.current)
          const toc = mapToc(view.book?.toc)
          onTocLoaded(toc)
          await view.init({
            lastLocation: initialCfi || book.currentCfi,
            showTextStart: true,
          })
          if (!cancelled) {
            setLoading(false)
            syncAnnotations(view, notesRef.current)
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setLoading(false)
            onError(
              `无法解析此 ${book.format.toUpperCase()} 文件：${
                err instanceof Error ? err.message : '格式异常或受 DRM 加密保护'
              }`
            )
          }
        })

      return () => {
        cancelled = true
        view.removeEventListener('draw-annotation', handleDrawAnnotation)
        view.removeEventListener('relocate', handleRelocate)
        view.removeEventListener('load', handleLoad)
        try {
          view.close()
        } catch {
          // Ignore teardown errors
        }
        view.remove()
        viewRef.current = null
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [book.id, buffer])

    // Live style updates
    useEffect(() => {
      if (viewRef.current && !loading) {
        applyVisualSettings(viewRef.current, settings)
      }
    }, [settings, loading, applyVisualSettings])

    // Sync annotations when notes change
    useEffect(() => {
      if (viewRef.current && !loading) {
        syncAnnotations(viewRef.current, notes)
      }
    }, [notes, loading, syncAnnotations])

    useImperativeHandle(ref, () => ({
      prev: () => viewRef.current?.prev(),
      next: () => viewRef.current?.next(),
      goToProgress: (fraction: number) => viewRef.current?.goToFraction(fraction),
      goToTocItem: async (item: TocItem) => {
        if (item.href) await viewRef.current?.goTo(item.href)
      },
      goToLocation: async (loc) => {
        if (loc.cfi) await viewRef.current?.goTo(loc.cfi)
      },
      search: async (query: string): Promise<SearchHit[]> => {
        const view = viewRef.current
        if (!view || !query.trim()) return []
        const hits: SearchHit[] = []
        try {
          for await (const res of view.search({ query: query.trim() })) {
            if (res === 'done') break
            if ('subitems' in res && Array.isArray(res.subitems)) {
              for (const sub of res.subitems) {
                hits.push({
                  id: `fhit-${hits.length}`,
                  chapterTitle: res.label || book.title,
                  excerpt: `${sub.excerpt.pre}${sub.excerpt.match}${sub.excerpt.post}`
                    .replace(/\s+/g, ' ')
                    .trim(),
                  cfi: sub.cfi,
                })
                if (hits.length >= 80) break
              }
            }
            if (hits.length >= 80) break
          }
        } catch {
          // Ignore search errors
        }
        return hits
      },
      getCurrentTextForTts: async () => {
        const contents = viewRef.current?.renderer?.getContents()
        const doc = contents?.[0]?.doc
        return doc?.body?.innerText?.trim() || ''
      },
      advanceForTts: async () => {
        const view = viewRef.current
        if (!view) return null
        const prevCfi = view.lastLocation?.cfi
        await view.next()
        await new Promise((r) => setTimeout(r, 250))
        if (view.lastLocation?.cfi === prevCfi) return null
        const doc = view.renderer?.getContents()?.[0]?.doc
        return doc?.body?.innerText?.trim() || null
      },
      clearSelection: () => {
        try {
          viewRef.current?.deselect()
        } catch {
          // Ignore
        }
      },
    }))

    return (
      <div className="w-full h-full relative">
        <div ref={containerRef} className="w-full h-full" />
        {loading && (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center gap-3"
            style={{ backgroundColor: 'var(--reader-bg)', color: 'var(--text-muted)' }}
          >
            <div
              className="w-7 h-7 rounded-full border-2 border-t-transparent animate-spin"
              style={{ borderColor: 'var(--accent)', borderTopColor: 'transparent' }}
            />
            <span className="text-xs">正在离线渲染 {book.format.toUpperCase()} 书籍...</span>
          </div>
        )}
      </div>
    )
  }
)
