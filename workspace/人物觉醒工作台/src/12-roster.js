/* ============================================================
 * 人物觉醒工作台 v8.0 · 12 角色库（多角色保存 · 调用 · 对比 · 迭代）
 *
 * 目的：觉醒角色不该跑完就散。存进角色库，随时调用、对比、打磨，
 *      重复使用同一角色时他的新生履历会继续累积。
 *
 * 存储：v8.4 起支持「本机常驻」——桥接启动后主档案落盘到 data/roster.json，
 *      浏览器 localStorage 只作离线镜像（硬盘为准，最多 500 个 / 48MB）；
 *      无桥接时退回纯浏览器模式（20 个 / 4.5MB），可导出/导入 JSON 迁移。
 * ============================================================ */
(function (root) {
  "use strict";
  const AW = root.AW || (root.AW = {});
  const RS = AW.Roster = {};
  RS.VERSION = "8.4.0";

  const KEY = "aw-roster-v8";
  const LOCAL_MAX_ITEMS = 20;
  const LOCAL_MAX_BYTES = 4.5 * 1024 * 1024;
  const DISK_MAX_ITEMS = 500;
  const DISK_MAX_BYTES = 48 * 1024 * 1024;
  const clip = (s, n) => { s = String(s == null ? "" : s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
  const arr = x => Array.isArray(x) ? x : [];
  const nowStr = () => new Date().toISOString().slice(0, 19).replace("T", " ");

  function storage() {
    try { return (typeof localStorage !== "undefined") ? localStorage : null; } catch (e) { return null; }
  }

  /* ---------------- 读写 ---------------- */
  let _mem = null, _diskOn = false, _diskHooks = null;
  function emptyStore() { return { version: RS.VERSION, items: [] }; }

  RS.isDisk = function () { return _diskOn; };

  /* 只读浏览器本地副本（用于本机常驻首次接管时合并旧角色） */
  RS.peekLocal = function () {
    const st = storage();
    if (!st) return emptyStore();
    try {
      const raw = st.getItem(KEY);
      if (!raw) return emptyStore();
      const o = JSON.parse(raw);
      return { version: o.version || RS.VERSION, items: arr(o.items), updated_at: o.updated_at || "" };
    } catch (e) {
      return emptyStore();
    }
  };

  function mirrorLocal(store) {
    const st = storage(); if (!st) return;
    try {
      if (arr(store.items).length > LOCAL_MAX_ITEMS) return; /* 超出浏览器上限就不镜像，硬盘为准 */
      const raw = JSON.stringify(store);
      if (raw.length * 2 > LOCAL_MAX_BYTES) return;
      st.setItem(KEY, raw);
    } catch (e) { /* 镜像失败不影响主流程 */ }
  }

  /* 切到「本机常驻」模式：主存储变成内存 + 硬盘，hooks.save(store) 负责异步落盘 */
  RS.useDisk = function (hooks) {
    _diskOn = true; _diskHooks = hooks || null;
    if (!_mem) _mem = emptyStore();
    return RS.load();
  };

  /* 退回纯浏览器模式（无桥接 / 桥接断开重启时） */
  RS.useLocal = function () { _diskOn = false; _diskHooks = null; _mem = null; };

  /* 首次接管：硬盘档案为准，把只存在浏览器里的旧角色并回来，不丢任何一方 */
  RS.adoptDisk = function (diskRoster, localStore) {
    const disk = (diskRoster && Array.isArray(diskRoster.items)) ? diskRoster : emptyStore();
    const local = (localStore && Array.isArray(localStore.items)) ? localStore : emptyStore();
    const map = new Map();
    disk.items.forEach(x => { if (x && (x.id || x.name)) map.set(x.id || x.name, x); });
    let merged = 0;
    local.items.forEach(x => {
      if (x && (x.id || x.name) && !map.has(x.id || x.name)) { map.set(x.id || x.name, x); merged++; }
    });
    _mem = { version: RS.VERSION, items: Array.from(map.values()).slice(0, DISK_MAX_ITEMS) };
    _mem.updated_at = nowStr();
    mirrorLocal(_mem);
    return { store: _mem, from_disk: disk.items.length, from_local: merged, count: _mem.items.length };
  };

  RS.load = function () {
    if (_diskOn) {
      if (!_mem) _mem = emptyStore();
      return _mem;
    }
    return RS.peekLocal();
  };

  RS.save = function (store) {
    store = store || emptyStore();
    store.version = RS.VERSION;
    store.updated_at = nowStr();
    if (_diskOn) {
      _mem = store;
      if (arr(store.items).length > DISK_MAX_ITEMS)
        return { ok: false, note: "角色库已满（本机常驻上限 " + DISK_MAX_ITEMS + " 个）：请先删掉不用的角色" };
      const raw = JSON.stringify(store);
      const bytes = (typeof Blob !== "undefined") ? new Blob([raw]).size : raw.length * 2;
      if (bytes > DISK_MAX_BYTES)
        return { ok: false, note: "角色库过大（" + Math.round(bytes / 1048576 * 10) / 10 + " MB，上限 48 MB）" };
      mirrorLocal(store);
      if (_diskHooks && typeof _diskHooks.save === "function") {
        try { _diskHooks.save(store); } catch (e) { /* 落盘队列失败不阻塞界面 */ }
      }
      return { ok: true, bytes, count: store.items.length, disk: true };
    }
    const st = storage();
    if (!st) return { ok: false, note: "当前环境无本地存储：请用「导出 .json」保存角色库" };
    if (arr(store.items).length > LOCAL_MAX_ITEMS)
      return { ok: false, note: "角色库已满（上限 " + LOCAL_MAX_ITEMS + " 个）：请先删掉不用的角色" };
    const raw = JSON.stringify(store);
    const bytes = (typeof Blob !== "undefined") ? new Blob([raw]).size : raw.length * 2;
    if (bytes > LOCAL_MAX_BYTES)
      return { ok: false, note: "角色库过大（" + Math.round(bytes / 1048576 * 10) / 10 + " MB，上限 4.5 MB）：请删掉不用的角色或先导出备份" };
    try { st.setItem(KEY, raw); return { ok: true, bytes, count: store.items.length }; }
    catch (e) { return { ok: false, note: "写入失败：" + e.message }; }
  };

  /* ---------------- 增删改 ---------------- */
  RS.get = function (id) { return RS.load().items.find(x => x.id === id) || null; };

  RS.add = function (item) {
    if (!item || !item.name) return { ok: false, note: "角色缺少姓名" };
    const store = RS.load();
    item.id = item.id || ("ro-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e5).toString(36));
    item.created_at = item.created_at || nowStr();
    item.updated_at = nowStr();
    const i = store.items.findIndex(x => x.id === item.id);
    if (i >= 0) store.items[i] = item; else store.items.unshift(item);
    const r = RS.save(store);
    return Object.assign({ ok: r.ok, item }, r);
  };

  RS.remove = function (id) {
    const store = RS.load();
    const before = store.items.length;
    store.items = store.items.filter(x => x.id !== id);
    if (store.items.length === before) return { ok: false, note: "未找到该角色" };
    return RS.save(store);
  };

  RS.clear = function () {
    const st = storage();
    if (st) { try { st.removeItem(KEY); } catch (e) { /* 忽略 */ } }
    if (_diskOn) {
      _mem = emptyStore();
      if (_diskHooks && typeof _diskHooks.save === "function") {
        try { _diskHooks.save(emptyStore()); } catch (e) { /* 忽略 */ }
      }
    }
    return { ok: true };
  };

  /* 记录一次「上工」，让同一个角色重复使用时履历继续长 */
  RS.touch = function (id, event) {
    const item = RS.get(id);
    if (!item) return { ok: false, note: "未找到该角色" };
    item.newlife = item.newlife || null;
    if (item.newlife && AW.NewLife && event) {
      try { AW.NewLife.add(item.newlife, event); } catch (e) { /* 忽略 */ }
    }
    item.updated_at = nowStr();
    item.stats = item.stats || {};
    item.stats.uses = (item.stats.uses || 0) + 1;
    return RS.add(item);
  };

  /* ---------------- 从成果构建条目 ---------------- */
  RS.fromResult = function (res, draft, extra) {
    res = res || {}; draft = draft || {}; extra = extra || {};
    const shell = extra.shell || res.shell || null;
    const av = res.appearance || {};
    const ip = av.image_prompt || {};
    const p = (draft && draft.profile) || {};
    const life = res.life || {};
    return {
      id: extra.id || ("ro-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e5).toString(36)),
      name: (shell && shell.name) || res.name || "未定名",
      created_at: nowStr(), updated_at: nowStr(),
      source: { work: (draft.meta && draft.meta.work) || "", character: (draft.meta && draft.meta.character) || "", seed: res.seed || "" },
      shell: shell,
      memory: extra.memory || null,
      originality: extra.originality || null,
      newlife: extra.newlife || null,
      core: {
        system: res.system || (res.chat && res.chat.system) || "",
        cornerstone: (res.chat && res.chat.cornerstone) || p.cornerstone || "",
        priorities: arr(res.chat && res.chat.priorities).length ? res.chat.priorities : arr(p.priorities),
        negative: arr(p.negative),
        traits: arr(res.traits).map(t => ({ id: t.id, category: t.category, text: t.text })),
        speech: p.speech || "",
        signature_lines: arr(res.chat && res.chat.signature_lines),
        one_line: p.one_line || ""
      },
      appearance: {
        portrait_text: av.portrait_text || "",
        zh: ip.zh || "", en: ip.en || "", negative: ip.negative || ""
      },
      life: {
        anchor_age: life.anchor_age, anchor_stage: life.anchor_stage,
        arc_type: life.arc_type, narrative_tone: life.narrative_tone,
        lie: life.lie, truth: life.truth, want: life.want, need: life.need,
        flaws: arr(life.flaws),
        stages: arr(life.stages).map(s => ({ stage: s.stage, age_range: s.age_range, events: s.events }))
      },
      kb: extra.kb || null,
      stats: { trained: extra.trained || 0, talks: extra.talks || 0, jobs: extra.jobs || 0, uses: 0 },
      notes: clip(extra.notes || "", 300),
      tags: arr(extra.tags).slice(0, 8)
    };
  };

  /* ---------------- 对比两个角色 ---------------- */
  RS.compare = function (a, b) {
    if (!a || !b) return "（需要两个角色才能对比）";
    const row = (k, x, y) => "| " + k + " | " + clip(x, 60).replace(/\|/g, "／") + " | " + clip(y, 60).replace(/\|/g, "／") + " |";
    const L = [];
    L.push("# 角色对比 · " + a.name + " × " + b.name, "");
    L.push("| 项 | " + a.name + " | " + b.name + " |", "| --- | --- | --- |");
    const sa = a.shell || {}, sb = b.shell || {};
    L.push(row("时代", sa.era || "—", sb.era || "—"));
    L.push(row("世界观", sa.world || "—", sb.world || "—"));
    L.push(row("身份职业", sa.role || "—", sb.role || "—"));
    L.push(row("基调", (sa.tone && sa.tone.text) || "—", (sb.tone && sb.tone.text) || "—"));
    L.push(row("基石", a.core.cornerstone || "—", b.core.cornerstone || "—"));
    L.push(row("首要优先级", arr(a.core.priorities)[0] || "—", arr(b.core.priorities)[0] || "—"));
    L.push(row("口头禅", arr(a.core.signature_lines)[0] || "—", arr(b.core.signature_lines)[0] || "—"));
    L.push(row("新生阶段", (a.newlife && a.newlife.stage) || "—", (b.newlife && b.newlife.stage) || "—"));
    L.push(row("原创度", (a.originality && a.originality.score) != null ? a.originality.score + " 分" : "—",
      (b.originality && b.originality.score) != null ? b.originality.score + " 分" : "—"));
    L.push("", "## 说话方式差异", "");
    L.push("- **" + a.name + "**：" + clip(a.core.speech || "—", 160));
    L.push("- **" + b.name + "**：" + clip(b.core.speech || "—", 160));
    L.push("", "## 用法建议", "");
    L.push("- 两人同场时，一个偏「" + clip(arr(a.core.priorities)[0] || "守", 12) + "」，一个偏「" +
      clip(arr(b.core.priorities)[0] || "破", 12) + "」，正好能顶得上。");
    L.push("- 演对手戏前先各自看一眼对方的负向清单，避免让角色做出他绝不会做的事。");
    return L.join("\n");
  };

  /* ---------------- 角色卡（可直接贴进自己的小说/剧本） ---------------- */
  RS.card = function (item) {
    if (!item) return "（未选择角色）";
    const s = item.shell || {}, c = item.core || {}, av = item.appearance || {}, lf = item.life || {};
    const L = [];
    L.push("# " + item.name + " · 角色卡", "");
    L.push("> 可直接贴进作品的人物设定。灵魂取自觉醒，姓名、身份、世界与关系均为原创。", "");
    L.push("## 一句话", "");
    L.push(c.one_line || (item.name + "，" + (s.role || "一个") + "，" + ((s.tone && s.tone.text) || "把日子过下去") + "。"), "");

    L.push("## 外壳", "");
    L.push("| 项 | 内容 |", "| --- | --- |");
    L.push("| 姓名 | " + item.name + " |");
    L.push("| 时代 / 世界 | " + (s.era || "—") + " / " + (s.world || "—") + " |");
    L.push("| 身份 | " + (s.role || "—") + " |");
    L.push("| 年龄 | " + (s.age || "—") + " |");
    if (s.tone) L.push("| 这一生的基调 | " + s.tone.text + " |");
    L.push("| 想要 | " + (lf.want || (s.tone && s.tone.want) || "—") + " |");
    L.push("| 真正缺的 | " + (lf.need || (s.tone && s.tone.need) || "—") + " |");
    L.push("");

    if (arr(s.relations).length) {
      L.push("## 身边的人（位置，非姓名）", "");
      s.relations.forEach((x, i) => L.push((i + 1) + ". **" + x.place + "** —— " + x.note));
      L.push("");
    }

    L.push("## 性格内核", "");
    L.push("- **基石（一句话信条）**：「" + (c.cornerstone || "—") + "」");
    if (arr(c.priorities).length) {
      L.push("- **取舍顺序**：");
      c.priorities.forEach((x, i) => L.push("  " + (i + 1) + ". " + x));
    }
    if (arr(c.negative).length) {
      L.push("- **绝不会做的事**：");
      c.negative.slice(0, 6).forEach(x => L.push("  - " + x));
    }
    if (arr(c.traits).length) {
      L.push("- **与生俱来的性情**：");
      c.traits.forEach(t => L.push("  - 〔" + t.category + "〕" + t.text));
    }
    L.push("");

    L.push("## 说话方式", "");
    L.push(clip(c.speech || "—", 300), "");
    if (arr(c.signature_lines).length) {
      L.push("**口头常挂的**：");
      c.signature_lines.slice(0, 5).forEach(x => L.push("- 「" + x + "」"));
      L.push("");
    }

    if (av.portrait_text) {
      L.push("## 外貌（写实要点）", "");
      L.push(clip(av.portrait_text, 400), "");
    }

    if (lf.lie || lf.truth) {
      L.push("## 内在", "");
      if (lf.lie) L.push("- **他深信却不对的一句**：" + lf.lie);
      if (lf.truth) L.push("- **他要走到的那句**：" + lf.truth);
      if (arr(lf.flaws).length) L.push("- **必要的缺陷**：" + lf.flaws.join("；"));
      L.push("");
    }

    if (item.newlife) {
      L.push("## 新生履历（觉醒之后他自己过的日子）", "");
      L.push((AW.NewLife && AW.NewLife.summary ? AW.NewLife.summary(item.newlife) : "") + "。", "");
      arr(item.newlife.events).slice(-6).forEach(e =>
        L.push("- " + (e.at || "").slice(5, 16) + "　" + e.title + (e.detail ? "：" + clip(e.detail, 50) : "")));
      L.push("");
    }

    if (item.originality) {
      L.push("## 原创度", "");
      L.push("原创度 " + item.originality.score + " 分 · " + item.originality.level + " · 风险" + item.originality.risk, "");
    }

    L.push("## 使用提示", "");
    L.push("- 写他的戏时，先定「这件事他会怎么取舍」，再写他怎么说；不要让他为了剧情方便破掉负向清单。");
    L.push("- 他的台词要短，可留半截；不要让他解释自己的动机。");
    if (s.era) L.push("- 器物与称呼按「" + s.era + "」的规矩来，不要混入别的时代的东西。");
    L.push("");
    return L.join("\n");
  };

  /* ---------------- 导出 / 导入 ---------------- */
  RS.exportJSON = function () {
    const store = RS.load();
    return JSON.stringify({ version: RS.VERSION, exported_at: nowStr(), items: store.items }, null, 2);
  };

  RS.importJSON = function (text, mode) {
    let o;
    try { o = JSON.parse(String(text || "")); }
    catch (e) { return { ok: false, note: "不是合法的 JSON：" + e.message }; }
    const incoming = arr(o.items).length ? o.items : (o.name && o.core ? [o] : []);
    if (!incoming.length) return { ok: false, note: "文件里没有可导入的角色" };
    const store = RS.load();
    const merged = mode === "replace" ? incoming : incoming.concat(store.items);
    /* 按 id 去重，后来的覆盖先前的 */
    const map = new Map();
    merged.forEach(x => { if (x && x.name) map.set(x.id || x.name, x); });
    store.items = Array.from(map.values()).slice(0, _diskOn ? DISK_MAX_ITEMS : LOCAL_MAX_ITEMS);
    const r = RS.save(store);
    return Object.assign({ imported: incoming.length, total: store.items.length }, r);
  };

  /* 列表摘要 */
  RS.list = function () {
    return RS.load().items.map(x => {
      const evs = arr(x.newlife && x.newlife.events);
      const autoEvs = evs.filter(e => e && (e.source === "自主进化" || e.auto));
      const lastAuto = autoEvs.length ? autoEvs[autoEvs.length - 1] : null;
      return {
        id: x.id, name: x.name, updated_at: x.updated_at,
        era: (x.shell && x.shell.era) || "", world: (x.shell && x.shell.world) || "",
        role: (x.shell && x.shell.role) || "",
        stage: (x.newlife && x.newlife.stage) || "",
        score: (x.originality && x.originality.score) != null ? x.originality.score : null,
        uses: (x.stats && x.stats.uses) || 0,
        notes: x.notes || "",
        auto: autoEvs.length,
        last_auto: lastAuto ? { at: lastAuto.at || "", title: lastAuto.title || "", detail: lastAuto.detail || "" } : null
      };
    });
  };

  /* ---------------- 角色日报（自主进化记录汇总） ---------------- */
  RS.autoEvents = function () {
    const out = [];
    RS.load().items.forEach(x => {
      const evs = arr(x.newlife && x.newlife.events);
      evs.forEach(e => {
        if (e && (e.source === "自主进化" || e.auto)) {
          out.push({ role: x.name || "", role_id: x.id || "", at: e.at || "",
            title: e.title || "", detail: e.detail || "" });
        }
      });
    });
    out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    return out;
  };

  RS.diary = function (limit) {
    const all = RS.autoEvents();
    const n = limit || 30;
    const show = all.slice(-n);
    if (!show.length) {
      return "（角色日报：还没有自主进化的记录。把带新生履历的角色存入角色库并同步到本机硬盘后，守护进程会在你不看时让他们独自想通一些事。）";
    }
    const by = {};
    show.forEach(e => { (by[e.role] = by[e.role] || []).push(e); });
    const L = [];
    L.push("# 角色日报 · 他们在你不在时想通的事", "");
    L.push("累计 " + all.length + " 条自主记录；以下为最近 " + show.length + " 条。", "");
    Object.keys(by).forEach(role => {
      L.push("## " + role, "");
      by[role].forEach(e => L.push("- **" + String(e.at).slice(5, 16) + "**　" + e.title + "：" + e.detail));
      L.push("");
    });
    return L.join("\n");
  };

  if (typeof module !== "undefined" && module.exports) module.exports = RS;
})(typeof window !== "undefined" ? window : globalThis);
