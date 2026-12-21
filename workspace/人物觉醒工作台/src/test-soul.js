/* v8.3 灵魂重建与丰满化回归自检
 * 目的：验证不同角色不再共用同一套灵魂模板；真实证据进入语言指纹/价值观/
 * 心理/人生/意图；去标识化；残缺原著可自动补齐。 */
global.window = global;
require("./01-data.js");
require("./02-distill.js");
require("./15-soul.js");
const AW = global.AW, D = AW.Distill, S = AW.Soul;

let fail = 0;
const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };

const A = [
  "「先这样吧。」沈砚道，声音不高，句尾往下沉。",
  "「我且记着。」他笑了一下，把账册抚平。",
  "账册摊在案上，算盘拨得清响。规矩就是规矩，分寸不能乱。",
  "「账要清楚，欠与还都说明白。」他低声道，「良心比银子重。」",
  "沈砚在廊下站了一会儿，手里攥着那本旧账册。",
  "巷口有人被冤枉，沈砚先站了出去，事后却不肯让人道谢。",
  "「分寸要紧。」他把砚台推到一边，垂目不语。",
  "廊下的风一过，沈砚把袖口掖了掖，又低了头。",
  "「我且记着。」他重复了一遍。",
  "「先这样吧。」沈砚把算盘合上。",
  "欠与还都要清爽，这是分寸，也是规矩。"
].join("\n").repeat(8);

const B = [
  "「怕什么？」燕回把刀往肩上一扛，「砍了便是！」",
  "「痛快！」她笑着，把酒壶往桌上一顿。",
  "「义气这两个字，比命重。」燕回仰头灌了一口酒。",
  "她骑马立在营帐外，风把披风吹得猎猎响，刀鞘上有一点旧疤。",
  "谁要欺负弱小的，燕回第一个不答应；答应过的事从不含糊。",
  "「答应陪你了，就是答应了。」她把刀往地上一插，笑得很野。",
  "「痛快！」燕回又喊了一声，把酒壶扔给身边的人。",
  "营帐前火堆噼啪响，她盘腿坐着，一口酒一口肉。",
  "「怕什么？」她挑眉，「有我在，砍了便是！」",
  "风沙里，燕回把披风一裹，长刀背在身后，大步往前走。"
].join("\n").repeat(8);

const shortC = "陆九在城里做小买卖，话不多。";

console.log("=== 1. 蒸馏 + 灵魂重建 ===");
const dA = D.distill(A, { work: "甲故事", character: "沈砚" });
const dB = D.distill(B, { work: "乙故事", character: "燕回" });
const dS = D.distill(shortC, { work: "残缺", character: "陆九" });

ok(!!dA.soul && !!dB.soul, "蒸馏输出含 soul 报告");
ok(dA.soul.speech_source === "原文对白", "沈砚语言指纹来自原文对白");
ok(dB.soul.speech_source === "原文对白", "燕回语言指纹来自原文对白");
ok(dS.soul.filled_count > 0, "残缺原著触发补齐（" + dS.soul.filled_count + " 处）");

console.log("=== 2. 不同角色不再同魂 ===");
ok(dA.profile.speech !== dB.profile.speech, "语言指纹不同");
console.log("    沈砚：" + dA.profile.speech.slice(0, 60));
console.log("    燕回：" + dB.profile.speech.slice(0, 60));
ok(JSON.stringify(dA.profile.priorities) !== JSON.stringify(dB.profile.priorities), "决策优先级不同");
ok(dA.profile.priorities[0].indexOf("账") >= 0 || dA.profile.priorities[0].indexOf("分寸") >= 0, "沈砚优先级落在原文价值观：" + dA.profile.priorities[0].slice(0, 30));
console.log("    燕回优先级[0]：" + dB.profile.priorities[0].slice(0, 40));
ok(dA.profile.psych.lie !== dB.profile.psych.lie, "Lie 不同");
ok(dA.profile.signature_lines.join("|") !== dB.profile.signature_lines.join("|"), "口头禅不同");

console.log("=== 3. 原文证据确实进入成果 ===");
ok(dA.profile.signature_lines.some(x => x.indexOf("我且记着") >= 0 || x.indexOf("先这样吧") >= 0), "沈砚口头禅取自原文重复台词");
ok(dA.profile.priorities.some(x => x.indexOf("原文里见") >= 0), "沈砚优先级引用原文证据");
ok(dA.soul.voice_from_source >= 3, "沈砚统计到对白 " + dA.soul.voice_from_source + " 句");
ok(dA.life.nuclear_episodes.some(e => /沈砚|账|廊|案|算/ .test(e.text)), "沈砚核心场景取自原文");
ok(dA.appearance.dimensions["衣着"] || dA.appearance.dimensions["手"], "十二维正文非空");
ok(JSON.stringify(dA.appearance.dimensions) !== JSON.stringify(dB.appearance.dimensions), "两人外貌十二维不同");
ok(JSON.stringify(dA.appearance.distinct_marks) !== JSON.stringify(dB.appearance.distinct_marks), "两人独特记号不同");

console.log("=== 4. 去标识化：角色名不出现在灵魂文本 ===");
function soulText(d) {
  const p = d.profile;
  return [p.speech, p.priorities.join("|"), p.relations, p.emotion_body, p.knowledge, p.one_line,
    p.identity_core, p.psych.lie, p.psych.truth, p.psych.ghost, p.psych.flaw,
    p.signature_lines.join("|"), p.grounding && JSON.stringify(p.grounding)].join("\n")
    + JSON.stringify(d.life) + JSON.stringify(d.intents) + JSON.stringify(d.appearance.dimensions);
}
ok(soulText(dA).indexOf("沈砚") < 0, "沈砚名未进入灵魂文本");
ok(soulText(dB).indexOf("燕回") < 0, "燕回名未进入灵魂文本");

console.log("=== 5. 残缺原著自动补齐 ===");
ok(!!dS.profile.speech && dS.profile.speech.length > 10, "残缺角色仍有说话方式（补齐）：" + dS.profile.speech.slice(0, 30));
ok(dS.profile.priorities.length === 5, "残缺角色补齐 5 条决策优先级");
ok(dS.life.stages.length === 5 && dS.life.nuclear_episodes.length === 4, "残缺角色补齐人生五期与 4 个核心场景");
ok(!!dS.profile.psych.lie && !!dS.profile.psych.flaw, "残缺角色补齐心理与缺陷");
ok(dS.intents.length >= 18, "残缺角色仍有完整意图回复");

console.log("=== 6. 觉醒链路仍通过门禁 ===");
require("./03-awaken.js");
require("./04-chat.js");
const resA = AW.Awaken.run(dA, { seed: 20261221 });
ok(resA.gates.pass, "沈砚觉醒门禁通过" + (resA.gates.errors.length ? "：" + resA.gates.errors.join("；") : ""));
ok(resA.docs.biography.indexOf("沈砚") < 0, "小传不含原著角色名");
ok(resA.docs.character.length > 500, "性格文档非空（" + resA.docs.character.length + " 字）");
const resB = AW.Awaken.run(dB, { seed: 20261222 });
ok(resB.gates.pass, "燕回觉醒门禁通过" + (resB.gates.errors.length ? "：" + resB.gates.errors.join("；") : ""));
ok(resA.chat.system !== resB.chat.system, "两人系统提示词不同");
ok(resA.docs.biography !== resB.docs.biography, "两人小传不同");

console.log("");
if (fail === 0) console.log("结果: ✅ 灵魂重建与丰满化全部通过");
else console.log("结果: ❌ 失败 " + fail + " 项");
process.exit(fail ? 1 : 0);
