import { unzlibSync } from 'fflate'
import type { DecodedChapter, DecodedChapterBook } from '@/types/book'
import { buildTocFromChapters, cleanTextContent, splitTextIntoChapters } from './txtDecoder'

const UMD_MAGIC = 0xde9a9b89

function decodeUtf16Le(bytes: Uint8Array): string {
  return new TextDecoder('utf-16le', { fatal: false }).decode(bytes)
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

function detectImageMime(bytes: Uint8Array): string {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png'
  }
  if (bytes.length >= 3 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    return 'image/gif'
  }
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return 'image/bmp'
  }
  return 'image/jpeg'
}

/**
 * Pure-JS UMD (Universal Mobile Document) decoder supporting classic Chinese mobile novels.
 * Handles magic 0xde9a9b89, '#' metadata/header blocks, '$' data chunks, zlib inflate,
 * UTF-16LE chapters, chapter offset/title tables, and embedded cover images.
 */
export function decodeUmdNovel(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string
): DecodedChapterBook {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

  if (bytes.length < 16) {
    throw new Error('UMD 文件内容过短或已损坏')
  }

  const magic = view.getUint32(0, true)
  if (magic !== UMD_MAGIC) {
    throw new Error(`无效的 UMD 文件头（期望 0xde9a9b89，实际 0x${magic.toString(16)}）`)
  }

  let offset = 4
  let umdType = 1 // 1 = text novel, 2 = comic/image
  let title = fileName.replace(/\.umd$/i, '')
  let author = '佚名'
  let publisher = ''
  let genre = ''
  let coverDataUrl: string | undefined
  let chapterOffsets: number[] = []
  let chapterTitles: string[] = []
  const decompressedChunks: Uint8Array[] = []
  const comicImages: string[] = []

  let lastHeaderType = 0

  while (offset < bytes.length) {
    const marker = bytes[offset]

    if (marker === 0x23) {
      // '#' Header block: 1B('#') + 2B(type LE) + 1B(flag) + 1B(length) + payload(length - 5)
      if (offset + 5 > bytes.length) break
      const blockType = view.getUint16(offset + 1, true)
      const blockLen = bytes[offset + 4]
      if (blockLen < 5 || offset + blockLen > bytes.length) break

      const payload = bytes.subarray(offset + 5, offset + blockLen)
      offset += blockLen
      lastHeaderType = blockType

      switch (blockType) {
        case 0x01: // UMD type
          if (payload.length >= 1) umdType = payload[0]
          break
        case 0x02: // Book Title
          title = decodeUtf16Le(payload).replace(/\0/g, '').trim() || title
          break
        case 0x03: // Author
          author = decodeUtf16Le(payload).replace(/\0/g, '').trim() || author
          break
        case 0x07: // Genre
          genre = decodeUtf16Le(payload).replace(/\0/g, '').trim()
          break
        case 0x08: // Publisher
          publisher = decodeUtf16Le(payload).replace(/\0/g, '').trim()
          break
        case 0x0c: // End of file
          offset = bytes.length
          break
        default:
          break
      }
    } else if (marker === 0x24) {
      // '$' Data block: 1B('$') + 4B(check/random LE) + 4B(length LE, includes 9-byte header) + payload
      if (offset + 9 > bytes.length) break
      const dataLen = view.getUint32(offset + 5, true)
      if (dataLen < 9 || offset + dataLen > bytes.length) break

      const payload = bytes.subarray(offset + 9, offset + dataLen)
      offset += dataLen

      if (lastHeaderType === 0x83) {
        // Chapter offsets table: array of uint32 LE byte offsets
        const pView = new DataView(payload.buffer, payload.byteOffset, payload.byteLength)
        const parsedOffsets: number[] = []
        for (let i = 0; i + 4 <= payload.length; i += 4) {
          parsedOffsets.push(pView.getUint32(i, true))
        }
        if (parsedOffsets.length > 0) chapterOffsets = parsedOffsets
      } else if (lastHeaderType === 0x84) {
        // Chapter titles table: [1B byteLen][UTF-16LE bytes]...
        const parsedTitles: string[] = []
        let p = 0
        while (p < payload.length) {
          const strByteLen = payload[p]
          p += 1
          if (p + strByteLen > payload.length) break
          const t = decodeUtf16Le(payload.subarray(p, p + strByteLen)).trim()
          parsedTitles.push(t || `第 ${parsedTitles.length + 1} 章`)
          p += strByteLen
        }
        if (parsedTitles.length > 0) chapterTitles = parsedTitles
      } else if (lastHeaderType === 0x82) {
        // Cover image
        if (payload.length > 16) {
          const mime = detectImageMime(payload)
          coverDataUrl = `data:${mime};base64,${uint8ToBase64(payload)}`
        }
      } else if (lastHeaderType === 0x81 || lastHeaderType === 0x0e || umdType === 2) {
        if (umdType === 2 && payload.length > 32) {
          const mime = detectImageMime(payload)
          comicImages.push(`data:${mime};base64,${uint8ToBase64(payload)}`)
        }
      } else {
        // Zlib compressed content chunk (typically preceded by #0x0a or directly after #0x84)
        try {
          const inflated = unzlibSync(payload)
          if (inflated.length > 0) {
            decompressedChunks.push(inflated)
          }
        } catch {
          // Some UMD variants store cover or auxiliary data in other '$' chunks; check JPEG/PNG
          if (payload.length > 64 && !coverDataUrl && payload[0] === 0xff && payload[1] === 0xd8) {
            coverDataUrl = `data:image/jpeg;base64,${uint8ToBase64(payload)}`
          }
        }
      }
    } else {
      // Advance safely if encountering unexpected padding byte
      offset += 1
    }
  }

  // Merge all decompressed UTF-16LE bytes
  const totalBytes = decompressedChunks.reduce((acc, c) => acc + c.length, 0)
  const merged = new Uint8Array(totalBytes)
  let pos = 0
  for (const chunk of decompressedChunks) {
    merged.set(chunk, pos)
    pos += chunk.length
  }

  const chapters: DecodedChapter[] = []

  if (totalBytes > 0 && chapterOffsets.length > 0) {
    for (let i = 0; i < chapterOffsets.length; i++) {
      const startByte = Math.max(0, Math.min(chapterOffsets[i], totalBytes))
      const endByte =
        i + 1 < chapterOffsets.length
          ? Math.max(startByte, Math.min(chapterOffsets[i + 1], totalBytes))
          : totalBytes
      const slice = merged.subarray(startByte, endByte)
      const rawText = cleanTextContent(decodeUtf16Le(slice))
      const chTitle = chapterTitles[i] || `第 ${i + 1} 章`
      chapters.push({
        id: `umd-ch-${i}`,
        title: chTitle,
        text: rawText || chTitle,
        charCount: rawText.length,
      })
    }
  } else if (totalBytes > 0) {
    const fullText = cleanTextContent(decodeUtf16Le(merged))
    chapters.push(...splitTextIntoChapters(fullText))
  } else if (comicImages.length > 0) {
    chapters.push({
      id: 'umd-comic-0',
      title: `${title}（漫画图集）`,
      html: comicImages
        .map((src, idx) => `<img src="${src}" alt="Page ${idx + 1}" />`)
        .join('\n'),
      charCount: comicImages.length * 100,
    })
  } else {
    throw new Error('未能从该 UMD 文件中提取到有效正文内容')
  }

  const totalChars = chapters.reduce((acc, c) => acc + c.charCount, 0)
  const description = [genre, publisher].filter(Boolean).join(' · ') || undefined

  return {
    title,
    author,
    description,
    coverDataUrl,
    encoding: 'utf-16le (UMD)',
    chapters,
    toc: buildTocFromChapters(chapters),
    totalChars,
    images: comicImages.length > 0 ? comicImages : undefined,
  }
}
