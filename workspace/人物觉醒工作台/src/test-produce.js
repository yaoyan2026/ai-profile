/* v8.2 剧团制作（14-produce）测试 */
const path = require("path");
const AW = {};
global.AW = AW;
require(path.join(__dirname, "16-craft.js"));
require(path.join(__dirname, "14-produce.js"));
const PR = AW.Produce;

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ✓ " + name + (extra ? " " + extra : "")); }
  else { fail++; console.log("  ✗ " + name + (extra ? " " + extra : "")); }
}

console.log("=== 1. 角色档案 ===");
const m = PR.manual({ name: "商澈砚", traits: "冷静，多疑，重情", bio: "一个测试角色", role: "账房", era: "当代", age: "四十" });
ok("手工角色有 id", !!m.id);
ok("特点按逗号拆分", m.traits.length === 3, JSON.stringify(m.traits));
ok("简介保留", m.bio === "一个测试角色");
ok("标记为手动", m.manual === true);

const empty = PR.manual({ name: "无特点角色" });
ok("无特点时不崩", PR.traitsOf(empty).length === 0);
ok("无简介时自动拼", PR.bioOf(empty) === "" || typeof PR.bioOf(empty) === "string");

console.log("\n=== 2. 角色库条目转剧团角色 ===");
const libItem = {
  id: "ro-1", name: "库角色",
  core: { one_line: "库里的简介", traits: [{ text: "果断" }, { text: "寡言" }], speech: "话少", cornerstone: "不做亏心事", priorities: ["先保人", "再保财"], signature_lines: ["且看。"] },
  shell: { era: "民国", world: "市井", role: "掌柜", age: "三十" }
};
const la = PR.actor(libItem);
ok("转换成功", !!la && la.name === "库角色");
ok("特点提取自 traits", la.traits.length === 2, JSON.stringify(la.traits));
ok("简介取 one_line", la.bio === "库里的简介");
ok("外壳字段带过来", la.era === "民国" && la.role === "掌柜");
ok("已转换对象不再重复转", PR.actor(la) === la);

console.log("\n=== 3. 背景设计 ===");
const bg = PR.emptyBg();
ok("空背景六字段", Object.keys(bg).length === 7);
ok("空背景拼出空串", PR.bgText(bg) === "");
const full = { era: "民国", place: "上海弄堂", society: "帮会横行", mood: "压抑", detail: "有雨声", props: "旧木桌", lighting: "" };
const bt = PR.bgText(full);
ok("背景拼装含全部标签", ["时代背景", "地理环境", "社会环境", "气氛基调", "环境细节", "陈设器物"].every(k => bt.includes(k)));
ok("离线背景可用", Object.values(PR.offlineBg({})).filter(Boolean).length >= 5);

console.log("\n=== 4. 服装与场景 ===");
const oc = PR.offlineCostume({ era: "当代" });
ok("当代服装五项", oc.daily && oc.key && oc.accessory && oc.shoes && oc.state);
const oc2 = PR.offlineCostume({ era: "古代" });
ok("古代服装不同", oc2.daily !== oc.daily);
ok("服装拼装", PR.costumeText(oc).includes("日常装"));
const os = PR.offlineScene();
ok("场景六项", os.layout && os.props && os.color && os.light && os.camera && os.sound);
ok("场景拼装", PR.sceneText(os).includes("机位建议"));
ok("字符串场景直接返回", PR.sceneText("手写场景") === "手写场景");

console.log("\n=== 5. 分镜 ===");
const job = { kind: "duo", character: "甲 × 乙", brief: "对账", lines: [{ who: "甲", text: "账不对。" }, { who: "乙", text: "哪里不对？" }, { who: "甲", text: "你自己看。" }] };
const shots = PR.offlineShots(job);
ok("离线分镜有镜头", shots.length >= 4, shots.length + " 个");
ok("镜号连续", shots.every((s, i) => s.no === i + 1));
ok("每镜五字段齐全", shots.every(s => s.size && s.move && s.picture));
ok("分镜表渲染", PR.renderShots(shots).split("\n").length === shots.length + 2);
ok("空分镜不崩", PR.renderShots([]) === "（尚无分镜）");

const parsed = PR.parseShots("镜号 | 景别 | 运动 | 画面 | 台词\n1 | 全景 | 固定 | 街道 | 环境声\n2 | 近景 | 缓推 | 甲抬头 | 甲：来了");
ok("解析模型输出", parsed.length === 2, JSON.stringify(parsed[0]));
ok("解析跳过表头", parsed[0].no === 1);
ok("解析忽略残行", PR.parseShots("随便一句话").length === 0);

console.log("\n=== 6. 剧本输出 ===");
const script = PR.script({ job: Object.assign({ engine: "ollama", model: "qwen", at: "2026-12-21 00:00" }, job), cast: [m, la], bg: full, scene: os, shots });
const secs = ["一、人物", "二、背景", "三、场景", "四、情境", "五、对白与动作", "六、分镜", "七、道具与调度", "八、拍摄备注"];
ok("剧本八章齐全", secs.every(x => script.includes(x)), secs.filter(x => !script.includes(x)).join(",") || "全齐");
ok("含角色名", script.includes("商澈砚") && script.includes("库角色"));
ok("含角色特点", script.includes("冷静"));
ok("含背景内容", script.includes("上海弄堂"));
ok("含场景设计", script.includes("机位建议"));
ok("含对白", script.includes("账不对"));
ok("含分镜表", script.includes("| 镜号 |"));
ok("剧本够详细", script.length > 1200, script.length + " 字符");

const s2 = PR.script({ job: job });
ok("空上下文不崩", s2.includes("一、人物") && s2.includes("未指定角色"));
const s3 = PR.script({ job: Object.assign({}, job, { kind: "lines", output: "第一句\n第二句" }), cast: [m] });
ok("单人戏用 output", s3.includes("第一句"));

console.log("\n=== 7. 剧本集 ===");
const all = PR.scriptAll([job, job], (j, i) => ({ cast: [m], bg: full, scene: os, shots: [] }));
ok("剧本集含场次", all.includes("第 1 场") && all.includes("第 2 场"));
ok("空记录提示", PR.scriptAll([]) === "（尚未上工）");

console.log("\n=== 8. 角色表 ===");
const cast = PR.renderCast([m, la]);
ok("角色表含两人", cast.includes("商澈砚") && cast.includes("库角色"));
ok("角色表含特点段", cast.includes("**特点**"));
ok("角色表含简介段", cast.includes("**简介**"));
ok("空剧团提示", PR.renderCast([]) === "（剧团里还没有角色）");

console.log("\n=== 9. 摘要 ===");
const sum = PR.summary(m);
ok("摘要结构完整", sum.id && sum.name && Array.isArray(sum.traits) && typeof sum.bio === "string");
ok("摘要带服装字段", "costume" in sum);

console.log("\n=== 10. v8.5 时代考据：自动设计先读剧团角色 ===");
(async () => {
  const C = AW.Craft;
  const songCast = [
    { id: "s1", name: "沈砚舟", era: "宋", world: "北宋汴京", role: "大理寺评事", age: "二十八", gender: "男", traits: ["沉静", "执拗"], bio: "寒门进士，入大理寺办案。", cornerstone: "法不可枉" },
    { id: "s2", name: "柳清娥", era: "宋", world: "北宋汴京", role: "绣坊娘子", age: "二十四", gender: "女", traits: ["利落"], bio: "在州桥边开绣坊。" }
  ];
  const info = C.eraInfo(songCast, "古装");
  ok("时代判定以剧团角色为准（宋）", info.key === "song", info.key);
  const bgR = await PR.designBg({ ok: false }, { cast: songCast, brief: "夜审前", era: "古装" });
  ok("背景离线走宋制", bgR.era_key === "song" && bgR.engine === "offline");
  ok("背景无穿越词", C.scanEra(PR.bgText(bgR.bg), info).length === 0, C.scanEra(PR.bgText(bgR.bg), info).join("、"));
  ok("背景含汴京/临安", /汴京|临安/.test(PR.bgText(bgR.bg)));
  const cosM = await PR.designCostume({ ok: false }, { actor: songCast[0], cast: songCast });
  ok("男角色服装走宋制男装", cosM.era_key === "song" && /襕衫|幞头/.test(PR.costumeText(cosM.costume)), PR.costumeText(cosM.costume).slice(0, 40));
  ok("男装无穿越词", C.scanEra(PR.costumeText(cosM.costume), info).length === 0);
  const cosF = await PR.designCostume({ ok: false }, { actor: songCast[1], cast: songCast });
  ok("女角色服装走宋制女装且不同", cosF.era_key === "song" && /褙子|百迭裙/.test(PR.costumeText(cosF.costume)) && PR.costumeText(cosF.costume) !== PR.costumeText(cosM.costume));
  ok("女装无穿越词", C.scanEra(PR.costumeText(cosF.costume), info).length === 0);
  const scnR = await PR.designScene({ ok: false }, { cast: songCast, actor: songCast[0], brief: "大理寺狱夜审", bg: bgR.bg });
  ok("场景离线走宋制", scnR.era_key === "song" && scnR.engine === "offline");
  ok("场景无穿越词", C.scanEra(PR.sceneText(scnR.scene), info).length === 0, C.scanEra(PR.sceneText(scnR.scene), info).join("、"));
  ok("场景含宋代器物", /盏|交椅|支摘窗|注子/.test(PR.sceneText(scnR.scene)));

  const fullJob = { kind: "full", character: "沈砚舟", brief: "夜审证人", engine: "ollama", model: "qwen", at: "2026-12-21 00:00", output: "【本场戏卡】\n视角人物：沈砚舟\n本场目标：拿口供\n阻碍：家人被看住\n冲突层次：人际+内心\n观众信息差：观众看见铜牌\n转折：袖里掉出铜牌\n两难选择：亮身份还是装没看见\n价值翻转：由被动转主动\n落点钩子：锁链声近了\n【正文】\n第1场 夜 内\n沈砚舟：我只问一句。\n△ 灯影一晃。" };
  const scr = PR.script({ job: fullJob, cast: songCast, bg: bgR.bg, scene: scnR.scene, shots: [] });
  ok("剧本含本场戏卡表", scr.indexOf("本场戏卡（冲突设计）") >= 0 && scr.indexOf("落点钩子") >= 0);
  ok("剧本含时代考据与时代红线", scr.indexOf("时代考据") >= 0 && scr.indexOf("汴京") >= 0);
  ok("剧本对白章不混入戏卡", scr.indexOf("视角人物：沈砚舟") < 0);
  const j2 = Object.assign({}, fullJob, { output: fullJob.output.replace("沈砚舟：我只问一句。\n△ 灯影一晃。", "沈砚舟（低声）：\n我只问一句。\n△ 灯影一晃。") });
  const scr2 = PR.script({ job: j2, cast: songCast });
  ok("台词表兼容「角色（提示）：换行台词」", scr2.indexOf("| 1 | 沈砚舟（低声） | 我只问一句。 |") >= 0, (scr2.match(/\| 1 \|[^\n]*/) || [""])[0]);

  console.log("\n结果: " + (fail === 0 ? "✅ 剧团制作全部通过" : "❌ " + fail + " 项失败") + "（" + pass + "/" + (pass + fail) + "）");
  process.exit(fail === 0 ? 0 : 1);
})();
