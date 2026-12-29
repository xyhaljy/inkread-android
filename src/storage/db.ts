import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import {
  DEFAULT_SETTINGS,
  type BookRecord,
  type BookmarkRecord,
  type DailyStatRecord,
  type NoteRecord,
  type ReaderSettings,
} from '@/types/book'

interface InkReadSchema extends DBSchema {
  books: {
    key: string
    value: BookRecord
    indexes: { 'by-lastReadAt': number; 'by-addedAt': number }
  }
  bookFiles: {
    key: string
    value: { id: string; buffer: ArrayBuffer; fileName: string; mimeType: string }
  }
  bookmarks: {
    key: string
    value: BookmarkRecord
    indexes: { 'by-bookId': string }
  }
  notes: {
    key: string
    value: NoteRecord
    indexes: { 'by-bookId': string }
  }
  dailyStats: {
    key: string
    value: DailyStatRecord
  }
  kv: {
    key: string
    value: unknown
  }
}

const DB_NAME = 'inkread-offline-db'
const DB_VERSION = 1

let dbPromise: Promise<IDBPDatabase<InkReadSchema>> | null = null

export function getDb(): Promise<IDBPDatabase<InkReadSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<InkReadSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('books')) {
          const books = db.createObjectStore('books', { keyPath: 'id' })
          books.createIndex('by-lastReadAt', 'lastReadAt')
          books.createIndex('by-addedAt', 'addedAt')
        }
        if (!db.objectStoreNames.contains('bookFiles')) {
          db.createObjectStore('bookFiles', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('bookmarks')) {
          const bm = db.createObjectStore('bookmarks', { keyPath: 'id' })
          bm.createIndex('by-bookId', 'bookId')
        }
        if (!db.objectStoreNames.contains('notes')) {
          const notes = db.createObjectStore('notes', { keyPath: 'id' })
          notes.createIndex('by-bookId', 'bookId')
        }
        if (!db.objectStoreNames.contains('dailyStats')) {
          db.createObjectStore('dailyStats', { keyPath: 'date' })
        }
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv')
        }
      },
    })
  }
  return dbPromise
}

export async function listBooks(): Promise<BookRecord[]> {
  const db = await getDb()
  const books = await db.getAll('books')
  return books.sort((a, b) => {
    if (a.pinned && !b.pinned) return -1
    if (!a.pinned && b.pinned) return 1
    return (b.lastReadAt || b.addedAt) - (a.lastReadAt || a.addedAt)
  })
}

export async function getBook(id: string): Promise<BookRecord | undefined> {
  const db = await getDb()
  return db.get('books', id)
}

export async function saveBookWithFile(
  record: BookRecord,
  buffer: ArrayBuffer,
  mimeType = 'application/octet-stream'
): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(['books', 'bookFiles'], 'readwrite')
  await tx.objectStore('books').put(record)
  await tx.objectStore('bookFiles').put({
    id: record.id,
    buffer,
    fileName: record.fileName,
    mimeType,
  })
  await tx.done
}

export async function updateBook(record: BookRecord): Promise<void> {
  const db = await getDb()
  await db.put('books', record)
}

export async function getBookFile(
  id: string
): Promise<{ id: string; buffer: ArrayBuffer; fileName: string; mimeType: string } | undefined> {
  const db = await getDb()
  return db.get('bookFiles', id)
}

export async function deleteBook(id: string): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(['books', 'bookFiles', 'bookmarks', 'notes'], 'readwrite')
  await tx.objectStore('books').delete(id)
  await tx.objectStore('bookFiles').delete(id)

  const bmKeys = await tx.objectStore('bookmarks').index('by-bookId').getAllKeys(id)
  for (const k of bmKeys) await tx.objectStore('bookmarks').delete(k)

  const noteKeys = await tx.objectStore('notes').index('by-bookId').getAllKeys(id)
  for (const k of noteKeys) await tx.objectStore('notes').delete(k)

  await tx.done
}

export async function listBookmarks(bookId?: string): Promise<BookmarkRecord[]> {
  const db = await getDb()
  const items = bookId
    ? await db.getAllFromIndex('bookmarks', 'by-bookId', bookId)
    : await db.getAll('bookmarks')
  return items.sort((a, b) => b.createdAt - a.createdAt)
}

export async function saveBookmark(bm: BookmarkRecord): Promise<void> {
  const db = await getDb()
  await db.put('bookmarks', bm)
}

export async function deleteBookmark(id: string): Promise<void> {
  const db = await getDb()
  await db.delete('bookmarks', id)
}

export async function listNotes(bookId?: string): Promise<NoteRecord[]> {
  const db = await getDb()
  const items = bookId
    ? await db.getAllFromIndex('notes', 'by-bookId', bookId)
    : await db.getAll('notes')
  return items.sort((a, b) => b.createdAt - a.createdAt)
}

export async function saveNote(note: NoteRecord): Promise<void> {
  const db = await getDb()
  await db.put('notes', note)
}

export async function deleteNote(id: string): Promise<void> {
  const db = await getDb()
  await db.delete('notes', id)
}

export function getTodayKey(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export async function recordReadingTime(
  bookId: string,
  seconds: number,
  pagesTurned = 0
): Promise<void> {
  if (seconds <= 0 && pagesTurned <= 0) return
  const db = await getDb()
  const date = getTodayKey()
  const tx = db.transaction(['dailyStats', 'books'], 'readwrite')

  const statStore = tx.objectStore('dailyStats')
  const existing = (await statStore.get(date)) || {
    date,
    readSeconds: 0,
    pagesTurned: 0,
    booksOpened: [],
  }
  existing.readSeconds += seconds
  existing.pagesTurned += pagesTurned
  if (!existing.booksOpened.includes(bookId)) {
    existing.booksOpened.push(bookId)
  }
  await statStore.put(existing)

  const bookStore = tx.objectStore('books')
  const book = await bookStore.get(bookId)
  if (book) {
    book.totalReadSeconds = (book.totalReadSeconds || 0) + seconds
    book.lastReadAt = Date.now()
    await bookStore.put(book)
  }
  await tx.done
}

export async function listDailyStats(): Promise<DailyStatRecord[]> {
  const db = await getDb()
  const stats = await db.getAll('dailyStats')
  return stats.sort((a, b) => b.date.localeCompare(a.date))
}

export async function loadSettings(): Promise<ReaderSettings> {
  const db = await getDb()
  const stored = (await db.get('kv', 'settings')) as Partial<ReaderSettings> | undefined
  return { ...DEFAULT_SETTINGS, ...(stored || {}) }
}

export async function saveSettings(settings: ReaderSettings): Promise<void> {
  const db = await getDb()
  await db.put('kv', settings, 'settings')
}

export async function loadCategories(): Promise<string[]> {
  const db = await getDb()
  const stored = (await db.get('kv', 'categories')) as string[] | undefined
  return stored && stored.length > 0 ? stored : ['默认书架', '玄幻修真', '文学经典', '科幻悬疑', '收藏']
}

export async function saveCategories(categories: string[]): Promise<void> {
  const db = await getDb()
  await db.put('kv', categories, 'categories')
}

export async function isSamplesSeeded(): Promise<boolean> {
  const db = await getDb()
  return Boolean(await db.get('kv', 'samplesSeeded'))
}

export async function markSamplesSeeded(): Promise<void> {
  const db = await getDb()
  await db.put('kv', true, 'samplesSeeded')
}

export async function exportBackupJson(): Promise<string> {
  const db = await getDb()
  const [books, bookmarks, notes, dailyStats, settings, categories] = await Promise.all([
    db.getAll('books'),
    db.getAll('bookmarks'),
    db.getAll('notes'),
    db.getAll('dailyStats'),
    loadSettings(),
    loadCategories(),
  ])
  return JSON.stringify(
    {
      app: 'InkRead',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings,
      categories,
      booksMetadata: books,
      bookmarks,
      notes,
      dailyStats,
    },
    null,
    2
  )
}

export async function importBackupJson(jsonText: string): Promise<{
  bookmarksRestored: number
  notesRestored: number
  settingsRestored: boolean
}> {
  const data = JSON.parse(jsonText)
  if (!data || data.app !== 'InkRead') {
    throw new Error('无效的墨阅备份文件')
  }
  const db = await getDb()
  let bookmarksRestored = 0
  let notesRestored = 0

  if (data.settings) {
    await saveSettings({ ...DEFAULT_SETTINGS, ...data.settings })
  }
  if (Array.isArray(data.categories)) {
    await saveCategories(data.categories)
  }
  if (Array.isArray(data.bookmarks)) {
    for (const bm of data.bookmarks) {
      if (bm?.id && bm?.bookId) {
        await db.put('bookmarks', bm)
        bookmarksRestored++
      }
    }
  }
  if (Array.isArray(data.notes)) {
    for (const n of data.notes) {
      if (n?.id && n?.bookId) {
        await db.put('notes', n)
        notesRestored++
      }
    }
  }
  if (Array.isArray(data.dailyStats)) {
    for (const stat of data.dailyStats) {
      if (stat?.date) await db.put('dailyStats', stat)
    }
  }

  return {
    bookmarksRestored,
    notesRestored,
    settingsRestored: Boolean(data.settings),
  }
}

export async function estimateStorageUsage(): Promise<{
  bookCount: number
  totalBookBytes: number
  quota?: number
  usage?: number
}> {
  const db = await getDb()
  const books = await db.getAll('books')
  const totalBookBytes = books.reduce((s, b) => s + (b.fileSize || 0), 0)
  let quota: number | undefined
  let usage: number | undefined
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    const est = await navigator.storage.estimate().catch(() => null)
    if (est) {
      quota = est.quota
      usage = est.usage
    }
  }
  return { bookCount: books.length, totalBookBytes, quota, usage }
}
