/* v8.5 创作技法库 / 完整角色 / 时代考据 / 小说片段 离线单测：node src/test-craft.js */
global.window = global;
["16-craft.js", "17-fullrole.js", "13-studio.js"].forEach(f => require("./" + f));
const C = global.AW.Craft;
const F = global.AW.FullRole;
const S = global.AW.Studio;

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ✓ " + name + (extra ? " " + extra : "")); }
  else { fail++; console.log("  ✗ " + name + (extra ? " " + extra : "")); }
}

console.log("=== 1. 技法库与时代考据 ===");
ok("技法库版本 " + C.VERSION, C.VERSION === "8.5.0");
ok("技能文件已安装并登记", C.SOURCE === "skills/剧本小说创作技法/SKILL.md");
ok("时代库九类齐全", Object.keys(C.ERAS).length === 9, Object.keys(C.ERAS).join("/"));
ok("识别宋代文本", C.eraKeyFromText("北宋汴京，官家亲政") === "song");
ok("识别唐代文本", C.eraKeyFromText("长安城，贞观年间") === "tang");

const songCast = [
  { id: "c1", name: "沈砚舟", era: "宋", world: "北宋汴京", role: "大理寺评事", age: "二十八", gender: "男", traits: ["沉静", "执拗", "重诺"], bio: "寒门出身，考中进士后入大理寺，因一桩旧案得罪权贵。", corneristone: "", cornerstone: "法不可枉", priorities: ["先查清案子", "再保证人", "最后才顾自己"], negative: ["拿无辜的人顶罪"], speech: "话少，引律条时不带火气", costume: "" },
  { id: "c2", name: "柳清娥", era: "宋", world: "北宋汴京", role: "绣坊娘子", age: "二十四", gender: "女", traits: ["利落", "嘴硬心软"], bio: "在州桥边开绣坊，替人缝补浆洗，暗中替兄嫂养着孩子。", cornerstone: "欠人的要还", priorities: ["先护住孩子", "再保住绣坊"] }
];
const info = C.eraInfo(songCast, "上海写字楼");
ok("时代以角色为准（忽略情境里的当代词）", info.key === "song" && info.from === "cast", info.key + "/" + info.from);
ok("时代说明含宋代男装", /襕衫|幞头/.test(info.block));
ok("时代说明含宋代称谓", /官人|娘子|官家/.test(info.block));
ok("扫描穿越词命中", C.scanEra("他穿着西装走进银行", info).length >= 2, C.scanEra("他穿着西装走进银行", info).join("、"));
ok("宋制文本无穿越词", C.scanEra("他换了圆领襕衫，戴幞头，从州桥走过，进茶坊要了一盏建窑兔毫盏", info).length === 0);

console.log("\n=== 2. 离线时代模板 ===");
const cm = C.offlineCostume("song", "男");
const cf = C.offlineCostume("song", "女");
ok("宋男装五项齐全", cm.daily && cm.key && cm.accessory && cm.shoes && cm.state);
ok("宋女装五项齐全且与男装不同", cf.daily && cf.daily !== cm.daily);
ok("宋男装无穿越词", C.scanEra(Object.values(cm).join(" "), info).length === 0, Object.values(cm).join(" "));
ok("宋女装无穿越词", C.scanEra(Object.values(cf).join(" "), info).length === 0, Object.values(cf).join(" "));
ok("女装按性别判定", C.genderOf(songCast[1]) === "女" && C.genderOf(songCast[0]) === "男");
const sbg = C.offlineBg("song");
ok("宋背景含汴京/临安", /汴京|临安/.test(Object.values(sbg).join(" ")));
ok("宋背景无穿越词", C.scanEra(Object.values(sbg).join(" "), info).length === 0);
const ssc = C.offlineScene("song");
ok("宋场景无穿越词", C.scanEra(Object.values(ssc).join(" "), info).length === 0, Object.values(ssc).join(" "));
ok("角色摘要含特点与信条", /沉静/.test(C.castDigest(songCast)) && /法不可枉/.test(C.castDigest(songCast)));

console.log("\n=== 3. 戏卡解析与质检 ===");
const goodScene = [
  "【本场戏卡】",
  "视角人物：沈砚舟",
  "本场目标：从证人口中拿到口供",
  "阻碍：证人被对方家人看住，不敢开口",
  "冲突层次：人与人的博弈 + 内心守法的犹疑",
  "观众信息差：观众看见对方已买通狱卒，沈砚舟不知道",
  "转折：证人袖里掉出一枚只有内库才有的铜牌",
  "两难选择：当场亮明身份护人，还是先装作没看见套话",
  "价值翻转：从被牵着走的被动，翻到抓住对方的把柄",
  "落点钩子：门外传来锁链声，沈砚舟把铜牌扣进掌心",
  "【正文】",
  "第1场　大理寺狱　夜　内",
  "人物：沈砚舟、证人",
  "",
  "△ 牢门开了一条缝，潮气扑进来。沈砚舟把灯笼放低。",
  "沈砚舟（压低声音）：我只问一句，你只管答是或不是。",
  "证人（往后缩了缩）：官人，我家里还有三口人。",
  "△ 沈砚舟没再逼近，把灯笼搁在草席边上。",
  "沈砚舟：我知道。所以我才夜里来，不当着他们的面问。",
  "证人：您问了，他们回头还是要问我的。",
  "△ 证人起身让位，袖口里滑出半枚铜牌，落在草上，发出一声闷响。",
  "沈砚舟（目光一顿）：这东西，你从哪得来的？",
  "证人（慌忙去捡）：不是我的，是……是别人塞给我的。",
  "△ 甬道尽头传来锁链拖动的声音，一步步近了。",
  "沈砚舟（把铜牌扣进掌心）：记住，你今晚谁也没见过。"
].join("\n");
const chk = C.checkScene(goodScene);
ok("合格整场戏通过质检", chk.pass, chk.issues.join("；"));
ok("解析出九项戏核", Object.keys(chk.card).length === 9, Object.keys(chk.card).join(","));
ok("正文不含戏卡", C.splitScene(goodScene).body.indexOf("本场目标") < 0);
const badScene = "沈砚舟：你好。\n证人：你好。";
const chkb = C.checkScene(badScene);
ok("缺戏核/台词不足判不过", !chkb.pass && chkb.issues.length >= 3, chkb.issues.join("；"));
const nbScene = goodScene.replace("沈砚舟（压低声音）：我只问一句，你只管答是或不是。", "沈砚舟（压低声音）：\n我只问一句，你只管答是或不是。");
const cnb = C.checkScene(nbScene);
ok("角色（提示）：换行写台词也计入", cnb.pass && cnb.dialogue === chk.dialogue, "台词=" + cnb.dialogue + " issues=" + cnb.issues.join("；"));
const nbShort = goodScene.split("【正文】")[0] + "【正文】\n△ 灯影一晃。\n△ 门开了。\n沈砚舟（低声）：\n只问一句。\n证人：\n不敢说。\n沈砚舟：\n那便罢了。";
ok("换行台词数得清且不足仍判不过", !C.checkScene(nbShort).pass && C.checkScene(nbShort).dialogue === 3, "台词=" + C.checkScene(nbShort).dialogue);

const goodNovel = "## 夜审\n\n" + "牢里的潮气贴着墙根往上爬，沈砚舟把灯笼放低，光照见草席上一只缩起来的手。他先没说话，把带来的两个饼搁在席边。那人抬眼看了看饼，又看了看他。“官人，我家里还有三口人。”沈砚舟把袖口拢好。“我知道，所以我才夜里来。”\n\n那人终于伸手去拿饼，袖子一滑，半枚铜牌落在草上。“这不是我的。”他慌忙去捡。沈砚舟先一步按住他的手，掌心一沉，只听甬道尽头锁链声一步近似一步。".repeat(3);
ok("小说片段质检通过", C.checkNovel(goodNovel).pass);
ok("剧本格式不能当小说片段", !C.checkNovel(goodScene).pass, C.checkNovel(goodScene).issues.join("；"));

console.log("\n=== 3.5 对手戏戏核解析（兼容冒号后换行/编号续写/带括号） ===");
const rawPlan = [
  "标题：绣骨",
  "目标A（沈砚舟）：拿到绣坊底账，查出被顶罪者的下落。",
  "目标B：守住账本与藏在暗格里的孩子。",
  "阻碍：",
  "1. 柳清娥以账本烧了为由拖延。",
  "2. 沈砚舟拿出绣品针脚与死者伤口吻合的证据。",
  "冲突层次：外部（搜与拒）→ 人际（证与辩）→ 内心（义与家）",
  "信息差：观众知道孩子藏在地窖，沈砚舟不知道。",
  "转折：从绣品夹层抽出死者血书，真凶浮出水面。",
  "两难选择：交账本救孩子但毁绣坊，还是死守秘密。",
  "价值翻转：沈砚舟从查案者转变为证人。",
  "落点钩子：沈砚舟把血书拍在桌上：“你自己选。”",
  "节拍 1：", "柳清娥先拖延，沈砚舟不接招。",
  "节拍2：沈砚舟换招，以针脚逼问。",
  "节拍3：柳清娥失口提到孩子，露了底。",
  "节拍4：", "沈砚舟逼她当场表态。"
].join("\n");
const pp = S.parsePlan(rawPlan);
ok("解析标题与双方目标", pp.title === "绣骨" && /底账/.test(pp.goalA) && /孩子/.test(pp.goalB), pp.title);
ok("冒号后换行的阻碍被续写捕获", /拖延/.test(pp.obstacle || "") && /针脚/.test(pp.obstacle || ""), (pp.obstacle || "").slice(0, 40));
ok("其余戏核齐全", !!(pp.layers && pp.infoGap && pp.turn && pp.choice && pp.valueShift && pp.hook));
ok("节拍 1 与换行节拍都能解析出 4 拍", pp.beats.length === 4, pp.beats.length + " 拍：" + pp.beats.map(b => b.slice(0, 12)).join(" / "));

console.log("\n=== 4. 派工台整场戏与小说片段（离线兜底） ===");
(async () => {
  const job = await S.run(songCast[0], { ok: false }, { kind: "full", brief: "夜审证人，对方拿家人相逼", cast: songCast });
  ok("整场戏默认走完整剧情", job.engine === "offline" && /【本场戏卡】/.test(job.output) && /【正文】/.test(job.output));
  const jc = C.checkScene(job.output);
  ok("离线整场戏也过质检", jc.pass, jc.issues.join("；"));
  ok("离线整场戏带九项戏核", ["pov", "goal", "obstacle", "layers", "infoGap", "turn", "choice", "valueShift", "hook"].every(k => jc.card[k]));
  ok("整场戏带落点钩子", !!job.sceneCard && !!job.sceneCard.hook);
  const jin = S.offlineFull({ name: "无档案的人" }, "讨一笔旧账");
  ok("空档案角色也能出整场戏", C.checkScene(jin).pass, C.checkScene(jin).issues.join("；"));

  const nj = await S.novel(songCast[0], { ok: false }, { cast: songCast, job, brief: "夜审证人", bg: { place: "汴京大理寺狱" } });
  ok("小说片段引擎离线可用", nj.ok && nj.engine === "offline" && /小说片段/.test(nj.title));
  ok("小说片段过质检", C.checkNovel(nj.text).pass, (C.checkNovel(nj.text).issues || []).join("；") + " len=" + nj.text.length);
  ok("小说片段是叙述体（无戏卡无△）", nj.text.indexOf("【本场戏卡】") < 0 && nj.text.indexOf("△") < 0);
  ok("离线小说片段符合宋代考据", C.scanEra(nj.text, info).length === 0, C.scanEra(nj.text, info).join("、"));

  console.log("\n=== 5. 完整角色一生推演（离线） ===");
  const fr = await F.run({ ok: false }, { actor: songCast[0], cast: songCast, brief: "一桩旧案" });
  ok("完整角色推演返回", fr.ok && fr.name === "沈砚舟" && fr.engine === "offline");
  const fd = C.checkDestiny(fr.text);
  ok("完整角色含出生/死亡/年表/主线/支线/感情线/弧光", fd.pass, fd.missing.join("、") || "全齐");
  ok("完整角色篇幅够长", fd.chars >= 900, fd.chars + " 字");
  ok("结合了角色特点、信条与经历", /沉静/.test(fr.text) && /法不可枉/.test(fr.text) && /大理寺|寒门/.test(fr.text));
  ok("完整角色带时代红线", /时代红线/.test(fr.text) && /宋/.test(fr.text));
  ok("离线完整角色不含穿越词（对照宋代考据）", C.scanEra(fr.text, info).filter(w => !/小姐|大人|老爷/.test(w)).length === 0, C.scanEra(fr.text, info).join("、"));
  ok("另一角色文本不同", F.offline(songCast[1], {}) !== fr.text && /柳清娥/.test(F.offline(songCast[1], {})));

  console.log("\n结果: " + (fail === 0 ? "✅ v8.5 创作技法库全部通过" : "❌ " + fail + " 项失败") + "（" + pass + "/" + (pass + fail) + "）");
  process.exit(fail === 0 ? 0 : 1);
})();
