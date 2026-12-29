import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.inkread.novelreader',
  appName: '墨阅 InkRead',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#F5F6F8',
    captureInput: true,
    webContentsDebuggingEnabled: true,
  },
  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK',
      backgroundColor: '#F5F6F8',
    },
  },
}

export default config
