import { useMemo, useState } from 'react'
import { Copy, Trash2 } from 'lucide-react'
import type { BookRecord, BookmarkRecord, DailyStatRecord, NoteRecord } from '@/types/book'
import { HIGHLIGHT_COLORS } from '@/styles/themes'
import { formatReadDuration } from '@/decoders'
import { getTodayKey } from '@/storage/db'

interface NotesStatsScreenProps {
  books: BookRecord[]
  bookmarks: BookmarkRecord[]
  notes: NoteRecord[]
  dailyStats: DailyStatRecord[]
  onJumpToBook: (bookId: string, opts?: { cfi?: string; chapterIndex?: number; page?: number }) => void
  onDeleteBookmark: (id: string) => void
  onDeleteNote: (id: string) => void
}

export function NotesStatsScreen({
  books,
  bookmarks,
  notes,
  dailyStats,
  onJumpToBook,
  onDeleteBookmark,
  onDeleteNote,
}: NotesStatsScreenProps) {
  const [subTab, setSubTab] = useState<'notes' | 'bookmarks'>('notes')
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const todayKey = getTodayKey()
  const todaySeconds = useMemo(
    () => dailyStats.find((s) => s.date === todayKey)?.readSeconds || 0,
    [dailyStats, todayKey]
  )

  const totalSeconds = useMemo(
    () => dailyStats.reduce((sum, s) => sum + s.readSeconds, 0),
    [dailyStats]
  )

  const streakDays = useMemo(() => {
    const activeDates = new Set(dailyStats.filter((s) => s.readSeconds > 0).map((s) => s.date))
    let streak = 0
    const d = new Date()
    for (let i = 0; i < 365; i++) {
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`
      if (activeDates.has(key)) {
        streak++
        d.setDate(d.getDate() - 1)
      } else if (i === 0) {
        d.setDate(d.getDate() - 1)
      } else {
        break
      }
    }
    return streak
  }, [dailyStats])

  const last7Days = useMemo(() => {
    const map = new Map(dailyStats.map((s) => [s.date, s.readSeconds]))
    const arr: { label: string; minutes: number; date: string }[] = []
    for (let i = 6; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`
      arr.push({
        date: key,
        label: i === 0 ? '今日' : `${d.getMonth() + 1}/${d.getDate()}`,
        minutes: Math.floor((map.get(key) || 0) / 60),
      })
    }
    return arr
  }, [dailyStats])

  const maxMinutes = Math.max(10, ...last7Days.map((d) => d.minutes))

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {})
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 1400)
  }

  return (
    <div className="h-full flex flex-col">
      <header className="safe-pt px-5 pb-2 shrink-0 flex items-baseline justify-between">
        <h1 className="text-[22px] font-semibold tracking-tight" style={{ color: 'var(--text)' }}>
          笔记
        </h1>
        <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
          {books.length} 本藏书
        </span>
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-3 space-y-5 pb-8">
        {/* Unified Quiet Reading Overview Card */}
        <section className="soft-card p-5 space-y-5">
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: '今日阅读', value: formatReadDuration(todaySeconds) },
              { label: '连续天数', value: `${streakDays} 天` },
              { label: '累计时长', value: formatReadDuration(totalSeconds) },
            ].map((stat) => (
              <div key={stat.label}>
                <div className="text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                  {stat.label}
                </div>
                <div className="text-[15px] font-semibold tabular-nums" style={{ color: 'var(--text)' }}>
                  {stat.value}
                </div>
              </div>
            ))}
          </div>

          <div className="soft-divider" />

          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                近七日阅读趋势（分钟）
              </span>
            </div>
            <div className="h-20 flex items-end justify-between gap-2.5">
              {last7Days.map((day) => {
                const heightPct = day.minutes > 0 ? Math.max(14, (day.minutes / maxMinutes) * 100) : 6
                return (
                  <div key={day.date} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {day.minutes > 0 ? day.minutes : ''}
                    </span>
                    <div
                      className="w-full max-w-[20px] rounded-full transition-all"
                      style={{
                        height: `${heightPct}%`,
                        backgroundColor:
                          day.minutes > 0
                            ? 'var(--accent)'
                            : 'color-mix(in srgb, var(--text-muted) 16%, transparent)',
                      }}
                    />
                    <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      {day.label}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        {/* Borderless Soft Segmented Switch */}
        <div className="flex p-1 rounded-2xl soft-tonal">
          <button
            onClick={() => setSubTab('notes')}
            className="flex-1 py-2 rounded-xl text-xs font-medium transition-all"
            style={{
              backgroundColor: subTab === 'notes' ? 'var(--surface-elevated)' : 'transparent',
              color: subTab === 'notes' ? 'var(--text)' : 'var(--text-muted)',
              boxShadow: subTab === 'notes' ? 'var(--shadow-card)' : 'none',
            }}
          >
            划线与批注 · {notes.length}
          </button>
          <button
            onClick={() => setSubTab('bookmarks')}
            className="flex-1 py-2 rounded-xl text-xs font-medium transition-all"
            style={{
              backgroundColor: subTab === 'bookmarks' ? 'var(--surface-elevated)' : 'transparent',
              color: subTab === 'bookmarks' ? 'var(--text)' : 'var(--text-muted)',
              boxShadow: subTab === 'bookmarks' ? 'var(--shadow-card)' : 'none',
            }}
          >
            书签 · {bookmarks.length}
          </button>
        </div>

        {/* Notes / Bookmarks List */}
        {subTab === 'notes' ? (
          notes.length === 0 ? (
            <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              阅读时选中段落文字，即可添加划线或写下批注
            </div>
          ) : (
            <div className="space-y-3">
              {notes.map((n) => {
                const colorSpec = HIGHLIGHT_COLORS[n.color] || HIGHLIGHT_COLORS.amber
                return (
                  <div key={n.id} className="soft-card p-4">
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <button
                        onClick={() =>
                          onJumpToBook(n.bookId, {
                            cfi: n.cfi,
                            chapterIndex: n.chapterIndex,
                            page: n.page,
                          })
                        }
                        className="text-xs font-medium truncate text-left"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {n.bookTitle} · {n.chapterTitle}
                      </button>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          onClick={() => handleCopy(n.id, n.note ? `${n.quote}\n—— ${n.note}` : n.quote)}
                          className="p-1.5 rounded-full hover:bg-black/5"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          onClick={() => onDeleteNote(n.id)}
                          className="p-1.5 rounded-full hover:bg-black/5"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div
                      onClick={() =>
                        onJumpToBook(n.bookId, {
                          cfi: n.cfi,
                          chapterIndex: n.chapterIndex,
                          page: n.page,
                        })
                      }
                      className="pl-3 py-1.5 border-l-2 text-xs leading-relaxed cursor-pointer rounded-r-lg"
                      style={{
                        borderColor: colorSpec.border,
                        backgroundColor: colorSpec.bg,
                        color: 'var(--text)',
                      }}
                    >
                      {n.quote}
                    </div>

                    {n.note && (
                      <p className="mt-2.5 text-xs leading-relaxed" style={{ color: 'var(--text)' }}>
                        {n.note}
                      </p>
                    )}

                    <div
                      className="mt-2.5 flex items-center justify-between text-[10px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span>{new Date(n.createdAt).toLocaleString('zh-CN')}</span>
                      {copiedId === n.id && <span style={{ color: 'var(--accent)' }}>已复制</span>}
                    </div>
                  </div>
                )
              })}
            </div>
          )
        ) : bookmarks.length === 0 ? (
          <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
            暂无书签，阅读页右上角可随时收藏位置
          </div>
        ) : (
          <div className="soft-card overflow-hidden">
            {bookmarks.map((bm, idx) => (
              <div key={bm.id}>
                <div className="p-4 flex items-start justify-between gap-3">
                  <div
                    onClick={() =>
                      onJumpToBook(bm.bookId, {
                        cfi: bm.cfi,
                        chapterIndex: bm.chapterIndex,
                        page: bm.page,
                      })
                    }
                    className="flex-1 min-w-0 cursor-pointer"
                  >
                    <div className="text-xs font-medium truncate" style={{ color: 'var(--text)' }}>
                      {bm.bookTitle}
                    </div>
                    <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                      {bm.chapterTitle} · {Math.round(bm.progress * 100)}%
                    </div>
                    {bm.excerpt && (
                      <p
                        className="text-xs mt-1.5 line-clamp-2 leading-relaxed"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {bm.excerpt}
                      </p>
                    )}
                  </div>
                  <button
                    onClick={() => onDeleteBookmark(bm.id)}
                    className="p-1.5 rounded-full hover:bg-black/5 shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                {idx < bookmarks.length - 1 && <div className="soft-divider mx-4" />}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
