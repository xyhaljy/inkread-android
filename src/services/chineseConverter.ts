import type { ChineseConvertMode } from '@/types/book'

type ConvertFn = (text: string) => string

let s2tConverter: ConvertFn | null = null
let t2sConverter: ConvertFn | null = null
let loadingPromise: Promise<void> | null = null

async function ensureLoaded(): Promise<void> {
  if (s2tConverter && t2sConverter) return
  if (!loadingPromise) {
    loadingPromise = import('opencc-js').then((mod) => {
      const OpenCC = (mod as unknown as { default?: typeof mod }).default || mod
      if (typeof OpenCC.Converter === 'function') {
        s2tConverter = OpenCC.Converter({ from: 'cn', to: 'tw' })
        t2sConverter = OpenCC.Converter({ from: 'tw', to: 'cn' })
      }
    }).catch(() => {
      // Fallback gracefully if opencc fails
    })
  }
  await loadingPromise
}

export async function initChineseConverter(): Promise<void> {
  await ensureLoaded()
}

export function convertChineseSync(text: string, mode: ChineseConvertMode): string {
  if (!text || mode === 'original') return text
  if (mode === 's2t' && s2tConverter) return s2tConverter(text)
  if (mode === 't2s' && t2sConverter) return t2sConverter(text)
  return text
}

export async function convertChineseAsync(
  text: string,
  mode: ChineseConvertMode
): Promise<string> {
  if (!text || mode === 'original') return text
  await ensureLoaded()
  return convertChineseSync(text, mode)
}
