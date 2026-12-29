import { useEffect, useMemo, useState } from 'react'
import {
  AlignJustify,
  AlignLeft,
  Moon,
  Pause,
  Play,
  Search,
  SkipBack,
  SkipForward,
  Square,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import type {
  BookRecord,
  BookmarkRecord,
  ChineseConvertMode,
  FontFamilyId,
  HighlightColor,
  NoteRecord,
  ReaderSettings,
  TocItem,
} from '@/types/book'
import { FONT_FAMILIES, HIGHLIGHT_COLORS, THEME_LIST } from '@/styles/themes'
import { SUPPORTED_ENCODINGS } from '@/decoders/encoding'
import type { NativeVoiceInfo } from '@/services/nativeBridge'
import type { TtsState } from '@/services/ttsService'
import type { SearchHit } from './types'

export type ActiveSheet = null | 'toc' | 'typography' | 'theme' | 'tts' | 'search'

function SheetHandle() {
  return (
    <div
      className="w-9 h-1 rounded-full mx-auto mb-3.5 opacity-25 shrink-0"
      style={{ backgroundColor: 'var(--text-muted)' }}
    />
  )
}

interface TocSheetProps {
  book: BookRecord
  toc: TocItem[]
  currentChapterTitle: string
  currentChapterIndex?: number
  bookmarks: BookmarkRecord[]
  notes: NoteRecord[]
  onSelectToc: (item: TocItem) => void
  onSelectBookmark: (bm: BookmarkRecord) => void
  onDeleteBookmark: (id: string) => void
  onSelectNote: (note: NoteRecord) => void
  onDeleteNote: (id: string) => void
  onClose: () => void
}

export function TocSheet({
  book,
  toc,
  currentChapterTitle,
  currentChapterIndex,
  bookmarks,
  notes,
  onSelectToc,
  onSelectBookmark,
  onDeleteBookmark,
  onSelectNote,
  onDeleteNote,
  onClose,
}: TocSheetProps) {
  const [tab, setTab] = useState<'toc' | 'bookmarks' | 'notes'>('toc')
  const [filterText, setFilterText] = useState('')
  const [reverseOrder, setReverseOrder] = useState(false)

  const flatToc = useMemo(() => {
    const out: { item: TocItem; depth: number }[] = []
    const walk = (items: TocItem[], depth: number) => {
      for (const it of items) {
        out.push({ item: it, depth })
        if (it.subitems?.length) walk(it.subitems, depth + 1)
      }
    }
    walk(toc, 0)
    return out
  }, [toc])

  const filteredToc = useMemo(() => {
    let list = flatToc
    if (filterText.trim()) {
      const q = filterText.trim().toLowerCase()
      list = list.filter((x) => x.item.label.toLowerCase().includes(q))
    }
    return reverseOrder ? [...list].reverse() : list
  }, [flatToc, filterText, reverseOrder])

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/26 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg h-[76vh] rounded-t-3xl pt-3 flex flex-col overflow-hidden soft-float animate-sheet-up"
      >
        <SheetHandle />

        <div className="px-5 pb-3 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>
              {book.title}
            </div>
            <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
              共 {flatToc.length} 节 · {book.format.toUpperCase()}
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/5"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={17} />
          </button>
        </div>

        {/* Soft Segmented Tabs */}
        <div className="px-5 pb-3 shrink-0">
          <div className="flex p-1 rounded-2xl soft-tonal">
            {(
              [
                ['toc', `目录 · ${flatToc.length}`],
                ['bookmarks', `书签 · ${bookmarks.length}`],
                ['notes', `笔记 · ${notes.length}`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className="flex-1 py-1.5 rounded-xl text-xs font-medium transition-all"
                style={{
                  backgroundColor: tab === id ? 'var(--surface-elevated)' : 'transparent',
                  color: tab === id ? 'var(--text)' : 'var(--text-muted)',
                  boxShadow: tab === id ? 'var(--shadow-card)' : 'none',
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {tab === 'toc' && (
          <>
            <div className="px-5 pb-2.5 flex items-center gap-2 shrink-0">
              <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl soft-tonal">
                <Search size={13} style={{ color: 'var(--text-muted)' }} />
                <input
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="快速查找章节"
                  className="flex-1 bg-transparent text-xs outline-none"
                  style={{ color: 'var(--text)' }}
                />
              </div>
              <button
                onClick={() => setReverseOrder((r) => !r)}
                className="px-3 py-2 rounded-xl soft-tonal text-xs"
                style={{ color: 'var(--text-muted)' }}
              >
                {reverseOrder ? '正序' : '倒序'}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-3 pb-6">
              {filteredToc.length === 0 ? (
                <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  暂无可展示的目录项
                </div>
              ) : (
                filteredToc.map(({ item, depth }) => {
                  const isCurrent =
                    (typeof currentChapterIndex === 'number' &&
                      item.index === currentChapterIndex) ||
                    item.label === currentChapterTitle
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        onSelectToc(item)
                        onClose()
                      }}
                      className="w-full py-2.5 px-3.5 rounded-xl text-left text-[13px] flex items-center justify-between gap-2 transition-colors hover:bg-black/4"
                      style={{
                        paddingLeft: `${14 + depth * 14}px`,
                        backgroundColor: isCurrent ? 'var(--accent-soft)' : 'transparent',
                        color: isCurrent ? 'var(--accent)' : 'var(--text)',
                        fontWeight: isCurrent ? 500 : 400,
                      }}
                    >
                      <span className="truncate">{item.label}</span>
                      {isCurrent && <span className="text-[10px] shrink-0">当前</span>}
                    </button>
                  )
                })
              )}
            </div>
          </>
        )}

        {tab === 'bookmarks' && (
          <div className="flex-1 overflow-y-auto px-5 pb-6 space-y-2.5">
            {bookmarks.length === 0 ? (
              <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                暂无书签，阅读页右上角可收藏当前位置
              </div>
            ) : (
              bookmarks.map((bm) => (
                <div
                  key={bm.id}
                  className="p-3.5 rounded-2xl soft-tonal flex items-start justify-between gap-2"
                >
                  <button
                    onClick={() => {
                      onSelectBookmark(bm)
                      onClose()
                    }}
                    className="flex-1 text-left min-w-0"
                  >
                    <div className="text-xs font-medium truncate" style={{ color: 'var(--text)' }}>
                      {bm.chapterTitle} · {Math.round(bm.progress * 100)}%
                    </div>
                    {bm.excerpt && (
                      <div className="text-[11px] mt-1 line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                        {bm.excerpt}
                      </div>
                    )}
                  </button>
                  <button
                    onClick={() => onDeleteBookmark(bm.id)}
                    className="p-1.5 rounded-full hover:bg-black/5"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'notes' && (
          <div className="flex-1 overflow-y-auto px-5 pb-6 space-y-2.5">
            {notes.length === 0 ? (
              <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                长按选中文字即可添加划线或批注
              </div>
            ) : (
              notes.map((n) => {
                const col = HIGHLIGHT_COLORS[n.color] || HIGHLIGHT_COLORS.amber
                return (
                  <div key={n.id} className="p-3.5 rounded-2xl soft-tonal">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {n.chapterTitle}
                      </span>
                      <button
                        onClick={() => onDeleteNote(n.id)}
                        className="p-1 rounded-full hover:bg-black/5"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <button
                      onClick={() => {
                        onSelectNote(n)
                        onClose()
                      }}
                      className="w-full text-left pl-2.5 py-1 border-l-2 text-xs rounded-r-md"
                      style={{
                        borderColor: col.border,
                        backgroundColor: col.bg,
                        color: 'var(--text)',
                      }}
                    >
                      {n.quote}
                    </button>
                    {n.note && (
                      <p className="text-xs mt-2" style={{ color: 'var(--text)' }}>
                        {n.note}
                      </p>
                    )}
                  </div>
                )
              })
            )}
          </div>
        )}
      </div>
    </div>
  )
}

interface TypographySheetProps {
  book: BookRecord
  settings: ReaderSettings
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void
  onChangeEncoding?: (encoding: string) => void
  onChangeChapterRegex?: (regex: string) => void
  onClose: () => void
}

export function TypographySheet({
  book,
  settings,
  onUpdateSettings,
  onChangeEncoding,
  onChangeChapterRegex,
  onClose,
}: TypographySheetProps) {
  const [customRegex, setCustomRegex] = useState(
    book.customChapterRegex || settings.defaultChapterRegex
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/22 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[78vh] overflow-y-auto rounded-t-3xl px-5 pt-3 pb-6 safe-pb space-y-5 soft-float animate-sheet-up"
      >
        <SheetHandle />

        {/* Font Size */}
        <div className="flex items-center gap-3">
          <span className="text-xs w-10 shrink-0" style={{ color: 'var(--text-muted)' }}>
            字号
          </span>
          <button
            onClick={() => onUpdateSettings({ fontSize: Math.max(13, settings.fontSize - 1) })}
            className="w-10 h-8 rounded-full soft-tonal text-xs font-medium active:scale-95"
            style={{ color: 'var(--text)' }}
          >
            A-
          </button>
          <input
            type="range"
            min={13}
            max={32}
            step={1}
            value={settings.fontSize}
            onChange={(e) => onUpdateSettings({ fontSize: Number(e.target.value) })}
            className="flex-1 ink-slider"
          />
          <span className="text-xs w-7 text-center tabular-nums" style={{ color: 'var(--text)' }}>
            {settings.fontSize}
          </span>
          <button
            onClick={() => onUpdateSettings({ fontSize: Math.min(32, settings.fontSize + 1) })}
            className="w-10 h-8 rounded-full soft-tonal text-xs font-medium active:scale-95"
            style={{ color: 'var(--text)' }}
          >
            A+
          </button>
        </div>

        {/* Line Height & Margins */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <div className="flex justify-between text-[11px] mb-1.5" style={{ color: 'var(--text-muted)' }}>
              <span>行距</span>
              <span className="tabular-nums">{settings.lineHeight.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={1.35}
              max={2.4}
              step={0.05}
              value={settings.lineHeight}
              onChange={(e) => onUpdateSettings({ lineHeight: Number(e.target.value) })}
              className="w-full ink-slider"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px] mb-1.5" style={{ color: 'var(--text-muted)' }}>
              <span>页边距</span>
              <span className="tabular-nums">{settings.marginX}px</span>
            </div>
            <input
              type="range"
              min={12}
              max={42}
              step={2}
              value={settings.marginX}
              onChange={(e) => onUpdateSettings({ marginX: Number(e.target.value) })}
              className="w-full ink-slider"
            />
          </div>
        </div>

        {/* Font Families */}
        <div>
          <div className="text-[11px] mb-2" style={{ color: 'var(--text-muted)' }}>
            字体
          </div>
          <div className="grid grid-cols-4 gap-2">
            {(Object.keys(FONT_FAMILIES) as FontFamilyId[]).map((fid) => {
              const f = FONT_FAMILIES[fid]
              const active = settings.fontFamily === fid
              return (
                <button
                  key={fid}
                  onClick={() => onUpdateSettings({ fontFamily: fid })}
                  className="py-2 rounded-xl text-xs transition-colors"
                  style={{
                    fontFamily: f.css,
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface)',
                    color: active ? 'var(--accent)' : 'var(--text)',
                    fontWeight: active ? 500 : 400,
                  }}
                >
                  {f.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Paging mode + Alignment */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="text-[11px] mb-2" style={{ color: 'var(--text-muted)' }}>
              翻页方式
            </div>
            <div className="flex p-1 rounded-xl soft-tonal">
              {(
                [
                  ['paginated', '左右分页'],
                  ['scrolled', '上下滚动'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  onClick={() => onUpdateSettings({ pagingMode: mode })}
                  className="flex-1 py-1.5 rounded-lg text-xs transition-all"
                  style={{
                    backgroundColor:
                      settings.pagingMode === mode ? 'var(--surface-elevated)' : 'transparent',
                    color: settings.pagingMode === mode ? 'var(--text)' : 'var(--text-muted)',
                    boxShadow: settings.pagingMode === mode ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11px] mb-2" style={{ color: 'var(--text-muted)' }}>
              排版对齐
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                onClick={() => onUpdateSettings({ textAlign: 'justify' })}
                className="py-2 rounded-xl flex items-center justify-center transition-colors"
                style={{
                  backgroundColor:
                    settings.textAlign === 'justify' ? 'var(--accent-soft)' : 'var(--surface)',
                  color: settings.textAlign === 'justify' ? 'var(--accent)' : 'var(--text-muted)',
                }}
                title="两端对齐"
              >
                <AlignJustify size={14} />
              </button>
              <button
                onClick={() => onUpdateSettings({ textAlign: 'left' })}
                className="py-2 rounded-xl flex items-center justify-center transition-colors"
                style={{
                  backgroundColor:
                    settings.textAlign === 'left' ? 'var(--accent-soft)' : 'var(--surface)',
                  color: settings.textAlign === 'left' ? 'var(--accent)' : 'var(--text-muted)',
                }}
                title="左对齐"
              >
                <AlignLeft size={14} />
              </button>
              <button
                onClick={() => onUpdateSettings({ firstLineIndent: !settings.firstLineIndent })}
                className="py-2 rounded-xl text-[11px] transition-colors"
                style={{
                  backgroundColor: settings.firstLineIndent
                    ? 'var(--accent-soft)'
                    : 'var(--surface)',
                  color: settings.firstLineIndent ? 'var(--accent)' : 'var(--text-muted)',
                }}
              >
                缩进
              </button>
            </div>
          </div>
        </div>

        {/* S2T / T2S */}
        {book.engine !== 'foliate' && (
          <div>
            <div className="text-[11px] mb-2" style={{ color: 'var(--text-muted)' }}>
              简繁转换
            </div>
            <div className="flex p-1 rounded-xl soft-tonal">
              {(
                [
                  ['original', '原文'],
                  ['t2s', '转为简体'],
                  ['s2t', '轉為繁體'],
                ] as [ChineseConvertMode, string][]
              ).map(([m, label]) => (
                <button
                  key={m}
                  onClick={() => onUpdateSettings({ chineseConvert: m })}
                  className="flex-1 py-1.5 rounded-lg text-xs transition-all"
                  style={{
                    backgroundColor:
                      settings.chineseConvert === m ? 'var(--surface-elevated)' : 'transparent',
                    color: settings.chineseConvert === m ? 'var(--text)' : 'var(--text-muted)',
                    boxShadow: settings.chineseConvert === m ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* TXT Encoding & Chapter Regex */}
        {book.format === 'txt' && onChangeEncoding && (
          <div className="space-y-3 pt-1">
            <div className="soft-divider" />
            <div>
              <label className="text-[11px] block mb-1.5" style={{ color: 'var(--text-muted)' }}>
                文本编码（当前：{book.encoding || 'auto'}）
              </label>
              <select
                value={book.customEncoding || 'auto'}
                onChange={(e) => onChangeEncoding(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl soft-tonal text-xs outline-none"
                style={{ color: 'var(--text)' }}
              >
                {SUPPORTED_ENCODINGS.map((enc) => (
                  <option key={enc.value} value={enc.value}>
                    {enc.label}
                  </option>
                ))}
              </select>
            </div>

            {onChangeChapterRegex && (
              <div>
                <label className="text-[11px] block mb-1.5" style={{ color: 'var(--text-muted)' }}>
                  本书分章正则
                </label>
                <div className="flex gap-2">
                  <input
                    value={customRegex}
                    onChange={(e) => setCustomRegex(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl soft-tonal text-[11px] font-mono outline-none"
                    style={{ color: 'var(--text)' }}
                  />
                  <button
                    onClick={() => onChangeChapterRegex(customRegex)}
                    className="px-3.5 py-2 rounded-xl text-xs font-medium shrink-0"
                    style={{
                      backgroundColor: 'var(--text)',
                      color: 'var(--surface-elevated)',
                    }}
                  >
                    重分章
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

interface ThemeBrightnessSheetProps {
  settings: ReaderSettings
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void
  onClose: () => void
}

export function ThemeBrightnessSheet({
  settings,
  onUpdateSettings,
  onClose,
}: ThemeBrightnessSheetProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/22 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-t-3xl px-5 pt-3 pb-6 safe-pb space-y-5 soft-float animate-sheet-up"
      >
        <SheetHandle />

        {/* Brightness */}
        <div className="flex items-center gap-3">
          <Moon size={15} style={{ color: 'var(--text-muted)' }} />
          <input
            type="range"
            min={0.2}
            max={1}
            step={0.02}
            value={settings.brightness}
            onChange={(e) => onUpdateSettings({ brightness: Number(e.target.value) })}
            className="flex-1 ink-slider"
          />
          <Sun size={16} style={{ color: 'var(--text-muted)' }} />
          <span className="text-xs w-9 text-right tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {Math.round(settings.brightness * 100)}%
          </span>
        </div>

        {/* Themes */}
        <div className="grid grid-cols-5 gap-2">
          {THEME_LIST.map((t) => {
            const active = settings.theme === t.id
            return (
              <button
                key={t.id}
                onClick={() => onUpdateSettings({ theme: t.id })}
                className="flex flex-col items-center gap-2"
              >
                <span
                  className="w-11 h-11 rounded-2xl flex items-center justify-center text-xs transition-all"
                  style={{
                    backgroundColor: t.swatch,
                    color: t.text,
                    boxShadow: active
                      ? `0 0 0 2px var(--surface-elevated), 0 0 0 3.5px var(--accent)`
                      : 'inset 0 0 0 1px rgba(128,128,128,0.16)',
                  }}
                >
                  墨
                </span>
                <span
                  className="text-[11px]"
                  style={{
                    color: active ? 'var(--text)' : 'var(--text-muted)',
                    fontWeight: active ? 500 : 400,
                  }}
                >
                  {t.name}
                </span>
              </button>
            )
          })}
        </div>

        {/* Toggles */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            onClick={() => onUpdateSettings({ volumeKeyPaging: !settings.volumeKeyPaging })}
            className="py-2.5 px-3 rounded-xl text-xs font-medium transition-colors"
            style={{
              backgroundColor: settings.volumeKeyPaging ? 'var(--accent-soft)' : 'var(--surface)',
              color: settings.volumeKeyPaging ? 'var(--accent)' : 'var(--text-muted)',
            }}
          >
            音量键翻页 · {settings.volumeKeyPaging ? '开' : '关'}
          </button>
          <button
            onClick={() => onUpdateSettings({ keepScreenAwake: !settings.keepScreenAwake })}
            className="py-2.5 px-3 rounded-xl text-xs font-medium transition-colors"
            style={{
              backgroundColor: settings.keepScreenAwake ? 'var(--accent-soft)' : 'var(--surface)',
              color: settings.keepScreenAwake ? 'var(--accent)' : 'var(--text-muted)',
            }}
          >
            屏幕常亮 · {settings.keepScreenAwake ? '开' : '关'}
          </button>
        </div>
      </div>
    </div>
  )
}

interface TtsSheetProps {
  ttsState: TtsState
  settings: ReaderSettings
  voices: NativeVoiceInfo[]
  onTogglePlay: () => void
  onStop: () => void
  onSkip: (delta: number) => void
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void
  onSetSleepTimer: (mins: number | 'chapter' | null) => void
  onClose: () => void
}

export function TtsSheet({
  ttsState,
  settings,
  voices,
  onTogglePlay,
  onStop,
  onSkip,
  onUpdateSettings,
  onSetSleepTimer,
  onClose,
}: TtsSheetProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/22 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-t-3xl px-5 pt-3 pb-6 safe-pb space-y-5 soft-float animate-sheet-up"
      >
        <SheetHandle />

        <div
          className="p-3.5 rounded-2xl soft-tonal text-xs leading-relaxed min-h-[54px]"
          style={{ color: ttsState.currentText ? 'var(--text)' : 'var(--text-muted)' }}
        >
          {ttsState.currentText || '点击播放按钮开始离线语音朗读当前章节'}
        </div>

        <div className="flex items-center justify-center gap-5">
          <button
            onClick={() => onSkip(-1)}
            className="w-10 h-10 rounded-full soft-tonal flex items-center justify-center active:scale-95"
            style={{ color: 'var(--text)' }}
          >
            <SkipBack size={17} />
          </button>
          <button
            onClick={onTogglePlay}
            className="w-13 h-13 rounded-full flex items-center justify-center active:scale-95 transition-transform"
            style={{
              backgroundColor: 'var(--text)',
              color: 'var(--surface-elevated)',
            }}
          >
            {ttsState.playing && !ttsState.paused ? <Pause size={20} /> : <Play size={20} />}
          </button>
          <button
            onClick={() => onSkip(1)}
            className="w-10 h-10 rounded-full soft-tonal flex items-center justify-center active:scale-95"
            style={{ color: 'var(--text)' }}
          >
            <SkipForward size={17} />
          </button>
          <button
            onClick={onStop}
            className="w-10 h-10 rounded-full soft-tonal flex items-center justify-center active:scale-95"
            style={{ color: 'var(--text-muted)' }}
          >
            <Square size={15} />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs w-10 shrink-0" style={{ color: 'var(--text-muted)' }}>
            语速
          </span>
          <input
            type="range"
            min={0.6}
            max={2.4}
            step={0.1}
            value={settings.ttsRate}
            onChange={(e) => onUpdateSettings({ ttsRate: Number(e.target.value) })}
            className="flex-1 ink-slider"
          />
          <span className="text-xs w-10 text-right tabular-nums" style={{ color: 'var(--text)' }}>
            {settings.ttsRate.toFixed(1)}x
          </span>
        </div>

        {voices.length > 0 && (
          <div>
            <label className="text-[11px] block mb-1.5" style={{ color: 'var(--text-muted)' }}>
              离线音色
            </label>
            <select
              value={settings.ttsVoice}
              onChange={(e) => onUpdateSettings({ ttsVoice: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl soft-tonal text-xs outline-none"
              style={{ color: 'var(--text)' }}
            >
              <option value="">系统默认语音</option>
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <div className="text-[11px] mb-2" style={{ color: 'var(--text-muted)' }}>
            定时关闭
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {(
              [
                [null, '关闭'],
                [15, '15分'],
                [30, '30分'],
                [60, '60分'],
                ['chapter', '本章完'],
              ] as [number | 'chapter' | null, string][]
            ).map(([val, label]) => {
              const active =
                (val === 'chapter' && ttsState.sleepAtChapterEnd) ||
                (val === null && !ttsState.sleepAtChapterEnd && !ttsState.sleepEndTime)
              return (
                <button
                  key={label}
                  onClick={() => onSetSleepTimer(val)}
                  className="py-1.5 rounded-xl text-[11px] transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface)',
                    color: active ? 'var(--accent)' : 'var(--text-muted)',
                  }}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

interface SearchSheetProps {
  onSearch: (query: string) => Promise<SearchHit[]>
  onSelectHit: (hit: SearchHit) => void
  onClose: () => void
}

export function SearchSheet({ onSearch, onSelectHit, onClose }: SearchSheetProps) {
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [hits, setHits] = useState<SearchHit[]>([])
  const [hasSearched, setHasSearched] = useState(false)

  const runSearch = async () => {
    if (!query.trim()) return
    setSearching(true)
    setHasSearched(true)
    try {
      const results = await onSearch(query)
      setHits(results)
    } finally {
      setSearching(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/26 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg h-[74vh] rounded-t-3xl pt-3 flex flex-col overflow-hidden soft-float animate-sheet-up"
      >
        <SheetHandle />

        <div className="px-5 pb-3 flex items-center gap-2 shrink-0">
          <div className="flex-1 flex items-center gap-2 px-3.5 py-2 rounded-2xl soft-tonal">
            <Search size={14} style={{ color: 'var(--text-muted)' }} />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && runSearch()}
              placeholder="搜索书中内容"
              className="flex-1 bg-transparent text-xs outline-none"
              style={{ color: 'var(--text)' }}
            />
          </div>
          <button
            onClick={runSearch}
            disabled={searching}
            className="px-4 py-2 rounded-2xl text-xs font-medium"
            style={{
              backgroundColor: 'var(--text)',
              color: 'var(--surface-elevated)',
            }}
          >
            {searching ? '...' : '搜索'}
          </button>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/5"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={17} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 pb-6 space-y-2">
          {searching ? (
            <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              正在检索全书...
            </div>
          ) : hasSearched && hits.length === 0 ? (
            <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              未找到包含「{query}」的内容
            </div>
          ) : (
            hits.map((hit) => (
              <button
                key={hit.id}
                onClick={() => {
                  onSelectHit(hit)
                  onClose()
                }}
                className="w-full p-3.5 rounded-2xl soft-tonal text-left block transition-opacity active:opacity-80"
              >
                <div className="text-[11px] font-medium mb-1" style={{ color: 'var(--accent)' }}>
                  {hit.chapterTitle}
                </div>
                <div className="text-xs leading-relaxed line-clamp-2" style={{ color: 'var(--text)' }}>
                  {hit.excerpt}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}

interface NoteEditorModalProps {
  quote: string
  initialColor?: HighlightColor
  onSave: (note: string, color: HighlightColor) => void
  onCancel: () => void
}

export function NoteEditorModal({
  quote,
  initialColor = 'amber',
  onSave,
  onCancel,
}: NoteEditorModalProps) {
  const [note, setNote] = useState('')
  const [color, setColor] = useState<HighlightColor>(initialColor)

  useEffect(() => {
    setColor(initialColor)
  }, [initialColor])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/26 backdrop-blur-[2px] p-5"
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl p-5 soft-float space-y-3.5"
      >
        <h3 className="text-sm font-medium" style={{ color: 'var(--text)' }}>
          划线与批注
        </h3>
        <div
          className="pl-3 py-1.5 border-l-2 text-xs leading-relaxed line-clamp-4 rounded-r-lg"
          style={{
            borderColor: HIGHLIGHT_COLORS[color].border,
            backgroundColor: HIGHLIGHT_COLORS[color].bg,
            color: 'var(--text)',
          }}
        >
          {quote}
        </div>
        <div className="flex items-center gap-2.5">
          {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((c) => (
            <button
              key={c}
              onClick={() => setColor(c)}
              className="w-6 h-6 rounded-full transition-transform"
              style={{
                backgroundColor: HIGHLIGHT_COLORS[c].dot,
                boxShadow:
                  color === c ? '0 0 0 2px var(--surface-elevated), 0 0 0 3.5px var(--text)' : 'none',
              }}
              title={HIGHLIGHT_COLORS[c].label}
            />
          ))}
        </div>
        <textarea
          rows={3}
          autoFocus
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="写下想法（可留空仅划线）"
          className="w-full p-3 rounded-2xl soft-tonal text-xs outline-none resize-none"
          style={{ color: 'var(--text)' }}
        />
        <div className="flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="px-3.5 py-2 rounded-full text-xs"
            style={{ color: 'var(--text-muted)' }}
          >
            取消
          </button>
          <button
            onClick={() => onSave(note.trim(), color)}
            className="px-4 py-2 rounded-full text-xs font-medium"
            style={{
              backgroundColor: 'var(--text)',
              color: 'var(--surface-elevated)',
            }}
          >
            保存
          </button>
        </div>
      </div>
    </div>
  )
}
