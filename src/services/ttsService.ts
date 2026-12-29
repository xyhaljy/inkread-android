import { isAndroidNative, ReaderNative, type NativeVoiceInfo } from './nativeBridge'

export interface TtsState {
  playing: boolean
  paused: boolean
  currentIndex: number
  totalSegments: number
  currentText: string
  sleepEndTime: number | null
  sleepAtChapterEnd: boolean
}

type TtsListener = (state: TtsState) => void

function splitTextToSegments(text: string): string[] {
  const cleaned = text.replace(/\r\n/g, '\n').trim()
  if (!cleaned) return []

  const rawLines = cleaned.split(/\n+/)
  const segments: string[] = []

  for (const line of rawLines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    if (trimmed.length <= 160) {
      segments.push(trimmed)
    } else {
      // Split long paragraph by sentence punctuation
      const sentences = trimmed.match(/[^。！？!?;；]+[。！？!?;；]?/g) || [trimmed]
      let buf = ''
      for (const s of sentences) {
        if (buf.length + s.length > 160 && buf) {
          segments.push(buf.trim())
          buf = s
        } else {
          buf += s
        }
      }
      if (buf.trim()) segments.push(buf.trim())
    }
  }
  return segments
}

class OfflineTtsService {
  private segments: string[] = []
  private currentIndex = 0
  private playing = false
  private paused = false
  private rate = 1.0
  private pitch = 1.0
  private voiceId = ''
  private sleepEndTime: number | null = null
  private sleepAtChapterEnd = false
  private sleepTimer: number | null = null
  private listeners = new Set<TtsListener>()
  private onChapterEndCallback: (() => void) | null = null
  private nativeListenerBound = false
  private runToken = 0

  constructor() {
    if (isAndroidNative()) {
      this.bindNativeListeners()
    }
  }

  private bindNativeListeners() {
    if (this.nativeListenerBound) return
    this.nativeListenerBound = true
    ReaderNative.addListener('ttsDone', () => {
      if (!this.playing || this.paused) return
      this.advanceSegment()
    }).catch(() => {})
    ReaderNative.addListener('ttsError', () => {
      if (!this.playing) return
      this.stop()
    }).catch(() => {})
  }

  subscribe(listener: TtsListener): () => void {
    this.listeners.add(listener)
    listener(this.getState())
    return () => {
      this.listeners.delete(listener)
    }
  }

  getState(): TtsState {
    return {
      playing: this.playing,
      paused: this.paused,
      currentIndex: this.currentIndex,
      totalSegments: this.segments.length,
      currentText: this.segments[this.currentIndex] || '',
      sleepEndTime: this.sleepEndTime,
      sleepAtChapterEnd: this.sleepAtChapterEnd,
    }
  }

  private emit() {
    const snapshot = this.getState()
    this.listeners.forEach((l) => l(snapshot))
  }

  async getVoices(): Promise<NativeVoiceInfo[]> {
    if (isAndroidNative()) {
      try {
        const res = await ReaderNative.ttsGetVoices()
        if (res.voices?.length) return res.voices
      } catch {
        // Fallback
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const voices = window.speechSynthesis.getVoices()
      return voices
        .filter((v) => /zh|cmn|yue|en/i.test(v.lang))
        .map((v) => ({
          id: v.voiceURI,
          name: `${v.name} (${v.lang})`,
          lang: v.lang,
        }))
    }
    return []
  }

  setConfig(cfg: { rate?: number; pitch?: number; voiceId?: string }) {
    if (cfg.rate !== undefined) this.rate = cfg.rate
    if (cfg.pitch !== undefined) this.pitch = cfg.pitch
    if (cfg.voiceId !== undefined) this.voiceId = cfg.voiceId
    if (this.playing && !this.paused) {
      this.speakCurrent()
    }
  }

  setSleepTimer(minutes: number | 'chapter' | null) {
    if (this.sleepTimer !== null) {
      window.clearTimeout(this.sleepTimer)
      this.sleepTimer = null
    }
    this.sleepEndTime = null
    this.sleepAtChapterEnd = false

    if (minutes === 'chapter') {
      this.sleepAtChapterEnd = true
    } else if (typeof minutes === 'number' && minutes > 0) {
      this.sleepEndTime = Date.now() + minutes * 60_000
      this.sleepTimer = window.setTimeout(() => {
        this.stop()
      }, minutes * 60_000)
    }
    this.emit()
  }

  start(text: string, onChapterEnd?: () => void) {
    this.stopSpeechHardware()
    this.segments = splitTextToSegments(text)
    this.currentIndex = 0
    this.onChapterEndCallback = onChapterEnd || null
    if (this.segments.length === 0) {
      this.playing = false
      this.paused = false
      this.emit()
      return
    }
    this.playing = true
    this.paused = false
    this.emit()
    this.speakCurrent()
  }

  pause() {
    if (!this.playing) return
    this.paused = true
    this.runToken++
    this.stopSpeechHardware()
    this.emit()
  }

  resume() {
    if (!this.playing || !this.paused) return
    this.paused = false
    this.emit()
    this.speakCurrent()
  }

  togglePlayPause(fallbackText?: string, onChapterEnd?: () => void) {
    if (this.playing && !this.paused) {
      this.pause()
    } else if (this.playing && this.paused) {
      this.resume()
    } else if (fallbackText) {
      this.start(fallbackText, onChapterEnd)
    }
  }

  skip(delta: number) {
    if (this.segments.length === 0) return
    const nextIdx = Math.max(0, Math.min(this.segments.length - 1, this.currentIndex + delta))
    this.currentIndex = nextIdx
    this.emit()
    if (this.playing && !this.paused) {
      this.speakCurrent()
    }
  }

  stop() {
    this.runToken++
    this.playing = false
    this.paused = false
    this.segments = []
    this.currentIndex = 0
    this.onChapterEndCallback = null
    if (this.sleepTimer !== null) {
      window.clearTimeout(this.sleepTimer)
      this.sleepTimer = null
    }
    this.sleepEndTime = null
    this.sleepAtChapterEnd = false
    this.stopSpeechHardware()
    this.emit()
  }

  private stopSpeechHardware() {
    if (isAndroidNative()) {
      ReaderNative.ttsStop().catch(() => {})
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
      } catch {
        // Ignore
      }
    }
  }

  private advanceSegment() {
    if (!this.playing || this.paused) return
    if (this.currentIndex + 1 < this.segments.length) {
      this.currentIndex++
      this.emit()
      this.speakCurrent()
    } else {
      if (this.sleepAtChapterEnd) {
        this.stop()
        return
      }
      const cb = this.onChapterEndCallback
      if (cb) {
        cb()
      } else {
        this.stop()
      }
    }
  }

  private speakCurrent() {
    const text = this.segments[this.currentIndex]
    if (!text) return
    const token = ++this.runToken
    this.stopSpeechHardware()

    if (isAndroidNative()) {
      ReaderNative.ttsSpeak({
        text,
        rate: this.rate,
        pitch: this.pitch,
        voiceId: this.voiceId || undefined,
      }).catch(() => {
        if (token === this.runToken) this.stop()
      })
      return
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const utter = new SpeechSynthesisUtterance(text)
      utter.rate = this.rate
      utter.pitch = this.pitch
      utter.lang = 'zh-CN'

      const voices = window.speechSynthesis.getVoices()
      if (this.voiceId) {
        const found = voices.find((v) => v.voiceURI === this.voiceId)
        if (found) utter.voice = found
      } else {
        const zhVoice = voices.find((v) => /zh/i.test(v.lang))
        if (zhVoice) utter.voice = zhVoice
      }

      utter.onend = () => {
        if (token !== this.runToken) return
        this.advanceSegment()
      }
      utter.onerror = () => {
        if (token !== this.runToken) return
        this.stop()
      }
      window.speechSynthesis.speak(utter)
    } else {
      this.stop()
    }
  }
}

export const ttsService = new OfflineTtsService()
