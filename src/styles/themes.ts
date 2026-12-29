import type { FontFamilyId, HighlightColor, ThemeId } from '@/types/book'

export interface ThemeSpec {
  id: ThemeId
  name: string
  isDark: boolean
  bg: string
  readerBg: string
  surface: string
  surfaceElevated: string
  text: string
  textMuted: string
  border: string
  accent: string
  accentSoft: string
  swatch: string
  statusBarStyle: 'DARK' | 'LIGHT'
}

export const THEMES: Record<ThemeId, ThemeSpec> = {
  ivory: {
    id: 'ivory',
    name: '清白',
    isDark: false,
    bg: '#F5F6F8',
    readerBg: '#FAFBFC',
    surface: '#ECEEF2',
    surfaceElevated: '#FFFFFF',
    text: '#1D2026',
    textMuted: '#727887',
    border: 'rgba(20, 24, 34, 0.055)',
    accent: '#4F6AE5',
    accentSoft: 'rgba(79, 106, 229, 0.10)',
    swatch: '#F7F8FA',
    statusBarStyle: 'DARK',
  },
  parchment: {
    id: 'parchment',
    name: '暖纸',
    isDark: false,
    bg: '#F3EFE7',
    readerBg: '#F8F4EC',
    surface: '#EAE4D9',
    surfaceElevated: '#FCF9F3',
    text: '#2F2B27',
    textMuted: '#7E766C',
    border: 'rgba(47, 43, 39, 0.055)',
    accent: '#596A85',
    accentSoft: 'rgba(89, 106, 133, 0.11)',
    swatch: '#F1EAE0',
    statusBarStyle: 'DARK',
  },
  sage: {
    id: 'sage',
    name: '青雾',
    isDark: false,
    bg: '#EDF3EF',
    readerBg: '#F3F8F4',
    surface: '#E1EAE4',
    surfaceElevated: '#F8FCF9',
    text: '#212E26',
    textMuted: '#65776B',
    border: 'rgba(33, 46, 38, 0.055)',
    accent: '#3F7D63',
    accentSoft: 'rgba(63, 125, 99, 0.11)',
    swatch: '#E5EFE8',
    statusBarStyle: 'DARK',
  },
  night: {
    id: 'night',
    name: '暗夜',
    isDark: true,
    bg: '#111318',
    readerBg: '#14171D',
    surface: '#1C2029',
    surfaceElevated: '#181B22',
    text: '#E2E6EE',
    textMuted: '#838C9E',
    border: 'rgba(255, 255, 255, 0.06)',
    accent: '#7A96FF',
    accentSoft: 'rgba(122, 150, 255, 0.14)',
    swatch: '#191D26',
    statusBarStyle: 'LIGHT',
  },
  oled: {
    id: 'oled',
    name: '深黑',
    isDark: true,
    bg: '#08090C',
    readerBg: '#000000',
    surface: '#151820',
    surfaceElevated: '#111318',
    text: '#CFD4DF',
    textMuted: '#6F7788',
    border: 'rgba(255, 255, 255, 0.055)',
    accent: '#7A96FF',
    accentSoft: 'rgba(122, 150, 255, 0.14)',
    swatch: '#090A0D',
    statusBarStyle: 'LIGHT',
  },
}

export const THEME_LIST: ThemeSpec[] = Object.values(THEMES)

export const FONT_FAMILIES: Record<
  FontFamilyId,
  { id: FontFamilyId; label: string; css: string; sample: string }
> = {
  serif: {
    id: 'serif',
    label: '宋体',
    css: '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", Georgia, serif',
    sample: '书卷素雅',
  },
  sans: {
    id: 'sans',
    label: '黑体',
    css: '"PingFang SC", "Noto Sans SC", "Hiragino Sans GB", "Microsoft YaHei", Roboto, system-ui, sans-serif',
    sample: '现代清晰',
  },
  kai: {
    id: 'kai',
    label: '楷体',
    css: '"LXGW WenKai", "Kaiti SC", "STKaiti", "KaiTi", "BiauKai", Georgia, serif',
    sample: '温润手写',
  },
  mono: {
    id: 'mono',
    label: '等宽',
    css: '"JetBrains Mono", "Cascadia Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    sample: '工整利落',
  },
}

export const HIGHLIGHT_COLORS: Record<
  HighlightColor,
  { label: string; bg: string; border: string; dot: string }
> = {
  amber: {
    label: '暖黄',
    bg: 'rgba(244, 196, 86, 0.24)',
    border: 'rgba(218, 160, 42, 0.72)',
    dot: '#E6B24C',
  },
  sage: {
    label: '青绿',
    bg: 'rgba(88, 184, 140, 0.22)',
    border: 'rgba(66, 152, 114, 0.72)',
    dot: '#5CB88A',
  },
  sky: {
    label: '雾蓝',
    bg: 'rgba(98, 154, 240, 0.22)',
    border: 'rgba(78, 134, 224, 0.72)',
    dot: '#699CF0',
  },
  rose: {
    label: '浅绯',
    bg: 'rgba(232, 128, 146, 0.22)',
    border: 'rgba(208, 96, 118, 0.72)',
    dot: '#E08496',
  },
}

// Low-saturation Scandinavian / editorial matte cover palettes
export const COVER_PALETTES = [
  { bg: 'linear-gradient(160deg, #E5EAF2 0%, #D4DCE9 100%)', ink: '#263245', muted: '#59677E' },
  { bg: 'linear-gradient(160deg, #ECE8E1 0%, #DDD5C9 100%)', ink: '#36302A', muted: '#6E655B' },
  { bg: 'linear-gradient(160deg, #E3ECE7 0%, #D1E0D7 100%)', ink: '#24362C', muted: '#556C5F' },
  { bg: 'linear-gradient(160deg, #EAE6F0 0%, #DBD5E6 100%)', ink: '#312B40', muted: '#655D78' },
  { bg: 'linear-gradient(160deg, #EFE7E5 0%, #E2D5D1 100%)', ink: '#3E2D2A', muted: '#755E5A' },
  { bg: 'linear-gradient(160deg, #E4EAEF 0%, #D2DCE5 100%)', ink: '#24313D', muted: '#596A7A' },
]

export function pickCoverPalette(seed: string): string {
  let h = 0
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0
  }
  return COVER_PALETTES[h % COVER_PALETTES.length].bg
}

export function getCoverStyle(seed: string) {
  let h = 0
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0
  }
  return COVER_PALETTES[h % COVER_PALETTES.length]
}
