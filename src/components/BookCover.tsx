import type { BookRecord } from '@/types/book'
import { getCoverStyle } from '@/styles/themes'

interface BookCoverProps {
  book: BookRecord
  className?: string
  compact?: boolean
}

export function BookCover({ book, className = '', compact = false }: BookCoverProps) {
  const palette = getCoverStyle(`${book.title}-${book.format}`)
  const formatBadge = book.format.toUpperCase()

  return (
    <div
      className={`book-cover-soft rounded-2xl select-none relative flex flex-col justify-between ${className}`}
      style={{
        aspectRatio: '3 / 4.2',
        background: book.coverDataUrl ? '#1D2026' : palette.bg,
      }}
    >
      {book.coverDataUrl ? (
        <img
          src={book.coverDataUrl}
          alt={book.title}
          className="w-full h-full object-cover"
          loading="lazy"
        />
      ) : compact ? (
        <div className="w-full h-full p-2 flex flex-col justify-between">
          <span
            className="text-[8px] font-medium tracking-wider opacity-75"
            style={{ color: palette.muted }}
          >
            {formatBadge}
          </span>
          <div
            className="text-[10px] font-medium leading-tight line-clamp-3"
            style={{ color: palette.ink }}
          >
            {book.title}
          </div>
        </div>
      ) : (
        <div
          className={`w-full h-full p-3 flex flex-col justify-between ${
            book.progress > 0.005 ? 'pb-4.5' : ''
          }`}
        >
          <div className="pt-0.5">
            <span
              className="inline-block text-[9px] font-medium tracking-wider px-1.5 py-0.5 rounded-md mb-2"
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.55)',
                color: palette.muted,
              }}
            >
              {formatBadge}
            </span>
            <div
              className="text-[13px] font-medium leading-snug line-clamp-3"
              style={{ color: palette.ink }}
            >
              {book.title}
            </div>
          </div>

          <div
            className="text-[10px] truncate opacity-80"
            style={{ color: palette.muted }}
          >
            {book.author}
          </div>
        </div>
      )}

      {book.coverDataUrl && !compact && (
        <span
          className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md text-[9px] font-medium backdrop-blur-md"
          style={{
            backgroundColor: 'rgba(18, 20, 26, 0.42)',
            color: '#F5F6F8',
          }}
        >
          {formatBadge}
        </span>
      )}

      {!compact && book.progress > 0.005 && (
        <div className="absolute inset-x-3 bottom-2 h-1 rounded-full overflow-hidden bg-black/8">
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${Math.min(100, Math.round(book.progress * 100))}%`,
              backgroundColor: 'var(--accent)',
            }}
          />
        </div>
      )}
    </div>
  )
}
