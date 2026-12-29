import { useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  Edit3,
  FolderInput,
  FolderPlus,
  Info,
  LayoutGrid,
  List,
  MoreHorizontal,
  Pin,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react'
import { ALL_ACCEPT_EXTENSIONS, type BookRecord } from '@/types/book'
import { formatFileSize, formatReadDuration } from '@/decoders'
import { BookCover } from './BookCover'

type SortKey = 'recent' | 'added' | 'title' | 'progress'
type FilterKey = 'all' | 'unread' | 'reading' | 'finished' | string

interface BookshelfScreenProps {
  books: BookRecord[]
  categories: string[]
  importing: boolean
  importProgressText: string
  onImportFiles: (files: FileList | File[]) => void
  onOpenBook: (book: BookRecord) => void
  onUpdateBook: (book: BookRecord) => void
  onDeleteBook: (id: string) => void
  onAddCategory: (name: string) => void
}

export function BookshelfScreen({
  books,
  categories,
  importing,
  importProgressText,
  onImportFiles,
  onOpenBook,
  onUpdateBook,
  onDeleteBook,
  onAddCategory,
}: BookshelfScreenProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [sortBy, setSortBy] = useState<SortKey>('recent')
  const [filter, setFilter] = useState<FilterKey>('all')
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [dragActive, setDragActive] = useState(false)
  const [activeBookMenu, setActiveBookMenu] = useState<BookRecord | null>(null)
  const [editingBook, setEditingBook] = useState<BookRecord | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editAuthor, setEditAuthor] = useState('')
  const [detailBook, setDetailBook] = useState<BookRecord | null>(null)
  const [movingBook, setMovingBook] = useState<BookRecord | null>(null)
  const [newCategoryModal, setNewCategoryModal] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [sortMenuOpen, setSortMenuOpen] = useState(false)

  const recentBook = useMemo(() => {
    const readBooks = books.filter((b) => b.lastReadAt && b.lastReadAt > 0)
    if (readBooks.length === 0) return books[0] || null
    return [...readBooks].sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0))[0]
  }, [books])

  const filteredBooks = useMemo(() => {
    let list = [...books]
    if (query.trim()) {
      const q = query.trim().toLowerCase()
      list = list.filter(
        (b) =>
          b.title.toLowerCase().includes(q) ||
          b.author.toLowerCase().includes(q) ||
          b.format.toLowerCase().includes(q)
      )
    }

    if (filter === 'unread') {
      list = list.filter((b) => b.progress <= 0.005)
    } else if (filter === 'reading') {
      list = list.filter((b) => b.progress > 0.005 && b.progress < 0.98)
    } else if (filter === 'finished') {
      list = list.filter((b) => b.progress >= 0.98)
    } else if (filter !== 'all') {
      list = list.filter((b) => b.category === filter)
    }

    list.sort((a, b) => {
      if (a.pinned && !b.pinned) return -1
      if (!a.pinned && b.pinned) return 1
      switch (sortBy) {
        case 'title':
          return a.title.localeCompare(b.title, 'zh-CN')
        case 'added':
          return b.addedAt - a.addedAt
        case 'progress':
          return b.progress - a.progress
        case 'recent':
        default:
          return (b.lastReadAt || b.addedAt) - (a.lastReadAt || a.addedAt)
      }
    })
    return list
  }, [books, filter, query, sortBy])

  const openFilePicker = () => fileInputRef.current?.click()

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragActive(false)
    if (e.dataTransfer.files?.length) {
      onImportFiles(e.dataTransfer.files)
    }
  }

  const startEditBook = (book: BookRecord) => {
    setActiveBookMenu(null)
    setEditingBook(book)
    setEditTitle(book.title)
    setEditAuthor(book.author)
  }

  const saveEditBook = () => {
    if (!editingBook) return
    onUpdateBook({
      ...editingBook,
      title: editTitle.trim() || editingBook.title,
      author: editAuthor.trim() || '佚名',
    })
    setEditingBook(null)
  }

  const handleCreateCategory = () => {
    const trimmed = newCategoryName.trim()
    if (trimmed) {
      onAddCategory(trimmed)
      setFilter(trimmed)
    }
    setNewCategoryName('')
    setNewCategoryModal(false)
  }

  return (
    <div
      className="h-full flex flex-col relative"
      onDragOver={(e) => {
        e.preventDefault()
        setDragActive(true)
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ALL_ACCEPT_EXTENSIONS}
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            onImportFiles(e.target.files)
            e.target.value = ''
          }
        }}
      />

      {/* Seamless Borderless Top Bar */}
      <header className="safe-pt px-5 pb-2 flex items-center justify-between gap-2 shrink-0">
        {searchOpen ? (
          <div className="flex-1 flex items-center gap-2.5 px-3.5 py-2 rounded-2xl soft-tonal">
            <Search size={15} style={{ color: 'var(--text-muted)' }} />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索书名、作者或格式"
              className="flex-1 bg-transparent outline-none text-sm"
              style={{ color: 'var(--text)' }}
            />
            {query && (
              <button onClick={() => setQuery('')} className="p-0.5 opacity-70">
                <X size={14} style={{ color: 'var(--text-muted)' }} />
              </button>
            )}
            <button
              onClick={() => {
                setSearchOpen(false)
                setQuery('')
              }}
              className="text-xs font-medium pl-1"
              style={{ color: 'var(--text-muted)' }}
            >
              取消
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-baseline gap-2.5">
              <h1
                className="text-[22px] font-semibold tracking-tight"
                style={{ color: 'var(--text)' }}
              >
                墨阅
              </h1>
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {books.length} 本
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setSearchOpen(true)}
                aria-label="搜索书架"
                className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-black/5 active:scale-95"
                style={{ color: 'var(--text-muted)' }}
              >
                <Search size={18} strokeWidth={1.8} />
              </button>

              <button
                onClick={() => setViewMode((v) => (v === 'grid' ? 'list' : 'grid'))}
                aria-label="切换视图"
                className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-black/5 active:scale-95"
                style={{ color: 'var(--text-muted)' }}
              >
                {viewMode === 'grid' ? (
                  <List size={18} strokeWidth={1.8} />
                ) : (
                  <LayoutGrid size={18} strokeWidth={1.8} />
                )}
              </button>

              <div className="relative">
                <button
                  onClick={() => setSortMenuOpen((s) => !s)}
                  aria-label="排序方式"
                  className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-black/5 active:scale-95"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <SlidersHorizontal size={17} strokeWidth={1.8} />
                </button>
                {sortMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setSortMenuOpen(false)}
                    />
                    <div className="absolute right-0 mt-1.5 w-36 rounded-2xl soft-float py-1.5 z-40 animate-fade-in">
                      {(
                        [
                          ['recent', '最近阅读'],
                          ['added', '导入时间'],
                          ['title', '书名排序'],
                          ['progress', '阅读进度'],
                        ] as [SortKey, string][]
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          onClick={() => {
                            setSortBy(key)
                            setSortMenuOpen(false)
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs flex items-center justify-between transition-colors hover:bg-black/5"
                          style={{
                            color: sortBy === key ? 'var(--accent)' : 'var(--text)',
                            fontWeight: sortBy === key ? 500 : 400,
                          }}
                        >
                          <span>{label}</span>
                          {sortBy === key && <Check size={14} />}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              <button
                onClick={openFilePicker}
                disabled={importing}
                className="ml-1.5 px-3.5 py-2 rounded-full text-xs font-medium flex items-center gap-1 active:scale-95 transition-transform"
                style={{
                  backgroundColor: 'var(--text)',
                  color: 'var(--surface-elevated)',
                }}
              >
                <Plus size={14} strokeWidth={2.2} />
                <span>导入</span>
              </button>
            </div>
          </>
        )}
      </header>

      {/* Importing Status Strip */}
      {importing && (
        <div className="mx-5 mt-2 px-3.5 py-2 rounded-xl soft-tonal text-xs flex items-center gap-2">
          <span
            className="inline-block w-3 h-3 rounded-full border-2 border-t-transparent animate-spin"
            style={{ borderColor: 'var(--accent)', borderTopColor: 'transparent' }}
          />
          <span className="truncate" style={{ color: 'var(--text)' }}>
            {importProgressText || '正在解析本地书籍...'}
          </span>
        </div>
      )}

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto px-5 pb-8 pt-3">
        {/* Soft Borderless Continue Reading Hero */}
        {recentBook && !searchOpen && filter === 'all' && (
          <div
            onClick={() => onOpenBook(recentBook)}
            className="mb-5 p-3.5 soft-card flex items-center gap-4 cursor-pointer active:scale-[0.99] transition-transform"
          >
            <div className="w-[54px] shrink-0">
              <BookCover book={recentBook} compact />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                {recentBook.progress > 0 ? '继续阅读' : '最近添加'} ·{' '}
                {recentBook.format.toUpperCase()}
              </div>
              <div className="font-medium text-[15px] truncate" style={{ color: 'var(--text)' }}>
                {recentBook.title}
              </div>
              <div className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {recentBook.currentChapterTitle || recentBook.author}
              </div>
              <div className="mt-2.5 flex items-center gap-2.5">
                <div className="flex-1 h-1 rounded-full overflow-hidden soft-tonal">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.max(2, Math.round(recentBook.progress * 100))}%`,
                      backgroundColor: 'var(--accent)',
                    }}
                  />
                </div>
                <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {Math.round(recentBook.progress * 100)}%
                </span>
              </div>
            </div>
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 soft-tonal"
              style={{ color: 'var(--text-muted)' }}
            >
              <ArrowRight size={15} />
            </div>
          </div>
        )}

        {/* Quiet Borderless Category Pills */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-4 pr-6 no-scrollbar"
          style={{
            maskImage: 'linear-gradient(to right, black 92%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to right, black 92%, transparent 100%)',
          }}
        >
          {(
            [
              ['all', '全部'],
              ['reading', '在读'],
              ['unread', '未读'],
              ['finished', '读完'],
              ...categories.map((c) => [c, c] as [string, string]),
            ] as [FilterKey, string][]
          ).map(([key, label]) => {
            const active = filter === key
            return (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className="px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all shrink-0"
                style={{
                  backgroundColor: active ? 'var(--surface-elevated)' : 'transparent',
                  color: active ? 'var(--text)' : 'var(--text-muted)',
                  fontWeight: active ? 500 : 400,
                  boxShadow: active ? 'var(--shadow-card)' : 'none',
                }}
              >
                {label}
              </button>
            )
          })}
          <button
            onClick={() => setNewCategoryModal(true)}
            className="px-3 py-1.5 rounded-full text-xs whitespace-nowrap flex items-center gap-1 shrink-0 transition-colors hover:bg-black/5"
            style={{ color: 'var(--text-muted)' }}
          >
            <FolderPlus size={13} />
            <span>分组</span>
          </button>
        </div>

        {/* Empty State */}
        {filteredBooks.length === 0 ? (
          <div className="py-16 text-center flex flex-col items-center">
            <div
              className="w-14 h-14 rounded-2xl soft-card flex items-center justify-center mb-4"
              style={{ color: 'var(--text-muted)' }}
            >
              <BookOpen size={24} strokeWidth={1.6} />
            </div>
            <p className="text-sm font-medium mb-1.5" style={{ color: 'var(--text)' }}>
              {query ? '没有找到相关书籍' : '书架还没有书籍'}
            </p>
            <p
              className="text-xs mb-6 max-w-[260px] leading-relaxed"
              style={{ color: 'var(--text-muted)' }}
            >
              导入本地 TXT、EPUB、MOBI、AZW3、PDF、DOCX、UMD、FB2、CBZ 等任意格式即可开始阅读
            </p>
            <button
              onClick={openFilePicker}
              className="px-5 py-2.5 rounded-full text-xs font-medium flex items-center gap-1.5"
              style={{
                backgroundColor: 'var(--text)',
                color: 'var(--surface-elevated)',
              }}
            >
              <Plus size={14} />
              <span>导入本地文件</span>
            </button>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-x-4 gap-y-6">
            {filteredBooks.map((book) => (
              <div key={book.id} className="group flex flex-col">
                <div
                  onClick={() => onOpenBook(book)}
                  className="relative cursor-pointer active:scale-[0.97] transition-transform"
                >
                  <BookCover book={book} />
                  {book.pinned && (
                    <span
                      className="absolute top-2 left-2 w-5 h-5 rounded-full flex items-center justify-center backdrop-blur-md"
                      style={{
                        backgroundColor: 'rgba(255,255,255,0.72)',
                        color: '#1D2026',
                      }}
                    >
                      <Pin size={10} />
                    </span>
                  )}
                </div>

                <div className="mt-2.5 flex items-start justify-between gap-1">
                  <div
                    onClick={() => onOpenBook(book)}
                    className="min-w-0 flex-1 cursor-pointer"
                  >
                    <div
                      className="text-[13px] font-medium leading-snug line-clamp-2"
                      style={{ color: 'var(--text)' }}
                    >
                      {book.title}
                    </div>
                    <div
                      className="text-[11px] mt-0.5 truncate"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {book.progress > 0
                        ? `已读 ${Math.round(book.progress * 100)}%`
                        : book.author}
                    </div>
                  </div>
                  <button
                    onClick={() => setActiveBookMenu(book)}
                    aria-label="书籍操作"
                    className="p-1 -mr-1 rounded-full transition-colors hover:bg-black/5"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <MoreHorizontal size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="soft-card overflow-hidden">
            {filteredBooks.map((book, idx) => (
              <div key={book.id}>
                <div className="px-3.5 py-3 flex items-center gap-3.5">
                  <div
                    onClick={() => onOpenBook(book)}
                    className="w-11 shrink-0 cursor-pointer"
                  >
                    <BookCover book={book} compact />
                  </div>
                  <div
                    onClick={() => onOpenBook(book)}
                    className="flex-1 min-w-0 cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5">
                      {book.pinned && (
                        <Pin size={11} style={{ color: 'var(--accent)' }} />
                      )}
                      <span
                        className="text-sm font-medium truncate"
                        style={{ color: 'var(--text)' }}
                      >
                        {book.title}
                      </span>
                    </div>
                    <div
                      className="text-xs mt-0.5 truncate"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {book.author} · {book.format.toUpperCase()} · {formatFileSize(book.fileSize)}
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="flex-1 h-1 rounded-full overflow-hidden soft-tonal">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.round(book.progress * 100)}%`,
                            backgroundColor: 'var(--accent)',
                          }}
                        />
                      </div>
                      <span
                        className="text-[10px] tabular-nums"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {Math.round(book.progress * 100)}%
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => setActiveBookMenu(book)}
                    className="p-2 rounded-full hover:bg-black/5"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <MoreHorizontal size={17} />
                  </button>
                </div>
                {idx < filteredBooks.length - 1 && <div className="soft-divider mx-4" />}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Soft Drag & Drop Overlay */}
      {dragActive && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center backdrop-blur-md m-4 rounded-3xl"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--surface-elevated) 88%, transparent)',
            boxShadow: 'var(--shadow-float)',
          }}
        >
          <div className="text-center">
            <Plus size={32} className="mx-auto mb-2" style={{ color: 'var(--accent)' }} />
            <div className="font-medium text-sm" style={{ color: 'var(--text)' }}>
              松开即可导入书籍
            </div>
            <div className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              自动识别所有常见与经典小说格式
            </div>
          </div>
        </div>
      )}

      {/* Book Action Bottom Sheet */}
      {activeBookMenu && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/28 backdrop-blur-[2px]"
          onClick={() => setActiveBookMenu(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-3xl px-5 pt-3 pb-5 safe-pb soft-float animate-sheet-up"
          >
            <div className="w-9 h-1 rounded-full mx-auto mb-4 opacity-25" style={{ backgroundColor: 'var(--text-muted)' }} />

            <div className="flex items-center gap-3.5 pb-4">
              <div className="w-11 shrink-0">
                <BookCover book={activeBookMenu} compact />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-medium text-sm truncate" style={{ color: 'var(--text)' }}>
                  {activeBookMenu.title}
                </div>
                <div className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {activeBookMenu.author} · {activeBookMenu.format.toUpperCase()} ·{' '}
                  {formatFileSize(activeBookMenu.fileSize)}
                </div>
              </div>
            </div>

            <div className="soft-divider mb-2" />

            <div className="space-y-0.5">
              {[
                {
                  icon: <Pin size={16} />,
                  label: activeBookMenu.pinned ? '取消置顶' : '置顶到书架顶部',
                  onClick: () => {
                    onUpdateBook({ ...activeBookMenu, pinned: !activeBookMenu.pinned })
                    setActiveBookMenu(null)
                  },
                },
                {
                  icon: <FolderInput size={16} />,
                  label: `移动到分组（${activeBookMenu.category}）`,
                  onClick: () => {
                    setMovingBook(activeBookMenu)
                    setActiveBookMenu(null)
                  },
                },
                {
                  icon: <Edit3 size={16} />,
                  label: '修改书名与作者',
                  onClick: () => startEditBook(activeBookMenu),
                },
                {
                  icon: <Info size={16} />,
                  label: '查看书籍详情',
                  onClick: () => {
                    setDetailBook(activeBookMenu)
                    setActiveBookMenu(null)
                  },
                },
              ].map((item) => (
                <button
                  key={item.label}
                  onClick={item.onClick}
                  className="w-full px-3 py-3 rounded-xl flex items-center gap-3 text-sm text-left transition-colors hover:bg-black/5"
                  style={{ color: 'var(--text)' }}
                >
                  <span style={{ color: 'var(--text-muted)' }}>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              ))}

              <button
                onClick={() => {
                  const id = activeBookMenu.id
                  setActiveBookMenu(null)
                  onDeleteBook(id)
                }}
                className="w-full px-3 py-3 rounded-xl flex items-center gap-3 text-sm text-left text-rose-500 transition-colors hover:bg-rose-500/8"
              >
                <Trash2 size={16} />
                <span>从书架移除</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Move Category Sheet */}
      {movingBook && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/28 backdrop-blur-[2px]"
          onClick={() => setMovingBook(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-3xl px-5 pt-3 pb-5 safe-pb soft-float animate-sheet-up"
          >
            <div className="w-9 h-1 rounded-full mx-auto mb-4 opacity-25" style={{ backgroundColor: 'var(--text-muted)' }} />
            <h3 className="text-sm font-medium mb-3" style={{ color: 'var(--text)' }}>
              移动到分组
            </h3>
            <div className="space-y-1.5">
              {categories.map((cat) => {
                const active = movingBook.category === cat
                return (
                  <button
                    key={cat}
                    onClick={() => {
                      onUpdateBook({ ...movingBook, category: cat })
                      setMovingBook(null)
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between text-sm transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface)',
                      color: active ? 'var(--accent)' : 'var(--text)',
                    }}
                  >
                    <span>{cat}</span>
                    {active && <Check size={15} />}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* Edit Metadata Modal */}
      {editingBook && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/28 backdrop-blur-[2px] p-5"
          onClick={() => setEditingBook(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl p-5 soft-float"
          >
            <h3 className="text-sm font-medium mb-4" style={{ color: 'var(--text)' }}>
              编辑书籍信息
            </h3>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] block mb-1.5" style={{ color: 'var(--text-muted)' }}>
                  书名
                </label>
                <input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl soft-tonal text-sm outline-none"
                  style={{ color: 'var(--text)' }}
                />
              </div>
              <div>
                <label className="text-[11px] block mb-1.5" style={{ color: 'var(--text-muted)' }}>
                  作者
                </label>
                <input
                  value={editAuthor}
                  onChange={(e) => setEditAuthor(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl soft-tonal text-sm outline-none"
                  style={{ color: 'var(--text)' }}
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setEditingBook(null)}
                className="px-4 py-2 rounded-full text-xs"
                style={{ color: 'var(--text-muted)' }}
              >
                取消
              </button>
              <button
                onClick={saveEditBook}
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
      )}

      {/* Book Detail Modal */}
      {detailBook && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/28 backdrop-blur-[2px] p-5"
          onClick={() => setDetailBook(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl p-5 soft-float"
          >
            <h3 className="text-sm font-medium mb-4" style={{ color: 'var(--text)' }}>
              书籍信息
            </h3>
            <dl className="space-y-2.5 text-xs">
              {[
                ['书名', detailBook.title],
                ['作者', detailBook.author],
                ['格式', `${detailBook.format.toUpperCase()} · ${detailBook.engine}`],
                ['编码', detailBook.encoding || '自动'],
                ['文件', detailBook.fileName],
                ['体积', formatFileSize(detailBook.fileSize)],
                ['章节', detailBook.chapterCount ? `${detailBook.chapterCount}` : '-'],
                ['字数', detailBook.totalChars ? `${detailBook.totalChars.toLocaleString()} 字` : '-'],
                ['进度', `${Math.round(detailBook.progress * 100)}%`],
                ['阅读时长', formatReadDuration(detailBook.totalReadSeconds)],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <dt style={{ color: 'var(--text-muted)' }}>{k}</dt>
                  <dd className="text-right break-all" style={{ color: 'var(--text)' }}>
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
            <button
              onClick={() => setDetailBook(null)}
              className="mt-5 w-full py-2.5 rounded-full text-xs font-medium soft-tonal"
              style={{ color: 'var(--text)' }}
            >
              完成
            </button>
          </div>
        </div>
      )}

      {/* New Category Modal */}
      {newCategoryModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/28 backdrop-blur-[2px] p-5"
          onClick={() => setNewCategoryModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-3xl p-5 soft-float"
          >
            <h3 className="text-sm font-medium mb-3.5" style={{ color: 'var(--text)' }}>
              新建分组
            </h3>
            <input
              autoFocus
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreateCategory()}
              placeholder="输入分组名称"
              className="w-full px-3.5 py-2.5 rounded-xl soft-tonal text-sm outline-none"
              style={{ color: 'var(--text)' }}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setNewCategoryModal(false)}
                className="px-3.5 py-2 rounded-full text-xs"
                style={{ color: 'var(--text-muted)' }}
              >
                取消
              </button>
              <button
                onClick={handleCreateCategory}
                className="px-4 py-2 rounded-full text-xs font-medium"
                style={{
                  backgroundColor: 'var(--text)',
                  color: 'var(--surface-elevated)',
                }}
              >
                创建
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
