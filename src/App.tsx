import { useCallback, useEffect, useState } from 'react'
import { BookMarked, Library, Settings } from 'lucide-react'
import {
  DEFAULT_SETTINGS,
  type BookRecord,
  type BookmarkRecord,
  type DailyStatRecord,
  type NoteRecord,
  type ReaderSettings,
} from '@/types/book'
import { THEMES } from '@/styles/themes'
import { importLocalBookFile } from '@/decoders'
import {
  deleteBook,
  deleteBookmark,
  deleteNote,
  isSamplesSeeded,
  listBookmarks,
  listBooks,
  listDailyStats,
  listNotes,
  loadCategories,
  loadSettings,
  markSamplesSeeded,
  saveBookmark,
  saveBookWithFile,
  saveCategories,
  saveNote,
  saveSettings,
  updateBook,
} from '@/storage/db'
import { buildSampleEpubFile, buildSampleTxtFile } from '@/services/sampleBooks'
import {
  applyStatusBarTheme,
  base64ToFile,
  isAndroidNative,
  ReaderNative,
  registerAndroidBackHandler,
} from '@/services/nativeBridge'
import { BookshelfScreen } from './components/BookshelfScreen'
import { NotesStatsScreen } from './components/NotesStatsScreen'
import { SettingsScreen } from './components/SettingsScreen'
import { ReaderScreen } from './components/ReaderScreen'

type MainTab = 'shelf' | 'stats' | 'settings'

export default function App() {
  const [tab, setTab] = useState<MainTab>('shelf')
  const [books, setBooks] = useState<BookRecord[]>([])
  const [bookmarks, setBookmarks] = useState<BookmarkRecord[]>([])
  const [notes, setNotes] = useState<NoteRecord[]>([])
  const [dailyStats, setDailyStats] = useState<DailyStatRecord[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_SETTINGS)

  const [activeBookId, setActiveBookId] = useState<string | null>(null)
  const [jumpTarget, setJumpTarget] = useState<{
    cfi?: string
    chapterIndex?: number
    page?: number
  } | null>(null)

  const [importing, setImporting] = useState(false)
  const [importProgressText, setImportProgressText] = useState('')
  const [bannerMsg, setBannerMsg] = useState<string | null>(null)

  const showBanner = useCallback((msg: string) => {
    setBannerMsg(msg)
    setTimeout(() => setBannerMsg(null), 3200)
  }, [])

  const reloadAllData = useCallback(async () => {
    const [bks, bms, nts, stats, cats, st] = await Promise.all([
      listBooks(),
      listBookmarks(),
      listNotes(),
      listDailyStats(),
      loadCategories(),
      loadSettings(),
    ])
    setBooks(bks)
    setBookmarks(bms)
    setNotes(nts)
    setDailyStats(stats)
    setCategories(cats)
    setSettings(st)
    return bks
  }, [])

  const seedBuiltInSamples = useCallback(async () => {
    const sampleFiles = [buildSampleEpubFile(), buildSampleTxtFile()]
    for (const file of sampleFiles) {
      try {
        const imported = await importLocalBookFile(file, {
          category: '文学经典',
          isSample: true,
        })
        await saveBookWithFile(imported.record, imported.buffer, imported.mimeType)
      } catch (err) {
        console.warn('Sample import skipped:', err)
      }
    }
    await markSamplesSeeded()
    await reloadAllData()
  }, [reloadAllData])

  // Initial offline hydration
  useEffect(() => {
    let mounted = true
    ;(async () => {
      const existing = await reloadAllData()
      if (!mounted) return
      const seeded = await isSamplesSeeded()
      if (!seeded && existing.length === 0) {
        await seedBuiltInSamples()
      }
    })()
    return () => {
      mounted = false
    }
  }, [reloadAllData, seedBuiltInSamples])

  // Apply theme CSS variables & Android StatusBar colors
  useEffect(() => {
    const t = THEMES[settings.theme] || THEMES.ivory
    const root = document.documentElement
    root.style.setProperty('--bg', t.bg)
    root.style.setProperty('--reader-bg', t.readerBg)
    root.style.setProperty('--surface', t.surface)
    root.style.setProperty('--surface-elevated', t.surfaceElevated)
    root.style.setProperty('--text', t.text)
    root.style.setProperty('--text-muted', t.textMuted)
    root.style.setProperty('--border', t.border)
    root.style.setProperty('--accent', t.accent)
    root.style.setProperty('--accent-soft', t.accentSoft)
    root.style.setProperty(
      '--shadow-card',
      t.isDark
        ? '0 1px 2px rgba(0,0,0,0.30), 0 8px 24px -14px rgba(0,0,0,0.55)'
        : '0 1px 2px rgba(16,24,40,0.03), 0 8px 24px -14px rgba(16,24,40,0.09)'
    )
    root.style.setProperty(
      '--shadow-float',
      t.isDark
        ? '0 8px 30px -6px rgba(0,0,0,0.65), 0 1px 3px rgba(0,0,0,0.4)'
        : '0 6px 26px -6px rgba(16,24,40,0.12), 0 1px 3px rgba(16,24,40,0.04)'
    )
    applyStatusBarTheme(t.bg, t.isDark)
  }, [settings.theme])

  // Handle files imported by user or Android Intent
  const handleImportFiles = useCallback(
    async (fileList: FileList | File[], openFirst = false) => {
      const files = Array.from(fileList)
      if (files.length === 0) return

      setImporting(true)
      let successCount = 0
      let firstImportedId: string | null = null
      const failedNames: string[] = []

      for (let i = 0; i < files.length; i++) {
        const f = files[i]
        setImportProgressText(`正在离线解码 (${i + 1}/${files.length})：${f.name}`)
        try {
          const bundle = await importLocalBookFile(f, {
            chapterRegex: settings.defaultChapterRegex,
          })
          await saveBookWithFile(bundle.record, bundle.buffer, bundle.mimeType)
          successCount++
          if (!firstImportedId) firstImportedId = bundle.record.id
        } catch (err) {
          console.error(`Import failed for ${f.name}:`, err)
          failedNames.push(`${f.name}（${err instanceof Error ? err.message : '解析失败'}）`)
        }
      }

      await reloadAllData()
      setImporting(false)
      setImportProgressText('')

      if (successCount > 0 && failedNames.length === 0) {
        showBanner(`成功导入 ${successCount} 本离线书籍`)
      } else if (successCount > 0) {
        showBanner(`成功 ${successCount} 本，失败 ${failedNames.length} 本`)
      } else if (failedNames.length > 0) {
        showBanner(`导入失败：${failedNames[0]}`)
      }

      if (openFirst && firstImportedId) {
        setJumpTarget(null)
        setActiveBookId(firstImportedId)
      }
    },
    [reloadAllData, settings.defaultChapterRegex, showBanner]
  )

  // Listen for Android native ACTION_VIEW / ACTION_SEND incoming book files
  useEffect(() => {
    if (!isAndroidNative()) return
    let handle: { remove: () => Promise<void> } | null = null

    ReaderNative.getPendingFile()
      .then((res) => {
        if (res?.file?.base64) {
          handleImportFiles([base64ToFile(res.file)], true)
        }
      })
      .catch(() => {})

    ReaderNative.addListener('fileOpened', (payload) => {
      if (payload?.base64) {
        handleImportFiles([base64ToFile(payload)], true)
      }
    })
      .then((h) => {
        handle = h
      })
      .catch(() => {})

    return () => {
      handle?.remove()
    }
  }, [handleImportFiles])

  // Android hardware back button handling
  useEffect(() => {
    return registerAndroidBackHandler(() => {
      if (activeBookId) {
        setActiveBookId(null)
        reloadAllData()
        return true
      }
      if (tab !== 'shelf') {
        setTab('shelf')
        return true
      }
      return false
    })
  }, [activeBookId, tab, reloadAllData])

  const handleUpdateSettings = useCallback((patch: Partial<ReaderSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch }
      saveSettings(next).catch(() => {})
      return next
    })
  }, [])

  const handleUpdateBook = useCallback((updated: BookRecord) => {
    setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
    updateBook(updated).catch(() => {})
  }, [])

  const handleDeleteBook = useCallback(async (id: string) => {
    await deleteBook(id)
    await reloadAllData()
  }, [reloadAllData])

  const handleAddCategory = useCallback(
    (name: string) => {
      if (categories.includes(name)) return
      const next = [...categories, name]
      setCategories(next)
      saveCategories(next).catch(() => {})
    },
    [categories]
  )

  const handleAddBookmark = useCallback(async (bm: BookmarkRecord) => {
    await saveBookmark(bm)
    setBookmarks(await listBookmarks())
  }, [])

  const handleDeleteBookmark = useCallback(async (id: string) => {
    await deleteBookmark(id)
    setBookmarks(await listBookmarks())
  }, [])

  const handleAddNote = useCallback(async (note: NoteRecord) => {
    await saveNote(note)
    setNotes(await listNotes())
  }, [])

  const handleDeleteNote = useCallback(async (id: string) => {
    await deleteNote(id)
    setNotes(await listNotes())
  }, [])

  const activeBook = activeBookId ? books.find((b) => b.id === activeBookId) || null : null

  if (activeBook) {
    return (
      <ReaderScreen
        book={activeBook}
        settings={settings}
        bookmarks={bookmarks.filter((b) => b.bookId === activeBook.id)}
        notes={notes.filter((n) => n.bookId === activeBook.id)}
        jumpTarget={jumpTarget}
        onBack={() => {
          setActiveBookId(null)
          setJumpTarget(null)
          reloadAllData()
        }}
        onUpdateBook={handleUpdateBook}
        onUpdateSettings={handleUpdateSettings}
        onAddBookmark={handleAddBookmark}
        onDeleteBookmark={handleDeleteBookmark}
        onAddNote={handleAddNote}
        onDeleteNote={handleDeleteNote}
      />
    )
  }

  return (
    <div
      className="h-full w-full flex flex-col max-w-2xl mx-auto relative"
      style={{ backgroundColor: 'var(--bg)', color: 'var(--text)' }}
    >
      {/* Floating status notification */}
      {bannerMsg && (
        <div className="fixed top-14 inset-x-0 z-50 flex justify-center px-4 pointer-events-none animate-fade-in">
          <div
            className="px-4 py-2 rounded-full text-xs font-medium soft-float"
            style={{ color: 'var(--text)' }}
          >
            {bannerMsg}
          </div>
        </div>
      )}

      {/* Main Screen Area */}
      <main className="flex-1 min-h-0 overflow-hidden">
        {tab === 'shelf' && (
          <BookshelfScreen
            books={books}
            categories={categories}
            importing={importing}
            importProgressText={importProgressText}
            onImportFiles={(files) => handleImportFiles(files, false)}
            onOpenBook={(book) => {
              setJumpTarget(null)
              setActiveBookId(book.id)
            }}
            onUpdateBook={handleUpdateBook}
            onDeleteBook={handleDeleteBook}
            onAddCategory={handleAddCategory}
          />
        )}

        {tab === 'stats' && (
          <NotesStatsScreen
            books={books}
            bookmarks={bookmarks}
            notes={notes}
            dailyStats={dailyStats}
            onJumpToBook={(bookId, opts) => {
              setJumpTarget(opts || null)
              setActiveBookId(bookId)
            }}
            onDeleteBookmark={handleDeleteBookmark}
            onDeleteNote={handleDeleteNote}
          />
        )}

        {tab === 'settings' && (
          <SettingsScreen
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onRestoredBackup={reloadAllData}
            onReimportSamples={seedBuiltInSamples}
          />
        )}
      </main>

      {/* Soft Borderless Translucent Bottom Navigation */}
      <nav
        className="shrink-0 px-6 pt-2 safe-pb grid grid-cols-3 backdrop-blur-xl"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg) 86%, transparent)',
        }}
      >
        {(
          [
            ['shelf', '书架', <Library key="i" size={19} strokeWidth={1.8} />],
            ['stats', '笔记', <BookMarked key="i" size={19} strokeWidth={1.8} />],
            ['settings', '设置', <Settings key="i" size={19} strokeWidth={1.8} />],
          ] as [MainTab, string, React.ReactNode][]
        ).map(([id, label, icon]) => {
          const active = tab === id
          return (
            <button
              key={id}
              onClick={() => setTab(id)}
              className="py-1 flex flex-col items-center gap-1 transition-colors"
              style={{ color: active ? 'var(--text)' : 'var(--text-muted)' }}
            >
              <span
                className="px-4 py-1 rounded-full transition-colors flex items-center justify-center"
                style={{
                  backgroundColor: active ? 'var(--surface-elevated)' : 'transparent',
                  boxShadow: active ? 'var(--shadow-card)' : 'none',
                  color: active ? 'var(--accent)' : 'var(--text-muted)',
                }}
              >
                {icon}
              </span>
              <span
                className="text-[11px]"
                style={{ fontWeight: active ? 500 : 400 }}
              >
                {label}
              </span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}
