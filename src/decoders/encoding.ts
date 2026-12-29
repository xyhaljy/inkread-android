import jschardet from 'jschardet'

export interface EncodingOption {
  value: string
  label: string
}

export const SUPPORTED_ENCODINGS: EncodingOption[] = [
  { value: 'auto', label: '自动识别（推荐）' },
  { value: 'utf-8', label: 'UTF-8' },
  { value: 'gb18030', label: 'GB18030 / GBK（简体中文）' },
  { value: 'big5', label: 'Big5（繁体中文）' },
  { value: 'utf-16le', label: 'UTF-16 LE' },
  { value: 'utf-16be', label: 'UTF-16 BE' },
  { value: 'shift_jis', label: 'Shift_JIS（日文）' },
  { value: 'euc-kr', label: 'EUC-KR（韩文）' },
  { value: 'windows-1252', label: 'Windows-1252 / Latin-1' },
]

function detectBom(bytes: Uint8Array): { encoding: string; offset: number } | null {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { encoding: 'utf-8', offset: 3 }
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { encoding: 'utf-16le', offset: 2 }
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { encoding: 'utf-16be', offset: 2 }
  }
  return null
}

function isLikelyUtf16NoBom(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  const sampleLen = Math.min(bytes.length, 4096)
  if (sampleLen < 20) return null
  let evenNulls = 0
  let oddNulls = 0
  for (let i = 0; i < sampleLen - 1; i += 2) {
    if (bytes[i] === 0) evenNulls++
    if (bytes[i + 1] === 0) oddNulls++
  }
  const pairs = sampleLen / 2
  if (oddNulls / pairs > 0.28 && evenNulls / pairs < 0.05) return 'utf-16le'
  if (evenNulls / pairs > 0.28 && oddNulls / pairs < 0.05) return 'utf-16be'
  return null
}

function scoreDecodedText(text: string): number {
  let score = 0
  const len = Math.min(text.length, 6000)
  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i)
    if (code === 0xfffd) {
      score -= 12
    } else if (code < 0x09 || (code >= 0x0e && code <= 0x1f)) {
      score -= 6
    } else if (code >= 0x4e00 && code <= 0x9fff) {
      // CJK Unified Ideographs
      score += 3
    } else if (
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      // Chinese punctuation
      score += 2.5
    } else if (code >= 0x20 && code <= 0x7e) {
      score += 1
    } else if (code === 0x0a || code === 0x0d || code === 0x09) {
      score += 1
    } else {
      score -= 0.5
    }
  }
  return score
}

function normalizeEncodingName(name: string): string {
  const lower = name.toLowerCase().trim()
  if (lower === 'gb2312' || lower === 'gbk' || lower === 'x-gbk' || lower === 'cp936') {
    return 'gb18030'
  }
  if (lower === 'big5-hkscs' || lower === 'cp950') return 'big5'
  if (lower === 'ascii' || lower === 'us-ascii') return 'utf-8'
  if (lower === 'iso-8859-1' || lower === 'latin1') return 'windows-1252'
  return lower
}

export function decodeBuffer(
  buffer: ArrayBuffer | Uint8Array,
  forcedEncoding?: string
): { text: string; encoding: string } {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  if (bytes.length === 0) {
    return { text: '', encoding: 'utf-8' }
  }

  if (forcedEncoding && forcedEncoding !== 'auto') {
    const enc = normalizeEncodingName(forcedEncoding)
    try {
      const text = new TextDecoder(enc, { fatal: false }).decode(bytes)
      return { text: text.replace(/^\uFEFF/, ''), encoding: enc }
    } catch {
      const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
      return { text: text.replace(/^\uFEFF/, ''), encoding: 'utf-8' }
    }
  }

  // 1. Check BOM
  const bom = detectBom(bytes)
  if (bom) {
    const text = new TextDecoder(bom.encoding, { fatal: false }).decode(
      bytes.subarray(bom.offset)
    )
    return { text, encoding: bom.encoding }
  }

  // 2. Check UTF-16 without BOM
  const utf16Guess = isLikelyUtf16NoBom(bytes)
  if (utf16Guess) {
    const text = new TextDecoder(utf16Guess, { fatal: false }).decode(bytes)
    return { text, encoding: utf16Guess }
  }

  // 3. Try strict UTF-8 on sample and full buffer
  const sample = bytes.subarray(0, Math.min(bytes.length, 65536))
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(sample)
    try {
      const fullUtf8 = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      return { text: fullUtf8, encoding: 'utf-8' }
    } catch {
      // Fall through if later bytes are non-UTF-8
    }
  } catch {
    // Not strict UTF-8
  }

  // 4. Use jschardet on a binary string sample
  let detected = ''
  try {
    const detectLen = Math.min(bytes.length, 32768)
    let binStr = ''
    for (let i = 0; i < detectLen; i++) {
      binStr += String.fromCharCode(bytes[i])
    }
    const res = jschardet.detect(binStr)
    if (res?.encoding && (res.confidence ?? 0) >= 0.72) {
      detected = normalizeEncodingName(res.encoding)
    }
  } catch {
    // Ignore jschardet failure
  }

  // 5. Score top candidate encodings on sample to guarantee zero Chinese mojibake
  const candidates = Array.from(
    new Set(
      [detected, 'gb18030', 'big5', 'utf-8', 'shift_jis', 'euc-kr', 'windows-1252'].filter(
        Boolean
      )
    )
  )

  let bestEnc = 'gb18030'
  let bestScore = -Infinity

  for (const enc of candidates) {
    try {
      const decodedSample = new TextDecoder(enc, { fatal: false }).decode(sample)
      let score = scoreDecodedText(decodedSample)
      // Slight preference if jschardet confidently agreed
      if (enc === detected) score += 25
      if (score > bestScore) {
        bestScore = score
        bestEnc = enc
      }
    } catch {
      // Unsupported encoding in browser
    }
  }

  const finalText = new TextDecoder(bestEnc, { fatal: false }).decode(bytes)
  return { text: finalText.replace(/^\uFEFF/, ''), encoding: bestEnc }
}
