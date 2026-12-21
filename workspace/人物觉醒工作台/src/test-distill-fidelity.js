/* v6.9 蒸馏精细度 + 大输入回归自检 */
global.window = global;
require("./01-data.js");
require("./02-distill.js");
const AW = global.AW, D = AW.Distill;

let fail = 0;
const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };

const T = [
  "旧巷的雨下到第三日，廊下的青石被洗得发亮。少年把一只旧碗收进袖中，抬头看了看窗，又低下眼去。",
  "「先这样吧。」他道，声音不高，句尾往下沉。",
  "先生说过，读书要先拆开再合上，他记了许多年。案上摊着一册旧书，边角磨圆，用一根旧绳系着。",
  "「我且记着。」他笑了一下，把书页抚平，指腹有薄茧，右手拇指侧面一道旧口子。",
  "有人问起他的来历，他垂目，把手里的小物件转半圈，半晌才答：「没有别的，从廊下过来的。」",
  "雨后的气味从窗缝里进来，他先静一静，把话在心里过一遍再出口。",
  "巷口有人被冤枉，他先站了出去，事后却不肯让人道谢，只把账目重新记了一遍，写得清清楚楚。",
  "「人情账上，我喜欢清爽。」他低声道，「欠与还都要说明白，不让人替我担代价。」"
].join("\n").repeat(8);

console.log("=== 1. 引号内断句修复（对白不再被拆散）===");
const sents = D.util.sentences(T);
ok(sents.some(s => s.indexOf("「先这样吧。」") >= 0 && s.indexOf("道") >= 0), "「先这样吧。」他道 保持同句");
ok(!sents.some(s => s.trim() === "「先这样吧。" || s.trim() === "」他道，声音不高，句尾往下沉。"), "无被拆散的半句");

console.log("=== 2. 角色口吻从原文提取 ===");
const d = D.distill(T, { work: "旧巷笔记", author: "佚名", character: "少年" });
ok(d.extraction.stats.quotes >= 8, "对白提取 " + d.extraction.stats.quotes + " 条");
ok(d.profile.signature_lines.some(x => x.indexOf("先这样吧") >= 0 || x.indexOf("我且记着") >= 0), "口头禅取自原文真实台词");
const d2 = d.cards.find(c => c.dim === "D2");
ok(d2.evidence.indexOf("「") >= 0, "D2 证据卡引用真实对白：" + d2.evidence.slice(0, 24));
ok(d.profile.real_detail && d.profile.real_detail.voice.length > 0, "真实原句细节池非空 " + (d.profile.real_detail.voice || []).length);
ok(d.extraction.detail && d.extraction.detail.voice.length > 0, "细节池进入蒸馏稿 extraction");

console.log("=== 3. 大输入上限与采样（不崩溃）===");
ok(AW.SAMPLE_LIMIT === 3000000, "采样上限 300 万字");
ok(D.SAMPLE_LIMIT() === 3000000, "引擎暴露上限");
// 构造超过 300 万字上限的文本，验证触发采样且仍流畅
let big = "";
while (big.length < AW.SAMPLE_LIMIT + 200000) big += T + "\n";
const t0 = Date.now();
const db = D.distill(big, { work: "大书", character: "少年" });
const ms = Date.now() - t0;
ok(ms < 3000, "超长文本蒸馏 " + big.length + " 字耗时 " + ms + "ms（<3000ms）");
ok(db.meta.sampled === true, "超长文本自动采样（analyzed " + db.meta.analyzed_chars + "）");
ok(db.gates.pass, "超长文本蒸馏稿门禁通过");

console.log(fail ? "\n结果: ❌ " + fail + " 项失败" : "\n结果: ✅ 蒸馏精细度与大输入全部通过");
process.exit(fail ? 1 : 0);
