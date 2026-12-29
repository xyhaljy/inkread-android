# 墨阅 InkRead · 纯本地离线全格式安卓小说阅读器

一款界面简洁、功能齐全、100% 纯本地离线运行的 Android 小说阅读 App（基于 React + TypeScript + Capacitor 7 Android 原生容器），集成多个 GitHub 知名开源解析引擎，无需联网即可解码 20+ 种主流与经典小说格式。

## 支持的离线小说格式

| 格式分类 | 扩展名 | 核心离线解码引擎 |
| --- | --- | --- |
| 现代电子书 | `.epub` (EPUB 2/3) | [johnfactotum/foliate-js](https://github.com/johnfactotum/foliate-js) |
| Kindle 格式 | `.mobi` `.prc` `.azw` `.azw3` `.kf8` | [johnfactotum/foliate-js](https://github.com/johnfactotum/foliate-js) |
| FictionBook | `.fb2` `.fb2.zip` | [johnfactotum/foliate-js](https://github.com/johnfactotum/foliate-js) |
| 漫画图集 | `.cbz` | [johnfactotum/foliate-js](https://github.com/johnfactotum/foliate-js) |
| PDF 文档 | `.pdf` | [mozilla/pdf.js](https://github.com/mozilla/pdf.js)（原版缩放 + 小说纯文本重排双模式） |
| 纯文本小说 | `.txt` `.log` | 自研智能分章引擎 + [jschardet](https://github.com/aadsm/jschardet)（UTF-8/GB18030/GBK/Big5/UTF-16 防乱码） |
| Word 文档 | `.docx` | [mwilliamson/mammoth.js](https://github.com/mwilliamson/mammoth.js) |
| 国产经典格式 | `.umd` | 自研 UMD 二进制解码器 + [fflate](https://github.com/101arrowz/fflate) |
| PalmDB / 好读 | `.pdb` `.updb` | 自研 PalmDOC LZ77 & UPDB 解码器 |
| 富文本与网页 | `.rtf` `.md` `.html` `.htm` `.xhtml` `.mht` `.mhtml` `.odt` | 自研离线解析器 + fflate |
| 压缩包自动拆包 | `.zip` `.gz` | fflate（自动提取内嵌小说、合并多章节 TXT 或识别漫画图集） |

## 核心功能亮点

- **极简纸感阅读体验**：素纸 / 羊皮 / 竹韵护眼绿 / 墨夜 / AMOLED 纯黑 5 套主题，支持左右仿真分页与上下流畅滚动双模式。
- **精细排版控制**：字号、行距、页边距、字体（宋/黑/楷/等宽）、两端对齐、首行缩进、离线简繁转换（OpenCC-js）、TXT 手动切编码与自定义分章正则。
- **完整读书工具**：目录搜索与倒序、全文关键词检索、一键书签、四色划线与批注笔记、近 7 日阅读统计、JSON 本地备份与恢复。
- **安卓原生增强（`ReaderNativePlugin.java`）**：
  - 硬件音量键翻页（音量上/下键）
  - 原生 Android 离线 `TextToSpeech` 语音听书（语速/音色/定时关闭）
  - 硬件屏幕亮度调节与沉浸式全屏状态栏控制
  - 阅读时保持屏幕常亮（`FLAG_KEEP_SCREEN_ON`）
  - 支持在微信 / QQ / 安卓文件管理器点击小说文件直接「用墨阅打开」

## 本地预览与打包 Android APK

### 1. 浏览器即时预览
```bash
npm install
npm run dev
```

### 2. 运行全格式解码器自动化测试
```bash
npm run test:decoders
```

### 3. 生成 Android APK（三种方式任选其一）

- **方式 A（推荐）：Android Studio 一键打包**
  1. 执行 `npm run cap:sync` 同步最新离线资源到 `android/`
  2. 用 Android Studio 打开 `android/` 目录（自带 JDK 21 与 Android SDK）
  3. 点击菜单 `Build -> Build Bundle(s) / APK(s) -> Build APK(s)` 即可生成安装包

- **方式 B（免本地安装 Android SDK）：GitHub Actions 云端自动构建**
  - 本工程已内置 `.github/workflows/build-android-apk.yml`，推送到 GitHub 后自动在云端编译并输出 `InkRead-Android-APK` 下载包。

- **方式 C：本地命令行编译（需 JDK 21 + Android SDK）**
  ```bash
  npm run cap:sync
  cd android
  ./gradlew assembleDebug
  # 输出路径: android/app/build/outputs/apk/debug/app-debug.apk
  ```
