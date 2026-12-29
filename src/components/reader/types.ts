import type { TocItem } from '@/types/book'

export interface ReaderLocationUpdate {
  progress: number // 0..1
  chapterTitle: string
  cfi?: string
  chapterIndex?: number
  scrollRatio?: number
  page?: number
  totalPages?: number
  subPageLabel?: string
  excerpt?: string
}

export interface SearchHit {
  id: string
  chapterTitle: string
  excerpt: string
  cfi?: string
  chapterIndex?: number
  page?: number
}

export interface TextSelectionPayload {
  quote: string
  cfi?: string
  chapterIndex?: number
  page?: number
}

export interface ReaderEngineHandle {
  prev: () => Promise<void> | void
  next: () => Promise<void> | void
  goToProgress: (fraction: number) => Promise<void> | void
  goToTocItem: (item: TocItem) => Promise<void> | void
  goToLocation: (loc: {
    cfi?: string
    chapterIndex?: number
    page?: number
    scrollRatio?: number
  }) => Promise<void> | void
  search: (query: string) => Promise<SearchHit[]>
  getCurrentTextForTts: () => Promise<string>
  advanceForTts: () => Promise<string | null>
  clearSelection: () => void
}
