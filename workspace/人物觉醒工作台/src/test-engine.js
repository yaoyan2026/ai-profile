/* 引擎离线单测（Node）：node src/test-engine.js */
global.window = global;
["01-data.js", "02-distill.js", "03-awaken.js", "04-chat.js"].forEach(f => require("./" + f));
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

console.log("=== 1. 蒸馏 ===");
const d = AW.Distill.distill(T, { work: "旧巷笔记", author: "佚名", character: "崔东山" });
console.log("  证据卡", d.cards.length, "六层", [...new Set(d.cards.map(x => x.layer))].join("/"),
  "级别", JSON.stringify(d.extraction.levels), "标识", d.identity_markers.length);
ok(d.cards.length >= 30, "证据卡覆盖六层三十维族");
ok(AW.LAYERS.every(l => d.cards.some(c => c.layer === l.id)), "六层全覆盖");
ok(d.cards.every(c => c.evidence.length <= 90), "引用 ≤90 字");
ok(d.gates.pass, "G1 抽取门禁通过：" + JSON.stringify(d.gates.errors));
ok(d.life.stages.length === 5, "人生五期齐备");
ok(d.life.original_echo.length > 0, "原著呼应索引非空：" + d.life.original_echo.length);
const md = AW.Distill.render(d);
ok(md.length > 4000 && md.includes("证据卡"), "可读成果渲染 " + md.length + " 字");

console.log("=== 2. 觉醒 ===");
for (const seed of [20261217, 777, 4242]) {
  const r = AW.Awaken.run(d, { seed, traits: 2 });
  console.log("  seed", seed, "→", r.name, "| traits", r.traits.map(t => t.id).join(","),
    "| 相似", r.appearance.ratio.toFixed(3), "| 小传", r.docs.biography.length,
    "| 提示词 zh/en", r.appearance.image_prompt.zh.length + "/" + r.appearance.image_prompt.en.length);
  ok(r.gates.pass, "门禁全通过：" + JSON.stringify(r.gates.errors));
  ok(r.gates.identity_hits.length === 0, "G3-6 身份残留 0");
  ok(!d.identity_markers.some(m => m && (r.docs.biography + r.docs.life + r.system).includes(m)), "四类文本无源身份");
  ok(AW.V5_AI_CLICHES.every(w => !(r.appearance.portrait_text + r.appearance.image_prompt.zh + r.appearance.image_prompt.en).includes(w)), "去 AI 化反模式词 0");
  ok(r.docs.biography.length >= 1000, "小传 ≥1000 字");
  ok(AW.BIO_SECTIONS.every(s => r.docs.biography.includes(s)), "小传十节齐");
  ok(r.system.includes("人生经历") && r.system.includes("原著呼应"), "System Prompt 含人生经历与原著呼应");
  ok(r.chat.proactive.length >= 8, "主动提问池 " + r.chat.proactive.length + " 条");
  ok(r.echoes.length > 0, "原著呼应可用短句 " + r.echoes.length + " 条");
  ok(Object.keys(r.docs).length === 4, "四类成果齐备");
  if (seed === 20261217) global.__R = r;
}
const names = [20261217, 777, 4242].map(s => AW.Awaken.run(d, { seed: s, traits: 2 }).name);
ok(new Set(names).size === 3, "不同 seed 分化不同姓名：" + names.join("/"));

console.log("=== 3. 对话 / 主动提问 / 成长 ===");
const r = global.__R;
const msgs = [], syss = [];
const chat = AW.Chat.create(r.chat, { addMsg: (w, b, h) => msgs.push({ w, b, h }),
  addSys: t => syss.push(t), clearLog: () => {}, toast: () => {}, updateUI: () => {}, onProactive: q => syss.push("PRO:" + q.tag) });
chat.boot();
const qs = ["你是谁？", "说说你小时候", "你长什么样？", "你为什么不顺着我说？", "我偏爱雨后的气味，记住", "你这一生怎么过的？", "往后打算怎么过？"];
(async () => {
  for (const q of qs) { const rep = await chat.send(q); console.log("  问:", q, "→ [", rep.intent || "online", "stage", rep.stage, "]", String(rep.body).slice(0, 60)); }
  ok(msgs.length >= 16, "对话消息数 " + msgs.length);
  ok(msgs.some(m => m.w === "ds" && m.h), "心声随阶段出现");
  const pq = chat.askNow(true);
  ok(!!pq && msgs[msgs.length - 1].w === "ds", "主动提问显示在对话栏：" + (pq ? pq.text : "—"));
  ok(syss.some(s => s.startsWith("【") && s.includes("主动提问")), "主动提问带标签与依据");
  const g = chat.growthSnapshot();
  ok(g.change_log.length >= qs.length, "成长日志 " + g.change_log.length + " 条");
  ok(g.change_log.every(x => x.reason), "每条变更皆有因由");
  ok(g.change_log.some(x => x.action === "COMMIT"), "门控 COMMIT 生效");
  ok(syss.some(s => s.includes("迷宫中心")), "迷宫中心标记");
  ok(syss.some(s => s.includes("成长记")), "成长记入对话栏");
  chat.reset();
  ok(chat.state.turn === 0 && chat.state.learned.length === 0, "回滚清 L3");
  ok(chat.growthSnapshot().life_stages.length === 5, "回滚不清 L2（这一生仍在）");
  console.log("\n结果:", fail ? "❌ 失败 " + fail + " 项" : "✅ 全部通过");
  process.exit(fail ? 1 : 0);
})();
