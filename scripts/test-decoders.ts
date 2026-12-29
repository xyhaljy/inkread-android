import assert from 'node:assert/strict'
import { gzipSync, strToU8, zipSync, zlibSync } from 'fflate'
import { decodeTxtNovel } from '../src/decoders/txtDecoder'
import { decodeUmdNovel } from '../src/decoders/umdDecoder'
import { decodePdbNovel } from '../src/decoders/pdbDecoder'
import { decodeRtfNovel } from '../src/decoders/rtfDecoder'
import {
  decodeHtmlNovel,
  decodeMarkdownNovel,
  decodeOdtNovel,
} from '../src/decoders/markupDecoders'
import { unwrapArchiveIfNeeded } from '../src/decoders/archiveDecoder'
import { sniffFormatByMagic } from '../src/decoders/index'
import { buildSampleEpubFile } from '../src/services/sampleBooks'
import { convertChineseAsync } from '../src/services/chineseConverter'

function encodeUtf16Le(str: string): Uint8Array {
  const buf = new Uint8Array(str.length * 2)
  const view = new DataView(buf.buffer)
  for (let i = 0; i < str.length; i++) {
    view.setUint16(i * 2, str.charCodeAt(i), true)
  }
  return buf
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((s, c) => s + c.length, 0)
  const out = new Uint8Array(total)
  let pos = 0
  for (const c of chunks) {
    out.set(c, pos)
    pos += c.length
  }
  return out
}

function makeUmdHeader(type: number, payload: Uint8Array): Uint8Array {
  const len = 5 + payload.length
  const out = new Uint8Array(len)
  const view = new DataView(out.buffer)
  out[0] = 0x23 // '#'
  view.setUint16(1, type, true)
  out[3] = 0x00
  out[4] = len
  out.set(payload, 5)
  return out
}

function makeUmdData(check: number, payload: Uint8Array): Uint8Array {
  const len = 9 + payload.length
  const out = new Uint8Array(len)
  const view = new DataView(out.buffer)
  out[0] = 0x24 // '$'
  view.setUint32(1, check, true)
  view.setUint32(5, len, true)
  out.set(payload, 9)
  return out
}

function buildAuthenticUmdBinary(): Uint8Array {
  const magic = new Uint8Array([0x89, 0x9b, 0x9a, 0xde])
  const ch1Text = '青云山巅云雾缭绕，少年执剑独立松下。\u2029远方钟声悠然传来。'
  const ch2Text = '次日清晨，山门大开，诸位同门齐聚玉清殿。'
  const ch1Bytes = encodeUtf16Le(ch1Text)
  const ch2Bytes = encodeUtf16Le(ch2Text)
  const fullBytes = concatBytes(ch1Bytes, ch2Bytes)
  const compressed = zlibSync(fullBytes)

  // Chapter offsets table (uint32 LE)
  const offsetsPayload = new Uint8Array(8)
  const oView = new DataView(offsetsPayload.buffer)
  oView.setUint32(0, 0, true)
  oView.setUint32(4, ch1Bytes.length, true)

  // Chapter titles table: [lenByte][UTF-16LE]
  const t1 = encodeUtf16Le('第一章 青云问道')
  const t2 = encodeUtf16Le('第二章 玉清试剑')
  const titlesPayload = concatBytes(
    new Uint8Array([t1.length]),
    t1,
    new Uint8Array([t2.length]),
    t2
  )

  return concatBytes(
    magic,
    makeUmdHeader(0x01, new Uint8Array([0x01, 0x00, 0x00])),
    makeUmdHeader(0x02, encodeUtf16Le('青云剑录')),
    makeUmdHeader(0x03, encodeUtf16Le('墨客')),
    makeUmdHeader(0x83, new Uint8Array([0x01, 0x00, 0x00, 0x00])),
    makeUmdData(0x1111, offsetsPayload),
    makeUmdHeader(0x84, new Uint8Array([0x01, 0x00, 0x00, 0x00])),
    makeUmdData(0x2222, titlesPayload),
    makeUmdHeader(0x0a, new Uint8Array([0x01, 0x00, 0x00, 0x00])),
    makeUmdData(0x3333, compressed),
    makeUmdHeader(0x0c, new Uint8Array([0x00, 0x00, 0x00, 0x00]))
  )
}

function buildAuthenticUpdbBinary(): Uint8Array {
  const header = new Uint8Array(78)
  const enc = new TextEncoder()
  header.set(enc.encode('HaodooClassic'), 0)
  header.set(enc.encode('BOOKMTIU'), 60)
  const hView = new DataView(header.buffer)
  hView.setUint16(76, 3, false) // 3 records: meta + 2 chapters

  const rec0 = encodeUtf16Le('meta\x1binfo\x1bauthor\x1b第一回 风起洛阳\x1b第二回 雪落长安')
  const rec1 = encodeUtf16Le('洛阳城外，春风十里，骏马轻裘。')
  const rec2 = encodeUtf16Le('长安古道，瑞雪初降，灯火万家。')

  const tableLen = 3 * 8
  const off0 = 78 + tableLen
  const off1 = off0 + rec0.length
  const off2 = off1 + rec1.length

  const recTable = new Uint8Array(tableLen)
  const tView = new DataView(recTable.buffer)
  tView.setUint32(0, off0, false)
  tView.setUint32(8, off1, false)
  tView.setUint32(16, off2, false)

  return concatBytes(header, recTable, rec0, rec1, rec2)
}

function buildAuthenticPalmDocPdb(): Uint8Array {
  const header = new Uint8Array(78)
  const enc = new TextEncoder()
  header.set(enc.encode('PalmDocDemo'), 0)
  header.set(enc.encode('TEXtREAd'), 60)
  const hView = new DataView(header.buffer)
  hView.setUint16(76, 2, false)

  const rec0 = new Uint8Array(16)
  const r0v = new DataView(rec0.buffer)
  r0v.setUint16(0, 1, false) // uncompressed PalmDOC
  r0v.setUint16(8, 1, false) // 1 text record

  const rec1 = enc.encode('第一章 初入江湖\n\n江南烟雨蒙蒙，一叶扁舟顺流而下。\n\n第二章 剑气如虹\n\n群侠齐聚白鹭洲。')
  const tableLen = 2 * 8
  const off0 = 78 + tableLen
  const off1 = off0 + rec0.length
  const recTable = new Uint8Array(tableLen)
  const tView = new DataView(recTable.buffer)
  tView.setUint32(0, off0, false)
  tView.setUint32(8, off1, false)

  return concatBytes(header, recTable, rec0, rec1)
}

async function main() {
  const results: string[] = []

  // 1. TXT UTF-8 + Smart Chinese Chapter Splitting
  const txtUtf8 = strToU8(
    '书名：踏雪寻梅\n作者：青衫客\n\n楔子\n大雪纷飞。\n\n第一章 寒江独钓\n孤舟蓑笠翁，独钓寒江雪。\n\n第二章 梅林煮酒\n绿蚁新醅酒，红泥小火炉。'
  )
  const dTxt = decodeTxtNovel(txtUtf8, '踏雪寻梅.txt')
  assert.equal(dTxt.title, '踏雪寻梅')
  assert.equal(dTxt.author, '青衫客')
  assert.equal(dTxt.encoding, 'utf-8')
  assert.equal(dTxt.chapters.length, 3)
  assert.ok(dTxt.chapters[1].title.includes('第一章'))
  results.push('PASS: TXT UTF-8 decoding & smart Chinese chapter splitting')

  // 2. TXT GBK / GB18030 Mojibake-Free Auto Detection
  // Raw GBK bytes for: "第一章 江湖夜雨\n十年灯火照无眠。"
  const gbkBytes = new Uint8Array([
    0xb5, 0xda, 0xd2, 0xbb, 0xd5, 0xc2, 0x20, 0xbd, 0xad, 0xba, 0xfe, 0xd2, 0xb9, 0xd3, 0xea,
    0x0a, 0xca, 0xae, 0xc4, 0xea, 0xb5, 0xc6, 0xbb, 0xf0, 0xd5, 0xd5, 0xce, 0xde, 0xc3, 0xdf,
    0xa1, 0xa3,
  ])
  const dGbk = decodeTxtNovel(gbkBytes, '江湖夜雨.txt')
  assert.ok(dGbk.chapters[0].title.includes('第一章 江湖夜雨'), `Unexpected title: ${dGbk.chapters[0].title}`)
  assert.ok(dGbk.chapters[0].text?.includes('十年灯火照无眠'), `Unexpected text: ${dGbk.chapters[0].text}`)
  results.push(`PASS: TXT GBK/GB18030 auto-detection (${dGbk.encoding})`)

  // 3. TXT UTF-16LE BOM
  const utf16Bom = concatBytes(new Uint8Array([0xff, 0xfe]), encodeUtf16Le('第一章 星河\n满船清梦压星河。'))
  const dU16 = decodeTxtNovel(utf16Bom, '星河.txt')
  assert.equal(dU16.encoding, 'utf-16le')
  assert.ok(dU16.chapters[0].text?.includes('满船清梦压星河'))
  results.push('PASS: TXT UTF-16LE BOM detection & decoding')

  // 4. UMD binary novel decoding
  const umdBytes = buildAuthenticUmdBinary()
  assert.equal(sniffFormatByMagic(umdBytes, 'txt'), 'umd')
  const dUmd = decodeUmdNovel(umdBytes, 'test.umd')
  assert.equal(dUmd.title, '青云剑录')
  assert.equal(dUmd.author, '墨客')
  assert.equal(dUmd.chapters.length, 2)
  assert.equal(dUmd.chapters[0].title, '第一章 青云问道')
  assert.ok(dUmd.chapters[0].text?.includes('青云山巅云雾缭绕'))
  assert.equal(dUmd.chapters[1].title, '第二章 玉清试剑')
  results.push('PASS: UMD binary magic, zlib inflate, UTF-16LE chapters & metadata')

  // 5. PDB / UPDB decoding (both Haodoo UPDB & PalmDOC)
  const updbBytes = buildAuthenticUpdbBinary()
  assert.equal(sniffFormatByMagic(updbBytes, 'txt'), 'pdb')
  const dUpdb = decodePdbNovel(updbBytes, 'haodoo.updb')
  assert.equal(dUpdb.chapters.length, 2)
  assert.equal(dUpdb.chapters[0].title, '第一回 风起洛阳')
  assert.ok(dUpdb.chapters[1].text?.includes('长安古道'))

  const palmdocBytes = buildAuthenticPalmDocPdb()
  const dPalm = decodePdbNovel(palmdocBytes, 'palmdoc.pdb')
  assert.equal(dPalm.chapters.length, 2)
  assert.ok(dPalm.chapters[0].text?.includes('江南烟雨蒙蒙'))
  results.push('PASS: PDB PalmDOC & Haodoo UPDB binary decoders')

  // 6. RTF Unicode + GBK hex decoding
  const rtfStr =
    '{\\rtf1\\ansi\\ansicpg936{\\fonttbl{\\f0 SimSun;}}\\uc1\\u31532?\\u19968?\\u31456? \\\'bd\\\'ad\\\'ba\\\'fe\\par \\u26149?\\u39118?\\u21313?\\u37324?\\par}'
  const rtfBytes = strToU8(rtfStr)
  assert.equal(sniffFormatByMagic(rtfBytes, 'txt'), 'rtf')
  const dRtf = decodeRtfNovel(rtfBytes, 'sample.rtf')
  assert.ok(dRtf.rawText?.includes('第一章 江湖'), `RTF decoded: ${dRtf.rawText}`)
  assert.ok(dRtf.rawText?.includes('春风十里'))
  results.push('PASS: RTF Unicode (\\uN) + GBK hex (\\\'hh) decoder')

  // 7. Markdown multi-chapter decoding
  const mdBytes = strToU8('# 墨阅测试集\n\n## 第一章 开篇\n这是**加粗**和*斜体*。\n\n## 第二章 尾声\n> 书山有路勤为径。')
  const dMd = decodeMarkdownNovel(mdBytes, 'demo.md')
  assert.equal(dMd.title, '墨阅测试集')
  assert.ok(dMd.chapters.length >= 2)
  assert.ok(dMd.chapters.some((c) => c.html?.includes('<strong>加粗</strong>')))
  results.push('PASS: Markdown chapter splitting & HTML rendering')

  // 8. HTML & MHTML quoted-printable decoding
  const mhtmlStr = [
    'MIME-Version: 1.0',
    'Content-Type: multipart/related; boundary="BOUND"',
    '',
    '--BOUND',
    'Content-Type: text/html; charset="utf-8"',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    '<html><head><title>=E6=B5=8B=E8=AF=95=E5=B0=8F=E8=AF=B4</title></head><body><h1>=E7=AC=AC=E4=B8=80=E7=AB=A0</h1><p>Hello InkRead</p></body></html>',
    '--BOUND--',
  ].join('\r\n')
  const dMhtml = decodeHtmlNovel(strToU8(mhtmlStr), 'offline.mhtml', true)
  assert.equal(dMhtml.title, '测试小说')
  assert.ok(dMhtml.chapters[0].text?.includes('Hello InkRead'))
  results.push('PASS: HTML & MHTML quoted-printable MIME decoder')

  // 9. ODT archive decoding
  const odtZip = zipSync({
    mimetype: strToU8('application/vnd.oasis.opendocument.text'),
    'meta.xml': strToU8('<office:document-meta xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>山海游记</dc:title><dc:creator>旅人</dc:creator></office:document-meta>'),
    'content.xml': strToU8('<office:document-content><text:h>第一章 昆仑</text:h><text:p>西望昆仑，云霞满天。</text:p></office:document-content>'),
  })
  const dOdt = decodeOdtNovel(odtZip, 'travel.odt')
  assert.equal(dOdt.title, '山海游记')
  assert.equal(dOdt.author, '旅人')
  assert.ok(dOdt.chapters[0].text?.includes('西望昆仑'))
  results.push('PASS: ODT ZIP + XML decoder')

  // 10. ZIP & GZ transparent unwrapper + misnamed EPUB detection
  const epubFile = buildSampleEpubFile()
  const epubAsZip = new File([await epubFile.arrayBuffer()], 'renamed.zip')
  const unwrappedEpub = await unwrapArchiveIfNeeded(epubAsZip)
  assert.equal(unwrappedEpub.format, 'epub')

  const multiTxtZip = zipSync({
    '01.txt': strToU8('第一章 开始\n第一段内容。'),
    '02.txt': strToU8('第二章 继续\n第二段内容。'),
  })
  const unwrappedZip = await unwrapArchiveIfNeeded(new File([multiTxtZip], '合集.zip'))
  assert.equal(unwrappedZip.format, 'txt')
  const mergedTxt = await unwrappedZip.file.text()
  assert.ok(mergedTxt.includes('第一段内容') && mergedTxt.includes('第二段内容'))

  const gzFile = new File([gzipSync(txtUtf8)], '踏雪寻梅.txt.gz')
  const unwrappedGz = await unwrapArchiveIfNeeded(gzFile)
  assert.equal(unwrappedGz.format, 'txt')
  results.push('PASS: ZIP/GZ archive unwrapper (EPUB sniff, multi-TXT merge, GZ inflate)')

  // 11. Offline Simplified <-> Traditional Chinese (OpenCC)
  const trad = await convertChineseAsync('简体中文小说阅读器', 's2t')
  assert.ok(trad.includes('簡體') || trad.includes('閱讀器'), `Unexpected S2T: ${trad}`)
  const simp = await convertChineseAsync('繁體中文小說閱讀器', 't2s')
  assert.ok(simp.includes('繁体') || simp.includes('阅读器'), `Unexpected T2S: ${simp}`)
  results.push(`PASS: Offline OpenCC S2T/T2S (${trad} / ${simp})`)

  console.log('\n=== InkRead Universal Decoder Verification ===')
  for (const line of results) console.log('  ✓ ' + line)
  console.log(`\nALL ${results.length}/${results.length} FORMAT DECODER TESTS PASSED!\n`)
}

main().catch((err) => {
  console.error('TEST FAILED:', err)
  process.exit(1)
})
