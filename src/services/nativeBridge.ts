import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { StatusBar, Style } from '@capacitor/status-bar'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { App as CapApp } from '@capacitor/app'

export interface NativeVoiceInfo {
  id: string
  name: string
  lang: string
}

export interface IncomingFilePayload {
  name: string
  mimeType?: string
  base64: string
}

interface ReaderNativePluginInterface {
  setBrightness(options: { brightness: number }): Promise<void>
  resetBrightness(): Promise<void>
  setImmersive(options: { enabled: boolean }): Promise<void>
  setKeepAwake(options: { enabled: boolean }): Promise<void>
  setVolumeKeyPaging(options: { enabled: boolean }): Promise<void>
  getPendingFile(): Promise<{ file?: IncomingFilePayload }>
  ttsSpeak(options: { text: string; rate: number; pitch: number; voiceId?: string }): Promise<void>
  ttsStop(): Promise<void>
  ttsGetVoices(): Promise<{ voices: NativeVoiceInfo[] }>
  addListener(
    eventName: 'volumeKey',
    listenerFunc: (data: { direction: 'up' | 'down' }) => void
  ): Promise<PluginListenerHandle>
  addListener(
    eventName: 'ttsDone',
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>
  addListener(
    eventName: 'ttsError',
    listenerFunc: (data: { message: string }) => void
  ): Promise<PluginListenerHandle>
  addListener(
    eventName: 'fileOpened',
    listenerFunc: (data: IncomingFilePayload) => void
  ): Promise<PluginListenerHandle>
}

export const ReaderNative = registerPlugin<ReaderNativePluginInterface>('ReaderNative')

export function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
}

export async function applyStatusBarTheme(bgHex: string, isDark: boolean): Promise<void> {
  if (typeof document !== 'undefined') {
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', bgHex)
  }
  if (!Capacitor.isNativePlatform()) return
  try {
    await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light })
    await StatusBar.setBackgroundColor({ color: bgHex })
  } catch {
    // Ignore on platforms where StatusBar isn't available
  }
}

export async function setNativeImmersive(enabled: boolean): Promise<void> {
  if (!isAndroidNative()) return
  try {
    await ReaderNative.setImmersive({ enabled })
  } catch {
    try {
      if (enabled) await StatusBar.hide()
      else await StatusBar.show()
    } catch {
      // Ignore
    }
  }
}

export async function setNativeBrightness(brightness: number): Promise<void> {
  if (!isAndroidNative()) return
  try {
    await ReaderNative.setBrightness({ brightness: Math.max(0.05, Math.min(1, brightness)) })
  } catch {
    // Fallback to web brightness overlay handled in ReaderView
  }
}

export async function resetNativeBrightness(): Promise<void> {
  if (!isAndroidNative()) return
  try {
    await ReaderNative.resetBrightness()
  } catch {
    // Ignore
  }
}

export async function setNativeKeepAwake(enabled: boolean): Promise<void> {
  if (isAndroidNative()) {
    try {
      await ReaderNative.setKeepAwake({ enabled })
      return
    } catch {
      // Ignore
    }
  }
  // Browser Wake Lock API fallback
  if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> }
      }
      if (enabled && !wakeLockSentinel) {
        wakeLockSentinel = (await nav.wakeLock?.request('screen')) || null
      } else if (!enabled && wakeLockSentinel) {
        await wakeLockSentinel.release()
        wakeLockSentinel = null
      }
    } catch {
      // Wake lock optional
    }
  }
}

let wakeLockSentinel: { release: () => Promise<void> } | null = null

export async function setNativeVolumeKeyPaging(enabled: boolean): Promise<void> {
  if (!isAndroidNative()) return
  try {
    await ReaderNative.setVolumeKeyPaging({ enabled })
  } catch {
    // Ignore
  }
}

export async function triggerLightHaptic(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  try {
    await Haptics.impact({ style: ImpactStyle.Light })
  } catch {
    // Ignore
  }
}

export function registerAndroidBackHandler(handler: () => boolean): () => void {
  if (!Capacitor.isNativePlatform()) return () => {}
  let handle: PluginListenerHandle | null = null
  CapApp.addListener('backButton', () => {
    const consumed = handler()
    if (!consumed) {
      CapApp.minimizeApp().catch(() => CapApp.exitApp())
    }
  }).then((h) => {
    handle = h
  })
  return () => {
    handle?.remove()
  }
}

export function base64ToFile(payload: IncomingFilePayload): File {
  const binary = atob(payload.base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new File([bytes], payload.name, {
    type: payload.mimeType || 'application/octet-stream',
  })
}
