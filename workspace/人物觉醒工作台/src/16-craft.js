/* ============================================================
 * 人物觉醒工作台 v8.5 · 16 创作技法库（AW.Craft）
 *
 * 本机已安装技能「剧本与小说创作技法」的代码化引擎，派工台-剧团制作直接调用：
 *   1) 整场戏七步法：目标—阻碍—转折—两难选择—落点钩子，强制输出【本场戏卡】+【正文】
 *   2) 质检 + 修复重写 + 规则骨架兜底：每次上工都必须是一场完整剧情
 *   3) 网文技法：黄金三章、爽点公式、情绪拉扯、断章钩子、去 AI 味
 *   4) 完整角色一生推演：从生到死 + 主线/支线/感情线
 *   5) 时代考据库：宋/唐/明/清/民国/当代/仙侠——自动设计背景、服装、场景前先读剧团角色
 *
 * 纯本地确定性逻辑，不联网、不依赖 DOM。
 * ============================================================ */
(function (root) {
  "use strict";
  const AW = root.AW || (root.AW = {});
  const C = AW.Craft = {};
  C.VERSION = "8.5.0";
  C.NAME = "剧本小说创作技法";
  C.SOURCE = "skills/剧本小说创作技法/SKILL.md";

  const arr = x => Array.isArray(x) ? x : [];
  const clip = (s, n) => { s = String(s == null ? "" : s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
  const uniq = a => Array.from(new Set(arr(a).filter(Boolean)));

  /* ============================================================
   * 一、时代考据库
   * ============================================================ */
  C.ERAS = {
    song: {
      key: "song", label: "宋代（北宋/南宋）",
      costumeMale: "官员公服：圆领宽袖襕衫，下摆加一道横襕，腰束革带，头戴幞头（朝会直脚，日常软脚），脚穿乌皮靴；服色按品级（宋初紫/朱/绿/青，元丰后紫/绯/绿），平民不得僭用。士人：襕衫、幅巾（东坡巾/程子巾）、布袍。平民与劳动者：短褐、皂衫、白布衫、绑腿、草鞋麻鞋，颜色以皂白青灰为主。",
      costumeFemale: "上身穿抹胸/裹肚，外罩直领对襟褙子（两侧开衩、前襟不施纽襻），下系百迭裙或旋裙，衣缘缀细窄领抹；发梳高髻或包髻，可戴团冠、花冠、冠梳或簪花；脚穿绣鞋/锦鞋，平民圆头布鞋。",
      appellation: "皇帝称官家；宰相称相公（仅限宰相）；百姓称官员为官人；年轻男子称郎君/小官人；年轻女子称娘子/小娘子；官员之子称衙内；富户称员外；医生称大夫/郎中；手艺人称待诏；酒肆跑堂称茶饭量酒博士；士大夫互称丈；家仆称男主人阿郎、女主人娘子。",
      places: "北宋东京（汴京/开封府）：御街、州桥、相国寺、虹桥、潘楼街、马行街、瓦子勾栏、正店与脚店；南宋临安（行在）：御街、清河坊、中瓦、众安桥；州县设知州/知县衙门。",
      objects: "交椅/校椅、胡床、桌案、注子注碗、台盏、盏托、建窑兔毫盏、汤瓶、渣斗、熏炉、铜镜（照子）、烛台油灯；铜钱（一贯约七百七十文）、交子仅川蜀、会子南宋；店铺称解库/质库，寺院长生库。",
      forbidden: ["大人", "老爷", "小姐", "姑娘", "当铺", "银票", "银行", "咖啡", "手机", "西装", "衬衫", "高跟鞋", "马面裙", "旗袍", "云肩", "立领", "尚方宝剑", "青天老爷", "沙发", "汽车", "电灯", "警察", "公司", "老板", "办公室", "咖啡厅", "啤酒", "医院", "护士"],
      offBg: {
        era: "北宋汴京或南宋临安的市井坊巷，朝廷与民生交错，行会与官面都要顾到",
        place: "汴京州桥边的一条巷子，临街一间青瓦铺面，后窗外能听见汴河支流的水声",
        society: "坊郭户与行会管着买卖，士农工商各安其位，人情与官面都要顾到",
        mood: "表面熙攘，暗处压着不敢声张的事",
        detail: "檐下幌子被风掀动，远处有叫卖声与车马铃响，屋里飘着茶汤与旧木的气味",
        props: "交椅、木桌、注子注碗、建窑兔毫盏、算筹与账册、一串铜钱、铜油灯",
        lighting: "窗纸透进来的天光偏暖，案角沉在阴影里"
      },
      offMale: { daily: "月白交领中衣外穿青灰色圆领襕衫，下摆有一道横襕，腰束黑色革带，头戴软脚幞头，脚穿乌皮靴", key: "换一身浆洗挺括的深青色圆领公服，腰束带銙革带，头戴直脚幞头", accessory: "腰间革带下垂着鱼袋，袖中一册折起的账页，一枚旧铜钱", shoes: "乌皮靴，靴面有细折痕", state: "袍袖干净，领口扣得严，衣摆没有多余褶子" },
      offFemale: { daily: "素色抹胸外罩月白直领对襟褙子，两侧开衩，下系淡青百迭裙，衣缘缀一圈细窄领抹，头顶包髻簪一朵绢花", key: "换一身真红大袖褙子配红罗长裙，高髻戴团冠，鬓边插冠梳", accessory: "腰间系青花布手巾，臂间搭一条素色披帛，耳畔一对小玉坠", shoes: "素面绣鞋，鞋头绣缠枝小花", state: "衣料平整，裙褶垂顺，袖口收得利落" },
      offScene: { layout: "临街铺面三间，前堂摆柜台与客座，后门通窄巷，西墙开一扇支摘窗", props: "柜台上一副注子注碗、两只建窑兔毫盏、算筹与账册、一盏铜油灯、墙角一张交椅", color: "青灰、原木色与米白为主，幌子一抹暗红", light: "天光从支摘窗斜进来，照见浮尘；柜台内侧偏暗", camera: "先拍幌子与街面，再推入柜台；对话用过肩，关键处切手部特写", sound: "街面叫卖、车马铃响与算筹轻响，后巷偶有犬吠" }
    },
    tang: {
      key: "tang", label: "唐代",
      costumeMale: "圆领窄袖缺胯袍或圆领宽袖袍，腰束革带，头戴软脚幞头，脚穿乌皮靴；士人可穿白袍、青衫，平民穿粗布短褐。",
      costumeFemale: "高腰齐胸衫裙：上穿短襦或大袖衫，下系高腰长裙，肩搭披帛，发梳高髻插梳篦或簪花，额间可饰花钿。",
      appellation: "称男子郎君，称女子娘子；称父亲阿耶/爹爹，称主人阿郎；官员按官衔相称，店伙称博士/行首（歌妓头牌）。",
      places: "长安城坊墙分明，东市、西市、曲江池、平康坊；洛阳南市；店铺称邸店/肆。",
      objects: "胡床、漆案、越窑青瓷碗、邢窑白瓷、开元通宝铜钱、油灯、风炉、葡萄酒壶；胡饼、酪浆。",
      forbidden: ["大人", "老爷", "小姐", "姑娘", "当铺", "银票", "银行", "咖啡", "手机", "西装", "衬衫", "高跟鞋", "马面裙", "旗袍", "云肩", "立领", "尚方宝剑", "青天老爷", "沙发", "汽车", "电灯", "警察", "公司", "老板", "办公室", "啤酒"],
      offBg: { era: "大唐长安，东西两市与坊巷分明，暮鼓一响便闭坊门", place: "长安西市旁的一条坊巷，临街一间木构铺面，后面带一个小院", society: "坊正管着门户，行会定着价，商贾与吏人各有各的门路", mood: "市声喧腾里藏着克制的紧张", detail: "坊门鼓声远远传来，炉上胡饼飘出麦香，檐角铁马轻响", props: "胡床、漆案、越窑青瓷碗、开元通宝铜钱、风炉、油灯", lighting: "斜阳穿过木格窗，落在漆案一角" },
      offMale: { daily: "青色圆领窄袖缺胯袍，腰束黑色革带，头戴软脚幞头，脚穿乌皮靴", key: "换一身浆洗挺括的月白圆领袍，腰束玉带，幞头两脚垂得整齐", accessory: "腰间佩一枚鱼符，袖中一卷文书", shoes: "乌皮靴，靴底沾着坊间尘土", state: "袍面平整，袖口利落，带扣系得紧" },
      offFemale: { daily: "上穿淡青短襦，下系高腰齐胸月白长裙，肩搭一条轻软披帛，发梳高髻插一把小梳", key: "换一身绯色大袖衫配石榴红长裙，高髻簪花，额间点一枚花钿", accessory: "臂间披帛，腰间系一枚小香囊", shoes: "锦面翘头履，鞋尖绣缠枝纹", state: "裙摆垂顺，披帛随风轻扬，鬓发收得一丝不乱" },
      offScene: { layout: "坊内一间木构铺面，前堂摆矮几与坐席，后门通小院，檐下有木柱与布幌", props: "漆案、越窑青瓷碗、风炉、铜壶、油灯、一卷账册", color: "原木色、青灰与赭红为主", light: "斜阳从木格窗进来，在案上切出暖色方块，屋内深处偏暗", camera: "先拍坊门与幌子，再随人物进门；对话用中景，关键处切手与器物", sound: "坊门鼓、炉火轻响、街面驴铃" }
    },
    ming: {
      key: "ming", label: "明代",
      costumeMale: "圆领袍或直身、道袍，头戴网巾外罩四方平定巾/儒巾，腰系丝绦；官员乌纱帽、圆领补服、革带；脚穿白布袜黑布鞋或皂靴。",
      costumeFemale: "立领斜襟短袄配马面裙，外罩比甲或披风，发梳狄髻插簪钗，耳戴珠坠。",
      appellation: "称官员老爷/大人，称读书人公子/相公，称未嫁女子小姐，称姑娘；掌柜、东家、伙计。",
      places: "京师街巷、衙门、茶肆、酒楼、府邸二门、江南市镇。",
      objects: "青花瓷碗、锡茶壶、交椅、算盘、铜钱与碎银、书案、灯笼。",
      forbidden: ["咖啡", "手机", "西装", "衬衫", "高跟鞋", "旗袍", "云肩", "银票", "银行", "沙发", "汽车", "电灯", "警察", "公司", "老板", "办公室", "啤酒", "尚方宝剑"],
      offBg: { era: "大明年间，京师或江南市镇，里甲与商帮并行", place: "城中一条青石板街，临街两间门面，后进一个小天井", society: "士绅与商贾往来，衙门规矩重，街坊人情也重", mood: "体面底下压着算不清的账", detail: "檐下灯笼轻晃，隔壁茶肆传来醒木声，院里有井绳绞动的响动", props: "青花瓷碗、锡茶壶、算盘、交椅、书案、铜钱与碎银", lighting: "天井天光落进门内，柜台一侧沉在阴影里" },
      offMale: { daily: "青灰色交领直身长袍，头戴网巾外罩四方平定巾，腰系丝绦，脚穿白布袜黑布鞋", key: "换一身浆洗挺括的藏青圆领袍，腰束革带，头戴乌纱帽", accessory: "腰间系一枚青玉坠，袖中一册账本", shoes: "黑布千层底鞋，鞋边干净", state: "衣襟平整，袖口收起，腰带系得不松不紧" },
      offFemale: { daily: "月白立领斜襟短袄，下系藏青马面裙，外罩一件素色比甲，发梳狄髻插一支银簪", key: "换一身绛红立领袄裙，马面裙织暗纹，外披一件织金比甲", accessory: "腰间系一枚香囊，腕上一只银镯", shoes: "缎面绣花鞋，鞋头绣折枝花", state: "衣领挺括，裙褶齐整，鬓边碎发收干净" },
      offScene: { layout: "临街两间门面，前堂柜台与客座，后面一个小天井，侧墙开木格窗", props: "柜台、算盘、青花瓷碗、锡茶壶、交椅、书案、灯笼", color: "青灰、木褐、靛蓝为主，灯笼一抹暖黄", light: "天井天光斜照进来，柜台内侧偏暗，灯笼补一点暖光", camera: "先拍街面与门楣，再跟人入内；对话用过肩，关键处切算盘与手", sound: "街面人声、茶肆醒木、算盘珠响、井绳轻响" }
    },
    qing: {
      key: "qing", label: "清代",
      costumeMale: "长袍马褂或长衫，头戴瓜皮帽，脚穿布靴或千层底布鞋；官员补服、顶戴花翎。",
      costumeFemale: "大襟袄裙或旗装，旗头/两把头，耳戴坠子，脚穿花盆底鞋（旗装）或绣鞋。",
      appellation: "称官员老爷/大人，称少爷/小姐/姑娘，称掌柜、东家；仆人称主子、太太、姨奶奶。",
      places: "京城胡同、府邸、衙门、茶馆、客栈、江南街市。",
      objects: "盖碗茶、银锭、铜钱、鼻烟壶、鸟笼、算盘、八仙桌、太师椅。",
      forbidden: ["咖啡", "手机", "西装", "衬衫", "高跟鞋", "银票", "银行", "沙发", "汽车", "电灯", "警察", "公司", "老板", "办公室", "啤酒"],
      offBg: { era: "大清年间，京城胡同或江南府城，官府与市井各有规矩", place: "府城一条巷子，临街三间门面，后头带一个跨院", society: "旗民杂处，官面与行帮都要打点，体面人家最重规矩", mood: "安静里透着压人的规矩", detail: "檐下鸟笼轻晃，茶馆里盖碗碰响，院中传来扫帚刮过青砖的声音", props: "八仙桌、太师椅、盖碗茶、算盘、银锭与铜钱、鼻烟壶", lighting: "窗纸透进冷白天光，室内靠一盏油灯补暖" },
      offMale: { daily: "青灰色长衫外罩一件玄色马褂，头戴瓜皮帽，脚穿千层底布鞋", key: "换一身藏青缎面长袍马褂，腰系玉佩，帽正嵌一块小玉", accessory: "腰间挂一枚玉佩与荷包，手里转着一对核桃", shoes: "黑缎面布靴，鞋底纳得厚实", state: "长衫平整，马褂扣得齐整，袖口不沾灰" },
      offFemale: { daily: "藕荷色大襟袄配深色马面裙，发梳旗头或圆髻，簪一支银钗", key: "换一身绛紫缎面旗装，旗头缀珠花，领口滚一道细边", accessory: "腕上一只翠镯，腰间挂一枚香囊", shoes: "花盆底绣鞋，鞋面缀珠花", state: "衣料垂顺，旗头端正，鬓角碎发抿得服帖" },
      offScene: { layout: "临街三间门面，前堂摆八仙桌与太师椅，后门通跨院，东墙开一扇支摘窗", props: "八仙桌、太师椅、盖碗茶、算盘、银锭与铜钱、鸟笼、油灯", color: "深褐、玄青与暗红为主，窗纸透冷白", light: "窗纸透进冷白天光，桌面一侧压着阴影，油灯在角落补暖", camera: "先拍门楣与灯笼，再推入堂内；对话用对称中景，关键处切茶碗与手", sound: "窗外鸟鸣、盖碗轻碰、算盘珠响、远处更夫梆子" }
    },
    republic: {
      key: "republic", label: "民国",
      costumeMale: "蓝布长衫或中山装、三件套西装，头戴礼帽，脚穿皮鞋或布鞋；学生穿立领学生装。",
      costumeFemale: "素色短袄配黑裙，或改良旗袍、烫发，脚穿皮鞋/布鞋；女学生蓝布上衣黑裙。",
      appellation: "称先生、小姐、太太、老板、掌柜、长官；称老爷的旧式人家仍有。",
      places: "上海弄堂、石库门、北平胡同、租界、码头、茶馆、报馆、学堂。",
      objects: "银元、铜板、怀表、黄包车、留声机、煤油灯、报纸、电报纸、电话、算盘、皮箱。",
      forbidden: ["手机", "电脑", "互联网", "微信", "高铁", "咖啡机", "西装智能", "LED", "监控摄像头", "外卖", "网约车", "平板电脑"],
      offBg: { era: "民国年间的上海弄堂或北平胡同，新学与旧礼并行", place: "石库门弄堂深处一栋两层小楼，楼下客堂，楼上临街木窗", society: "报馆、商会、帮会与租界巡捕各管一段，人情比规矩更管用", mood: "阴雨将至的潮闷，人人都把话留半句", detail: "弄堂口传来黄包车铃与卖报声，留声机在楼上咿呀转着，雨前风卷起煤油灯芯", props: "八仙桌、留声机、煤油灯、报纸、怀表、皮箱、算盘、茶壶", lighting: "临街木窗透进灰白天光，室内靠煤油灯补暖" },
      offMale: { daily: "洗得发白的蓝布长衫，外罩一件旧马褂，头戴礼帽，脚穿黑布鞋", key: "换一身藏青三件套西装，白衬衫系深色领带，头戴呢帽，脚穿系带皮鞋", accessory: "怀表链垂在襟前，腋下夹一份折起的报纸", shoes: "黑色皮鞋，鞋头有细褶", state: "长衫浆洗得挺，领口扣得齐，帽檐压得略低" },
      offFemale: { daily: "月白立领短袄配黑色长裙，外罩一件素色开衫，齐耳短发别一枚发夹", key: "换一身墨绿提花旗袍，外搭短款呢外套，烫发盘起", accessory: "腕上一只细表，手里提一只小皮包", shoes: "黑色低跟皮鞋，搭扣擦得发亮", state: "衣料平整，发丝服帖，袖口收得利落" },
      offScene: { layout: "石库门客堂一进，前门临弄堂，后门通灶披间，北墙开一扇木格窗", props: "八仙桌、留声机、煤油灯、报纸、怀表、皮箱、茶壶、算盘", color: "灰褐、靛蓝与暗红为主，灯下泛着暖黄", light: "窗外灰白天光，桌上煤油灯照亮半边脸，另半边留在阴影里", camera: "先拍弄堂口与门牌，再跟人进屋；对话用过肩，关键处切怀表与手", sound: "弄堂脚步声、黄包车铃、卖报声、留声机杂音" }
    },
    modern: {
      key: "modern", label: "当代",
      costumeMale: "按职业与场合：白衬衫配深色长裤、针织衫、夹克、西装套装或工装；脚穿皮鞋、休闲鞋或运动鞋。",
      costumeFemale: "按职业与场合：衬衫配西装裤、连衣裙、针织开衫、风衣或工装；脚穿低跟鞋、平底鞋或运动鞋。",
      appellation: "称先生/女士/老师/经理/老板/医生/警官，按职务与关系称呼。",
      places: "城市写字楼、地铁、咖啡馆、餐厅、医院、法院、派出所、居民小区、学校。",
      objects: "手机、电脑、电梯、汽车、地铁票卡、咖啡杯、文件袋、钥匙、打印纸。",
      forbidden: ["皇上", "臣妾", "奴才", "微臣", "陛下", "衙门", "银两", "铜钱", "黄包车", "交椅", "褙子", "马面裙", "乌纱帽"],
      offBg: { era: "当代城市，互联网与高楼之间，生活节奏快", place: "老城区一栋临街居民楼底层，门口是便利店，二楼窗户对着高架", society: "公司与熟人社会叠在一起，规则写在合同里，人情藏在电话里", mood: "表面平静，手机震动一下就能把局面掀翻", detail: "楼下便利店自动门开合，远处高架车流像潮声，屋里加湿器吐着细雾", props: "手机、笔记本电脑、文件袋、咖啡杯、钥匙、打印纸、台灯", lighting: "吸顶灯偏白，侧窗暮色偏蓝，桌角留一片暗" },
      offMale: { daily: "深灰棉质衬衫，袖口卷到小臂，外搭一件洗旧的卡其外套", key: "同色系换成深色西装外套，白衬衫不打领带，领口敞一颗扣", accessory: "一块旧机械表，一条磨白的皮带，手机揣在裤袋里", shoes: "黑色软皮便鞋，鞋头有折痕", state: "衣服穿得久但干净，领口略松，袖口有洗不掉的印子" },
      offFemale: { daily: "米白针织开衫内搭浅色T恤，下身直筒牛仔裤，头发松松扎起", key: "换一身剪裁利落的深灰西装套装，内搭黑色高领衫，头发挽成低髻", accessory: "一只细带腕表，一对小耳钉，帆布包里露出文件一角", shoes: "黑色低跟短靴，鞋跟有细磨损", state: "衣着干净利落，袖口挽得整齐，肩线平顺" },
      offScene: { layout: "老小区底层两间打通，外间摆沙发与茶几，里间一张书桌，窗对高架，厨房门半掩", props: "手机、笔记本电脑、文件袋、咖啡杯、台灯、钥匙、便利店塑料袋", color: "灰白、木色与冷蓝为主，台灯一点暖黄", light: "吸顶灯冷白，窗外高架车灯扫过墙面，桌面台灯留一团暖光", camera: "先拍窗与街面，再随人入室；对话用过肩中景，关键处切手机屏幕", sound: "冰箱低鸣、高架车流、手机震动、楼下自动门提示音" }
    },
    xianxia: {
      key: "xianxia", label: "仙侠/玄幻（虚构世界，按设定自洽）",
      costumeMale: "按宗门与身份：素色道袍/宗门弟子服，束发玉冠或布巾，腰系革带或丝绦，脚穿云靴或布履；法器与纹饰符合设定。",
      costumeFemale: "按宗门与身份：广袖纱衣、宗门弟子裙装，发簪步摇或束发冠，披帛流苏；颜色纹饰按品阶。",
      appellation: "同门称师兄/师姐/师弟/师妹，长辈称师尊/长老/掌门，按宗门与境界称呼。",
      places: "宗门山门、洞府、演武场、坊市、秘境、城池；地名按设定自洽，不得混入现代地名。",
      objects: "飞剑法器、储物袋、灵石玉简、丹炉、符箓、阵旗、宗门令牌；货币为灵石/灵晶。",
      forbidden: ["手机", "电脑", "咖啡", "西装", "衬衫", "高跟鞋", "汽车", "电灯", "银行", "公司", "老板", "警察", "医院", "互联网", "微信"],
      offBg: { era: "架空修真界，宗门与凡俗城邦并存，灵气有盛衰", place: "青岚宗外门山脚的一处坊市，石板街尽头是任务堂，远处云海压着山门", society: "宗门规矩森严，外门弟子靠任务与灵石度日，坊市商行各有所依", mood: "灵气清冷，平静里藏着争抢资源的暗流", detail: "风里有松脂与丹火味，远处传来演武场的金铁声，任务堂前的玉牌明明灭灭", props: "青石阶、任务玉牌、储物袋、灵石、丹炉、符箓、竹简", lighting: "晨雾中的天光偏青，任务堂檐下挂着一盏长明灯" },
      offMale: { daily: "青灰色外门弟子服，窄袖束腰，腰系一条玄色革带，脚穿黑色云靴，长发以竹冠束起", key: "换一身月白内门弟子法袍，袖口绣云纹，腰间悬宗门令牌与储物袋", accessory: "腰间悬一枚青玉令牌，袖中三张低阶符箓，背后负一柄布裹长剑", shoes: "黑色云靴，靴面绣银线云纹", state: "衣袍干净，袖口利落，束发一丝不乱" },
      offFemale: { daily: "月白交领弟子裙装，外罩浅青纱衣，腰系同色丝绦，长发以玉簪挽起", key: "换一身水蓝广袖法衣，衣摆绣流云纹，臂间挽一条银丝披帛", accessory: "腕上一只储物玉镯，腰间系一枚弟子令牌，鬓边簪一朵灵花", shoes: "浅色绣纹软靴，靴尖缀一粒小珠", state: "衣袂垂顺，发丝服帖，袖口用丝带收得利落" },
      offScene: { layout: "坊市街角一间任务堂，前厅设木案与玉牌架，后室通储藏间，门外是青石阶与松树", props: "玉牌架、木案、竹简、灵石、丹炉、符箓、长明灯、储物袋", color: "青灰、木褐与水蓝为主，灯焰一点暖金", light: "晨雾天光偏青，从门口铺到案前，内室靠长明灯补光", camera: "先拍山门云海与坊市，再推入任务堂；对话用过肩中景，关键处切令牌与手", sound: "松涛、金铁轻响、玉牌清鸣、远处鹤唳" }
    },
    ancient: {
      key: "ancient", label: "古代（未明确朝代，按交领右衽的通用古装，不得混入明清以后或现代事物）",
      costumeMale: "交领右衽长袍或布衫，腰系布带或丝绦，束发戴巾或簪，脚穿布鞋或草鞋；按身份分粗布短褐与绸面长袍。",
      costumeFemale: "交领上襦配长裙，外罩披帛或半臂，发梳髻簪钗或簪花，脚穿绣鞋或布鞋。",
      appellation: "称公子/郎君、娘子/姑娘、老先生、掌柜、东家；按身份与关系称呼，避免特定朝代官称。",
      places: "古城街巷、客栈、茶肆、府邸、衙门、渡口、集市（不写特定朝代专名）。",
      objects: "木桌、长凳、油灯、粗瓷碗、茶壶、账册、铜钱、布匹、灯笼。",
      forbidden: ["咖啡", "手机", "电脑", "西装", "衬衫", "高跟鞋", "银票", "银行", "沙发", "汽车", "电灯", "警察", "公司", "老板", "办公室", "啤酒", "互联网"],
      offBg: { era: "古代某朝，世道承平之下暗流未息", place: "古城一条青石街，临街两间木构铺面，后门通小院", society: "官面、行会与宗族各有规矩，街坊人情与利害缠在一处", mood: "表面平静，底下压着没说出口的事", detail: "檐下幌子轻晃，远处传来打更声与车辙响，屋里茶汤将凉", props: "木桌、长凳、油灯、粗瓷碗、茶壶、账册、一串铜钱、灯笼", lighting: "窗纸透进的天光偏暖，桌角沉在阴影里" },
      offMale: { daily: "青灰色交领长衫，腰系深色布带，头发以布巾束起，脚穿黑布鞋", key: "换一身浆洗挺括的藏青长袍，腰系丝绦，头戴儒巾", accessory: "腰间系一枚旧玉佩，袖中一册折起的纸", shoes: "黑布鞋，鞋底纳得密", state: "衣角有磨损，袖口收得干净利落" },
      offFemale: { daily: "淡青交领上襦配月白长裙，腰系丝绦，发梳圆髻插一支木簪", key: "换一身藕荷色襦裙，外罩素纱披帛，发髻簪一支银钗", accessory: "腕上一只细银镯，腰间挂一枚小香囊", shoes: "素面绣鞋，鞋头绣小花", state: "裙褶垂顺，衣袖干净，鬓边碎发收好" },
      offScene: { layout: "临街两间木构铺面，前堂摆桌凳与柜台，后门通小院，侧墙开木格窗", props: "木桌、长凳、柜台、油灯、粗瓷碗、茶壶、账册、灯笼", color: "原木色、青灰与米白为主，灯焰一点暖黄", light: "窗纸透进暖白天光，柜台内侧偏暗，油灯补光", camera: "先拍街面与幌子，再推入堂内；对话用过肩中景，关键处切手部", sound: "街面人声、车辙、算筹轻响、远处更声" }
    },
    unknown: {
      key: "unknown", label: "未指定（按角色设定推断；若为古装按古代通用，若为现代按当代，严禁混搭）",
      costumeMale: "按角色设定与身份设计，不与时代冲突；未给时代时优先使用无朝代标志的素色衣装，不写现代品牌。",
      costumeFemale: "按角色设定与身份设计，不与时代冲突；未给时代时优先使用无朝代标志的素色衣装，不写现代品牌。",
      appellation: "按角色关系与身份称呼；时代未知时避免特定朝代官称。",
      places: "按角色世界设定；未给地点时用不指向具体城市的街巷/室内。",
      objects: "按角色世界设定；未给时代时避免明显现代或明显朝代的专属器物。",
      forbidden: ["咖啡", "手机", "电脑", "西装", "衬衫", "高跟鞋", "银票", "银行", "沙发", "汽车", "电灯", "警察", "互联网"],
      offBg: { era: "按角色设定所处的年代与世道", place: "角色日常出入的一处临街旧屋，窗朝西，下午的光斜进来", society: "熟人社会，人情比规矩重，谁家的事半条街都晓得", mood: "表面平静，底下压着没说出口的事", detail: "远处有车声，屋里能听见钟摆；空气里有茶凉掉的味道", props: "旧木桌、茶具、一摞没写完的纸、墙角一只旧箱", lighting: "侧逆光，阴影偏重" },
      offMale: { daily: "深灰棉质衬衫，袖口卷到小臂，外搭一件洗旧的卡其外套", key: "同色系换成深色外套，领口敞一颗扣", accessory: "一块旧表，一条磨白的皮带", shoes: "黑色软皮便鞋，鞋头有折痕", state: "衣服穿得久但干净，领口略松，袖口有洗不掉的印子" },
      offFemale: { daily: "米白针织开衫内搭浅色上衣，下装素色长裤，头发松松挽起", key: "换一身剪裁利落的深色外套，内搭素色高领衫", accessory: "一只细带腕表，一对小耳钉", shoes: "黑色低跟鞋，鞋跟有细磨损", state: "衣着干净利落，袖口整齐，肩线平顺" },
      offScene: { layout: "长方形房间，门在画面右侧，窗在左侧，桌子居中偏后", props: "一张旧木桌、两把椅子、桌上摊开的纸笔、墙角的柜子", color: "低饱和，青灰与暖木色为主", light: "主光从左侧窗进来，侧逆；暗部保留细节", camera: "中景开场，缓推到近景；反打时越过桌沿", sound: "室内安静，只有纸页声与远处环境底噪" }
    }
  };

  const ERA_RULES = [
    ["song", /宋|北宋|南宋|大宋|汴京|汴梁|临安府|开封府|东京梦华/],
    ["tang", /唐|大唐|长安城|贞观|开元盛世|天宝/],
    ["ming", /大明|明朝|明代|明制|明末|明初|明中|万历|嘉靖|崇祯|洪武/],
    ["qing", /大清|清朝|清代|清制|清宫|康熙|乾隆|雍正|光绪/],
    ["republic", /民国|清末民初|上海滩|租界|北洋|军阀/],
    ["xianxia", /修真|修仙|仙侠|玄幻|宗门|灵气|飞升|法宝|妖兽|灵根/],
    ["modern", /当代|现代|都市|21世纪|20\d\d年|写字楼|互联网|手机|咖啡厅/],
    ["ancient", /古代|古装|架空王朝|江湖|客栈|县衙|古代中国/]
  ];

  C.eraKeyFromText = function (text) {
    const t = String(text || "");
    if (!t.trim()) return "unknown";
    for (let i = 0; i < ERA_RULES.length; i++) {
      if (ERA_RULES[i][1].test(t)) return ERA_RULES[i][0];
    }
    return "unknown";
  };

  /* 统一读取一个角色（兼容剧团角色 / Studio 演员 / 角色库条目 / 成果） */
  C.fieldsOf = function (a) {
    a = a || {};
    const core = a.core || {};
    const src = a.src || {};
    const sh = a.shell || a.src && a.src.shell || {};
    const f = {
      name: a.name || (a.src && a.src.shell && a.src.shell.name) || a.name || "未定名",
      traits: arr(a.traits).length ? arr(a.traits) : (arr(core.traits).length ? arr(core.traits) : arr(a.traits).map ? arr(a.traits) : []),
      bio: a.bio || core.one_line || a.one_line || "",
      role: a.role || sh.role || "",
      age: a.age || sh.age || "",
      era: a.era || sh.era || "",
      world: a.world || sh.world || "",
      gender: a.gender || sh.gender || sh.sex || src.gender || "",
      speech: a.speech || core.speech || "",
      cornerstone: a.cornerstone || core.cornerstone || "",
      priorities: arr(a.priorities).length ? arr(a.priorities) : arr(core.priorities),
      negative: arr(a.negative).length ? arr(a.negative) : arr(core.negative),
      signature: arr(a.signature_lines).length ? arr(a.signature_lines) : arr(core.signature_lines),
      costume: a.costume || "",
      persona: (src.core && src.core.system) || (a.src && a.src.chat && a.src.chat.system) || core.system || "",
      newlife: a.newlife || src.newlife || null
    };
    f.traits = f.traits.map(t => typeof t === "string" ? t : (t && t.text) || "").filter(Boolean);
    return f;
  };

  C.genderOf = function (a) {
    const f = C.fieldsOf(a);
    const explicit = String(f.gender || "");
    if (/女|female|f$/i.test(explicit)) return "女";
    if (/男|male|m$/i.test(explicit)) return "男";
    const hay = [f.role, f.bio, f.name, f.traits.join(" ")].join(" ");
    if (/女|娘|姐|妹|姑|嫂|妻|妃|后|婢|尼|婆|母|千金|红颜|夫人/.test(hay)) return "女";
    return "男";
  };

  C.detectEra = function (cast, extra) {
    const list = arr(cast);
    /* 1) 先看剧团角色自身的时代 / 世界；角色时代优先于情境 */
    for (let i = 0; i < list.length; i++) {
      const f = C.fieldsOf(list[i]);
      const own = [f.era, f.world, f.role].filter(Boolean).join(" ");
      const k = C.eraKeyFromText(own);
      if (k !== "unknown") return { key: k, from: "cast", text: own };
    }
    /* 2) 再看角色简介 / 现有服装 */
    for (let i = 0; i < list.length; i++) {
      const f = C.fieldsOf(list[i]);
      const own = [f.bio, f.costume].filter(Boolean).join(" ");
      const k = C.eraKeyFromText(own);
      if (k !== "unknown") return { key: k, from: "cast_detail", text: own };
    }
    /* 3) 最后看背景字段 / 情境 / 已有年代 */
    const ex = String(extra || "");
    const k2 = C.eraKeyFromText(ex);
    if (k2 !== "unknown") return { key: k2, from: "context", text: ex };
    return { key: "unknown", from: "none", text: "" };
  };

  /* 给自动设计用的完整时代说明 */
  C.eraInfo = function (cast, extra) {
    const d = C.detectEra(cast, extra);
    const p = C.ERAS[d.key] || C.ERAS.unknown;
    const L = [];
    L.push("【时代考据·强制】时代判定：" + p.label);
    if (p.costumeMale) L.push("· 男装形制：" + p.costumeMale);
    if (p.costumeFemale) L.push("· 女装形制：" + p.costumeFemale);
    L.push("· 称谓规矩：" + p.appellation);
    L.push("· 地名/场所：" + p.places);
    L.push("· 器物/货币：" + p.objects);
    L.push("· 严禁穿越词（出现即判错重写）：" + p.forbidden.slice(0, 22).join("、"));
    L.push("· 铁律：服饰、发式、场景建筑、地名、店招、官职称谓、日常器物必须与该时代和角色身份一致；身份低者不得僭用高品级服色与器物；宁可少写，不可写错。");
    return { key: d.key, label: p.label, profile: p, block: L.join("\n"), from: d.from };
  };

  C.scanEra = function (text, info) {
    const p = (info && info.profile) || C.ERAS[(info && info.key) || info] || null;
    if (!p) return [];
    const t = String(text || "");
    return (p.forbidden || []).filter(w => w && t.indexOf(w) >= 0);
  };

  C.eraHeader = function (info) {
    if (!info) return "";
    const p = info.profile || C.ERAS.unknown;
    return "【时代判定】" + p.label + "。所有服饰、场景、地名、官职称谓、器物、称谓必须符合该时代，严禁穿越词。";
  };

  /* 离线时代模板 */
  C.offlineCostume = function (key, gender) {
    const p = C.ERAS[key] || C.ERAS.unknown;
    return Object.assign({}, gender === "女" ? p.offFemale : p.offMale);
  };
  C.offlineScene = function (key) {
    const p = C.ERAS[key] || C.ERAS.unknown;
    return Object.assign({}, p.offScene);
  };
  C.offlineBg = function (key) {
    const p = C.ERAS[key] || C.ERAS.unknown;
    return Object.assign({}, p.offBg);
  };

  /* 角色摘要：给自动设计 / 上工 / 推演一生使用 */
  C.castDigest = function (cast, opts) {
    opts = opts || {};
    const list = arr(cast).filter(Boolean);
    if (!list.length) return "（未指定角色）";
    const maxBio = opts.maxBio || 360;
    const out = [];
    list.forEach(a => {
      const f = C.fieldsOf(a);
      const L = [];
      L.push("■ " + f.name + (f.role || f.age ? "（" + [f.role, f.age].filter(Boolean).join("·") + "）" : ""));
      if (f.era || f.world) L.push("时代/世界：" + [f.era, f.world].filter(Boolean).join(" · "));
      if (f.bio) L.push("简介：" + clip(f.bio, maxBio));
      if (f.persona) L.push("人格底色：" + clip(f.persona, opts.maxPersona || 420));
      if (f.traits.length) L.push("特点：" + f.traits.join("、"));
      if (f.cornerstone) L.push("信条：「" + clip(f.cornerstone, 80) + "」");
      if (f.priorities.length) L.push("取舍顺序：" + f.priorities.slice(0, 5).join(" → "));
      if (f.negative.length) L.push("绝不会做：" + f.negative.slice(0, 4).join("；"));
      if (f.speech) L.push("说话方式：" + clip(f.speech, 140));
      if (f.signature.length) L.push("口头常挂：" + f.signature.slice(0, 3).map(x => "「" + clip(x, 30) + "」").join(" "));
      if (f.costume) L.push("现有服装：" + clip(typeof f.costume === "string" ? f.costume : JSON.stringify(f.costume), 160));
      const nl = f.newlife;
      if (nl) {
        let life = "";
        try { if (AW.NewLife && AW.NewLife.toPrompt) life = AW.NewLife.toPrompt(nl, { recent: 6 }); } catch (e) {}
        if (!life && arr(nl.events).length) {
          life = "新生履历：" + arr(nl.events).slice(-6).map(e => (e.title || "") + (e.detail ? "（" + clip(e.detail, 60) + "）" : "")).join("；");
        }
        if (life) L.push(clip(life, 600));
      } else if (a.newlife && !f.newlife) {
        L.push("");
      }
      out.push(L.join("\n"));
    });
    return out.join("\n\n");
  };

  /* ============================================================
   * 二、创作规则文本（system 用）
   * ============================================================ */
  C.sceneRules = function () {
    return [
      "1. 这场戏必须是一个完整剧情：视角人物带着具体目标进入，遭遇直接对抗该目标的阻碍，经过至少一个由动作或揭示造成的转折，被迫在两难中作出选择并付出代价，最后停在一个指向下一场的落点上。",
      "2. 冲突至少覆盖两层：外部/人际/内心；阻碍 1–3 个且逐级升级，人物每次应对必须换策略，禁止同一招换字眼重复。",
      "3. 开篇从冲突已经开始处切入（晚进早出），不写寒暄、不写空镜铺垫；结尾停在转折后一拍，禁止总结收尾。",
      "4. 台词必须口语化、有个性、带潜台词，单句尽量短；心理活动一律改成看得见的动作、神态或台词；不写旁白解释。",
      "5. 严禁用巧合、梦境、失忆、天降救兵解决冲突；人物不得做违背其信条与底线的事，不得让配角替主角做关键决定。",
      "6. 观众信息差要明确：观众比人物多知道什么，或人物比观众多知道什么；埋下的钩子必须在本场有铺垫或回收。",
      "7. 动作行以「△」开头，只写看得见听得见的；对白行格式「角色（提示）：台词」。"
    ].join("\n");
  };

  C.sceneFormat = function () {
    return [
      "严格只输出下面两部分，不要写分析、说明或 Markdown 代码块以外的多余文字：",
      "【本场戏卡】",
      "视角人物：",
      "本场目标：",
      "阻碍：",
      "冲突层次：（外部/人际/内心，至少两层）",
      "观众信息差：",
      "转折：（一个动作或一处揭示）",
      "两难选择：",
      "价值翻转：（从……到……）",
      "落点钩子：",
      "【正文】",
      "第1场　地点　日/夜　内/外",
      "人物：……",
      "△动作/调度行",
      "角色（提示）：台词",
      "（正文约 650–950 字，台词不少于 5 句，△动作行不少于 4 处；最后一行停在落点钩子上。）"
    ].join("\n");
  };

  C.novelRules = function () {
    return [
      "1. 写小说片段，不是剧本：不要出现【本场戏卡】、场次标题或「△」；用第三人称限知视角，紧扣视角人物的感官与认知。",
      "2. 开头三句内进入异常、冲突或悬念，不写大段环境与身世铺垫；前 200 字内出现一个具体麻烦。",
      "3. 展示而非讲述：用动作、细节、感官（声音、气味、触感、光线）和对话表现情绪，不直接写「他很愤怒」「心中涌起」。",
      "4. 必须有冲突与转折：人物想要什么、被什么挡住、做了什么选择、付出什么代价；结尾留下钩子或未完成的问题。",
      "5. 对话占 30% 以上，口语化、带潜台词；对话可以打断、可以答非所问；人物说话方式必须符合其设定。",
      "6. 去 AI 味：禁止「综上所述、值得注意的是、不禁、仿佛、似乎、一丝、深邃、嘴角上扬、眼底闪过、心潮澎湃、热血沸腾、映入眼帘、然而、不得不说」；少用「于是、然后、接着」；长短句交替，紧张处用短句短段。",
      "7. 时代、服饰、地名、称谓、器物必须符合角色所处时代与背景，不得出现穿越词；人物的取舍与底线不得违背人设。"
    ].join("\n");
  };

  C.destinyRules = function () {
    return [
      "1. 这是为一个已经成形的角色推演完整一生，不是写通用问卷：每个阶段的事件、选择、代价都必须能从这个角色的性情、信条、取舍顺序、底线与过往经历推出。",
      "2. 必须覆盖：出生（出身与最初缺失）→ 幼年（性格底色）→ 少年（第一次选择与代价）→ 青年（主线开启与爱情/友情）→ 中年（中点、低谷、支线交汇）→ 暮年（终极考验）→ 死亡/终局（死法也是性格的结果）→ 余波。",
      "3. 主线写清：目标—阻碍—中点—低谷—高潮—结局；支线至少 2 条，各写起承转收，并写明与主线的交汇点；感情线写清相遇、升温、误会/危机、考验、落定或遗憾，每次推进都要有选择与代价。",
      "4. 人物弧光：初始信念→连续选择→代价反馈→最终信念；不得用巧合、失忆、天降救兵强行圆满，不得让角色违背底线。",
      "5. 死亡必须有分量：写清何时、何地、因何而死、死前最后一个选择、留下什么、对他人与时代的影响。",
      "6. 最后列出 5–8 场可直接开写的关键场次，每场一句「目标 / 阻碍 / 转折 / 落点」；并列出不可违背的人设红线与时代红线。",
      "7. 只输出正文，不写分析过程。"
    ].join("\n");
  };

  C.sceneSystem = function (a) {
    const f = C.fieldsOf(a);
    return [
      "你是职业编剧兼导演，正在为角色「" + f.name + "」写一场可以拍摄的完整戏剧片段。你不是在闲聊，也不是写角色语录；你要按剧作法把这场戏写成有冲突、有转折的完整剧情，同时让角色的每句话、每个选择都出自他的灵魂。",
      "【角色灵魂·必须守住】\n" + C.castDigest([a]),
      "【剧作法·硬规则】\n" + C.sceneRules(),
      "【输出格式·逐项照写】\n" + C.sceneFormat()
    ].join("\n\n");
  };

  C.sceneAsk = function (a, brief, opts) {
    opts = opts || {};
    const f = C.fieldsOf(a);
    const L = ["【情境】" + String(brief || "").trim()];
    const bg = opts.bg;
    if (bg && (bg.era || bg.place || bg.society || bg.mood || bg.detail || bg.props)) {
      const parts = [];
      if (bg.era) parts.push("时代：" + bg.era);
      if (bg.place) parts.push("地点：" + bg.place);
      if (bg.society) parts.push("社会环境：" + bg.society);
      if (bg.mood) parts.push("气氛：" + bg.mood);
      if (bg.detail) parts.push("细节：" + bg.detail);
      if (bg.props) parts.push("器物：" + bg.props);
      L.push("【背景】" + parts.join("；"));
    }
    if (opts.scene) {
      const s = opts.scene;
      const parts = [];
      if (s.layout) parts.push("布局：" + s.layout);
      if (s.props) parts.push("陈设：" + s.props);
      if (s.light) parts.push("光线：" + s.light);
      if (parts.length) L.push("【已定场景】" + parts.join("；"));
    }
    if (opts.cast && arr(opts.cast).length > 1) L.push("【同场其他角色】\n" + C.castDigest(arr(opts.cast).filter(x => x !== a).slice(0, 4), { maxBio: 160, maxPersona: 160 }));
    const era = C.eraInfo([a].concat(arr(opts.cast)), [f.era, f.world, bg && bg.era, brief].filter(Boolean).join(" "));
    if (era.key !== "unknown") L.push(era.block);
    L.push("【本场任务】\n以「" + f.name + "」为视角人物，写一场完整剧情：先补齐本场目标、直接阻碍、转折、两难选择与落点钩子，再写正文。不要复述任务，不要写分析，直接按【本场戏卡】+【正文】输出。");
    return L.join("\n\n");
  };

  C.repairAsk = function (text, check) {
    const issues = (check && check.issues) ? check.issues.join("；") : "格式或冲突设计不完整";
    return "上一稿未通过质检：" + issues + "。请保留人物口吻与已有亮点，重写一版补齐戏核与正文；必须严格按【本场戏卡】九项标签 + 【正文】输出，正文要有台词与△动作行，结尾停在落点钩子上。只输出这两部分。";
  };

  C.novelSystem = function (a) {
    const f = C.fieldsOf(a);
    return [
      "你是中文小说作者，擅长网络小说的节奏与严肃小说的细节。请以角色「" + f.name + "」为视角人物，写一段可直接放进小说里的小说片段（约 700–1000 字）。",
      "【角色灵魂·必须守住】\n" + C.castDigest([a]),
      "【小说技法·硬规则】\n" + C.novelRules(),
      "【输出格式】先写一行标题（可含角色名），空行后写正文；只输出标题与正文，不写任何说明。"
    ].join("\n\n");
  };

  C.novelAsk = function (cast, ctx) {
    ctx = ctx || {};
    const list = arr(cast).filter(Boolean);
    const a = list[0];
    const L = [];
    if (ctx.brief) L.push("【情境/情节】" + String(ctx.brief).trim());
    if (ctx.job) {
      const body = (ctx.job.output ? (C.splitScene(ctx.job.output).body || ctx.job.output) : "");
      if (body) L.push("【刚演过的这场戏（可改写为小说叙述，不要照抄剧本格式）】\n" + clip(body, 1500));
      if (ctx.job.brief) L.push("【上工情境】" + clip(ctx.job.brief, 300));
    }
    if (list.length > 1) L.push("【在场其他角色】\n" + C.castDigest(list.slice(1, 4), { maxBio: 160, maxPersona: 140 }));
    const bg = ctx.bg;
    if (bg && (bg.era || bg.place || bg.society || bg.mood || bg.detail || bg.props)) {
      const parts = [];
      if (bg.era) parts.push("时代：" + bg.era);
      if (bg.place) parts.push("地点：" + bg.place);
      if (bg.society) parts.push("社会环境：" + bg.society);
      if (bg.mood) parts.push("气氛：" + bg.mood);
      if (bg.detail) parts.push("细节：" + bg.detail);
      if (bg.props) parts.push("器物：" + bg.props);
      L.push("【背景】" + parts.join("；"));
    }
    if (ctx.scene && (ctx.scene.layout || ctx.scene.props)) {
      L.push("【场景】" + [ctx.scene.layout, ctx.scene.props, ctx.scene.light].filter(Boolean).join("；"));
    }
    const f = C.fieldsOf(a);
    const era = C.eraInfo(list, [f.era, f.world, bg && bg.era, ctx.brief].filter(Boolean).join(" "));
    if (era.key !== "unknown") L.push(era.block);
    L.push("【任务】以「" + (f.name || "主角") + "」为视角人物写一段小说片段：开头即进入具体处境或异常，中段有冲突升级与一处转折/选择，结尾留钩子；对话占三成以上，用感官与动作代替心理总结。只输出标题与正文。");
    return L.join("\n\n");
  };

  C.novelRepair = function (text, check) {
    const issues = (check && check.issues) ? check.issues.join("；") : "未通过";
    return "上一稿未通过质检：" + issues + "。请重写为完整小说片段：不要戏卡、不要△、不少于 600 字，对话不少于 3 处，保持角色口吻与时代考据。只输出标题与正文。";
  };

  C.destinySystem = function (a) {
    const f = C.fieldsOf(a);
    return [
      "你是人物命运架构师兼小说编剧。请基于下面这位角色的完整设定与亲历经历，推演并输出一份「从生到死」的完整角色档案——它要详细到可以直接照着写一部长篇小说或剧本。",
      "【角色灵魂与经历·必须全部吃透】\n" + C.castDigest([a], { maxBio: 600, maxPersona: 600 }),
      "【推演铁律】\n" + C.destinyRules()
    ].join("\n\n");
  };

  C.destinyAsk = function (a, ctx) {
    ctx = ctx || {};
    const f = C.fieldsOf(a);
    const L = [];
    if (ctx.brief) L.push("【作者补充要求】" + String(ctx.brief).trim());
    const bg = ctx.bg;
    if (bg && (bg.era || bg.place || bg.society || bg.mood)) {
      L.push("【故事背景】" + [bg.era, bg.place, bg.society, bg.mood].filter(Boolean).join("；"));
    }
    const era = C.eraInfo([a], [f.era, f.world, bg && bg.era].filter(Boolean).join(" "));
    if (era.key !== "unknown") L.push(era.block);
    L.push([
      "【输出格式（章节标题逐项照写）】",
      "# 《" + f.name + "》完整角色一生推演",
      "## 一、人物定盘",
      "（性情底色、表层想要/深层需要、最大恐惧、致命缺陷、信条、取舍顺序、绝不会做、说话方式）",
      "## 二、从生到死（一生年表）",
      "（出生：……；幼年：……；少年：……；青年：……；中年：……；暮年：……；终局/死亡：……；每个阶段写清年龄、事件、由性格决定的选择、代价、留下什么）",
      "## 三、主线",
      "（目标—阻碍—中点—低谷—高潮—结局，标出关键转折）",
      "## 四、支线",
      "（支线一：起承转收与主线交汇点；支线二：……；可加支线三）",
      "## 五、感情线",
      "（相遇—升温—误会/危机—考验—落定或遗憾；写清每次选择与代价）",
      "## 六、人物弧光",
      "（初始信念→连续选择→代价反馈→最终信念）",
      "## 七、终局与余波",
      "（何时何地因何而死、死前最后一个选择、留下什么、对他人与时代的影响）",
      "## 八、可直接开写的关键场次",
      "（5–8 场，每场一行：场次｜目标｜阻碍｜转折｜落点）",
      "## 九、不可违背的人设红线与时代红线",
      "请直接输出以上内容，不要写分析过程。"
    ].join("\n"));
    return L.join("\n\n");
  };

  C.destinyRepair = function (text, check) {
    const issues = (check && check.issues) ? check.issues.join("；") : "结构不完整";
    return "上一稿未通过质检：" + issues + "。请补齐所有章节：必须包含从出生到死亡的年表、主线、至少两条支线、完整的感情线、人物弧光、终局余波、关键场次与人设/时代红线；每个转折由角色性格与经历推出。保持篇幅不少于 1200 字。";
  };

  /* ============================================================
   * 三、清洗 / 解析 / 质检
   * ============================================================ */
  C.stripThink = function (s) {
    s = String(s || "").trim();
    s = s.replace(/^[\s\S]*?<\/think>/i, "");
    s = s.replace(/^\s*```[a-zA-Z]*\s*\n?/, "").replace(/\n?```\s*$/, "");
    return s.trim();
  };

  const normLine = s => String(s || "").replace(/\r/g, "").replace(/[*_`#>]/g, "").replace(/^[\s\-•·]+/, "").trim();

  const CARD_ALIAS = {
    "视角人物": "pov", "主角": "pov", "视角": "pov",
    "本场目标": "goal", "目标": "goal",
    "阻碍": "obstacle", "阻力": "obstacle", "主要阻碍": "obstacle",
    "冲突层次": "layers", "冲突层级": "layers", "冲突层面": "layers",
    "观众信息差": "infoGap", "信息差": "infoGap",
    "转折": "turn", "转折点": "turn",
    "两难选择": "choice", "选择": "choice", "危机选择": "choice",
    "价值翻转": "valueShift", "价值变化": "valueShift", "价值转向": "valueShift",
    "落点钩子": "hook", "落点": "hook", "钩子": "hook", "场末钩子": "hook"
  };
  const CARD_RE = /^(视角人物|主角|视角|本场目标|目标|阻碍|阻力|主要阻碍|冲突层次|冲突层级|冲突层面|观众信息差|信息差|转折点?|两难选择|选择|危机选择|价值翻转|价值变化|价值转向|落点钩子|落点|钩子|场末钩子)\s*[：:]\s*(.*)$/;

  C.splitScene = function (text) {
    const t = String(text || "").replace(/\r/g, "").trim();
    let body = "", head = "";
    const mi = t.search(/【\s*正文\s*】/);
    if (mi >= 0) {
      head = t.slice(0, mi).trim();
      const after = t.slice(mi).replace(/^【\s*正文\s*】[：:]?/, "");
      const nl = after.indexOf("\n");
      body = (nl >= 0 ? after.slice(nl + 1) : after).trim();
    } else {
      const lines = t.split("\n");
      const rest = [];
      let seen = false;
      lines.forEach(line => {
        const n = normLine(line);
        if (/^【\s*本场戏卡\s*】/.test(n)) { seen = true; head += line + "\n"; return; }
        if (CARD_RE.test(n)) { seen = true; head += line + "\n"; return; }
        rest.push(line);
      });
      body = (seen ? rest.join("\n") : t).trim();
      if (seen) head = head.trim();
    }
    const card = {};
    normLine(head || t).split("\n").forEach(line => {
      const m = line.match(CARD_RE);
      if (!m) return;
      const key = CARD_ALIAS[m[1]];
      const val = String(m[2] || "").replace(/^[（(]\s*[）)]\s*/, "").trim();
      if (key && val) card[key] = val;
    });
    return { head: head, body: body, card: card };
  };

  C.checkScene = function (text) {
    const sp = C.splitScene(text);
    const card = sp.card || {};
    const req = [["pov", "视角人物"], ["goal", "本场目标"], ["obstacle", "阻碍"], ["layers", "冲突层次"], ["infoGap", "观众信息差"], ["turn", "转折"], ["choice", "两难选择"], ["valueShift", "价值翻转"], ["hook", "落点钩子"]];
    const missing = req.filter(x => !card[x[0]]).map(x => x[1]);
    const body = String(sp.body || "").trim();
    const lines = body.split("\n").map(normLine).filter(Boolean);
    /* v8.5.1：兼容三种常见台词写法——① 角色：台词  ② 角色（提示）：台词  ③ 角色（提示）：换行后下一行才是台词 */
    const dialRe = /^([^\s：:【】△「」“”"]{1,14}(?:\s*[（(][^）)]{0,16}[）)])?)\s*[：:]\s*(.*)$/;
    const headBan = /^(场次|地点|时间|人物|场景|备注|道具|第\s*\d+\s*场|【)/;
    const isAction = l => /^△/.test(l) || /^[（(][^）)]{2,}[）)]$/.test(l);
    let dialogue = 0, actions = 0;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (isAction(l)) { actions++; continue; }
      if (headBan.test(l)) continue;
      const m = l.match(dialRe);
      if (!m) continue;
      const rest = String(m[2] || "").trim();
      if (rest) { dialogue++; continue; }
      /* 冒号后为空：看下一行是否就是台词本体 */
      const nx = lines[i + 1] || "";
      if (nx && !headBan.test(nx) && !isAction(nx) && !dialRe.test(nx)) { dialogue++; i++; }
    }
    const chars = body.replace(/\s/g, "").length;
    const issues = [];
    if (missing.length) issues.push("戏核缺项：" + missing.join("、"));
    if (dialogue < 4) issues.push("台词不足（" + dialogue + " 句）");
    if (actions < 2) issues.push("动作/舞台提示不足（" + actions + " 处）");
    if (chars < 180) issues.push("正文太短（" + chars + " 字）");
    const score = Math.max(0, 100 - missing.length * 9 - Math.max(0, 4 - dialogue) * 6 - Math.max(0, 2 - actions) * 6 - (chars < 180 ? 12 : 0));
    const pass = missing.length === 0 && dialogue >= 4 && actions >= 2 && chars >= 180;
    return { pass: pass, score: score, issues: issues, missing: missing, dialogue: dialogue, actions: actions, chars: chars, card: card, body: body };
  };

  C.checkNovel = function (text) {
    const t = String(text || "").trim();
    const body = t.split("\n").slice(1).join("\n");
    const len = body.replace(/\s/g, "").length || t.replace(/\s/g, "").length;
    const quotes = (t.match(/[“"「『][^”"」』]{1,60}[”"」』]/g) || []).length;
    const issues = [];
    if (/【\s*本场戏卡\s*】/.test(t) || /△/.test(t)) issues.push("仍是剧本格式（出现戏卡或△）");
    if (len < 320) issues.push("篇幅太短（" + len + " 字）");
    if (quotes < 3) issues.push("对话/引语不足");
    const score = Math.max(0, 100 - issues.length * 20 - Math.max(0, 320 - len) / 8);
    return { pass: issues.length === 0, score: Math.round(score), issues: issues, chars: len, quotes: quotes };
  };

  C.checkDestiny = function (text) {
    const t = String(text || "").trim();
    const len = t.replace(/\s/g, "").length;
    const req = [
      ["出生", /出生|降生|生于|0\s*岁/],
      ["死亡/终局", /终局|死于|去世|离世|殒命|享年|之死/],
      ["从生到死年表", /从生到死|一生年表|年表/],
      ["主线", /主线/],
      ["支线", /支线/],
      ["感情线", /感情线|情缘线|爱恋线/],
      ["人物弧光", /人物弧光|弧光/]
    ];
    const missing = req.filter(x => !x[1].test(t)).map(x => x[0]);
    const issues = [];
    if (missing.length) issues.push("缺少部分：" + missing.join("、"));
    if (len < 900) issues.push("篇幅太短（" + len + " 字）");
    const score = Math.max(0, 100 - missing.length * 12 - (len < 900 ? 15 : 0));
    return { pass: issues.length === 0, score: score, issues: issues, missing: missing, chars: len };
  };

  /* ============================================================
   * 四、带质检与修复的统一调用
   * ============================================================ */
  C.askChecked = async function (conn, o) {
    if (!conn || !conn.ok) throw new Error("本地模型未连接");
    let best = { text: "", check: null, model: "", seconds: 0 };
    let lastErr = "";
    for (let attempt = 0; attempt <= 1; attempt++) {
      let res;
      try {
        const messages = attempt === 0
          ? [{ role: "user", content: o.ask }]
          : [{ role: "user", content: o.ask }, { role: "assistant", content: best.text },
             { role: "user", content: o.repair ? o.repair(best.text, best.check) : "上一稿未通过自检，请按格式与要求重写。" }];
        res = await AW.Ollama.chat(conn, {
          model: o.model || "", system: o.system, messages: messages,
          num_predict: o.num_predict || 700,
          options: { temperature: o.temperature == null ? 0.82 : o.temperature },
          timeout: o.timeout || 110000, signal: o.signal
        });
      } catch (e) {
        lastErr = e.message || String(e);
        if (!best.text) throw e;
        break;
      }
      const txt = C.stripThink(res && res.content);
      if (!txt) { lastErr = "模型返回空内容"; continue; }
      const chk = o.validate ? o.validate(txt) : { pass: true, score: 100, issues: [] };
      const better = !best.text || (chk.pass && !(best.check && best.check.pass)) ||
        ((Number(chk.score) || 0) > (Number(best.check && best.check.score) || 0));
      if (better) best = { text: txt, check: chk, model: (res && res.model) || "", seconds: (res && res.seconds) || 0 };
      if (chk.pass) return { ok: true, text: txt, model: (res && res.model) || "", seconds: (res && res.seconds) || 0, attempts: attempt + 1, check: chk };
    }
    return { ok: false, text: best.text || "", model: best.model || "", seconds: best.seconds || 0, attempts: best.text ? 2 : 1, check: best.check || { pass: false, score: 0, issues: [lastErr || "生成失败"] }, error: lastErr };
  };

  C.cards = function () {
    return [
      "冲突引擎：目标 × 阻碍 × 转折 × 两难选择 × 价值翻转",
      "场景七步：任务→视角目标→阻碍→时空→节拍→转折→落点",
      "悬念：信息差 / 倒计时 / 下一问 / 五型钩子",
      "网文：黄金三章 / 爽点公式 / 情绪拉扯 / 断章",
      "人物：弧光 / 主线-支线-感情线 / 人物驱动",
      "时代考据：宋 / 唐 / 明 / 清 / 民国 / 当代 / 仙侠"
    ];
  };

  if (typeof module !== "undefined" && module.exports) module.exports = C;
})(typeof window !== "undefined" ? window : globalThis);
