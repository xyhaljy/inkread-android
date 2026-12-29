import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Download, RotateCcw, Upload } from 'lucide-react'
import {
  DEFAULT_CHAPTER_REGEX,
  SUPPORTED_FORMATS,
  type ReaderSettings,
} from '@/types/book'
import { THEME_LIST } from '@/styles/themes'
import {
  estimateStorageUsage,
  exportBackupJson,
  importBackupJson,
} from '@/storage/db'
import { formatFileSize } from '@/decoders'

interface SettingsScreenProps {
  settings: ReaderSettings
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void
  onRestoredBackup: () => void
  onReimportSamples: () => void
}

const REGEX_PRESETS = [
  { name: '中文通用', value: DEFAULT_CHAPTER_REGEX },
  {
    name: '数字编号',
    value: '^\\s*(?:[0-9]{1,4}[\\.、\\s]+.{1,40}|第[0-9零一二三四五六七八九十百千万]+[章回节卷].*)$',
  },
  {
    name: '英文 Chapter',
    value: '^\\s*(?:Chapter|CHAPTER|Part|PART|Book|Prologue|Epilogue)\\s*[0-9IVXLC]*.*$',
  },
]

export function SettingsScreen({
  settings,
  onUpdateSettings,
  onRestoredBackup,
  onReimportSamples,
}: SettingsScreenProps) {
  const backupInputRef = useRef<HTMLInputElement>(null)
  const [formatsExpanded, setFormatsExpanded] = useState(false)
  const [regexInput, setRegexInput] = useState(settings.defaultChapterRegex)
  const [regexStatus, setRegexStatus] = useState<'valid' | 'invalid'>('valid')
  const [storageInfo, setStorageInfo] = useState<{
    bookCount: number
    totalBookBytes: number
  } | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    estimateStorageUsage().then(setStorageInfo).catch(() => {})
  }, [])

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2400)
  }

  const applyRegex = (value: string) => {
    setRegexInput(value)
    try {
      new RegExp(value)
      setRegexStatus('valid')
      onUpdateSettings({ defaultChapterRegex: value })
    } catch {
      setRegexStatus('invalid')
    }
  }

  const handleExportBackup = async () => {
    try {
      const json = await exportBackupJson()
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `inkread-backup-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(url)
      showToast('已导出备份文件')
    } catch {
      showToast('导出失败')
    }
  }

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text()
      const res = await importBackupJson(text)
      onRestoredBackup()
      showToast(`已恢复 ${res.bookmarksRestored} 条书签、${res.notesRestored} 条笔记`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '恢复失败')
    }
  }

  return (
    <div className="h-full flex flex-col">
      <input
        ref={backupInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) handleImportBackup(f)
          e.target.value = ''
        }}
      />

      <header className="safe-pt px-5 pb-2 shrink-0">
        <h1 className="text-[22px] font-semibold tracking-tight" style={{ color: 'var(--text)' }}>
          设置
        </h1>
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-3 space-y-6 pb-10">
        {toast && (
          <div
            className="px-4 py-2.5 rounded-2xl text-xs font-medium animate-fade-in"
            style={{
              backgroundColor: 'var(--text)',
              color: 'var(--surface-elevated)',
            }}
          >
            {toast}
          </div>
        )}

        {/* Group 1: Appearance */}
        <div>
          <div className="px-1.5 mb-2 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
            外观主题
          </div>
          <section className="soft-card p-4">
            <div className="grid grid-cols-5 gap-2">
              {THEME_LIST.map((t) => {
                const active = settings.theme === t.id
                return (
                  <button
                    key={t.id}
                    onClick={() => onUpdateSettings({ theme: t.id })}
                    className="flex flex-col items-center gap-2 py-1"
                  >
                    <span
                      className="w-9 h-9 rounded-full transition-all"
                      style={{
                        backgroundColor: t.swatch,
                        boxShadow: active
                          ? `0 0 0 2px var(--surface-elevated), 0 0 0 3.5px var(--accent)`
                          : 'inset 0 0 0 1px rgba(128,128,128,0.16)',
                      }}
                    />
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
          </section>
        </div>

        {/* Group 2: Reading Preferences */}
        <div>
          <div className="px-1.5 mb-2 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
            阅读交互
          </div>
          <section className="soft-card overflow-hidden">
            {[
              {
                label: '音量键翻页',
                desc: '音量上键上一页，下键下一页',
                checked: settings.volumeKeyPaging,
                onToggle: () => onUpdateSettings({ volumeKeyPaging: !settings.volumeKeyPaging }),
              },
              {
                label: '保持屏幕常亮',
                desc: '阅读时不自动息屏',
                checked: settings.keepScreenAwake,
                onToggle: () => onUpdateSettings({ keepScreenAwake: !settings.keepScreenAwake }),
              },
              {
                label: '底部信息栏',
                desc: '显示章节名、进度与时间',
                checked: settings.showStatusBar,
                onToggle: () => onUpdateSettings({ showStatusBar: !settings.showStatusBar }),
              },
              {
                label: '段首缩进两字',
                desc: '优化中文小说段落节奏',
                checked: settings.firstLineIndent,
                onToggle: () => onUpdateSettings({ firstLineIndent: !settings.firstLineIndent }),
              },
            ].map((item, idx, arr) => (
              <div key={item.label}>
                <div className="px-4 py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[13px] font-medium" style={{ color: 'var(--text)' }}>
                      {item.label}
                    </div>
                    <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {item.desc}
                    </div>
                  </div>
                  <button
                    onClick={item.onToggle}
                    aria-label={item.label}
                    className="w-10 h-6 rounded-full p-0.5 transition-colors shrink-0"
                    style={{
                      backgroundColor: item.checked
                        ? 'var(--accent)'
                        : 'color-mix(in srgb, var(--text-muted) 22%, transparent)',
                    }}
                  >
                    <span
                      className="block w-5 h-5 rounded-full bg-white shadow-sm transition-transform"
                      style={{
                        transform: item.checked ? 'translateX(16px)' : 'translateX(0)',
                      }}
                    />
                  </button>
                </div>
                {idx < arr.length - 1 && <div className="soft-divider mx-4" />}
              </div>
            ))}
          </section>
        </div>

        {/* Group 3: TXT Chapter Splitting */}
        <div>
          <div className="px-1.5 mb-2 flex items-center justify-between text-[11px]">
            <span className="font-medium" style={{ color: 'var(--text-muted)' }}>
              TXT 智能分章规则
            </span>
            <span style={{ color: regexStatus === 'valid' ? 'var(--text-muted)' : '#ef4444' }}>
              {regexStatus === 'valid' ? '规则有效' : '语法错误'}
            </span>
          </div>
          <section className="soft-card p-4 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {REGEX_PRESETS.map((p) => {
                const active = regexInput === p.value
                return (
                  <button
                    key={p.name}
                    onClick={() => applyRegex(p.value)}
                    className="px-3 py-1.5 rounded-full text-xs transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface)',
                      color: active ? 'var(--accent)' : 'var(--text-muted)',
                      fontWeight: active ? 500 : 400,
                    }}
                  >
                    {p.name}
                  </button>
                )
              })}
            </div>

            <textarea
              rows={3}
              value={regexInput}
              onChange={(e) => applyRegex(e.target.value)}
              className="w-full p-3 rounded-2xl soft-tonal text-[11px] font-mono outline-none resize-none leading-relaxed"
              style={{
                color: 'var(--text)',
                boxShadow: regexStatus === 'invalid' ? 'inset 0 0 0 1.5px #ef4444' : 'none',
              }}
            />
          </section>
        </div>

        {/* Group 4: Storage & Backup */}
        <div>
          <div className="px-1.5 mb-2 flex items-center justify-between text-[11px]">
            <span className="font-medium" style={{ color: 'var(--text-muted)' }}>
              本地存储与备份
            </span>
            {storageInfo && (
              <span style={{ color: 'var(--text-muted)' }}>
                {storageInfo.bookCount} 本 · {formatFileSize(storageInfo.totalBookBytes)}
              </span>
            )}
          </div>
          <section className="soft-card overflow-hidden">
            <button
              onClick={handleExportBackup}
              className="w-full px-4 py-3.5 flex items-center justify-between text-[13px] transition-colors hover:bg-black/5"
              style={{ color: 'var(--text)' }}
            >
              <span>导出设置与笔记备份</span>
              <Download size={15} style={{ color: 'var(--text-muted)' }} />
            </button>
            <div className="soft-divider mx-4" />
            <button
              onClick={() => backupInputRef.current?.click()}
              className="w-full px-4 py-3.5 flex items-center justify-between text-[13px] transition-colors hover:bg-black/5"
              style={{ color: 'var(--text)' }}
            >
              <span>从本地 JSON 恢复备份</span>
              <Upload size={15} style={{ color: 'var(--text-muted)' }} />
            </button>
            <div className="soft-divider mx-4" />
            <button
              onClick={() => {
                onReimportSamples()
                showToast('已恢复内置示例书籍')
              }}
              className="w-full px-4 py-3.5 flex items-center justify-between text-[13px] transition-colors hover:bg-black/5"
              style={{ color: 'var(--text)' }}
            >
              <span>恢复内置示例书籍</span>
              <RotateCcw size={15} style={{ color: 'var(--text-muted)' }} />
            </button>
          </section>
        </div>

        {/* Group 5: Supported Offline Formats (clean quiet collapsible list) */}
        <div>
          <div className="px-1.5 mb-2 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
            离线解码支持
          </div>
          <section className="soft-card overflow-hidden">
            <button
              onClick={() => setFormatsExpanded((e) => !e)}
              className="w-full px-4 py-3.5 flex items-center justify-between text-left transition-colors hover:bg-black/5"
            >
              <div>
                <div className="text-[13px] font-medium" style={{ color: 'var(--text)' }}>
                  查看支持的格式
                </div>
                <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  已离线内置 {SUPPORTED_FORMATS.length} 类共 20+ 种小说与电子书格式
                </div>
              </div>
              {formatsExpanded ? (
                <ChevronUp size={16} style={{ color: 'var(--text-muted)' }} />
              ) : (
                <ChevronDown size={16} style={{ color: 'var(--text-muted)' }} />
              )}
            </button>

            {formatsExpanded && (
              <div>
                <div className="soft-divider mx-4" />
                {SUPPORTED_FORMATS.map((item, idx) => (
                  <div key={item.ext}>
                    <div className="px-4 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium" style={{ color: 'var(--text)' }}>
                          {item.name}
                        </span>
                        <span
                          className="font-mono text-[10px] px-2 py-0.5 rounded-full soft-tonal"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {item.ext}
                        </span>
                      </div>
                      <div
                        className="text-[11px] mt-1 leading-relaxed"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {item.notes}
                      </div>
                    </div>
                    {idx < SUPPORTED_FORMATS.length - 1 && <div className="soft-divider mx-4" />}
                  </div>
                ))}
              </div>
            )}
          </section>

          <p className="text-center text-[11px] mt-5 opacity-70" style={{ color: 'var(--text-muted)' }}>
            墨阅 InkRead · 纯本地离线阅读（foliate-js · PDF.js · mammoth · fflate · OpenCC）
          </p>
        </div>
      </div>
    </div>
  )
}
