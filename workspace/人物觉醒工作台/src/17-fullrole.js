/* ============================================================
 * 人物觉醒工作台 v8.5 · 17 完整角色推演（AW.FullRole）
 *
 * 需求：给一个完整角色时，结合“整个新人物的特点 + 经历”，
 * 预测并输出一个从生到死、含主线 / 支线 / 感情线的完整角色。
 *   - 走本地大模型（AW.Ollama），带质检与修复重写
 *   - 未连接 / 连续不过关时，用按角色字段推导的详细骨架兜底
 *   - 时代考据与角色红线自动带上
 * ============================================================ */
(function (root) {
  "use strict";
  const AW = root.AW || (root.AW = {});
  const F = AW.FullRole = {};
  F.VERSION = "8.5.0";

  const C = AW.Craft || null;
  const arr = x => Array.isArray(x) ? x : [];
  const clip = (s, n) => { s = String(s == null ? "" : s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };

  function fields(a) {
    if (C && C.fieldsOf) return C.fieldsOf(a);
    a = a || {};
    const core = a.core || {};
    return {
      name: a.name || "未定名", traits: arr(a.traits).length ? arr(a.traits) : arr(core.traits).map(t => typeof t === "string" ? t : t && t.text).filter(Boolean),
      bio: a.bio || core.one_line || "", role: a.role || (a.shell && a.shell.role) || "",
      age: a.age || (a.shell && a.shell.age) || "", era: a.era || (a.shell && a.shell.era) || "",
      world: a.world || (a.shell && a.shell.world) || "", speech: a.speech || core.speech || "",
      cornerstone: a.cornerstone || core.cornerstone || "", priorities: arr(a.priorities).length ? arr(a.priorities) : arr(core.priorities),
      negative: arr(a.negative).length ? arr(a.negative) : arr(core.negative),
      signature: arr(a.signature_lines).length ? arr(a.signature_lines) : arr(core.signature_lines), costume: a.costume || "", persona: "", newlife: a.newlife || null
    };
  }

  function ageNum(a) {
    const m = String(a.age || "").match(/\d+/);
    if (m) return Number(m[0]);
    if (/幼|童/.test(a.age || "")) return 10;
    if (/少年/.test(a.age || "")) return 16;
    if (/青年/.test(a.age || "")) return 25;
    if (/中年/.test(a.age || "")) return 40;
    if (/暮|老/.test(a.age || "")) return 62;
    return 28;
  }

  F.system = function (actor) {
    return C ? C.destinySystem(actor) : "你是人物命运架构师，请推演角色从生到死的一生、主线、支线与感情线。";
  };

  F.ask = function (actor, ctx) {
    return C ? C.destinyAsk(actor, ctx) : "请输出角色从出生到死亡的年表、主线、支线、感情线和人物弧光。";
  };

  F.validate = function (text) {
    return C ? C.checkDestiny(text) : { pass: String(text || "").length > 600, score: 60, issues: [], chars: String(text || "").length };
  };

  F.repair = function (text, check) {
    return C ? C.destinyRepair(text, check) : "上一稿不完整，请补齐从出生到死亡、主线、支线、感情线。";
  };

  /* ---------- 离线详细骨架（按角色字段推导，绝不写通用模板） ---------- */
  F.offline = function (actor, ctx) {
    ctx = ctx || {};
    const f = fields(actor);
    const name = f.name || "这个人";
    const traits = f.traits.length ? f.traits : ["沉得住气", "心里有一杆秤", "不轻易求人"];
    const t0 = traits[0], t1 = traits[1] || traits[0], t2 = traits[2] || traits[0];
    const pri = f.priorities.length ? f.priorities : ["先保住眼前人", "再守住自己的分寸", "最后才顾自己"];
    const neg = f.negative.length ? f.negative : ["拿别人当垫脚石", "当面说软话背后使坏"];
    const corner = f.cornerstone || "答应的事要算数";
    const role = f.role || "一个靠手上本事吃饭的普通人";
    const place = f.world || f.era || "他从小长大的那条街";
    const startAge = ageNum(f);
    const deathAge = Math.max(58, startAge + 34);
    const life = f.newlife;
    let fact = "";
    if (life && arr(life.events).length) {
      fact = "；".repeat(0) + arr(life.events).slice(-3).map(e => e.title || "").filter(Boolean).join("、");
    }
    const bio = f.bio ? "他/她的来处是：" + clip(f.bio, 140) : "出身寻常，早年失去过一样最要紧的东西，从此学会把话咽回去";
    const speech = f.speech ? "说话" + clip(f.speech, 50) : "话不多，句短，越急越慢";
    const L = [];
    L.push("# 《" + name + "》完整角色一生推演（规则骨架）");
    L.push("");
    L.push("> 说明：本地模型未连接或模型稿未过质检，以下按「" + name + "」的特点、取舍顺序、底线与经历推演，可直接改写；接上模型后可重新点「预测完整角色」生成模型版。");
    L.push("");
    L.push("## 一、人物定盘");
    L.push("- **性情底色**：" + traits.join("、") + "；遇事先" + clip(pri[0], 18) + "。");
    L.push("- **表层想要**：在" + clip(place, 20) + "站稳脚跟，把" + (f.role ? "「" + f.role + "」" : "自己这一摊事") + "做成，让轻看他的人闭嘴。");
    L.push("- **深层需要**：证明自己不是多余的人——不是赢过谁，而是有一个人愿意在没人替他说话时站在他这边。");
    L.push("- **最大恐惧**：被最信任的人当成可以随手牺牲的那一个；也怕自己有一天变成当初最厌恶的那种人。");
    L.push("- **致命缺陷**：" + t0 + "过了头——该低头时不低头，该开口时偏要自己扛，代价常常落在最亲近的人身上。");
    L.push("- **信条**：「" + corner + "」。");
    L.push("- **取舍顺序**：" + pri.slice(0, 5).join(" → ") + "。");
    L.push("- **绝不会做**：" + neg.slice(0, 4).join("；") + "。");
    L.push("- **说话方式**：" + speech + (f.signature.length ? "；常挂嘴边：" + f.signature.slice(0, 3).map(x => "「" + clip(x, 24) + "」").join(" ") : "。"));
    if (fact) L.push("- **已经历过的节点**：" + fact + "（这些事已经改变了他/她看人的方式）");
    L.push("");
    L.push("## 二、从生到死（一生年表）");
    L.push("- **0 岁 · 出生**：出生在" + clip(place, 24) + "一个普通人家。出生那年家里正逢变故，母亲说这孩子生下来不哭，只睁着眼看人。");
    L.push("- **6 岁 · 幼年**：第一次明白「" + clip(corner, 20) + "」不是一句好听话，而是家里吃亏也不肯改的规矩。他/她学会了看人脸色，也学会了把想要的东西藏起来。");
    L.push("- **14 岁 · 少年**：家中出事（或生意败落 / 亲人离散 / 被逐出师门），他/她第一次用自己的方式顶上去，结果是" + (neg[0] ? "守住了「不做" + clip(neg[0], 12) + "」" : "守住了底线") + "，却失去了原本安稳的退路。初性情由此定型。");
    L.push("- **" + startAge + " 岁 · 青年（主线开始）**：以「" + clip(role, 18) + "」身份进入" + clip(place, 16) + "，卷入一件" + clip(ctx.brief || "别人都不愿沾手", 24) + "的事。他/她本想只做好分内事，却因为" + t1 + "被推到明面上。");
    L.push("- **" + (startAge + 9) + " 岁 · 中年（中点与低谷）**：第一次赢得像样的局面，但赢得不干净——" + clip(pri[0], 16) + "的代价是得罪了更强的一方。最信任的同伴因他/她的一次沉默离开；他/她独自扛下，却发现" + t0 + "并不能解决所有事。");
    L.push("- **" + (startAge + 22) + " 岁 · 暮年（终极考验）**：旧敌以最亲近之人的安危相逼，逼他/她在「" + clip(corner, 18) + "」与「让对方活下来」之间选。他/她最终选了自己一辈子信的那条路，代价由自己承担。");
    L.push("- **" + deathAge + " 岁 · 终局/死亡**：多年后旧伤复发（或在一场护人的选择里耗尽自己），于冬夜离世。死前最后一个动作，是把当年那件未了的事托付给后辈；" + (neg[0] ? "终生没做「" + clip(neg[0], 14) + "」。" : "未改其志。"));
    L.push("");
    L.push("## 三、主线");
    L.push("**目标**：从只想守住自己一亩三分地，到必须查清 / 撑起那件压在众人头上的事。");
    L.push("**阻碍**：既得利者不断换招打压——先断生路，再夺名声，最后拿亲近之人做筹码；每一次反击都让代价更高。");
    L.push("**中点**：他/她第一次赢了台面上的较量，却发现真正的对手站在自己人身后；" + t1 + "让他/她选择继续查，而不是见好就收。");
    L.push("**低谷**：同伴离散、证据被毁、自己也被扣上最不堪的罪名；他/她一度想退回做回" + clip(role, 12) + "，但「" + clip(corner, 18) + "」让他/她留下。");
    L.push("**高潮**：在所有人劝他/她低头时，他/她把最后一份证据摆到明面，选择保住人而不是保住自己；局面翻转，但他/她失去最想留住的那段关系。");
    L.push("**结局**：事情落定，旧规矩松动了一角；他/她没有成为大人物，只把那份活计和规矩交给后来人。");
    L.push("");
    L.push("## 四、支线");
    L.push("### 支线一：旧友/同门线（映照「本能与底线」）");
    L.push("起：旧友带着一身麻烦投奔，他/她念旧收留；承：旧友为了活命劝他/她做违心的事，正撞上「" + clip(neg[0] || "底线", 14) + "」；转：旧友倒戈（或替他/她挡下一劫）；收：两人分道却各自守住了一点东西，旧友的结局反照出他/她「不低头」的代价与价值。");
    L.push("### 支线二：对手/上位者线（映照「如果换一条路」）");
    L.push("起：对方以「识时务」为名拉拢；承：两人互相利用、彼此试探；转：对方露出与他/她同样的恐惧，只是选了相反的路；收：对方败在自己最得意的那一步上，他/她却在胜利里看见自己差点成为的样子。");
    L.push("");
    L.push("## 五、感情线");
    L.push("- **相遇**：对方是唯一不按他/她身份看人的人，先看见他/她的" + t2 + "，而不是他/她的用处。");
    L.push("- **升温**：两人在共同扛事里生出默契；他/她话少，对方却听得懂那半句没说完的。");
    L.push("- **误会/危机**：他/她为了护人选择隐瞒，对方以为被当成外人；" + clip(pri[0], 14) + "成了两人之间最伤人的那句话。");
    L.push("- **考验**：主线低谷时，对方被当成筹码；他/她必须在「让对方走」与「把对方拉进更深的险」之间选，最后选了前者，独自承担。");
    L.push("- **落定或遗憾**：事情平息后，两人在当初相遇的地方重逢；没有轰烈告白，只一句平常话——若对方已不在，这句平常话便成了他/她后半生每年都去说一次的空位。");
    L.push("");
    L.push("## 六、人物弧光");
    L.push("- **初始信念**：靠" + t0 + "把自己守住，就不必求谁。");
    L.push("- **连续选择**：少年守住底线 → 青年接下不该自己扛的事 → 中年赢了却失去同伴 → 暮年拿自己去换别人活。");
    L.push("- **代价反馈**：每一次坚持都让他/她失去一点安稳，却也换来一个愿意在关键处站在他/她身边的人。");
    L.push("- **最终信念**：守住的不该只是自己那点分寸，而是让后来的人不必再靠一个人硬扛。");
    L.push("");
    L.push("## 七、终局与余波");
    L.push("- **死亡**：约 " + deathAge + " 岁，旧伤与积劳在冬夜一并发作；死前最后一个选择是把证据/信物/活计交到后辈手里，而不是先救自己。");
    L.push("- **留下什么**：一条被重新立起来的规矩、一个被他/她护住的人、一段后来人才听说的旧事。");
    L.push("- **余波**：被他/她护过的人开始按他/她的办法做事；当年轻看他/她的人成了老人，在酒桌上说起这件旧事，谁也没占到最后那句理。");
    L.push("");
    L.push("## 八、可直接开写的关键场次");
    L.push("| 场次 | 目标 | 阻碍 | 转折 | 落点 |");
    L.push("| --- | --- | --- | --- | --- |");
    L.push("| 少年·守底 | " + name + "要替家里/同伴保住最要紧的一样东西 | 强势一方逼他/她低头认错 | 发现对方也怕把事情闹到明面 | 他/她没认错，却把退路断了 |");
    L.push("| 青年·接事 | 只想做好「" + clip(role, 10) + "」的分内事 | 事情被推到众人面前，没人肯出头 | 他/她发现自己不做就没人做 | 他/她接下，开价是照自己的规矩来 |");
    L.push("| 中年·赢局 | 在台面上扳回一局 | 对手断生路、夺名声 | 赢了之后发现真正的对手在自己人里 | 他/她把到手的胜利分了一半出去 |");
    L.push("| 低谷·离散 | 想保住同伴 | 证据被毁、罪名加身 | 同伴为护他/她主动离开 | 他/她独自站在空屋里，没追出去 |");
    L.push("| 暮年·换命 | 让最亲近的人活着离开 | 旧敌以人为筹码 | 对方给他/她一条低头的活路 | 他/她选了守约，自己留下 |");
    L.push("| 终局·托付 | 把未了的事交出去 | 身体已经撑不住 | 后辈问出当年那半句话 | 他/她说完最后一个动作，灯灭 |");
    L.push("");
    L.push("## 九、不可违背的人设红线与时代红线");
    L.push("- **人设红线**：" + name + "在任何处境下都不会做「" + neg.slice(0, 3).join("、") + "」；遇事先" + pri.slice(0, 3).join(" → ") + "；说话必须" + clip(f.speech || "句子短、留半句", 40) + "。");
    L.push("- **时代红线**：" + (C ? "时代判定【" + C.eraInfo([actor], [f.era, f.world, f.bio].join(" ")).label + "】。服饰、发式、场景建筑、地名、店招、官职称谓、日常器物、称谓都必须符合该时代与角色身份；身份低者不得僭用高品级服色与器物；严禁出现不属于该时代的器物与说法。" : "所有服饰、地名、官职称谓、器物、称谓必须符合角色所处时代，严禁穿越词。"));
    L.push("- **写作提醒**：任何转折必须由性格与经历推出，不得用巧合、天降救兵或失忆强行圆满；若改编，先改场次不改红线。");
    return L.join("\n");
  };

  /* ---------- 主入口 ---------- */
  F.run = async function (conn, opts) {
    opts = opts || {};
    const actor = opts.actor;
    if (!actor) throw new Error("先选一个角色");
    const ctx = { brief: opts.brief || "", bg: opts.bg || {}, cast: opts.cast || [actor] };
    if (!conn || !conn.ok) {
      return { ok: true, engine: "offline", text: F.offline(actor, ctx), name: fields(actor).name, note: "本地模型未连接，已按角色设定推演骨架" };
    }
    const sys = F.system(actor);
    const ask = F.ask(actor, ctx);
    try {
      const r = await C.askChecked(conn, {
        model: opts.model || "", system: sys, ask: ask,
        num_predict: 2600, temperature: 0.85, timeout: 150000, signal: opts.signal,
        validate: F.validate, repair: F.repair
      });
      if (!r.ok) {
        const off = F.offline(actor, ctx);
        return { ok: true, engine: "offline", text: off, name: fields(actor).name, model: r.model, attempts: r.attempts, check: r.check, note: "模型稿未通过质检（" + ((r.check && r.check.issues || []).join("；") || "结构不全") + "），已用规则骨架" };
      }
      return { ok: true, engine: "ollama", text: r.text, name: fields(actor).name, model: r.model, seconds: r.seconds || 0, attempts: r.attempts, check: r.check };
    } catch (e) {
      const off = F.offline(actor, ctx);
      return { ok: true, engine: "offline", text: off, name: fields(actor).name, note: "大模型不可用，已用规则骨架：" + (e.message || e) };
    }
  };

  if (typeof module !== "undefined" && module.exports) module.exports = F;
})(typeof window !== "undefined" ? window : globalThis);
