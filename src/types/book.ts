export type BookFormat =
  | 'epub'
  | 'mobi'
  | 'azw3'
  | 'azw'
  | 'prc'
  | 'fb2'
  | 'cbz'
  | 'pdf'
  | 'txt'
  | 'docx'
  | 'umd'
  | 'pdb'
  | 'rtf'
  | 'md'
  | 'html'
  | 'mhtml'
  | 'odt'
  | 'zip'

export type EngineType = 'foliate' | 'pdf' | 'chapter'

export type ThemeId = 'ivory' | 'parchment' | 'sage' | 'night' | 'oled'

export type FontFamilyId = 'serif' | 'sans' | 'kai' | 'mono'

export type PagingMode = 'paginated' | 'scrolled'

export type ChineseConvertMode = 'original' | 's2t' | 't2s'

export interface TocItem {
  id: string
  label: string
  href?: string
  index?: number
  page?: number
  subitems?: TocItem[]
}

export interface DecodedChapter {
  id: string
  title: string
  /** Plain text paragraphs (for TXT/UMD/PDB/RTF/PDF reflow) */
  text?: string
  /** Clean sanitized HTML (for DOCX/MD/HTML/ODT) */
  html?: string
  /** Optional raw character offset for exact progress */
  charCount: number
}

export interface DecodedChapterBook {
  title: string
  author: string
  description?: string
  language?: string
  coverDataUrl?: string
  encoding?: string
  chapters: DecodedChapter[]
  toc: TocItem[]
  totalChars: number
  /** Raw decoded text kept for TXT re-splitting / encoding switch */
  rawText?: string
  /** Optional images (for comic/cbz fallback or UMD comic) */
  images?: string[]
}

export interface BookRecord {
  id: string
  title: string
  author: string
  format: BookFormat
  engine: EngineType
  fileName: string
  fileSize: number
  coverDataUrl?: string
  coverAccent: string
  description?: string
  encoding?: string
  chapterCount?: number
  totalChars?: number
  /** Reading location state */
  progress: number // 0 to 1
  currentCfi?: string
  currentChapterIndex?: number
  currentChapterTitle?: string
  currentScrollRatio?: number
  currentPage?: number
  totalPages?: number
  /** Metadata & organization */
  category: string
  pinned?: boolean
  addedAt: number
  lastReadAt?: number
  totalReadSeconds: number
  /** Custom per-book overrides */
  customEncoding?: string
  customChapterRegex?: string
  pdfReflowMode?: boolean
  isSample?: boolean
}

export interface BookmarkRecord {
  id: string
  bookId: string
  bookTitle: string
  chapterTitle: string
  excerpt: string
  cfi?: string
  chapterIndex?: number
  scrollRatio?: number
  page?: number
  progress: number
  createdAt: number
}

export type HighlightColor = 'amber' | 'sage' | 'sky' | 'rose'

export interface NoteRecord {
  id: string
  bookId: string
  bookTitle: string
  chapterTitle: string
  quote: string
  note: string
  color: HighlightColor
  cfi?: string
  chapterIndex?: number
  page?: number
  progress: number
  createdAt: number
  updatedAt: number
}

export interface DailyStatRecord {
  /** YYYY-MM-DD */
  date: string
  readSeconds: number
  pagesTurned: number
  booksOpened: string[]
}

export interface ReaderSettings {
  theme: ThemeId
  fontFamily: FontFamilyId
  fontSize: number // 14..32
  lineHeight: number // 1.3..2.4
  letterSpacing: number // 0..3 px
  paragraphSpacing: number // 6..28 px
  marginX: number // 12..40 px
  pagingMode: PagingMode
  textAlign: 'justify' | 'left'
  firstLineIndent: boolean
  brightness: number // 0.15..1.0
  chineseConvert: ChineseConvertMode
  volumeKeyPaging: boolean
  keepScreenAwake: boolean
  showStatusBar: boolean
  tapZoneMode: 'standard' | 'left-right'
  defaultChapterRegex: string
  ttsRate: number // 0.6..2.5
  ttsPitch: number // 0.6..1.6
  ttsVoice: string
}

export const DEFAULT_CHAPTER_REGEX =
  '^\\s*(?:第[零一二三四五六七八九十百千万两〇0-9]{1,9}[章回节卷部篇集幕折]|(?:序章|楔子|引子|前言|后记|尾声|番外|终章|正文|内容简介)|(?:Chapter|CHAPTER|Part|PART|Volume|VOLUME|Prologue|Epilogue)\\s*[0-9IVXLC]+)[\\s:：·—\\-.、]*(.*)$'

export const DEFAULT_SETTINGS: ReaderSettings = {
  theme: 'ivory',
  fontFamily: 'serif',
  fontSize: 19,
  lineHeight: 1.85,
  letterSpacing: 0.4,
  paragraphSpacing: 14,
  marginX: 22,
  pagingMode: 'paginated',
  textAlign: 'justify',
  firstLineIndent: true,
  brightness: 1,
  chineseConvert: 'original',
  volumeKeyPaging: true,
  keepScreenAwake: true,
  showStatusBar: true,
  tapZoneMode: 'standard',
  defaultChapterRegex: DEFAULT_CHAPTER_REGEX,
  ttsRate: 1.0,
  ttsPitch: 1.0,
  ttsVoice: '',
}

export interface FormatSupportInfo {
  ext: string
  name: string
  engine: string
  source: string
  notes: string
}

export const SUPPORTED_FORMATS: FormatSupportInfo[] = [
  { ext: '.txt', name: '纯文本小说', engine: '自研智能分章引擎 + jschardet', source: 'GitHub: aadsm/jschardet', notes: 'UTF-8 / GB18030 / GBK / Big5 / UTF-16 自动防乱码，智能分章与自定义正则' },
  { ext: '.epub', name: 'EPUB 2 / 3', engine: 'foliate-js', source: 'GitHub: johnfactotum/foliate-js', notes: '流式与固定版式、内嵌字体插图、目录、CFI 进度、全文检索与划线' },
  { ext: '.mobi / .prc', name: 'Kindle MOBI / PRC', engine: 'foliate-js', source: 'GitHub: johnfactotum/foliate-js', notes: '原生解码 PalmDOC 与 HuffCDIC 压缩格式，提取封面与目录' },
  { ext: '.azw3 / .azw', name: 'Kindle AZW3 / KF8', engine: 'foliate-js', source: 'GitHub: johnfactotum/foliate-js', notes: '支持 KF8 现代排版、CSS 样式、插图与精确目录跳转' },
  { ext: '.fb2 / .fb2.zip', name: 'FictionBook 2', engine: 'foliate-js', source: 'GitHub: johnfactotum/foliate-js', notes: '原生 XML 小说结构与 ZIP 压缩包解析' },
  { ext: '.pdf', name: 'PDF 电子书', engine: 'Mozilla PDF.js', source: 'GitHub: mozilla/pdf.js', notes: '双模式阅读：原版画布缩放 + 小说纯文本重排模式（支持换主题与听书）' },
  { ext: '.docx', name: 'Word 文档', engine: 'mammoth.js', source: 'GitHub: mwilliamson/mammoth.js', notes: '完整还原段落标题、自动抽取章节目录与内嵌图片' },
  { ext: '.umd', name: 'UMD 手机小说', engine: '自研 UMD 二进制解码器 + fflate', source: 'GitHub: 101arrowz/fflate', notes: '经典国产手机格式，zlib 分块解压 UTF-16LE 正文与封面提取' },
  { ext: '.pdb / .updb', name: 'PalmDB / UPDB', engine: '自研 PalmDOC LZ77 解码器', source: 'Built-in Native JS', notes: '支持 PalmDOC 压缩与好读/掌阅早期 UPDB 简繁编码小说' },
  { ext: '.cbz', name: 'CBZ 漫画/图集', engine: 'foliate-js', source: 'GitHub: johnfactotum/foliate-js', notes: '离线解压漫画与插图集，支持翻页与缩略浏览' },
  { ext: '.rtf', name: 'RTF 富文本', engine: '自研 RTF 控制符解码器', source: 'Built-in Native JS', notes: '解析 Unicode 转义与 GBK 十六进制字节，过滤样式表噪音' },
  { ext: '.md', name: 'Markdown 文档', engine: '自研 Markdown 章节引擎', source: 'Built-in Native JS', notes: '按标题自动分章，清爽排版渲染代码块、引用与列表' },
  { ext: '.html / .mhtml', name: 'HTML / MHTML 网页小说', engine: 'DOM 正文净化与 MIME 解包', source: 'Built-in Native JS', notes: '剥离脚本噪音、还原 MHTML 离线网页小说并自动抽取章节' },
  { ext: '.odt', name: 'OpenDocument 文本', engine: 'fflate + XML 解析', source: 'GitHub: 101arrowz/fflate', notes: '离线解压 ODT 内部 content.xml 还原小说章节' },
  { ext: '.zip / .gz', name: '压缩包小说', engine: 'fflate 智能拆包引擎', source: 'GitHub: 101arrowz/fflate', notes: '自动探测压缩包内 TXT/EPUB/MOBI 等小说并一键导入阅读' },
]

export const ALL_ACCEPT_EXTENSIONS =
  '.txt,.log,.epub,.mobi,.azw3,.azw,.prc,.kf8,.fb2,.cbz,.pdf,.docx,.umd,.pdb,.updb,.rtf,.md,.markdown,.html,.htm,.xhtml,.mht,.mhtml,.odt,.zip,.gz'
