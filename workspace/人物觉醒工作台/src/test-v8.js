/* v8.0 四模块离线单测（Node）：node src/test-v8.js
 * 覆盖：原创化改造 / 独立人生与成长 / 角色库 / 派工台 */
global.window = global;

/* Node 无 localStorage：给角色库一个内存实现 */
const MEM = {};
global.localStorage = {
  getItem: k => (k in MEM ? MEM[k] : null),
  setItem: (k, v) => { MEM[k] = String(v); },
  removeItem: k => { delete MEM[k]; }
};

["01-data.js", "02-distill.js", "03-awaken.js", "04-chat.js",
 "10-reborn.js", "11-newlife.js", "12-roster.js", "13-studio.js"].forEach(f => require("./" + f));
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
  "后来许多年，他仍把那只旧碗带着，谁问也不说里头是什么。雨声里，他偶尔会说：「愿这光景，长久一点。」",
  "「先这样吧。」「我且记着。」「不必说尽。」这几句他常说，像是自己跑到嘴边的。",
  "他极少动怒，真动了怒话更少、语气更缓；被真心相待时，会先安静一会儿才接得上话。",
  "阶前的雪化了又冻，账册换过三本。他把第二颗扣子换过一回，颜色与别处不同，也没打算换回去。"
].join("\n").repeat(12);

let fail = 0;
const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };

/* 派工台走本地模型，单测用 async IIFE 包住（CommonJS 不支持 top-level await） */
(async () => {

/* ---------- 准备：蒸馏 + 觉醒 ---------- */
console.log("=== 0. 准备：蒸馏 → 觉醒 ===");
const draft = AW.Distill.distill(T, { work: "旧巷笔记", author: "佚名", character: "崔东山" });
const res = AW.Awaken.run(draft, { seed: 20261220 });
ok(!!res.name && !!res.system, "觉醒产出角色「" + res.name + "」");
ok(draft.identity_markers.indexOf("崔东山") >= 0, "蒸馏稿含原著标识");

/* ---------- 1. 原创化改造 ---------- */
console.log("\n=== 1. 原创化改造（外壳全换 · 灵魂保留） ===");
const R = AW.Reborn;
ok(R.VERSION === "8.0.0", "模块版本 8.0.0");
ok(R.ERAS_LIST.length === 5, "时代池 5 种：" + R.ERAS_LIST.join("/"));

const shell = R.shell({ era: "现代", world: "都市", seed: 7, sourceCharacter: "崔东山" });
ok(shell.era === "现代" && shell.world === "都市", "外壳：现代·都市");
ok(shell.name && shell.name !== "崔东山", "新姓名「" + shell.name + "」≠ 原著角色");
ok(shell.role && shell.relations.length === 3, "身份「" + shell.role + "」＋ 3 个关系位置");
ok(shell.places.length && shell.objects.length, "器物/地点池已配：" + shell.places[0] + " / " + shell.objects[0]);

const memory = R.memory(res, draft, shell);
ok(memory.counts.clear > 0 && memory.counts.erased > 0, "记忆四层：清晰" + memory.counts.clear +
  " 模糊" + memory.counts.vague + " 似曾" + memory.counts.deja + " 已抹" + memory.counts.erased);
ok(memory.erased.join("").indexOf("崔东山") >= 0, "已抹除层含原著角色名");
ok(memory.clear.join("").indexOf(shell.role) >= 0, "清晰层含新身份");

const before = R.detect(res, draft, null);
ok(before.score >= 0 && before.score <= 100, "改造前原创度 " + before.score + " 分（" + before.level + "）");

const applied = R.apply(res, draft, shell);
ok(applied.name === shell.name, "应用外壳后姓名已换");
ok(applied.system.indexOf(shell.name) >= 0, "System 含新名");
ok(applied.system.indexOf("外壳设定") >= 0, "System 含外壳设定段");
ok(applied.system.indexOf(res.chat.cornerstone) >= 0 || applied.system.indexOf(draft.profile.cornerstone) >= 0,
  "灵魂层基石未被改写");
ok(applied.appearance.image_prompt.zh.indexOf("崔东山") < 0, "绘图提示词无原著名残留");

const after = R.detect(applied, draft, shell);
ok(after.score >= before.score, "改造后原创度 " + after.score + " ≥ 改造前 " + before.score);

const rep = R.render(shell, memory, after);
ok(rep.indexOf("原创化改造") >= 0 && rep.indexOf("可发表性") >= 0, "改造报告含可发表性判断");

/* 性别切换 */
const fem = R.shell({ era: "现代", world: "都市", gender: "女", seed: 3 });
const femApplied = R.apply(res, draft, fem);
ok(femApplied.appearance.image_prompt.zh.indexOf("女子") >= 0 || femApplied.system.indexOf("女子") >= 0,
  "女性角色：提示词已切「女子」");

/* 一键流程 */
const all = R.run(res, draft, { era: "民国", world: "报馆", seed: 11 });
ok(all.shell && all.memory && all.after && all.report, "一键改造返回外壳/记忆/检测/报告");
ok(all.shell.era === "民国" && all.shell.world === "报馆", "一键改造按指定时代世界观");

/* ---------- 2. 独立人生与成长 ---------- */
console.log("\n=== 2. 独立人生与成长 ===");
const NL = AW.NewLife;
ok(NL.VERSION === "8.0.0", "模块版本 8.0.0");
const life = NL.create(res, shell);
ok(life.events.length === 2 && life.stage === "初醒", "新生履历：2 件开局事件，阶段「初醒」");
ok(life.events[0].kind === "awaken" && life.events[1].kind === "shell", "开局含新生 + 外壳落定");

NL.fromTraining(life, { meta: { rounds: 50, model: "qwen3.8-9b" }, corpus: [
  { q: "你平时怎么待人？", a: "先看对方怎么待比他弱的人。", tag: "处世" },
  { q: "你最看重什么？", a: "欠与还都要说明白。", tag: "分寸" }
] });
ok(life.stats.by_kind.train >= 1, "训练写入亲历：" + (life.stats.by_kind.train || 0) + " 件");

NL.fromDialogue(life, { turn: 12, learned: [
  { turn: 3, topic: "雨", text: "我偏爱雨后的气味", importance: 2 },
  { turn: 8, topic: "账", text: "欠与还都要说明白", importance: 2 }
], change_log: [{ turn: 8, action: "COMMIT", topics: ["账"], reason: "你明说了偏好，我认下这个说法" }] });
ok(life.stats.by_kind.talk >= 1 && life.stats.by_kind.insight >= 2, "对话写入亲历：交谈" +
  (life.stats.by_kind.talk || 0) + " 想通" + (life.stats.by_kind.insight || 0));

const ev = NL.add(life, { kind: "job", title: "上工 · 写台词", detail: "替一出戏写了四句词", impact: 2 });
ok(!!ev && ev.kind === "job", "派工事件可写入");

/* 阶段推进 */
for (let i = 0; i < 10; i++) NL.add(life, { kind: "job", title: "上工第 " + i + " 回", detail: "做事", impact: 2 });
ok(life.stage !== "初醒", "事件累积后阶段推进到「" + life.stage + "」");
ok(life.milestones.length >= 1, "记录了 " + life.milestones.length + " 个转折点");
ok(life.events.some(e => e.kind === "turn"), "阶段推进自动记「转折」事件");

const prompt = NL.toPrompt(life);
ok(prompt.indexOf("新生") >= 0 && prompt.indexOf(life.stage) >= 0, "新生履历可进对话 System");
ok(prompt.indexOf("你自己走过的日子") >= 0, "提示词标明是他自己的经历");

const dup = NL.add(life, { kind: "job", title: "上工第 9 回", detail: "重复", impact: 2 });
ok(dup && life.events.filter(e => e.title === "上工第 9 回").length === 1, "24 小时内同标题不重复记");

const lifeDoc = NL.render(life);
ok(lifeDoc.indexOf("新生履历") >= 0 && lifeDoc.indexOf("阶段进程") >= 0, "履历文档含阶段进程");
ok(NL.summary(life).indexOf(life.stage) >= 0, "摘要含当前阶段");

/* ---------- 3. 角色库 ---------- */
console.log("\n=== 3. 角色库 ===");
const RS = AW.Roster;
ok(/^8\./.test(RS.VERSION) && RS.VERSION >= "8.0.0", "模块版本 " + RS.VERSION + "（v8.4 起支持本机常驻）");
RS.clear();

const item = RS.fromResult(applied, draft, { shell, memory, originality: after, newlife: life, trained: 50, talks: 12 });
ok(item.name === shell.name && item.core.system, "从成果构建条目：" + item.name);
ok(item.shell && item.memory && item.originality && item.newlife, "条目含外壳/记忆/原创度/新生");

const a1 = RS.add(item);
ok(a1.ok && RS.list().length === 1, "入库成功，库内 " + RS.list().length + " 个角色");

const item2 = RS.fromResult(res, draft, { notes: "第二个角色" });
RS.add(item2);
ok(RS.list().length === 2, "可存多个角色：" + RS.list().map(x => x.name).join("、"));

const got = RS.get(item.id);
ok(got && got.name === shell.name, "按 id 取回角色");

const touched = RS.touch(item.id, { kind: "job", title: "上工 · 演对手戏", detail: "与另一角色搭戏", impact: 3 });
ok(touched.ok && RS.get(item.id).stats.uses === 1, "上工计数 +1，履历继续累积");

const card = RS.card(RS.get(item.id));
ok(card.indexOf("角色卡") >= 0 && card.indexOf("外壳") >= 0, "角色卡含外壳与内核");
ok(card.indexOf(shell.role) >= 0, "角色卡含身份职业");
ok(card.indexOf("使用提示") >= 0, "角色卡含使用提示");

const cmp = RS.compare(RS.get(item.id), item2);
ok(cmp.indexOf("角色对比") >= 0 && cmp.indexOf("说话方式差异") >= 0, "角色对比可用");

const exported = RS.exportJSON();
ok(JSON.parse(exported).items.length === 2, "导出 JSON 含 2 个角色");
RS.clear();
ok(RS.list().length === 0, "清空角色库");
const imp = RS.importJSON(exported);
ok(imp.ok && RS.list().length === 2, "导入恢复 " + RS.list().length + " 个角色");

const bad = RS.importJSON("{不是 json");
ok(!bad.ok && bad.note.indexOf("JSON") >= 0, "非法 JSON 有明确报错");

/* ---------- 4. 派工台 ---------- */
console.log("\n=== 4. 派工台（剧团工坊） ===");
const S = AW.Studio;
ok(S.VERSION === "8.5.0", "模块版本 " + S.VERSION);
ok(Object.keys(S.KINDS).length === 5 && S.KINDS.full && S.KINDS.duo, "五种工作：" + Object.keys(S.KINDS).map(k => S.KINDS[k].label).join("/"));

const actor = S.actor(RS.get(item.id));
ok(actor && actor.name === shell.name && actor.core.system, "角色库条目可转演员");
ok(S.actor(res) && S.actor(res).name === res.name, "觉醒结果也可转演员");

const sys = S.actorSystem(actor, "lines");
ok(sys.indexOf("上工纪律") >= 0, "演员 System 含上工纪律");
ok(sys.indexOf("只写他自己说出口的话") >= 0, "写台词任务有格式约束");
ok(sys.indexOf("新生") >= 0, "演员 System 含新生履历");

/* 离线兜底：未连接模型也要出内容 */
const job = await S.run(actor, null, { kind: "lines", brief: "有人当面说你做错了，你如何回应", lines: 4 });
ok(job.output && job.output.length > 20, "无模型时用规则骨架出稿（" + job.output.length + " 字）");
ok(job.engine === "offline" && job.note, "标注了离线兜底");

const job2 = await S.run(actor, null, { kind: "scene", brief: "深夜有人敲门", words: 200 });
ok(job2.output && job2.kind === "scene", "写场景离线兜底可用");

const duoJob = await S.duo(actor, S.actor(item2), null, { brief: "两人为一件旧物起了争执", turns: 4 });
ok(duoJob.lines.length === 4, "对手戏 4 轮往返");
ok(duoJob.lines[0].who === actor.name && duoJob.lines[1].who !== actor.name, "对手戏轮流发言");

const rendered = S.render(job);
ok(rendered.indexOf("写台词") >= 0 && rendered.indexOf("情境") >= 0, "上工记录可渲染");
ok(S.renderAll([job, job2, duoJob]).indexOf("3 次上工") >= 0, "多次上工可合成一份稿");

/* 派工回写新生履历（RS.get 每次返回新副本，须拿稳同一个对象再改）。
   注意用 job2（写场景）：同标题 24 小时内去重，job 的「上工 · 写台词」此前已记过 */
const fixedLife = RS.get(item.id).newlife;
const before2 = fixedLife.events.length;
NL.fromJob(fixedLife, job2);
ok(fixedLife.events.length > before2, "派工可回写新生履历（" + before2 + " → " + fixedLife.events.length + " 件）");
const dupJob = NL.fromJob(fixedLife, job2);
ok(fixedLife.events.length === before2 + 1, "同标题 24 小时内不重复记");

/* ---------- 收尾 ---------- */
console.log("\n" + (fail === 0 ? "✅ v8.0 四模块全部通过" : "❌ 有 " + fail + " 项失败"));
process.exit(fail === 0 ? 0 : 1);

})().catch(e => { console.error("测试崩溃：", e); process.exit(1); });
