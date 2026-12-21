/* ============================================================
 * 人物觉醒工作台 v8.5 · 13 派工台（剧团工坊）
 *
 * 目的：让觉醒角色「有工作可做」——不是摆设，是能上工的演员。
 *   full   整场戏   给一个情境，写一场有目标/阻碍/转折/两难选择/落点的完整剧情（默认）
 *   scene  写场景   同整场戏的完整剧情（兼容旧入口）
 *   duo    对手戏   两个角色互相搭戏，先立戏核与节拍，再按节拍来回
 *   lines  写台词   给一个情境，他用自己的口吻说几句
 *   react  入戏反应 把你写的情节交给他，看他怎么反应
 *   novel  小说片段 用角色写一段可直接放进小说的小说片段（S.novel）
 *
 * v8.5：接入本机创作技法库 AW.Craft —— 强制戏核 + 质检 + 修复重写 + 完整剧情兜底。
 * ============================================================ */
(function (root) {
  "use strict";
  const AW = root.AW || (root.AW = {});
  const S = AW.Studio = {};
  S.VERSION = "8.5.0";

  const clip = (s, n) => { s = String(s == null ? "" : s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
  const arr = x => Array.isArray(x) ? x : [];
  const uniq = a => Array.from(new Set(arr(a).filter(Boolean)));
  const nowStr = () => new Date().toISOString().slice(0, 19).replace("T", " ");
  const craft = () => AW.Craft || null;

  S.KINDS = {
    full: { label: "整场戏", desc: "完整一场戏：目标→阻碍→转折→两难选择→落点，必含冲突与钩子", turns: 0 },
    duo: { label: "演对手戏", desc: "两个角色先立戏核，再按节拍互相搭戏", turns: 6 },
    lines: { label: "写台词", desc: "给一个情境，他用自己的口吻说几句", turns: 0 },
    react: { label: "入戏反应", desc: "把你写的情节交给他，看他怎么反应", turns: 0 },
    scene: { label: "写场景", desc: "完整一场戏（与整场戏同一引擎，兼容旧入口）", turns: 0 }
  };

  /* ---------------- 统一「演员」结构 ---------------- */
  S.actor = function (src) {
    if (!src) return null;
    if (src.core) return src;                       /* 已是角色库条目 / Studio 演员 */
    /* v8.5：剧团角色（AW.Produce.actor 形状：traits/bio 在顶层）也要能完整转成演员 */
    if (src.traits && src.bio !== undefined) {
      const era = src.era || "", world = src.world || "", role = src.role || "", age = src.age || "";
      return {
        name: src.name || "未定名",
        traits: arr(src.traits),
        bio: src.bio || "",
        role: role, era: era, world: world, age: age,
        costume: src.costume || "",
        core: {
          system: src.system || "",
          cornerstone: src.cornerstone || "",
          priorities: arr(src.priorities),
          negative: arr(src.negative),
          signature_lines: arr(src.signature_lines),
          speech: src.speech || "",
          one_line: src.bio || "",
          traits: arr(src.traits)
        },
        shell: { era: era, world: world, role: role, age: age, gender: src.gender || "", costume: src.costume || "" },
        newlife: src.newlife || (src.src && src.src.newlife) || null
      };
    }
    const res = src, shell = res.shell || null, chat = res.chat || {}, p = res.profile || {};
    return {
      name: (shell && shell.name) || res.name || "未定名",
      core: {
        system: res.system || chat.system || "",
        cornerstone: chat.cornerstone || p.cornerstone || "",
        priorities: arr(chat.priorities).length ? chat.priorities : arr(p.priorities),
        negative: arr(p.negative),
        signature_lines: arr(chat.signature_lines),
        speech: p.speech || "",
        one_line: p.one_line || ""
      },
      shell: shell,
      newlife: res.newlife || null
    };
  };

  /* 演员 System：人格 + 外壳 + 新生履历 + 上工纪律 */
  S.actorSystem = function (actor, kind) {
    const a = S.actor(actor);
    if (!a) return "";
    const L = [];
    L.push(a.core.system || "");
    if (a.newlife && AW.NewLife) {
      const nl = AW.NewLife.toPrompt(a.newlife, { recent: 6 });
      if (nl) L.push("\n" + nl);
    }
    L.push("\n【上工纪律】你现在是在工作，不是在闲聊。" +
      "你就是这个角色本人：照他的性子、分寸与取舍做事，不为讨好谁改口，不解释自己是角色或 AI。" +
      "不写旁白解说、不写小标题、不给创作建议、不加括号说明你为什么这么说。");
    if (kind === "lines") L.push("只写他自己说出口的话，一句一行，不写动作、不写神态、不写旁白。至少有一句带反问或潜台词，别写成平铺直叙的说明。");
    if (kind === "scene") L.push("写一场完整剧情：动作与台词交替，必须有目标、阻碍、转折、两难选择与落点；不写心理活动，不替观众总结。");
    if (kind === "duo") L.push("只写你自己这一方的话，格式为「" + a.name + "：……」，不要替对方写台词；每次开口换一种策略，别重复上一轮。");
    if (kind === "react") L.push("对方给了你一段已经发生的情节，你只写自己接下来的反应：先动作、再说话，简短克制。");
    return L.join("\n");
  };

  /* 任务指令（轻量任务） */
  function briefOf(kind, brief, opts) {
    opts = opts || {};
    if (kind === "lines") {
      return "【情境】" + brief + "\n\n【任务】以你的身份与口吻，在这个情境里说 " +
        (opts.lines || 4) + " 句话。一句一行，不写动作与旁白，每句都要是你会说的，不说场面话。";
    }
    if (kind === "react") {
      return "【已经发生的情节】\n" + brief + "\n\n【任务】写你接下来的反应：先一个动作，再开口说话。" +
        "照你的取舍来定，不迎合情节里的期待；如果你觉得这件事不该这么办，就照你自己的办。约 " + (opts.words || 160) + " 字。";
    }
    return "【情境】" + brief;
  }

  /* ---------------- 离线骨架（无模型 / 不过质检时兜底） ---------------- */
  function offlineLines(actor, brief, n) {
    const a = S.actor(actor), c = a.core;
    const sig = arr(c.signature_lines);
    const pri = arr(c.priorities);
    const neg = arr(c.negative);
    const out = [];
    out.push("（本地模型未连接，以下为按人设生成的骨架，可自行改写）");
    if (pri[0]) out.push("这件事，我先把" + clip(pri[0], 18) + "摆在前面。");
    if (sig[0]) out.push(sig[0]);
    out.push("你说的是「" + clip(brief, 24) + "」——我听明白了。");
    if (neg[0]) out.push("不过有一样我不做：" + clip(neg[0], 26) + "。");
    if (sig[1]) out.push(sig[1]);
    return out.slice(0, Math.max(2, n + 1)).join("\n");
  }

  /* 按角色字段推导的「完整一场戏」骨架：必含戏核九项 + 正文对白/动作 */
  S.offlineFull = function (actor, brief) {
    const C = craft();
    const a = S.actor(actor);
    const f = C ? C.fieldsOf(a) : { name: a.name || "他", traits: [], bio: "", role: "", era: "", world: "", speech: "", cornerstone: "", priorities: [], negative: [], signature: [] };
    const name = f.name || "他";
    const traits = f.traits.length ? f.traits : ["沉得住气", "嘴硬心软"];
    const pri = f.priorities.length ? f.priorities : ["先守住自己的分寸", "再护住眼前人"];
    const neg = f.negative.length ? f.negative : ["拿别人当垫脚石"];
    const corner = f.cornerstone || "答应的事要算数";
    const sig = f.signature.length ? f.signature : ["话，我只说一遍。"];
    const b = clip(brief, 30) || "一件当面压到头上的事";
    const goal = "在「" + clip(b, 24) + "」这件事上要个明白说法，并守住「" + clip(corner, 18) + "」的底线";
    const obstacle = "对方手里攥着" + name + "最在意的那样东西，逼他当众退一步，否则就把事情做绝";
    const card = [
      "【本场戏卡】",
      "视角人物：" + name,
      "本场目标：" + goal,
      "阻碍：" + obstacle,
      "冲突层次：人际冲突（对方当众相逼）+ 内心冲突（守住底线，还是先保住眼前人与物）",
      "观众信息差：观众看见对方袖里还藏着另一份凭据，知道对方并不打算兑现；" + name + "此刻还不知道",
      "转折：对方说漏了嘴，提到一件只有当事人才知道的旧事，露了底",
      "两难选择：当场翻脸把话挑明，还是先应下一半以换回被扣住的人与物",
      "价值翻转：从被逼到墙角的被动，翻到主动把话挑明、把局面握回自己手里",
      "落点钩子：" + name + "把桌上的纸往前一推，问「你要的我带来了；我要的，你拿什么换？」——对方的手停在半空",
      "【正文】",
      "第1场　一间临时借用的屋子　夜　内",
      "人物：" + name + "、来人",
      "△ 门在身后合上，屋里只亮着一盏灯。" + name + "没急着坐，先把袖口理平。",
      "来人（把茶盏往桌上一搁，盏盖磕出一声脆响）：" + clip(b, 26) + "，你今天得给个准话。",
      name + "（抬眼，声音不高）：准话有。先把话说明白——你要的是我点头，还是要把这件事做绝？",
      "△ 来人笑了一下，手指在桌沿敲了两下，没接话。",
      "来人：你身边的人还在外头等着。你点这个头，大家都好过。",
      "△ " + name + "的目光落到对方袖口，那里鼓着一块，不像只带了这一张嘴。",
      name + "（把身子往后靠了靠）：我" + clip(pri[0], 16) + "，但从不替别人点头。",
      "来人（笑意收住，声音沉下来）：你就不怕把人逼到没路走？",
      "△ 来人伸手去端茶，袖口一滑，露出半截旧封皮——上面那行字，只有当年经手的人才认得。",
      name + "（盯住那半截封皮，慢慢开口）：原来那年的东西，在你手里。",
      "△ 屋里静下来，灯芯爆了一下。",
      "来人（手停在半空，脸色变了）：……你看见了。",
      name + "（把桌上的纸往前一推）：你要的我带来了；我要的，你拿什么换？",
      "△ 对方的手悬在茶盏上方，迟迟没有落下。"
    ].join("\n");
    return card;
  };

  function clean(s, name) {
    s = String(s || "").trim().replace(/^```[\s\S]*?```/g, "").trim();
    s = s.split("\n").map(l => l.replace(/^[-·•*\d\.、\s]+/, "").trim()).filter(Boolean).join("\n");
    if (name) s = s.split("\n").map(l => l.replace(new RegExp("^" + name + "\\s*[：:]\\s*"), "")).join("\n");
    return s.replace(/\n{3,}/g, "\n\n").trim();
  }

  function cleanFull(s) {
    const C = craft();
    let t = C ? C.stripThink(s) : String(s || "").trim();
    t = t.replace(/^好的[，,].*\n/g, "").replace(/^以下是.*\n/g, "").trim();
    return t.replace(/\n{3,}/g, "\n\n").trim();
  }

  function cardOf(text) {
    const C = craft();
    return C ? C.splitScene(text).card : {};
  }

  /* ---------------- 整场戏（默认上工） ---------------- */
  async function runFull(a, conn, opts, brief, kind, job) {
    const C = craft();
    const offline = () => {
      job.output = S.offlineFull(a, brief);
      job.sceneCard = cardOf(job.output);
      job.engine = "offline";
    };
    if (!C) { offline(); job.note = "创作技法库未加载，已用完整剧情骨架"; return job; }
    if (!conn || !conn.ok) { offline(); job.note = "本地模型未连接，已用完整剧情骨架"; return job; }
    try {
      const sys = C.sceneSystem(a);
      const ask = C.sceneAsk(a, brief, { bg: opts.bg, scene: opts.scene, cast: opts.cast });
      const r = await C.askChecked(conn, {
        model: opts.model || "", system: sys, ask: ask,
        num_predict: Math.max(1100, Number(opts.words) ? 1100 : 1300),
        temperature: 0.86, timeout: 115000, signal: opts.signal,
        validate: C.checkScene, repair: C.repairAsk
      });
      if (r.ok) {
        job.output = cleanFull(r.text);
        job.sceneCard = cardOf(job.output) || r.check.card;
        job.craft = r.check;
        job.engine = "ollama"; job.model = r.model || ""; job.seconds = r.seconds || 0;
        job.attempts = r.attempts || 1;
        if (job.attempts > 1) job.note = "第 1 稿未过质检，已自动修复重写并通过";
        return job;
      }
      offline();
      job.model = r.model || "";
      job.craft = r.check;
      job.note = "模型稿未通过质检（" + ((r.check && r.check.issues || []).join("；") || "结构不全") + "），已用完整剧情骨架兜底";
      return job;
    } catch (e) {
      offline();
      job.note = "大模型不可用，已用完整剧情骨架：" + (e.message || e);
      return job;
    }
  }

  /* ---------------- 单人上工 ---------------- */
  /* opts: {kind, brief, lines, words, signal, bg, scene, cast} */
  S.run = async function (actor, conn, opts) {
    opts = opts || {};
    const a = S.actor(actor);
    if (!a) throw new Error("没有可上工的角色");
    const kind = S.KINDS[opts.kind] ? opts.kind : "lines";
    const brief = String(opts.brief || "").trim();
    if (!brief) throw new Error("请先写清情境");
    const job = {
      id: "job-" + Date.now().toString(36), at: nowStr(),
      kind: kind, character: a.name, brief: clip(brief, 300), output: "",
      engine: "offline", model: "", seconds: 0
    };
    if (kind === "full" || kind === "scene") return runFull(a, conn, opts, brief, kind, job);

    const sys = S.actorSystem(a, kind);
    if (!conn || !conn.ok) {
      job.output = offlineLines(a, brief, opts.lines || 4);
      job.note = "本地模型未连接，已用规则骨架";
      return job;
    }
    try {
      const res = await AW.Ollama.chat(conn, {
        model: opts.model || "",
        system: sys,
        messages: [{ role: "user", content: briefOf(kind, brief, opts) }],
        num_predict: kind === "react" ? 420 : 320,
        options: { temperature: 0.82 },
        timeout: 90000,
        signal: opts.signal
      });
      const out = clean(res.content, kind === "lines" ? a.name : "");
      if (!out) throw new Error("模型返回空内容");
      job.output = out; job.engine = "ollama"; job.model = res.model; job.seconds = res.seconds || 0;
    } catch (e) {
      job.output = offlineLines(a, brief, opts.lines || 4);
      job.engine = "offline"; job.note = "大模型不可用，已用规则骨架：" + e.message;
    }
    return job;
  };

  /* ---------------- 对手戏：先立戏核与节拍 ---------------- */
  function offlinePlan(A, B, brief) {
    const fA = craft() ? craft().fieldsOf(A) : { name: A.name, traits: [], priorities: [], negative: [], cornerstone: "" };
    const fB = craft() ? craft().fieldsOf(B) : { name: B.name, traits: [], priorities: [], negative: [], cornerstone: "" };
    const na = fA.name || A.name || "甲", nb = fB.name || B.name || "乙";
    const ca = fA.cornerstone ? "「" + clip(fA.cornerstone, 16) + "」" : "自己的分寸";
    const cb = fB.cornerstone ? "「" + clip(fB.cornerstone, 16) + "」" : "自己的体面";
    return {
      title: clip(brief, 24) || "两人之间的一笔账",
      goalA: na + "要当面把「" + clip(brief, 20) + "」这件事掰扯清楚，逼" + nb + "给个准话，守住" + ca,
      goalB: nb + "要" + na + "先低头认下这件事，保住自己的体面和" + cb,
      obstacle: nb + "手里攥着让" + na + "投鼠忌器的把柄/旧事，逼" + na + "在人前退一步",
      layers: "人际冲突（两人目标正面对撞）+ 内心冲突（" + na + "守底线还是保人，" + nb + "护体面还是认事实）",
      infoGap: "观众看见" + nb + "袖中藏着另一份凭据，知道" + nb + "并不打算按说的办；" + na + "还不知道",
      turn: nb + "说漏了嘴，提到只有当事人才知道的旧事，露了底",
      choice: na + "是当场翻脸把话挑明，还是先应下一半换回被扣住的人与物",
      valueShift: "从" + na + "被逼到墙角的被动，翻到" + na + "主动把话挑明、握住局面",
      hook: na + "把话顶到明面上，问「你要的我给了；我要的，你拿什么换？」——" + nb + "没有立刻接话",
      beats: [
        "节拍1：" + nb + "先发难，拿" + na + "最在意的东西施压；" + na + "不接招，先稳住。",
        "节拍2：" + na + "换一招，反问对方要的到底是低头还是把事做绝；" + nb + "避而不答，催得更紧。",
        "节拍3：" + nb + "失口提到旧事，露出破绽；" + na + "抓住这一点，把话挑明。",
        "节拍4：" + na + "逼对方当场表态，" + nb + "手停住，局面悬着，落点是下一问。"
      ]
    };
  }

  const PLAN_KEY_RE = /^(标题|题目|目标A|A的目标|甲的目标|目标B|B的目标|乙的目标|阻碍|冲突层次|信息差|观众信息差|转折点?|两难选择|选择|价值翻转|落点钩子|落点|钩子|节拍\s*\d*)\s*(?:[（(][^）)]{0,18}[）)])?\s*[：:]\s*(.*)$/;
  function parsePlan(text) {
    const norm = s => String(s || "").replace(/\r/g, "").replace(/[*_`#>]/g, "").replace(/^[\s\-•·]+/, "").replace(/^\d+\s*[.、)）]\s*/, "").trim();
    const out = { beats: [] };
    let cur = null, buf = [];
    const assign = (k, v) => {
      v = String(v || "").replace(/\s+/g, " ").trim();
      if (!v) return;
      if (/^目标A$|^A的目标$|^甲的目标$/.test(k)) out.goalA = clip(v, 170);
      else if (/^目标B$|^B的目标$|^乙的目标$/.test(k)) out.goalB = clip(v, 170);
      else if (k === "阻碍") out.obstacle = clip(v, 200);
      else if (k === "冲突层次") out.layers = clip(v, 160);
      else if (/信息差$/.test(k)) out.infoGap = clip(v, 180);
      else if (/^转折/.test(k)) out.turn = clip(v, 180);
      else if (/^两难选择$|^选择$/.test(k)) out.choice = clip(v, 180);
      else if (k === "价值翻转") out.valueShift = clip(v, 160);
      else if (/落点|钩子/.test(k)) out.hook = clip(v, 160);
      else if (/^标题|^题目/.test(k)) out.title = clip(v, 40);
      else if (/^节拍/.test(k)) out.beats.push(k + "：" + clip(v, 180));
    };
    const flush = () => { if (cur) { assign(cur, buf.join(" ")); cur = null; buf = []; } };
    norm(text).split("\n").forEach(line => {
      const m = line.match(PLAN_KEY_RE);
      if (m) { flush(); cur = m[1].replace(/\s+/g, ""); buf = m[2] ? [m[2].trim()] : []; }
      else if (cur && line.trim()) buf.push(line.trim());
    });
    flush();
    return out;
  }
  S.parsePlan = parsePlan;

  async function buildDuoPlan(conn, A, B, brief, opts) {
    const C = craft();
    const off = offlinePlan(A, B, brief);
    if (!C || !conn || !conn.ok) return { plan: off, engine: "offline" };
    const sys = [
      "你是职业编剧，正在为两个角色设计一场有冲突的对手戏的戏核与节拍。只做结构设计，不写台词。",
      "【两个角色】\n" + C.castDigest([A, B]),
      "【剧作法·硬规则】\n" + C.sceneRules(),
      "【输出格式】严格逐行输出下面各项；每个项目冒号后必须直接写内容（1–2 句，不得留空、不得换行续写），不要写分析，不要写台词：\n标题：\n目标A：\n目标B：\n阻碍：\n冲突层次：\n信息差：\n转折：\n两难选择：\n价值翻转：\n落点钩子：\n节拍1（只写一句结构动作，严禁写台词）：\n节拍2：\n节拍3：\n节拍4："
    ].join("\n\n");
    const ask = "【情境】" + brief + "\n\n请设计这场对手戏的戏核与 4 个逐步升级的节拍。两人的目标必须正面对撞，转折必须由动作或揭示造成。";
    const validate = txt => {
      const p = parsePlan(txt);
      const miss = [];
      /* 只要双方目标、阻碍与至少 3 个节拍到位即采纳；个别缺项由离线骨架补齐，避免整份模型戏核白白浪费 */
      if (!p.goalA) miss.push("目标A");
      if (!p.goalB) miss.push("目标B");
      if (!p.obstacle) miss.push("阻碍");
      if (p.beats.length < 3) miss.push("节拍");
      const issues = miss.length ? ["戏核缺项：" + miss.join("、")] : [];
      return { pass: miss.length === 0, score: Math.max(0, 100 - miss.length * 12), issues, missing: miss, plan: p };
    };
    try {
      const r = await C.askChecked(conn, {
        model: opts.model || "", system: sys, ask: ask, num_predict: 560, temperature: 0.8, timeout: 70000, signal: opts.signal,
        validate: validate,
        repair: (t, c) => "上稿未通过：" + ((c && c.issues || []).join("；")) + "。请补齐十项格式重写戏核与四个节拍，只输出结构。"
      });
      if (r.ok) return { plan: Object.assign({}, off, r.check.plan), engine: "ollama", model: r.model };
      return { plan: off, engine: "offline", note: (r.check && r.check.issues || []).join("；") };
    } catch (e) {
      return { plan: off, engine: "offline", note: e.message || String(e) };
    }
  }

  function planDigest(p) {
    if (!p) return "";
    const L = [];
    if (p.goalA) L.push("A 的目标：" + p.goalA);
    if (p.goalB) L.push("B 的目标：" + p.goalB);
    if (p.obstacle) L.push("阻碍：" + p.obstacle);
    if (p.infoGap) L.push("信息差：" + p.infoGap);
    if (p.turn) L.push("转折：" + p.turn);
    if (p.choice) L.push("两难选择：" + p.choice);
    if (p.hook) L.push("落点钩子：" + p.hook);
    return L.join("；");
  }

  /* opts: {brief, turns, signal, model} */
  S.duo = async function (a1, a2, conn, opts) {
    opts = opts || {};
    const A = S.actor(a1), B = S.actor(a2);
    if (!A || !B) throw new Error("对手戏需要两个角色");
    const brief = String(opts.brief || "").trim();
    if (!brief) throw new Error("请先写清情境");
    const turns = Math.max(2, Math.min(10, Number(opts.turns) || 6));
    const job = {
      id: "duo-" + Date.now().toString(36), at: nowStr(), kind: "duo",
      character: A.name + " × " + B.name, brief: clip(brief, 300),
      output: "", lines: [], engine: "offline", model: "", seconds: 0
    };
    const planRes = await buildDuoPlan(conn, A, B, brief, opts);
    const plan = planRes.plan;
    job.plan = plan; job.planEngine = planRes.engine;
    job.sceneCard = {
      pov: A.name + " × " + B.name, goal: plan.goalA + "；" + plan.goalB, obstacle: plan.obstacle,
      layers: plan.layers || "", infoGap: plan.infoGap || "", turn: plan.turn || "",
      choice: plan.choice || "", valueShift: plan.valueShift || "", hook: plan.hook || ""
    };
    const same = (A === B) || (A.name === B.name);
    const histA = [], histB = [];
    let seconds = 0;
    let usedModel = false;
    for (let i = 0; i < turns; i++) {
      const speaker = (i % 2 === 0) ? A : B;
      const other = (i % 2 === 0) ? B : A;
      const hist = (i % 2 === 0) ? histA : histB;
      const beats = plan.beats && plan.beats.length ? plan.beats : ["", "", "", ""];
      const beat = beats[Math.min(beats.length - 1, Math.floor(i * beats.length / turns))];
      const recent = job.lines.length > 1
        ? "\n【前面说过的话（不要重复）】" + job.lines.slice(-4).map(l => l.who + "：" + l.text).join(" / ")
        : "";
      const turnAsk = i === 0
        ? "【情境】" + brief + "\n【本场戏核】" + planDigest(plan) + "\n\n【任务】你与" +
          (same ? "另一个自己（也叫" + B.name + "）" : "对方「" + B.name + "」") +
          "同处这个情境。按【当前节拍】开口：" + beat + "\n你只说你自己这一方的话，一句或两句，简短、分寸照你自己的，并执行当前节拍的策略。不要替对方写台词，不要写旁白与动作。"
        : "【情境】" + brief + "\n【本场戏核】" + planDigest(plan) + "\n【对方（" + other.name + "）刚说】" +
          job.lines[job.lines.length - 1].text + recent + "\n【当前节拍】" + beat + "\n\n【任务】轮到你。只说你自己的话，一句或两句；必须接住对方的话锋并按当前节拍换策略，不要重复对方或自己说过的话。";
      const msgs = hist.slice(-6).concat([{ role: "user", content: turnAsk }]);
      const flat = s => String(s || "").replace(/[\s，。！？、；：“”‘’"'「」『』（）()…—\-]/g, "");
      const isDup = s => {
        const f = flat(s);
        if (f.length < 6) return false;
        return job.lines.some(l => {
          const g = flat(l.text);
          return g.length >= 6 && (f === g || g.indexOf(f) >= 0 || f.indexOf(g) >= 0);
        });
      };
      let text = "";
      if (conn && conn.ok) {
        for (let k = 0; k < 2; k++) {
          try {
            const askK = k === 0 ? msgs : msgs.concat([{ role: "user", content: "你刚才那句与前面重复了。请换一个说法：只接对方的话锋，给出一个新的反问或一步新的施压，一句到两句，不要复述任何已经说过的话。" }]);
            const res = await AW.Ollama.chat(conn, {
              model: opts.model || "", system: S.actorSystem(speaker, "duo"),
              messages: askK, num_predict: 240, options: { temperature: 0.9 }, timeout: 70000, signal: opts.signal
            });
            const cand = clean(res.content, speaker.name);
            seconds += Number(res.seconds || 0);
            if (cand && (!isDup(cand) || k === 1)) { text = cand; job.engine = "ollama"; job.model = res.model; usedModel = true; break; }
          } catch (e) { break; }
        }
      }
      if (!text) {
        const sig = arr(speaker.core.signature_lines);
        const pri = arr(speaker.core.priorities);
        text = (i === 0 ? "这件事，我先把" + clip(pri[0] || "分寸", 16) + "摆在前头。你不是来商量的吧？"
          : (sig[(i >> 1) % Math.max(1, sig.length)] || "我且记着。"));
        if (!usedModel) job.engine = "offline";
      }
      hist.push({ role: "user", content: turnAsk });
      hist.push({ role: "assistant", content: text });
      job.lines.push({ who: speaker.name, text: clip(text, 160) });
    }
    job.output = "【戏核】" + planDigest(plan) + "\n" + job.lines.map(l => l.who + "：" + l.text).join("\n");
    job.seconds = Math.round(seconds * 10) / 10;
    return job;
  };

  /* ---------------- 小说片段（v8.5） ---------------- */
  S.offlineNovel = function (actor, cast, ctx) {
    ctx = ctx || {};
    const C = craft();
    const f = C ? C.fieldsOf(actor) : { name: actor.name || "他", traits: [], bio: "", role: "", era: "", world: "", speech: "", cornerstone: "", priorities: [], negative: [], signature: [] };
    const name = f.name || "他";
    const traits = f.traits.length ? f.traits : ["沉得住气", "心里有杆秤"];
    const pri = f.priorities.length ? f.priorities : ["先守住眼前的分寸"];
    const corner = f.cornerstone || "答应的事要算数";
    const sig = f.signature.length ? f.signature[0] : "话，我只说一遍。";
    const job = ctx.job || null;
    const brief = clip(ctx.brief || (job && job.brief) || "一件当面压到头上的事", 34);
    const place = f.era || f.world || "这条街";
    const info = C ? C.eraInfo([actor], [f.era, f.world, f.role, f.bio].join(" ")) : null;
    const sc = C && info && info.key !== "unknown" ? C.offlineScene(info.key) : null;
    const scen = sc ? ("这屋子" + clip(sc.layout || "", 26) + "；" + clip(sc.props || "", 30) + "，都合着" + info.label + "的规矩。") : "";
    const body = [
      "天色刚擦黑，" + name + "把门推开半扇，屋里的灯光正好落在脚边。" + scen,
      "来人已经坐在桌旁，手指在桌沿敲了两下，像在数还剩多少耐心。",
      "“" + brief + "。”对方开口，声音不高，却把话说死了，“你今天得给个准话。”",
      name + "没有立刻接。他先把袖口理平，目光越过对方肩头，落在窗纸上——那里映着另一个人的影子，正被外头的人拦着，进不来。观众看得见那影子，却不知道屋里的人已经看见了。",
      "“你要的是我点头。”" + name + "终于开口，语气平得像在说别人的事，“还是要把这件事做绝？”",
      "对方笑了一声，手往袖里一收：“你身边的人还在外头等着。”",
      "这一句像一根细针，扎在该疼的地方。" + name + "抬眼时，眼里没有退意。他" + clip(traits[1] || traits[0], 8) + "，向来不肯让人看见慌，只把" + clip(pri[0], 14) + "摆在最前头。",
      "“我" + clip(traits[0], 8) + "，可从不替别人低头。”他说，“「" + clip(corner, 18) + "」——这句话，我认了半辈子。”",
      "屋里静了一瞬，灯芯“啪”地爆了一下。对方伸手去端茶，袖口往上一滑，露出半截旧封皮，上面的字只有当年经手的人才认得。",
      name + "的目光停在那里，没有喊破，只把桌上的纸往前推了推：“你要的我带来了；我要的，你拿什么换？”",
      "对方的手悬在茶盏上方，迟迟没有落下。窗外那道人影往前挣了一下，又被拦了回去。",
      "“「" + clip(sig, 26) + "」。”" + name + "站起身，声音很轻，“想清楚再答——我只等这一盏茶凉。”"
    ];
    return "# 小说片段 · " + name + "\n\n" + body.join("\n\n");
  };

  S.novel = async function (actor, conn, opts) {
    opts = opts || {};
    const C = craft();
    const cast = arr(opts.cast).filter(Boolean).length ? arr(opts.cast).filter(Boolean) : (actor ? [actor] : []);
    if (!cast.length) throw new Error("先选一个角色");
    const lead = actor || cast[0];
    const f = C ? C.fieldsOf(lead) : { name: lead.name || "主角" };
    const title = "小说片段 · " + (f.name || "主角");
    const ctx = { brief: opts.brief || "", job: opts.job || null, bg: opts.bg || {}, scene: opts.scene || {}, cast: cast };
    const offline = (note) => ({ ok: true, engine: "offline", title: title, text: S.offlineNovel(lead, cast, ctx), name: f.name || "主角", note: note });
    if (!C) return offline("创作技法库未加载，已用小说骨架");
    if (!conn || !conn.ok) return offline("本地模型未连接，已用小说骨架");
    try {
      const sys = C.novelSystem(lead);
      const ask = C.novelAsk(cast, ctx);
      /* v8.5：小说片段同样做时代考据质检，命中穿越词（如宋代写「当铺」）自动重写 */
      const era = C.eraInfo(cast, [f.era, f.world, ctx.bg && ctx.bg.era, ctx.brief].filter(Boolean).join(" "));
      const validate = t => {
        const ck = C.checkNovel(t);
        const hits = era.key !== "unknown" ? C.scanEra(t, era) : [];
        if (hits.length) {
          ck.pass = false;
          ck.issues = (ck.issues || []).concat(["出现时代错置词：" + hits.join("、")]);
          ck.score = Math.max(0, (Number(ck.score) || 0) - hits.length * 20);
        }
        ck.hits = hits;
        return ck;
      };
      const repair = (t, ck) => C.novelRepair(t, ck) +
        ((ck && ck.hits && ck.hits.length) ? "\n特别地，上稿出现了不属于【" + era.label + "】的词：" + ck.hits.join("、") + "；必须换成该时代真实存在的说法、场所与器物（如质库、长生库代替不当说法）。" : "");
      const r = await C.askChecked(conn, {
        model: opts.model || "", system: sys, ask: ask, num_predict: 1300, temperature: 0.88,
        timeout: 115000, signal: opts.signal, validate: validate, repair: repair
      });
      if (r.ok) return { ok: true, engine: "ollama", title: title, text: r.text, name: f.name || "主角", model: r.model || "", seconds: r.seconds || 0, attempts: r.attempts, check: r.check };
      return offline("模型稿未通过质检（" + ((r.check && r.check.issues || []).join("；") || "内容不完整") + "），已用小说骨架");
    } catch (e) {
      return offline("大模型不可用，已用小说骨架：" + (e.message || e));
    }
  };

  /* ---------------- 渲染 ---------------- */
  S.render = function (job) {
    if (!job) return "（尚无上工记录）";
    const k = S.KINDS[job.kind] || { label: "上工" };
    const L = [];
    L.push("## " + k.label + " · " + job.character, "");
    L.push("**情境**：" + job.brief, "");
    if (job.kind === "duo" && arr(job.lines).length) {
      L.push("```");
      job.lines.forEach(l => L.push(l.who + "：" + l.text));
      L.push("```", "");
    } else {
      L.push("```", job.output, "```", "");
    }
    L.push("> 引擎：" + (job.engine === "ollama" ? "本地模型 " + (job.model || "") : "规则骨架") +
      (job.seconds ? " · 用时 " + job.seconds + " 秒" : "") +
      (job.note ? " · " + job.note : ""), "");
    return L.join("\n");
  };

  S.renderAll = function (jobs) {
    const list = arr(jobs);
    if (!list.length) return "（尚未上工）";
    const L = ["# 工坊稿 · " + list.length + " 次上工", ""];
    list.forEach((j, i) => {
      L.push("---", "", "### 第 " + (i + 1) + " 次", "");
      L.push(S.render(j));
    });
    return L.join("\n");
  };

  if (typeof module !== "undefined" && module.exports) module.exports = S;
})(typeof window !== "undefined" ? window : globalThis);
