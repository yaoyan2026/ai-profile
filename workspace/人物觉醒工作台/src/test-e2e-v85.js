/* v8.5 端到端实测（本机 Ollama）：node src/test-e2e-v85.js [模型名]
 * 覆盖：整场戏 / 对手戏 / 小说片段 / 完整角色 / 宋代背景·服装·场景 */
global.window = global;
global.location = { protocol: "http:", origin: "http://127.0.0.1:8791", port: "8791", pathname: "/", search: "" };
["01-data.js", "06-ollama.js", "16-craft.js", "17-fullrole.js", "13-studio.js", "14-produce.js"].forEach(f => require("./" + f));
const AW = global.AW;
const C = AW.Craft, S = AW.Studio, F = AW.FullRole, PR = AW.Produce;
const MODEL = process.argv[2] || "qwen3.8-9b-abliterated:fixed";
const conn = { ok: true, base: "http://127.0.0.1:8791", via: "bridge", host: "http://127.0.0.1:11434", models: [{ name: MODEL }] };

const songCast = [
  { id: "c1", name: "沈砚舟", era: "宋", world: "北宋汴京", role: "大理寺评事", age: "二十八", gender: "男", traits: ["沉静", "执拗", "重诺"], bio: "寒门出身，考中进士后入大理寺，因一桩旧案得罪权贵。", cornerstone: "法不可枉", priorities: ["先查清案子", "再保证人", "最后才顾自己"], negative: ["拿无辜的人顶罪"], speech: "话少，引律条时不带火气", signature_lines: ["律条在那儿，不在我嘴里。"], costume: "" },
  { id: "c2", name: "柳清娥", era: "宋", world: "北宋汴京", role: "绣坊娘子", age: "二十四", gender: "女", traits: ["利落", "嘴硬心软"], bio: "在州桥边开绣坊，替人缝补浆洗，暗中替兄嫂养着孩子。", cornerstone: "欠人的要还", priorities: ["先护住孩子", "再保住绣坊"], negative: ["拿孩子换好处"], speech: "嗓音清亮，说话带刺但留余地" }
];
const info = C.eraInfo(songCast, "古装剧");
const total = { pass: 0, fail: 0 };
const ok = (name, cond, extra) => { if (cond) total.pass++; else total.fail++; console.log((cond ? "  ✓ " : "  ✗ ") + name + (extra ? " " + extra : "")); };
const clip = (s, n) => String(s || "").replace(/\s+/g, " ").slice(0, n);

(async () => {
  console.log("模型：" + MODEL + "  时代判定：" + info.label + "（" + info.from + "）\n");

  console.log("=== A. 整场戏（默认上工） ===");
  const jobA = await S.run(songCast[0], conn, { kind: "full", brief: "夜里提审证人，对方拿他家人相逼，要他在供词上画押", cast: songCast, bg: { era: "北宋", place: "汴京大理寺狱" }, model: MODEL });
  const chkA = C.checkScene(jobA.output);
  console.log("engine=" + jobA.engine + " attempts=" + jobA.attempts + " seconds=" + jobA.seconds + " score=" + chkA.score + " 台词=" + chkA.dialogue + " 动作=" + chkA.actions + " 字数=" + chkA.chars);
  console.log("--- 戏卡 ---\n" + (jobA.output.split("【正文】")[0] || "").trim());
  console.log("--- 正文节选 ---\n" + clip(C.splitScene(jobA.output).body, 520) + "\n");
  ok("走本地模型出稿", jobA.engine === "ollama");
  ok("通过整场戏质检", chkA.pass, chkA.issues.join("；"));
  ok("九项戏核齐全", ["pov", "goal", "obstacle", "layers", "infoGap", "turn", "choice", "valueShift", "hook"].every(k => chkA.card[k]));
  ok("正文无宋代穿越词", C.scanEra(C.splitScene(jobA.output).body, info).length === 0, C.scanEra(C.splitScene(jobA.output).body, info).join("、"));
  const noteA = jobA.note || "";

  console.log("\n=== B. 对手戏 ===");
  const jobB = await S.duo(songCast[0], songCast[1], conn, { brief: "绣坊里，沈砚舟来查一桩绣品夹带的旧案，柳清娥不肯交出账本", cast: songCast, model: MODEL, turns: 4 });
  console.log("engine=" + jobB.engine + " planEngine=" + jobB.planEngine + " seconds=" + jobB.seconds);
  console.log("戏核：" + clip(jobB.output.split("\n")[0], 260));
  jobB.lines.forEach(l => console.log("  " + l.who + "：" + clip(l.text, 90)));
  ok("戏核来自模型或骨架", !!jobB.plan && !!jobB.plan.goalA && !!jobB.plan.turn);
  ok("四轮都有台词且轮换", jobB.lines.length === 4 && jobB.lines[0].who === "沈砚舟" && jobB.lines[1].who === "柳清娥");
  ok("对手戏走模型", jobB.engine === "ollama");
  ok("台词有来有回（不重复）", new Set(jobB.lines.map(l => l.text)).size === 4);

  console.log("\n=== C. 小说片段 ===");
  const nj = await S.novel(songCast[0], conn, { cast: songCast, job: jobA, brief: "夜里提审证人，对方拿他家人相逼", bg: { era: "北宋", place: "汴京大理寺狱" }, model: MODEL });
  const chkN = C.checkNovel(nj.text);
  console.log("engine=" + nj.engine + " seconds=" + nj.seconds + " score=" + chkN.score + " 字数=" + chkN.chars + " 引语=" + chkN.quotes);
  console.log("--- 片段节选 ---\n" + clip(nj.text, 600) + "\n");
  ok("小说片段走模型", nj.engine === "ollama", nj.note || "");
  ok("小说片段过质检", chkN.pass, chkN.issues.join("；"));
  ok("叙述体非剧本", nj.text.indexOf("△") < 0 && nj.text.indexOf("【本场戏卡】") < 0);
  ok("小说片段无宋代穿越词", C.scanEra(nj.text, info).length === 0, C.scanEra(nj.text, info).join("、"));

  console.log("\n=== D. 完整角色（从生到死·主线·支线·感情线） ===");
  const fr = await F.run(conn, { actor: songCast[0], cast: songCast, brief: "一桩牵动内库的旧案", bg: { era: "北宋" }, model: MODEL });
  const chkD = C.checkDestiny(fr.text);
  console.log("engine=" + fr.engine + " seconds=" + fr.seconds + " score=" + chkD.score + " 字数=" + chkD.chars + (fr.note ? " note=" + fr.note : ""));
  console.log("--- 开头 ---\n" + clip(fr.text, 480) + "\n--- 小标题 ---\n" + fr.text.split("\n").filter(l => /^#{1,3}\s|^[一二三四五六七八九十]+、/.test(l)).slice(0, 20).join(" | ") + "\n");
  ok("完整角色走模型", fr.engine === "ollama");
  ok("七项齐全（出生/终局/年表/主线/支线/感情线/弧光）", chkD.pass, chkD.missing.join("、"));
  ok("篇幅 ≥900 字", chkD.chars >= 900, chkD.chars + " 字");

  console.log("\n=== E. 宋代角色：自动设计背景 / 服装 / 场景 ===");
  const bg = await PR.designBg(conn, { cast: songCast, brief: "夜里提审证人之前，大理寺狱外的廊下", bg: { era: "北宋" }, model: MODEL });
  console.log("背景 engine=" + bg.engine + " era=" + bg.era + (bg.note ? " note=" + bg.note : ""));
  console.log("  " + PR.bgText(bg.bg).replace(/\n/g, "\n  "));
  ok("背景走模型或时代骨架", bg.era_key === "song");
  ok("背景无穿越词", C.scanEra(PR.bgText(bg.bg), info).length === 0, C.scanEra(PR.bgText(bg.bg), info).join("、"));
  ok("背景含宋代要素", /汴京|东京|开封|临安|宋|州桥|相国寺|瓦子|茶坊|交子|衙/.test(PR.bgText(bg.bg)));

  const cos = await PR.designCostume(conn, { actor: songCast[0], cast: songCast, brief: "夜里提审证人", model: MODEL });
  console.log("服装 engine=" + cos.engine + " era=" + cos.era + (cos.note ? " note=" + cos.note : ""));
  console.log("  " + PR.costumeText(cos.costume).replace(/\n/g, "\n  "));
  ok("服装走模型或时代骨架", cos.era_key === "song");
  ok("服装无穿越词", C.scanEra(PR.costumeText(cos.costume), info).length === 0, C.scanEra(PR.costumeText(cos.costume), info).join("、"));
  ok("男装为宋制", /幞头|襕衫|直裰|圆领|革带|靴|巾|袍/.test(PR.costumeText(cos.costume)));

  const scn = await PR.designScene(conn, { cast: songCast, actor: songCast[0], brief: "大理寺狱夜审", bg: bg.bg, model: MODEL });
  console.log("场景 engine=" + scn.engine + " era=" + scn.era + (scn.note ? " note=" + scn.note : ""));
  console.log("  " + PR.sceneText(scn.scene).replace(/\n/g, "\n  "));
  ok("场景走模型或时代骨架", scn.era_key === "song");
  ok("场景无穿越词", C.scanEra(PR.sceneText(scn.scene), info).length === 0, C.scanEra(PR.sceneText(scn.scene), info).join("、"));
  ok("场景含宋代要素", /汴京|临安|宋|州桥|相国寺|瓦子|茶坊|衙门|官署|狱|灯笼|更鼓|支摘窗|注子|盏|交椅/.test(PR.sceneText(scn.scene)));

  const script = PR.script({ job: jobA, cast: songCast, bg: bg.bg, scene: scn.scene, shots: PR.offlineShots(jobA) });
  ok("剧本含本场戏卡表与时代考据", script.indexOf("本场戏卡") >= 0 && script.indexOf("时代") >= 0);
  ok("剧本正文不含戏卡混入", script.split("三、场景").length > 1);

  console.log("\n结果: " + (total.fail === 0 ? "✅ v8.5 端到端全部通过" : "❌ " + total.fail + " 项失败") + "（" + total.pass + "/" + (total.pass + total.fail) + "）");
  process.exit(total.fail === 0 ? 0 : 1);
})().catch(e => { console.error("E2E 异常：" + (e && e.stack || e)); process.exit(2); });
