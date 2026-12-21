/* v6.9 集成自检：知识库 → 50 轮训练 → 对话引擎 → 写实肖像与结业成果 */
global.window = global;
const P = require("path");
["01-data.js", "02-distill.js", "03-awaken.js", "04-chat.js", "06-ollama.js", "07-final.js", "08-kb.js", "09-elements.js"]
  .forEach(f => require(P.join(__dirname, f)));
const AW = global.AW;
const T = [
  "旧巷的雨下到第三日，廊下的青石被洗得发亮。少年把一只旧碗收进袖中，抬头看了看窗，又低下眼去。",
  "「先这样吧。」他道，声音不高，句尾往下沉。",
  "先生说过，读书要先拆开再合上，他记了许多年。案上摊着一册旧书，边角磨圆，用一根旧绳系着。",
  "「我且记着。」他笑了一下，把书页抚平，指腹有薄茧，右手拇指侧面一道旧口子。",
  "有人问起他的来历，他垂目，把手里的小物件转半圈，半晌才答：「没有别的，从廊下过来的。」",
  "雨后的气味从窗缝里进来，他先静一静，把话在心里过一遍再出口。",
  "巷口有人被冤枉，他先站了出去，事后却不肯让人道谢，只把账目重新记了一遍，写得清清楚楚。",
  "「人情账上，我喜欢清爽。」他低声道，「欠与还都要说明白，不让人替我担代价。」",
  "那年替一个决定担下后果，他才发现算得再准也会把人算丢。「这话接不上我自己了。」他说，随后把那句老话改了半句。",
  "风过檐角，灯影一晃。他落座总挑看得见来路的那一侧，进门先扫一眼窗与门。",
  "「答应过的事要有下文。」他对那少年说，说完又补一句，「不过也别把人算成棋子。」",
  "后来许多年，他仍把那只旧碗带着，谁问也不说里头是什么。雨声里，他偶尔会说：「愿这光景，长久一点。」"
].join("\n").repeat(12);

let fail = 0;
const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };

const draft = AW.Distill.distill(T, { work: "旧巷笔记", author: "佚名", character: "崔东山" });
const res = AW.Awaken.run(draft, { seed: 20261217, traits: 2 });

// ⑤ 知识库：投喂一份资料并切片检索
const KB = AW.KB;
KB.clear();
const book = [
  "旧时岭南的账房讲究一笔一画，欠与还都要落纸，不肯口头相抵。雨季后青石生苔，廊下走路要慢半拍。",
  "读书先拆开再合上，是旧学里的一句老话；拆开是辨字义，合上是看全篇的起落，不可只记警句。",
  "人情账最难算清，替人担了代价便不必再讨谢，谢多了反倒把事情说小了。",
  "窗格的光偏西时最耐看，旧册边角磨圆，翻页要用指腹，不可用指甲。",
  "被冤枉的人先站出去，事后把账目重新记一遍，写得清清楚楚，比争辩更管用。"
].join("\n").repeat(6);
const ing = KB.ingest(book, "旧学札记");
ok(ing.ok && ing.added > 0 && KB.stats().docs === 1, "知识库投喂并切片（" + ing.added + " 段）");
ok(KB.search("账目 人情账", 2).length > 0, "知识库相关度检索命中");
ok(KB.digest().indexOf("《旧学札记》") >= 0, "知识库概览可供 System 注入");
KB.countTrain(3); KB.countChat(2);

// ⑥ 自我训练：提示词按情境调取知识库
const prompts = AW.Ollama.trainingPrompts(res.chat, 50, KB);
ok(prompts.length === 50, "trainingPrompts 支持 50 轮（实际 " + prompts.length + "）");
ok(prompts.every(p => p.kb && p.system.indexOf("手边读过的资料") >= 0), "每轮训练提示词注入知识库片段");
ok(new Set(prompts.slice(0, 30).map(p => p.tag)).size >= 10, "长程训练情境轮换有多样性");
const corpus = AW.Ollama.parsePairs([
  "你从哪儿来=>从廊下过来的，没有别的。",
  "被人夸了一句=>不过是记性好些，不值得挂齿。",
  "雨夜闲坐=>雨声听着，话且搁着。",
  "怕什么=>怕把人算丢了，倒不怕自己吃亏。",
  "要你改口=>照规矩答就是，这个我不改口。"
].join("\n"));
ok(corpus.length >= 3, "语料解析可用（" + corpus.length + " 组）");
const training = { corpus, report: AW.Ollama.report(corpus, { name: res.name, model: "qwen3.5:9b", rounds: 50, seconds: 200, kb: KB.stats() }),
  meta: { name: res.name, model: "qwen3.5:9b", rounds: 50, seconds: 200, via: "bridge", kb: KB.stats() } };
ok(training.report.indexOf("知识库") >= 0, "训练报告标注知识库");

// ⑦ 对话栏：注入训练成果与知识库后，用离线引擎跑几轮（不依赖 Ollama）
const chat = AW.Chat.create(res.chat, {});
chat.setTrained(corpus);
chat.setTrainingContext(training.meta);
chat.setKnowledge(KB);
chat.boot();
["你是谁", "我偏爱雨后的气味，记住", "说说你这一生", "往后怎么过"].forEach(q => chat.send(q));
const dlg = chat.exportDialogue();
ok(dlg.turn === 4, "exportDialogue 轮数正确（" + dlg.turn + "）");
ok(dlg.messages.length >= 8, "对话记录完整（" + dlg.messages.length + " 条）");
ok(dlg.engineKind === "offline", "本自检走离线引擎，不触发网络");
ok(dlg.trainingMeta.rounds === 50, "训练元信息进入对话上下文");
ok(!!dlg.kb && dlg.kb.docs === 1, "知识库统计进入对话导出");

// ⑧ 写实肖像（七段结构）
const spec = AW.Final.portrait(res);
["一、角色定位", "二、整体轮廓", "三、身份锚点", "四、外部记忆点", "五、皮肤状态", "六、克制瑕疵", "七、光影风格"]
  .forEach(k => ok(spec.text.indexOf(k) >= 0, "肖像含「" + k + "」"));
ok(spec.text.indexOf("真实肌理") >= 0 && spec.text.indexOf("颗粒质感") >= 0, "肖像强调真实肌理与颗粒质感");
ok(spec.zh.length > 200 && spec.en.length > 200 && spec.negative.length > 80, "中英提示词与负面词齐备");
ok(/photorealistic|documentary portrait/i.test(spec.en), "英文提示词为写实质感口径");

// 结业成果
const fin = AW.Final.build(res, training, dlg, draft, KB.stats());
ok(!!fin.docs.appearance && !!fin.docs.character && !!fin.docs.biography && !!fin.docs.life, "五类成果齐备");
ok(fin.docs.appearance.indexOf("写实外貌与绘图提示词") >= 0, "外貌页用 v6.5 写实定稿");
ok(fin.docs.character.indexOf("自我训练之后稳定下来的说法") >= 0, "性格特点含训练沉淀");
ok(fin.docs.character.indexOf("读过的书") >= 0, "性格特点含知识库见识层");
ok(fin.docs.biography.indexOf("结业记") >= 0, "小传含结业记");
ok(fin.docs.prompt.indexOf("结业校准") >= 0 && fin.docs.prompt.indexOf("随身的知识库") >= 0, "结业 Prompt 含训练与知识库");
ok(fin.docs.prompt.indexOf("50 轮") >= 0, "结业 Prompt 标明训练轮次");
ok(fin.evidence.indexOf("⑤ 知识库") >= 0 && fin.evidence.indexOf("知识库调取记录") >= 0, "成果依据含知识库环节与调取记录");
ok(fin.evidence.indexOf("50 轮") >= 0 && fin.evidence.indexOf("4 轮") >= 0, "成果依据同时标注训练与对话结果");
ok(fin.meta.train_rounds === 50 && fin.meta.dialogue_turns === 4 && fin.meta.kb_docs === 1, "成果元数据正确");
chat.setFinalSystem(fin.system);
ok(chat.exportPrompt().indexOf("结业校准") >= 0, "导出 Prompt 用结业人格");

// v6.6 六类元素提取表（附件模板法）
ok(!!fin.docs.elements && fin.docs.elements.indexOf("视觉元素提取表") >= 0, "成果含六类元素提取表");
ok(fin.docs.elements.indexOf("归一表") >= 0 && fin.docs.elements.indexOf("置信度") >= 0, "元素表含归一表与置信度");
ok(fin.docs.elements.indexOf("人物") >= 0 && fin.docs.elements.indexOf("场景") >= 0 && fin.docs.elements.indexOf("道具") >= 0, "元素表覆盖六类");
ok(fin.docs.elements.indexOf("风格负向") >= 0 && fin.docs.elements.indexOf("画面负向") >= 0 && fin.docs.elements.indexOf("特效负向") >= 0 && fin.docs.elements.indexOf("内容负向") >= 0, "元素表含四类负向词");
ok(!!fin.elements && Object.keys(fin.elements.groups).length === 6, "元素引擎返回六类分组");
ok(fin.docs.appearance.indexOf("四类") >= 0 && fin.docs.appearance.indexOf("语法顺序") >= 0, "肖像提示词含四类负向词与语法顺序");

console.log(fail ? "\n结果: ❌ " + fail + " 项失败" : "\n结果: ✅ v6.9 全链路全部通过");
process.exit(fail ? 1 : 0);
