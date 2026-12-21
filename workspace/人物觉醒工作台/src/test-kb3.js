/* v6.9 三类知识库回归：手动 / 人物自有 / 外部联网补全 + 线索识别 + 分桶检索 */
global.window = global;
const P = require("path");
["01-data.js", "02-distill.js", "03-awaken.js", "04-chat.js", "06-ollama.js", "07-final.js", "08-kb.js", "09-elements.js"]
  .forEach(f => require(P.join(__dirname, f)));
const AW = global.AW, KB = AW.KB;

const T = [
  "崔东山自幼熟读四书五经，论语孟子倒背如流，先生说他学问根基扎实。",
  "「读书要先拆开再合上。」他把书页抚平，指腹有薄茧。",
  "案上摊着《礼记》与《周易》，他每夜都要背诵一遍，字句记得清楚。",
  "有人问他兵法，他答孙子兵法十二篇，篇篇都拆过。",
  "「先这样吧。」他道，声音不高，把旧碗收进袖中。",
  "巷口有人被冤枉，他先站出去，事后把账目重新记了一遍。",
  "他通晓医术，翻过黄帝内经，识得本草与脉象。",
  "雨后的气味从窗缝里进来，他先静一静，才把话在心里过一遍。",
  "「人情账上，我喜欢清爽。」他低声道，欠与还都要说明白。",
  "琴棋书画里，他独爱古琴，音律宫商都能分辨。"
].join("\n").repeat(8);

let fail = 0;
const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };

console.log("=== 1. 版本与三类桶定义 ===");
ok(AW.VERSION === "8.5.0", "引擎版本 " + AW.VERSION);
ok(KB.VERSION === "8.0.0", "知识库版本 8.0.0");
ok(KB.BUCKETS.manual === "手动添加" && KB.BUCKETS.own === "人物自有" && KB.BUCKETS.external === "外部知识", "三类桶齐全");

console.log("=== 2. 蒸馏 + 人物自有知识库自动入库 ===");
const draft = AW.Distill.distill(T, { work: "旧巷笔记", author: "佚名", character: "崔东山" });
KB.clear();
const seed = KB.seedOwn(draft);
ok(seed.ok && seed.added > 0, "自有知识自动入库 " + (seed.added || 0) + " 段");
let st = KB.stats();
ok(st.byBucket.own.chunks > 0 && st.byBucket.manual.chunks === 0, "自有桶非空、手动桶为空");
ok(KB.search("四书五经", 2, ["own"]).length > 0, "自有桶可检索到原著学问词");

console.log("=== 3. 三桶并存与分桶检索 ===");
const m = KB.ingest("岭南账房讲究一笔一画，欠与还都要落纸，雨季后青石生苔走路要慢半拍。请把这段资料收进手动库。", "手动账房札记", "manual");
ok(m.ok && m.bucket === "manual", "手动写入默认桶正确");
const e = KB.ingest("四书五经指四书与五经，是儒家经典。四书为大学中庸论语孟子，五经为诗书礼易春秋，为古代科举必读。", "四书五经", "external");
ok(e.ok && e.bucket === "external", "外部写入桶正确");
st = KB.stats();
ok(st.byBucket.manual.chunks > 0 && st.byBucket.own.chunks > 0 && st.byBucket.external.chunks > 0, "三桶 simultaneously 非空");
ok(KB.search("四书", 3).some(h => h.bucket === "external"), "全桶检索命中外部知识");
ok(KB.search("四书", 3, ["own"]).every(h => h.bucket === "own"), "限定桶检索只回自有知识");

console.log("=== 4. 分桶注入开关 ===");
KB.setBucketInject("external", false);
ok(KB.chatSearch("四书五经", 3).every(h => h.bucket !== "external"), "关闭外部注入后对话检索不含外部桶");
KB.setBucketInject("external", true);
ok(KB.chatSearch("四书五经", 3).some(h => h.bucket === "external"), "开启后恢复外部桶");

console.log("=== 5. 分桶清空互不干扰 ===");
KB.clear("external");
st = KB.stats();
ok(st.byBucket.external.chunks === 0 && st.byBucket.own.chunks > 0 && st.byBucket.manual.chunks > 0, "只清外部桶，自有与手动保留");

console.log("=== 6. 知识线索识别（如熟知四书五经）===");
const seeds = KB.detectSeeds(draft, T);
const topics = seeds.map(s => s.topic);
ok(topics.indexOf("四书五经") >= 0, "识别到「四书五经」线索");
ok(topics.indexOf("兵法谋略") >= 0 || topics.indexOf("中医中药") >= 0, "识别到其他学问线索：" + topics.join("、"));
ok(seeds.every(s => s.query && s.query.length > 0), "每条线索都带联网检索词");

console.log("=== 7. 外部知识补全入库（去重）===");
const r1 = KB.seedExternal([{ topic: "四书五经", text: "四书五经为儒家核心典籍，四书是大学中庸论语孟子，五经是诗书礼易春秋，历代科举取士的必读之书。", source: "测试" }]);
const r2 = KB.seedExternal([{ topic: "四书五经", text: "四书五经重复内容不应再次入库，这里写一段足够长的替补文本用于验证去重逻辑是否生效。", source: "测试" }]);
ok(r1.added > 0 && r2.added === 0 && r2.skipped === 1, "同主题重复补全被跳过（去重）");

console.log("=== 8. digest 三类分述 ===");
const dg = KB.digest();
ok(dg.indexOf("本来就记得") >= 0 && dg.indexOf("查证过") >= 0 && dg.indexOf("读者给的资料") >= 0, "概览分三类表述");

console.log("=== 9. 导出带桶标记 ===");
const ex = KB.export();
ok(ex.chunks.every(c => !!c.bucket), "导出片段均带 bucket 标记");
ok(ex.stats.byBucket && ex.stats.byBucket.own, "导出统计含分桶");

const res = AW.Awaken.run(draft, { seed: 20261217, traits: 2 });
const chat = AW.Chat.create(res.chat, {});
chat.setKnowledge(KB);
chat.boot();
["你是谁", "你懂什么学问"].forEach(q => chat.send(q));
ok(chat.exportDialogue().turn === 2, "三类知识库接入后对话正常");

console.log(fail ? "\n结果: ❌ " + fail + " 项失败" : "\n结果: ✅ v6.9 三类知识库全部通过");
process.exit(fail ? 1 : 0);
