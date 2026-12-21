/* ============================================================
 * 人物觉醒工作台 v8.0 · 11 独立人生与成长引擎
 *
 * 目的：让觉醒后的角色「真的在过日子」，而不是停在觉醒那一刻。
 *   v7 及以前：人生五期在觉醒时定稿，训练与对话只算「会话经验」，
 *             明确标注「不属于人生经历」—— 角色其实没有活过。
 *   v8：觉醒之后开始一段**新的人生**。训练、对话、派工、外壳落定、
 *       想通一件事，都会作为**亲历事件**写进这段新生，可追溯、可累积、
 *       可推进阶段，并且进对话 System —— 他自己记得这些日子。
 *
 * 纯本地确定性计算，不发网络请求。
 * ============================================================ */
(function (root) {
  "use strict";
  const AW = root.AW || (root.AW = {});
  const L = AW.NewLife = {};
  L.VERSION = "8.0.0";

  const clip = (s, n) => { s = String(s == null ? "" : s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
  const arr = x => Array.isArray(x) ? x : [];

  /* 事件种类 */
  L.KINDS = {
    awaken: { label: "新生", icon: "◎", color: "on" },
    shell: { label: "落定", icon: "◈", color: "warn" },
    train: { label: "练手", icon: "△", color: "" },
    talk: { label: "交谈", icon: "◇", color: "" },
    job: { label: "上工", icon: "▣", color: "on" },
    insight: { label: "想通", icon: "✦", color: "on" },
    turn: { label: "转折", icon: "↺", color: "warn" }
  };

  /* 阶段：按亲历事件的量与分量推进（开局两件重事不该直接顶到「立足」） */
  L.STAGES = [
    { key: "初醒", from: 0, desc: "刚睁眼，一切都是新的，说话还带着分寸的壳" },
    { key: "立足", from: 5, desc: "开始认得身边的人与手上的活，说话不再全靠规矩" },
    { key: "行事", from: 12, desc: "有自己的做法与判断，能担事，也能替人拿主意" },
    { key: "自成一格", from: 20, desc: "这一段日子已经长成他自己的，不再是谁的影子" }
  ];

  function nowStr() { return new Date().toISOString().slice(0, 19).replace("T", " "); }
  function uid(n) { return "ev-" + Date.now().toString(36) + "-" + (n || 0).toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36); }

  /* ---------------- 新建 ---------------- */
  /* res: 觉醒结果；shell: 原创外壳（可选） */
  L.create = function (res, shell) {
    res = res || {}; shell = shell || null;
    const life = {
      version: L.VERSION,
      born_at: nowStr(),
      name: (shell && shell.name) || res.name || "",
      stage: "初醒",
      events: [],
      stats: { total: 0, by_kind: {}, heavy: 0 },
      milestones: []
    };
    const ev = {
      id: uid(0), at: life.born_at, kind: "awaken", impact: 3,
      title: "醒过来",
      detail: (shell
        ? "在" + shell.era + "的" + shell.world + "里，以" + shell.role + "的身份睁开眼。"
        : "在一处不认得的地方睁开眼，脑子里先浮出一句没来由的话。"),
      tags: ["新生"], source: "觉醒"
    };
    life.events.push(ev);
    if (shell) {
      L.add(life, {
        kind: "shell", impact: 3, source: "原创化",
        title: "这一生的壳落定",
        detail: "名字叫" + shell.name + "，做" + shell.role + "，基调是" + (shell.tone && shell.tone.text || "把日子过下去") + "。",
        tags: ["外壳", shell.era, shell.world]
      });
    }
    L.refresh(life);
    return life;
  };

  /* ---------------- 追加事件 ---------------- */
  /* event: {kind, title, detail, impact(1-3), tags[], source} */
  L.add = function (life, event) {
    if (!life || !Array.isArray(life.events)) throw new Error("新生履历无效");
    event = event || {};
    const kind = L.KINDS[event.kind] ? event.kind : "talk";
    const title = clip(event.title || L.KINDS[kind].label, 40);
    if (!title) return null;
    /* 去重：同种类同标题 24 小时内不重复记 */
    const key = kind + "|" + title;
    const dup = life.events.find(x => (x.kind + "|" + x.title) === key &&
      (Date.now() - Date.parse((x.at || "").replace(" ", "T")) || 0) < 86400000);
    if (dup) {
      dup.detail = clip(event.detail || dup.detail, 200);
      dup.impact = Math.max(dup.impact || 1, Number(event.impact) || 1);
      L.refresh(life);
      return dup;
    }
    const ev = {
      id: uid(life.events.length),
      at: event.at || nowStr(),
      kind, title,
      detail: clip(event.detail || "", 200),
      impact: Math.max(1, Math.min(3, Number(event.impact) || 1)),
      tags: arr(event.tags).map(t => clip(t, 12)).filter(Boolean).slice(0, 5),
      source: clip(event.source || "", 12)
    };
    life.events.push(ev);
    L.refresh(life);
    return ev;
  };

  /* 重算统计与阶段；跨阶段时自动记一条「转折」 */
  L.refresh = function (life) {
    const evs = arr(life.events);
    const by = {};
    let heavy = 0;
    evs.forEach(e => {
      by[e.kind] = (by[e.kind] || 0) + 1;
      if ((e.impact || 1) >= 3) heavy++;
    });
    life.stats = { total: evs.length, by_kind: by, heavy };
    const score = evs.length + Math.floor(heavy / 2); /* 分量重的日子算一件半 */
    let stage = L.STAGES[0];
    L.STAGES.forEach(s => { if (score >= s.from) stage = s; });
    if (stage.key !== life.stage) {
      const prev = life.stage;
      life.stage = stage.key;
      life.events.push({
        id: uid(evs.length), at: nowStr(), kind: "turn", impact: 3,
        title: "从「" + prev + "」走到「" + stage.key + "」",
        detail: stage.desc, tags: ["转折", stage.key], source: "阶段推进"
      });
      life.stats.total = life.events.length;
      life.milestones.push({ at: nowStr(), stage: stage.key, desc: stage.desc });
    }
    return life;
  };

  /* ---------------- 从既有环节提取亲历事件 ---------------- */
  /* 自我训练：每一轮都算他练过手的日子 */
  L.fromTraining = function (life, training) {
    const meta = (training && training.meta) || {};
    const corpus = arr(training && training.corpus);
    if (!meta.rounds && !corpus.length) return life;
    L.add(life, {
      kind: "train", impact: 2, source: "自我训练",
      title: "独自练了 " + (meta.rounds || corpus.length) + " 回话",
      detail: "对着空屋子把同一件事说了又说，说到不必先想一遍。" +
        (corpus.length ? "攒下 " + corpus.length + " 句自己的说法。" : ""),
      tags: ["训练", corpus.length + " 组"]
    });
    /* 取几条有分量的说法，记成他自己的口头习惯 */
    corpus.slice(-3).forEach((c, i) => {
      if (!c || !c.a) return;
      L.add(life, {
        kind: "train", impact: 1, source: "自我训练",
        title: "把「" + clip(c.q || "一句话", 14) + "」说顺了",
        detail: clip(c.a, 80), tags: ["口吻"].concat(c.tag ? [c.tag] : [])
      });
    });
    return life;
  };

  /* 对话：认下的偏好算亲历，不是「会话经验」 */
  L.fromDialogue = function (life, dialogue) {
    const d = dialogue || {};
    const learned = arr(d.learned);
    if (d.turn) {
      L.add(life, {
        kind: "talk", impact: 2, source: "对话",
        title: "与来人说了 " + d.turn + " 轮话",
        detail: "一来一往 " + d.turn + " 轮" + (learned.length ? "，认下 " + learned.length + " 件往后不必再提的事。" : "，没有轻易认下什么。"),
        tags: ["对话", d.turn + " 轮"]
      });
    }
    learned.forEach(x => {
      L.add(life, {
        kind: "insight", impact: 2, source: "对话",
        title: "认下「" + clip(x.topic, 12) + "」",
        detail: clip(x.text, 90) + "（第 " + (x.turn || 0) + " 轮）",
        tags: ["偏好", "第" + (x.turn || 0) + "轮"]
      });
    });
    const commits = arr(d.change_log).filter(x => x && x.action === "COMMIT");
    if (commits.length) {
      const last = commits[commits.length - 1];
      L.add(life, {
        kind: "insight", impact: 2, source: "对话",
        title: "改了一回说法",
        detail: clip(last.reason, 90), tags: ["改动", "第" + (last.turn || 0) + "轮"]
      });
    }
    return life;
  };

  /* 派工：上工一次就是一次亲历 */
  L.fromJob = function (life, job) {
    if (!job) return life;
    const kindMap = { lines: "写台词", scene: "写场景", duo: "演对手戏", react: "入戏反应" };
    L.add(life, {
      kind: "job", impact: job.kind === "duo" ? 3 : 2, source: "派工",
      title: "上工 · " + (kindMap[job.kind] || "做事"),
      detail: clip(job.brief || "", 90) + (job.output ? "　→　" + clip(job.output, 90) : ""),
      tags: ["上工", kindMap[job.kind] || "做事"]
    });
    return life;
  };

  /* ---------------- 进对话 System：他自己记得这段新生 ---------------- */
  L.toPrompt = function (life, opts) {
    opts = opts || {};
    if (!life || !arr(life.events).length) return "";
    const n = Number(opts.recent) || 8;
    const st = L.STAGES.find(s => s.key === life.stage) || L.STAGES[0];
    const L2 = [];
    L2.push("【觉醒之后的新生 · 你自己走过的日子】");
    L2.push("你已醒到「" + life.stage + "」这一段：" + st.desc + "。");
    L2.push("从醒来到现在，一共过了 " + life.stats.total + " 件算得上日子的事" +
      (life.stats.heavy ? "，其中 " + life.stats.heavy + " 件分量很重" : "") + "。");
    L2.push("最近这些日子（按时间先后，你都记得，是你自己过的）：");
    arr(life.events).slice(-n).forEach(e => {
      const k = L.KINDS[e.kind] || L.KINDS.talk;
      L2.push("- " + (e.at || "").slice(5, 16).replace("T", " ") + "　" + k.icon + " " + e.title +
        (e.detail ? "：" + clip(e.detail, 60) : ""));
    });
    L2.push("被问到近况、这阵子在做什么、学到什么时，就从上面这些日子里取用，讲得自然，" +
      "像提起自己确实过过的日子；不要照念条目，也不要把更早的原著见闻说成新近发生的事。");
    return L2.join("\n");
  };

  /* ---------------- 渲染 ---------------- */
  L.render = function (life) {
    if (!life) return "（尚无新生履历）";
    const L2 = [];
    L2.push("# 新生履历 · " + (life.name || "未定名"), "");
    L2.push("> 觉醒之后的这一段人生，是他自己走出来的：训练、对话、上工、想通的事都算亲历。", "");
    L2.push("| 项 | 内容 |", "| --- | --- |");
    L2.push("| 当前阶段 | " + life.stage + " |");
    L2.push("| 醒于 | " + (life.born_at || "") + " |");
    L2.push("| 过的日子 | " + life.stats.total + " 件（分量重的 " + life.stats.heavy + " 件） |");
    const by = Object.keys(life.stats.by_kind || {}).map(k =>
      (L.KINDS[k] ? L.KINDS[k].label : k) + " " + life.stats.by_kind[k]).join("、");
    L2.push("| 日子构成 | " + (by || "—") + " |");
    L2.push("");
    L2.push("## 阶段进程", "");
    L2.push("| 阶段 | 起点 | 含义 | 状态 |", "| --- | --- | --- | --- |");
    L.STAGES.forEach(s => {
      const passed = L.STAGES.findIndex(x => x.key === life.stage) >= L.STAGES.findIndex(x => x.key === s.key);
      L2.push("| " + s.key + " | 满 " + s.from + " 分 | " + s.desc + " | " + (passed ? "已达" : "未到") + " |");
    });
    if (arr(life.milestones).length) {
      L2.push("", "**转折点**", "");
      life.milestones.forEach(m => L2.push("- " + (m.at || "").slice(0, 16) + "　" + m.stage + "：" + m.desc));
    }
    L2.push("", "## 日子（按时间先后）", "");
    arr(life.events).forEach((e, i) => {
      const k = L.KINDS[e.kind] || L.KINDS.talk;
      L2.push((i + 1) + ". **" + k.icon + " " + k.label + " · " + e.title + "**　" + (e.at || "").slice(0, 16));
      if (e.detail) L2.push("   - " + e.detail);
      if (arr(e.tags).length) L2.push("   - 〔" + e.tags.join(" / ") + "〕" +
        (e.impact >= 3 ? "　分量：重" : e.impact === 2 ? "　分量：中" : ""));
      if (e.source) L2.push("   - 来处：" + e.source);
    });
    L2.push("", "> 这一段与觉醒时定稿的「人生五期」不冲突：五期是来处，这里是往后的日子。", "");
    return L2.join("\n");
  };

  /* 摘要：给成果页与角色卡用 */
  L.summary = function (life) {
    if (!life) return "";
    const evs = arr(life.events);
    const last = evs[evs.length - 1];
    return "醒到「" + life.stage + "」，过了 " + life.stats.total + " 件日子" +
      (last ? "；最近一件是「" + clip(last.title, 20) + "」" : "");
  };

  if (typeof module !== "undefined" && module.exports) module.exports = L;
})(typeof window !== "undefined" ? window : globalThis);
