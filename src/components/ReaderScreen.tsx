import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  Copy,
  Headphones,
  List,
  MessageSquarePlus,
  Palette,
  Search,
  Type,
  X,
} from 'lucide-react'
import type {
  BookRecord,
  BookmarkRecord,
  DecodedChapterBook,
  HighlightColor,
  NoteRecord,
  ReaderSettings,
  TocItem,
} from '@/types/book'
import { HIGHLIGHT_COLORS } from '@/styles/themes'
import { decodeChapterBook } from '@/decoders'
import { getBookFile, recordReadingTime } from '@/storage/db'
import {
  isAndroidNative,
  ReaderNative,
  resetNativeBrightness,
  setNativeBrightness,
  setNativeImmersive,
  setNativeKeepAwake,
  setNativeVolumeKeyPaging,
  triggerLightHaptic,
  type NativeVoiceInfo,
} from '@/services/nativeBridge'
import { ttsService, type TtsState } from '@/services/ttsService'
import { FoliateReaderSurface } from './reader/FoliateReaderSurface'
import { ChapterReaderSurface } from './reader/ChapterReaderSurface'
import { PdfReaderSurface } from './reader/PdfReaderSurface'
import {
  NoteEditorModal,
  SearchSheet,
  ThemeBrightnessSheet,
  TocSheet,
  TtsSheet,
  TypographySheet,
  type ActiveSheet,
} from './reader/ReaderSheets'
import type {
  ReaderEngineHandle,
  ReaderLocationUpdate,
  TextSelectionPayload,
} from './reader/types'

interface ReaderScreenProps {
  book: BookRecord
  settings: ReaderSettings
  bookmarks: BookmarkRecord[]
  notes: NoteRecord[]
  jumpTarget?: { cfi?: string; chapterIndex?: number; page?: number } | null
  onBack: () => void
  onUpdateBook: (book: BookRecord) => void
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void
  onAddBookmark: (bm: BookmarkRecord) => void
  onDeleteBookmark: (id: string) => void
  onAddNote: (note: NoteRecord) => void
  onDeleteNote: (id: string) => void
}

export function ReaderScreen({
  book,
  settings,
  bookmarks,
  notes,
  jumpTarget,
  onBack,
  onUpdateBook,
  onUpdateSettings,
  onAddBookmark,
  onDeleteBookmark,
  onAddNote,
  onDeleteNote,
}: ReaderScreenProps) {
  const engineRef = useRef<ReaderEngineHandle>(null)

  const [buffer, setBuffer] = useState<ArrayBuffer | null>(null)
  const [decodedBook, setDecodedBook] = useState<DecodedChapterBook | null>(null)
  const [toc, setToc] = useState<TocItem[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [hudVisible, setHudVisible] = useState(false)
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null)
  const [pdfReflowMode, setPdfReflowMode] = useState(Boolean(book.pdfReflowMode))

  const [location, setLocation] = useState<ReaderLocationUpdate>({
    progress: book.progress || 0,
    chapterTitle: book.currentChapterTitle || book.title,
    cfi: jumpTarget?.cfi || book.currentCfi,
    chapterIndex: jumpTarget?.chapterIndex ?? book.currentChapterIndex ?? 0,
    page: jumpTarget?.page ?? book.currentPage ?? 1,
    totalPages: book.totalPages,
  })

  const [selection, setSelection] = useState<TextSelectionPayload | null>(null)
  const [noteModalOpen, setNoteModalOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  )
  const [ttsState, setTtsState] = useState<TtsState>(() => ttsService.getState())
  const [voices, setVoices] = useState<NativeVoiceInfo[]>([])

  const bookRef = useRef(book)
  bookRef.current = book
  const locationRef = useRef(location)
  locationRef.current = location
  const lastSavedProgressRef = useRef(0)

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2000)
  }, [])

  // Load book binary from IndexedDB & decode if chapter-engine format
  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    setBuffer(null)
    setDecodedBook(null)

    getBookFile(book.id)
      .then(async (entry) => {
        if (cancelled) return
        if (!entry?.buffer) {
          setLoadError('未找到本地书籍文件，可能已被清理，请重新导入。')
          return
        }
        setBuffer(entry.buffer)
        if (book.engine === 'chapter') {
          const decoded = await decodeChapterBook(entry.buffer, book.fileName, book.format, {
            encoding: book.customEncoding,
            chapterRegex: book.customChapterRegex || settings.defaultChapterRegex,
          })
          if (!cancelled) {
            setDecodedBook(decoded)
            setToc(decoded.toc)
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : '书籍解码失败')
        }
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id, book.customEncoding, book.customChapterRegex])

  // Subscribe to offline TTS service
  useEffect(() => {
    const unsub = ttsService.subscribe(setTtsState)
    ttsService.getVoices().then(setVoices).catch(() => {})
    return () => {
      unsub()
      ttsService.stop()
    }
  }, [])

  useEffect(() => {
    ttsService.setConfig({
      rate: settings.ttsRate,
      pitch: settings.ttsPitch,
      voiceId: settings.ttsVoice,
    })
  }, [settings.ttsRate, settings.ttsPitch, settings.ttsVoice])

  // Sync Android native immersive, brightness, keep-awake, volume keys
  useEffect(() => {
    setNativeImmersive(!hudVisible && !activeSheet)
  }, [hudVisible, activeSheet])

  useEffect(() => {
    setNativeBrightness(settings.brightness)
  }, [settings.brightness])

  useEffect(() => {
    setNativeKeepAwake(settings.keepScreenAwake)
  }, [settings.keepScreenAwake])

  useEffect(() => {
    setNativeVolumeKeyPaging(settings.volumeKeyPaging)
  }, [settings.volumeKeyPaging])

  // Reset native reader flags on unmount
  useEffect(() => {
    return () => {
      setNativeImmersive(false)
      resetNativeBrightness()
      setNativeKeepAwake(false)
      setNativeVolumeKeyPaging(false)
    }
  }, [])

  // Android Volume Key Paging + Desktop Keyboard navigation
  useEffect(() => {
    let volHandle: { remove: () => Promise<void> } | null = null
    if (isAndroidNative()) {
      ReaderNative.addListener('volumeKey', ({ direction }) => {
        if (!settings.volumeKeyPaging) return
        if (direction === 'up') engineRef.current?.prev()
        else engineRef.current?.next()
      })
        .then((h) => {
          volHandle = h
        })
        .catch(() => {})
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (activeSheet || noteModalOpen) return
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault()
        engineRef.current?.next()
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        engineRef.current?.prev()
      } else if (e.key === 'Escape') {
        setHudVisible((v) => !v)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      volHandle?.remove()
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [settings.volumeKeyPaging, activeSheet, noteModalOpen])

  // Reading time tracker & clock tick
  useEffect(() => {
    let secondsBuf = 0
    const timer = window.setInterval(() => {
      setClockText(
        new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
      )
      if (!document.hidden) {
        secondsBuf += 15
        recordReadingTime(book.id, 15, 0).catch(() => {})
      }
    }, 15_000)

    return () => {
      window.clearInterval(timer)
      if (secondsBuf === 0) {
        recordReadingTime(book.id, 5, 0).catch(() => {})
      }
    }
  }, [book.id])

  // Persist location updates cleanly (debounced)
  const handleLocationChange = useCallback(
    (loc: ReaderLocationUpdate) => {
      setLocation(loc)
      const now = Date.now()
      if (now - lastSavedProgressRef.current > 800) {
        lastSavedProgressRef.current = now
        onUpdateBook({
          ...bookRef.current,
          progress: loc.progress,
          currentCfi: loc.cfi ?? bookRef.current.currentCfi,
          currentChapterIndex: loc.chapterIndex ?? bookRef.current.currentChapterIndex,
          currentChapterTitle: loc.chapterTitle,
          currentScrollRatio: loc.scrollRatio ?? bookRef.current.currentScrollRatio,
          currentPage: loc.page ?? bookRef.current.currentPage,
          totalPages: loc.totalPages ?? bookRef.current.totalPages,
          lastReadAt: now,
        })
      }
    },
    [onUpdateBook]
  )

  const handleExit = () => {
    const loc = locationRef.current
    onUpdateBook({
      ...bookRef.current,
      progress: loc.progress,
      currentCfi: loc.cfi ?? bookRef.current.currentCfi,
      currentChapterIndex: loc.chapterIndex ?? bookRef.current.currentChapterIndex,
      currentChapterTitle: loc.chapterTitle,
      currentScrollRatio: loc.scrollRatio ?? bookRef.current.currentScrollRatio,
      currentPage: loc.page ?? bookRef.current.currentPage,
      totalPages: loc.totalPages ?? bookRef.current.totalPages,
      lastReadAt: Date.now(),
    })
    ttsService.stop()
    onBack()
  }

  // Bookmark check & toggle
  const currentBookmark = bookmarks.find((bm) => {
    if (book.engine === 'foliate' && location.cfi && bm.cfi) {
      return bm.cfi === location.cfi
    }
    if (book.engine === 'pdf' && location.page && bm.page) {
      return bm.page === location.page
    }
    return (
      bm.chapterIndex === location.chapterIndex &&
      Math.abs(bm.progress - location.progress) < 0.02
    )
  })

  const toggleBookmark = () => {
    triggerLightHaptic()
    if (currentBookmark) {
      onDeleteBookmark(currentBookmark.id)
      showToast('已移除书签')
    } else {
      const bm: BookmarkRecord = {
        id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        bookId: book.id,
        bookTitle: book.title,
        chapterTitle: location.chapterTitle,
        excerpt: location.excerpt || `${location.chapterTitle} · ${Math.round(location.progress * 100)}%`,
        cfi: location.cfi,
        chapterIndex: location.chapterIndex,
        scrollRatio: location.scrollRatio,
        page: location.page,
        progress: location.progress,
        createdAt: Date.now(),
      }
      onAddBookmark(bm)
      showToast('已添加书签')
    }
  }

  // Highlight / Note creation from selection
  const saveHighlight = (quote: string, color: HighlightColor, noteText = '') => {
    const rec: NoteRecord = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      bookId: book.id,
      bookTitle: book.title,
      chapterTitle: location.chapterTitle,
      quote,
      note: noteText,
      color,
      cfi: selection?.cfi || location.cfi,
      chapterIndex: selection?.chapterIndex ?? location.chapterIndex,
      page: selection?.page ?? location.page,
      progress: location.progress,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    onAddNote(rec)
    setSelection(null)
    setNoteModalOpen(false)
    engineRef.current?.clearSelection()
    showToast(noteText ? '已保存批注笔记' : '已添加划线')
  }

  // TTS playback trigger with seamless chapter auto-advance
  const startTtsFromCurrent = useCallback(async () => {
    const text = await engineRef.current?.getCurrentTextForTts()
    if (!text) {
      showToast('当前页暂无可朗读的文字')
      return
    }
    const onChapterEnd = async () => {
      const nextText = await engineRef.current?.advanceForTts()
      if (nextText) {
        ttsService.start(nextText, onChapterEnd)
      } else {
        ttsService.stop()
      }
    }
    ttsService.start(text, onChapterEnd)
  }, [showToast])

  const toggleTts = async () => {
    if (ttsState.playing) {
      ttsService.togglePlayPause()
    } else {
      await startTtsFromCurrent()
    }
  }

  const handleChangeEncoding = (enc: string) => {
    onUpdateBook({
      ...bookRef.current,
      customEncoding: enc === 'auto' ? undefined : enc,
      encoding: enc,
    })
    showToast(`已切换编码为 ${enc === 'auto' ? '自动识别' : enc}`)
  }

  const handleChangeChapterRegex = (regex: string) => {
    try {
      new RegExp(regex)
      onUpdateBook({
        ...bookRef.current,
        customChapterRegex: regex,
      })
      showToast('已按新规则重新分章')
    } catch {
      showToast('正则表达式语法有误')
    }
  }

  const togglePdfReflow = () => {
    const next = !pdfReflowMode
    setPdfReflowMode(next)
    onUpdateBook({ ...bookRef.current, pdfReflowMode: next })
    showToast(next ? '已切换为 PDF 纯文本小说重排模式' : '已切换为 PDF 原版页面模式')
  }

  // Web brightness dim overlay (on Android native we set hardware screenBrightness directly)
  const webDimOpacity = !isAndroidNative() ? Math.max(0, (1 - settings.brightness) * 0.72) : 0

  return (
    <div
      className="fixed inset-0 flex flex-col overflow-hidden select-none"
      style={{ backgroundColor: 'var(--reader-bg)', color: 'var(--text)' }}
    >
      {/* Top Safe Area Spacer */}
      <div className="safe-pt shrink-0" />

      {/* Main Reading Viewport */}
      <div className="flex-1 min-h-0 relative">
        {loadError ? (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center gap-3">
            <p className="text-sm font-medium" style={{ color: 'var(--text)' }}>
              {loadError}
            </p>
            <button
              onClick={handleExit}
              className="px-4 py-2 rounded-xl text-xs font-medium"
              style={{ backgroundColor: 'var(--accent)', color: '#FBF8F1' }}
            >
              返回书架
            </button>
          </div>
        ) : !buffer ? (
          <div className="h-full flex items-center justify-center text-xs" style={{ color: 'var(--text-muted)' }}>
            正在打开书籍...
          </div>
        ) : book.engine === 'foliate' ? (
          <FoliateReaderSurface
            ref={engineRef}
            book={book}
            buffer={buffer}
            settings={settings}
            notes={notes}
            initialCfi={jumpTarget?.cfi || book.currentCfi}
            onTocLoaded={setToc}
            onLocationChange={handleLocationChange}
            onToggleHud={() => setHudVisible((v) => !v)}
            onTextSelect={setSelection}
            onError={setLoadError}
          />
        ) : book.engine === 'pdf' ? (
          <PdfReaderSurface
            ref={engineRef}
            book={book}
            buffer={buffer}
            settings={settings}
            reflowMode={pdfReflowMode}
            onToggleReflowMode={togglePdfReflow}
            initialPage={jumpTarget?.page || book.currentPage || 1}
            onTocLoaded={setToc}
            onLocationChange={handleLocationChange}
            onToggleHud={() => setHudVisible((v) => !v)}
            onTextSelect={setSelection}
            onError={setLoadError}
          />
        ) : decodedBook ? (
          <ChapterReaderSurface
            ref={engineRef}
            book={book}
            decoded={decodedBook}
            settings={settings}
            notes={notes}
            initialChapterIndex={jumpTarget?.chapterIndex ?? book.currentChapterIndex ?? 0}
            initialScrollRatio={book.currentScrollRatio ?? 0}
            onLocationChange={handleLocationChange}
            onToggleHud={() => setHudVisible((v) => !v)}
            onTextSelect={setSelection}
          />
        ) : (
          <div className="h-full flex items-center justify-center text-xs" style={{ color: 'var(--text-muted)' }}>
            正在智能解析章节...
          </div>
        )}
      </div>

      {/* Minimalist Always-On Footer Status Bar */}
      {settings.showStatusBar && !hudVisible && (
        <footer
          className="px-5 py-1.5 safe-pb flex items-center justify-between gap-3 text-[11px] shrink-0 opacity-70"
          style={{ color: 'var(--text-muted)' }}
        >
          <span className="truncate flex-1">{location.chapterTitle}</span>
          <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
            {location.subPageLabel && <span>{location.subPageLabel}</span>}
            <span>{Math.round(location.progress * 100)}%</span>
            <span>{clockText}</span>
          </div>
        </footer>
      )}

      {/* Floating Active TTS Pill (when HUD is hidden & TTS is running) */}
      {ttsState.playing && !hudVisible && !activeSheet && (
        <button
          onClick={() => setActiveSheet('tts')}
          className="fixed bottom-11 left-4 z-30 px-3.5 py-1.5 rounded-full text-xs font-medium soft-float flex items-center gap-1.5 animate-fade-in"
          style={{ color: 'var(--accent)' }}
        >
          <Headphones size={13} />
          <span>{ttsState.paused ? '听书已暂停' : '离线朗读中'}</span>
        </button>
      )}

      {/* Text Selection Floating Action Bar */}
      {selection && !noteModalOpen && (
        <div className="fixed inset-x-4 bottom-20 z-40 flex justify-center animate-sheet-up">
          <div className="px-3 py-2 rounded-full soft-float flex items-center gap-2 max-w-full">
            {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((c) => (
              <button
                key={c}
                onClick={() => saveHighlight(selection.quote, c)}
                className="w-6 h-6 rounded-full active:scale-90 transition-transform"
                style={{ backgroundColor: HIGHLIGHT_COLORS[c].dot }}
                title={`${HIGHLIGHT_COLORS[c].label}划线`}
              />
            ))}
            <span className="w-px h-4 mx-0.5" style={{ backgroundColor: 'var(--border)' }} />
            <button
              onClick={() => setNoteModalOpen(true)}
              className="px-2 py-1 rounded-full text-xs flex items-center gap-1 hover:bg-black/5"
              style={{ color: 'var(--text)' }}
            >
              <MessageSquarePlus size={14} />
              <span>批注</span>
            </button>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(selection.quote).catch(() => {})
                setSelection(null)
                engineRef.current?.clearSelection()
                showToast('已复制')
              }}
              className="px-2 py-1 rounded-full text-xs flex items-center gap-1 hover:bg-black/5"
              style={{ color: 'var(--text)' }}
            >
              <Copy size={14} />
              <span>复制</span>
            </button>
            <button
              onClick={() => {
                setSelection(null)
                engineRef.current?.clearSelection()
              }}
              className="p-1 rounded-full hover:bg-black/5"
              style={{ color: 'var(--text-muted)' }}
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {/* Top Floating HUD */}
      {hudVisible && (
        <header className="fixed inset-x-0 top-0 z-30 safe-pt px-3 pb-3 flex items-center justify-between gap-2 soft-float animate-fade-in">
          <button
            onClick={handleExit}
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/5 active:scale-95"
            style={{ color: 'var(--text)' }}
            aria-label="返回书架"
          >
            <ArrowLeft size={19} strokeWidth={1.8} />
          </button>

          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium truncate" style={{ color: 'var(--text)' }}>
              {book.title}
            </div>
            <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
              {location.chapterTitle}
            </div>
          </div>

          <div className="flex items-center gap-0.5">
            <button
              onClick={() => {
                setHudVisible(false)
                setActiveSheet('search')
              }}
              className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/5"
              style={{ color: 'var(--text)' }}
              aria-label="全文搜索"
            >
              <Search size={18} strokeWidth={1.8} />
            </button>
            <button
              onClick={toggleBookmark}
              className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/5"
              style={{ color: currentBookmark ? 'var(--accent)' : 'var(--text)' }}
              aria-label="添加书签"
            >
              {currentBookmark ? (
                <BookmarkCheck size={18} strokeWidth={1.8} />
              ) : (
                <Bookmark size={18} strokeWidth={1.8} />
              )}
            </button>
          </div>
        </header>
      )}

      {/* Bottom Floating HUD */}
      {hudVisible && (
        <div className="fixed inset-x-0 bottom-0 z-30 px-5 pt-3.5 pb-3 safe-pb space-y-3 soft-float rounded-t-3xl animate-sheet-up">
          {/* Progress Scrubber */}
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => engineRef.current?.prev()}
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/5"
              style={{ color: 'var(--text-muted)' }}
              title="上一页/章"
            >
              <ChevronLeft size={17} />
            </button>
            <input
              type="range"
              min={0}
              max={1000}
              value={Math.round(location.progress * 1000)}
              onChange={(e) => {
                const frac = Number(e.target.value) / 1000
                engineRef.current?.goToProgress(frac)
              }}
              className="flex-1 ink-slider"
            />
            <span className="text-[11px] w-9 text-right tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {Math.round(location.progress * 100)}%
            </span>
            <button
              onClick={() => engineRef.current?.next()}
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/5"
              style={{ color: 'var(--text-muted)' }}
              title="下一页/章"
            >
              <ChevronRight size={17} />
            </button>
          </div>

          {/* 4 Core Reader Actions */}
          <div className="grid grid-cols-4 gap-1">
            {[
              { id: 'toc' as const, label: '目录', icon: <List size={18} strokeWidth={1.8} /> },
              { id: 'typography' as const, label: '排版', icon: <Type size={18} strokeWidth={1.8} /> },
              { id: 'theme' as const, label: '主题', icon: <Palette size={18} strokeWidth={1.8} /> },
              { id: 'tts' as const, label: '听书', icon: <Headphones size={18} strokeWidth={1.8} /> },
            ].map((btn) => (
              <button
                key={btn.id}
                onClick={() => {
                  setHudVisible(false)
                  setActiveSheet(btn.id)
                }}
                className="py-1.5 rounded-2xl flex flex-col items-center gap-1 hover:bg-black/4 active:scale-95 transition-transform"
                style={{
                  color:
                    btn.id === 'tts' && ttsState.playing ? 'var(--accent)' : 'var(--text)',
                }}
              >
                {btn.icon}
                <span className="text-[11px]">{btn.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Sheets */}
      {activeSheet === 'toc' && (
        <TocSheet
          book={book}
          toc={toc}
          currentChapterTitle={location.chapterTitle}
          currentChapterIndex={location.chapterIndex}
          bookmarks={bookmarks}
          notes={notes}
          onSelectToc={(item) => engineRef.current?.goToTocItem(item)}
          onSelectBookmark={(bm) =>
            engineRef.current?.goToLocation({
              cfi: bm.cfi,
              chapterIndex: bm.chapterIndex,
              page: bm.page,
              scrollRatio: bm.scrollRatio,
            })
          }
          onDeleteBookmark={onDeleteBookmark}
          onSelectNote={(n) =>
            engineRef.current?.goToLocation({
              cfi: n.cfi,
              chapterIndex: n.chapterIndex,
              page: n.page,
            })
          }
          onDeleteNote={onDeleteNote}
          onClose={() => setActiveSheet(null)}
        />
      )}

      {activeSheet === 'typography' && (
        <TypographySheet
          book={book}
          settings={settings}
          onUpdateSettings={onUpdateSettings}
          onChangeEncoding={book.format === 'txt' ? handleChangeEncoding : undefined}
          onChangeChapterRegex={book.format === 'txt' ? handleChangeChapterRegex : undefined}
          onClose={() => setActiveSheet(null)}
        />
      )}

      {activeSheet === 'theme' && (
        <ThemeBrightnessSheet
          settings={settings}
          onUpdateSettings={onUpdateSettings}
          onClose={() => setActiveSheet(null)}
        />
      )}

      {activeSheet === 'tts' && (
        <TtsSheet
          ttsState={ttsState}
          settings={settings}
          voices={voices}
          onTogglePlay={toggleTts}
          onStop={() => ttsService.stop()}
          onSkip={(d) => ttsService.skip(d)}
          onUpdateSettings={onUpdateSettings}
          onSetSleepTimer={(m) => ttsService.setSleepTimer(m)}
          onClose={() => setActiveSheet(null)}
        />
      )}

      {activeSheet === 'search' && (
        <SearchSheet
          onSearch={(q) => engineRef.current?.search(q) || Promise.resolve([])}
          onSelectHit={(hit) =>
            engineRef.current?.goToLocation({
              cfi: hit.cfi,
              chapterIndex: hit.chapterIndex,
              page: hit.page,
            })
          }
          onClose={() => setActiveSheet(null)}
        />
      )}

      {noteModalOpen && selection && (
        <NoteEditorModal
          quote={selection.quote}
          onSave={(noteText, color) => saveHighlight(selection.quote, color, noteText)}
          onCancel={() => setNoteModalOpen(false)}
        />
      )}

      {/* Subtle Toast */}
      {toast && (
        <div className="fixed top-16 inset-x-0 z-50 flex justify-center pointer-events-none animate-fade-in">
          <div className="px-4 py-2 rounded-full text-xs font-medium shadow-lg bg-[#1F1C18]/90 text-[#FBF8F1]">
            {toast}
          </div>
        </div>
      )}

      {/* Web Brightness Dimmer Overlay */}
      {webDimOpacity > 0.01 && (
        <div
          className="fixed inset-0 z-40 pointer-events-none"
          style={{ backgroundColor: `rgba(0, 0, 0, ${webDimOpacity})` }}
        />
      )}
    </div>
  )
}
