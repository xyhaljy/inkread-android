import { zipSync, strToU8 } from 'fflate'

/**
 * Generates an authentic, spec-compliant EPUB 3 file entirely offline
 * containing public-domain classical Chinese literature (《聊斋志异·精选》)
 * so users can experience the foliate-js EPUB engine immediately after install.
 */
export function buildSampleEpubFile(): File {
  const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`

  const contentOpf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="zh-CN">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:inkread:sample:liaozhai</dc:identifier>
    <dc:title>聊斋志异 · 精选</dc:title>
    <dc:creator>蒲松龄</dc:creator>
    <dc:language>zh-CN</dc:language>
    <dc:description>清代蒲松龄著文言短篇小说集精选，内置 EPUB 3 示例书。</dc:description>
    <meta property="dcterms:modified">2026-01-01T00:00:00Z</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="style" href="style.css" media-type="text/css"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch3" href="ch3.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
    <itemref idref="ch3"/>
  </spine>
</package>`

  const navXhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="zh-CN">
<head><meta charset="UTF-8"/><title>目录</title></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>目录</h1>
    <ol>
      <li><a href="ch1.xhtml">卷一 · 崂山道士</a></li>
      <li><a href="ch2.xhtml">卷二 · 种梨</a></li>
      <li><a href="ch3.xhtml">卷三 · 山市</a></li>
    </ol>
  </nav>
</body>
</html>`

  const styleCss = `body { line-height: 1.85; padding: 0.4em; }
h1 { font-size: 1.35em; margin: 1.2em 0 0.8em; text-align: center; font-weight: 600; }
p { text-indent: 2em; margin: 0 0 0.9em; }`

  const ch1 = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="zh-CN">
<head><meta charset="UTF-8"/><title>卷一 · 崂山道士</title><link rel="stylesheet" href="style.css"/></head>
<body>
  <h1>卷一 · 崂山道士</h1>
  <p>邑有王生，行七，故家子。少慕道，闻劳山多仙人，负笈往游。登一顶，有观宇，甚幽。一道士坐蒲团上，素发垂领，而神观爽迈。叩而与语，理甚玄妙。请师之。道士曰：“恐娇惰不能作苦。”答言：“能之。”</p>
  <p>其门人甚众，薄暮毕集，王俱与稽首，遂留观中。凌晨，道士呼王去，授以斧，使随众采樵。王谨受教。过月余，手足重茧，不堪其苦，阴有归志。</p>
  <p>一夕归，见二人与师共酌。日已暮，尚无灯烛。师乃剪纸如镜，黏壁间。俄顷，月明辉室，光鉴毫芒。诸门人环听奔走。一客曰：“良宵胜乐，不可不同。”乃于案上取壶酒，分赉诸徒，且嘱尽醉。王自思：七八人，壶酒何能遍给？遂各觅盎盂，竞饮先釂，惟恐樽尽；而往复挹注，竟不少减。心奇之。</p>
  <p>俄一客曰：“蒙赐月明之照，乃尔寂饮，何不呼嫦娥来？”乃以箸掷月中。见一美人自光中出，初不盈尺；至地，遂与人等。纤腰秀项，翩翩作《霓裳舞》。已而歌曰：“仙仙乎！而还乎！而幽我于广寒乎！”其声清越，烈如箫管。歌毕，盘旋而起，跃登几上，惊顾之间，已复为箸。三人大笑。</p>
  <p>又一客曰：“今宵最乐，然不胜酒力矣。其饯我于月宫可乎？”三人移席，渐入月中。众视三人坐月中饮，须眉毕见，如影之在镜中。移时月渐暗；门人燃烛来，则道士独坐而客杳矣。几上肴核尚存；壁上月，纸圆如镜而已。道士问众：“饮足乎？”曰：“足矣。”“足宜早寝，勿误樵苏。”众诺而退。王窃欣慕，归念遂息。</p>
  <p>又一月，苦不可忍，而道士并不传教一术。心不能待，辞曰：“弟子数百里受业仙师，纵不能得长生术，或小有法力，亦足慰求教之心；今阅两三月，不过早樵而暮归。弟子在家，未谙此苦。”道士笑曰：“我固谓不能作苦，今果然。明早当遣汝行。”王曰：“弟子操作多日，师略授小技，此来为不负也。”道士问：“何术之求？”王曰：“每见师行处，墙壁所不能隔，但得此法足矣。”道士笑而允之。</p>
  <p>乃传以诀，令自咒毕，呼曰：“入之！”王面墙不敢入。又曰：“试入之。”王果从容入，及墙而阻。道士曰：“俯首骤入，勿逡巡！”王果去墙数步，奔而入；及墙，虚若无物；回视，果在墙外矣。大喜，入谢。道士曰：“归宜洁持，否则不验。”遂助资斧遣之归。</p>
  <p>抵家，自诩遇仙，坚壁所不能阻。妻不信。王效其作为，去墙数尺，奔而入，头触硬壁，蓦然而踣。妻扶视之，额上坟起如巨卵焉。妻揶揄之。王惭忿，骂老道士之无良而已。</p>
</body>
</html>`

  const ch2 = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="zh-CN">
<head><meta charset="UTF-8"/><title>卷二 · 种梨</title><link rel="stylesheet" href="style.css"/></head>
<body>
  <h1>卷二 · 种梨</h1>
  <p>有乡人货梨于市，颇甘芳，价腾贵。有道士破巾絮衣，丐于车前。乡人咄之，亦不去；乡人怒，加以叱骂。道士曰：“一车数百颗，老衲止丐其一，于居士亦无大损，何怒为？”观者劝置劣者一枚令去，乡人执不肯。肆中佣保者，见喋聒不堪，遂出钱市一枚，付道士。</p>
  <p>道士拜谢，谓众曰：“出家人不解吝惜。我有佳梨，请出供客。”或曰：“既有之，何不自食？”曰：“我特需此核作种。”于是掬梨大啗。且尽，把核于手，解肩上镵，坎地深数寸，纳之而覆以土。向市人索汤沃灌。好事者于临路店索得沸渖，道士接浸坎处。</p>
  <p>万目攒视，见有勾萌出，渐大；俄成树，枝叶扶疏；倏而花，倏而实，硕大芳馥，累累满树。道人乃即树头摘赐观者，顷刻向尽。已，乃以镵伐树，丁丁良久，方断；带叶荷肩头，从容徐步而去。</p>
  <p>初，道士作法时，乡人亦杂立众中，引领注目，竟忘其业。道士既去，始顾车中，则梨已空矣。方悟适所俵散，皆己物也。又细视车上一靶亡，是新凿断者。心大愤恨。急迹之，转过墙隅，则断靶弃垣下，始知所伐梨本，即是物也。道士不知所在。一市粲然。</p>
</body>
</html>`

  const ch3 = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="zh-CN">
<head><meta charset="UTF-8"/><title>卷三 · 山市</title><link rel="stylesheet" href="style.css"/></head>
<body>
  <h1>卷三 · 山市</h1>
  <p>奂山山市，邑八景之一也，然数年恒不一见。孙公子禹年与同人饮楼上，忽见山头有孤塔耸起，高插青冥，相顾惊疑，念近中无此禅院。无何，见宫殿数十所，碧瓦飞甍，始悟为山市。</p>
  <p>未几，高垣睥睨，连亘六七里，居然城郭矣。中有楼若者，堂若者，坊若者，历历在目，以亿万计。忽大风起，尘气莽莽然，城市依稀而已。既而风定天清，一切乌有，惟危楼一座，直接霄汉。</p>
  <p>楼五架，窗扉皆洞开；一行有五点明处，楼外天也。层层指数，楼愈高，则明渐少。数至八层，裁如星点。又其上，则黯然缥缈，不可计其层次矣。而楼上人往来屑屑，或凭或立，不一状。逾时，楼渐低，可见其顶；又渐如常楼；又渐如高舍；倏忽如拳如豆，遂不可见。</p>
  <p>又闻有早行者，见山上人烟市肆，与世无别，故又名“鬼市”云。</p>
</body>
</html>`

  const zipped = zipSync({
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(containerXml),
    'OEBPS/content.opf': strToU8(contentOpf),
    'OEBPS/nav.xhtml': strToU8(navXhtml),
    'OEBPS/style.css': strToU8(styleCss),
    'OEBPS/ch1.xhtml': strToU8(ch1),
    'OEBPS/ch2.xhtml': strToU8(ch2),
    'OEBPS/ch3.xhtml': strToU8(ch3),
  })

  return new File([zipped], '聊斋志异精选.epub', { type: 'application/epub+zip' })
}

/**
 * Public-domain classical TXT novel sample demonstrating automatic UTF-8 decoding,
 * smart Chinese chapter splitting, typography, TTS, bookmarks, and S2T conversion.
 */
export function buildSampleTxtFile(): File {
  const txt = `书名：世说新语 · 雅量与文学选读
作者：刘义庆

序章 卷首说明

本书为《墨阅 InkRead》内置纯本地示例书（TXT 格式），用于体验智能章节识别、多套纸感护眼主题、分页/滚动双模式、简繁转换、划线批注、全文搜索以及离线语音听书功能。

您可以点击书架右上角的「导入书籍」按钮，直接导入手机本地的 TXT、EPUB、MOBI、AZW3、FB2、PDF、DOCX、UMD、PDB、RTF、Markdown、HTML、CBZ、ZIP 等任意格式小说，所有数据均保存在本机离线存储中，无需联网。

第一回 德行与雅量

谢太傅盘桓东山时，与孙兴公诸人泛海戏。风起浪涌，孙、王诸人色并遽，便唱使还。太傅神情方王，吟啸不言。舟人以公貌闲意说，犹去不止。既风转急，浪猛，诸人皆喧动不坐。公徐云：“如此，将无归？”众人即承响而回。于是审其量，足以镇安朝野。

王子猷居山阴，夜大雪，眠觉，开室命酌酒，四望皎然。因起彷徨，咏左思《招隐》诗。忽忆戴安道。时戴在剡，即便夜乘小船就之。经宿方至，造门不前而返。人问其故，王曰：“吾本乘兴而行，兴尽而返，何必见戴？”

郗太傅在京口，遣门生与王丞相书，求女婿。丞相语郗信：“君往东厢，任意选之。”门生归，白郗曰：“王家诸郎，亦皆可嘉，闻来觅婿，咸自矜持。唯有一郎，在东床上坦腹卧，如不闻。”郗公云：“正此好！”访之，乃是逸少，因嫁女与焉。

第二回 言语与风流

谢太傅寒雪日内集，与儿女讲论文义。俄而雪骤，公欣然曰：“白雪纷纷何所似？”兄子胡儿曰：“撒盐空中差可拟。”兄女曰：“未若柳絮因风起。”公大笑乐。即公大兄无奕女，左将军王凝之妻也。

荀巨伯远看友人疾，值胡贼攻郡，友人语巨伯曰：“吾今死矣，子可去！”巨伯曰：“远来相视，子令吾去，败义以求生，岂荀巨伯所行邪？”贼既至，谓巨伯曰：“大军至，一郡尽空，汝何男子，而敢独止？”巨伯曰：“友人有疾，不忍委之，宁以我身代友人命。”贼相谓曰：“我辈无义之人，而入有义之国！”遂班军而还，一郡并获全。

顾长康从会稽还，人问山川之美。顾云：“千岩竞秀，万壑争流，草木蒙笼其上，若云兴霞蔚。”

第三回 文学与奇思

钟会撰《四本论》始毕，甚欲使嵇公一见。置怀中，既定，畏其难，怀不敢出，于户外遥掷，便回急走。

孙兴公作《天台赋》成，以示范荣期，云：“卿试掷地，要作金石声。”范曰：“恐子之金石，非宫商中声。”然每至佳句，辄云：“应是我辈语。”

支道林、许掾诸人共在会稽王斋头。支为法师，许为都讲。支通一义，四坐莫不厌心。许送一难，众人莫不抃舞。但共嗟咏二家之美，不辩其理之所在。

尾声 墨香致远

点击屏幕中央可呼出或隐藏上下工具栏，点击屏幕右侧或按下手机音量下键即可向后翻页，长按选中任意段落即可添加划线颜色或记录读书批注。祝阅读愉快！
`
  return new File([txt], '世说新语选读.txt', { type: 'text/plain;charset=utf-8' })
}
