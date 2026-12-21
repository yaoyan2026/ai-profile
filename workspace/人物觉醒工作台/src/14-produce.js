/* ============================================================
 * 人物觉醒工作台 v8.2 · 14 剧团制作（角色管理 · 背景设计 · 服化道 · 分镜 · 剧本）
 *
 * 目的：把派工台从「点一下出段字」升级为真正的剧团制作台。
 *   1) 角色列表：卡片式，带特点与简介，可添加、可删除
 *   2) 背景设计栏：时代、地理、社会环境、气氛，独立于情境
 *   3) 服化道自动设计：角色服装、场景陈设，一键生成
 *   4) 自动分镜：每场戏演完自动拆成镜头表
 *   5) 剧本输出：角色 + 场景 + 背景 + 对白 + 分镜的完整剧本
 *
 * 全部走本地大模型（AW.Ollama）；无模型时用规则骨架兜底并标注。
 * ============================================================ */
(function (root) {
  "use strict";
  const AW = root.AW || (root.AW = {});
  const PR = AW.Produce = {};
  PR.VERSION = "8.5.0";

  const clip = (s, n) => { s = String(s == null ? "" : s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
  const arr = x => Array.isArray(x) ? x : [];
  const nowStr = () => new Date().toISOString().slice(0, 19).replace("T", " ");
  const uniq = a => Array.from(new Set(arr(a).filter(Boolean)));
  const craft = () => AW.Craft || null;

  /* v8.5：从剧团角色推断时代，生成强制考据块；Craft 未加载时返回 null */
  function eraOf(cast, extra) {
    const C = craft();
    if (!C || !C.eraInfo) return null;
    return C.eraInfo(arr(cast), extra || "");
  }
  /* 从模型输出里按「项目：内容」抽取字段 */
  function pickFields(txt, labels) {
    const out = {};
    labels.forEach(pair => {
      const key = pair[0], pat = pair[1];
      const m = String(txt || "").match(new RegExp("(?:^|\\n)\\s*(?:[-*•·]|\\d+[.、])?\\s*\\**\\s*" + pat + "\\s*\\**\\s*[：:]\\s*(.+)", "i"));
      out[key] = m ? clip(m[1].replace(/\*\*/g, ""), 180) : "";
    });
    return out;
  }

  /* ================= 一、角色档案 ================= */

  /* 从角色库条目 / 当前成果 / 手工表单，统一成「剧团角色」结构 */
  PR.actor = function (src) {
    if (!src) return null;
    if (src.traits && src.bio !== undefined) return src;         /* 已是剧团角色 */
    /* 优先用 Studio 的统一转换；没有 Studio 时自己兜底转换，避免模块顺序问题导致角色进不了剧团 */
    let base = (AW.Studio && AW.Studio.actor) ? AW.Studio.actor(src) : null;
    if (!base) {
      const c = src.core || {}, sh = src.shell || {}, ch = src.chat || {}, p = src.profile || {};
      if (!src.name && !sh.name && !c.system) return null;
      base = {
        name: sh.name || src.name || "未定名",
        core: {
          system: src.system || ch.system || c.system || "",
          cornerstone: ch.cornerstone || p.cornerstone || c.cornerstone || "",
          priorities: arr(ch.priorities).length ? ch.priorities : (arr(c.priorities).length ? c.priorities : arr(p.priorities)),
          negative: arr(c.negative).length ? c.negative : arr(p.negative),
          signature_lines: arr(ch.signature_lines).length ? ch.signature_lines : arr(c.signature_lines),
          speech: p.speech || c.speech || "",
          one_line: p.one_line || c.one_line || "",
          traits: arr(c.traits)
        },
        shell: sh,
        newlife: src.newlife || null
      };
    }
    const core = base.core || {};
    const shell = base.shell || {};
    const item = src.core ? src : null;                          /* 角色库条目带更多字段 */
    const traits = arr(core.traits).length ? core.traits
      : arr(item && item.core && item.core.traits);
    return {
      id: (item && item.id) || ("ac-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e5).toString(36)),
      name: base.name,
      traits: traits.map(t => (typeof t === "string" ? t : (t.text || ""))).filter(Boolean),
      bio: (item && item.core && item.core.one_line) || core.one_line || "",
      speech: core.speech || "",
      cornerstone: core.cornerstone || "",
      priorities: arr(core.priorities),
      negative: arr(core.negative),
      signature_lines: arr(core.signature_lines),
      era: shell.era || "",
      world: shell.world || "",
      role: shell.role || "",
      age: shell.age || "",
      costume: (item && item.costume) || "",
      costume_note: (item && item.costume_note) || "",
      gender: (shell && (shell.gender || shell.sex)) || (item && item.gender) || "",
      newlife: (item && item.newlife) || base.newlife || null,
      src: src
    };
  };

  /* 手工新增角色（用户自己填的） */
  PR.manual = function (f) {
    f = f || {};
    return {
      id: "ac-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e5).toString(36),
      name: clip(f.name, 30) || "未命名角色",
      traits: String(f.traits || "").split(/[，,、;；\n]/).map(s => s.trim()).filter(Boolean).slice(0, 8),
      bio: String(f.bio || "").trim(),
      speech: String(f.speech || "").trim(),
      cornerstone: String(f.cornerstone || "").trim(),
      priorities: String(f.priorities || "").split(/[，,、\n]/).map(s => s.trim()).filter(Boolean).slice(0, 5),
      negative: [],
      signature_lines: String(f.signature_lines || "").split(/[\n]/).map(s => s.trim()).filter(Boolean).slice(0, 5),
      era: String(f.era || "").trim(),
      world: String(f.world || "").trim(),
      role: String(f.role || "").trim(),
      age: String(f.age || "").trim(),
      costume: "", costume_note: "",
      manual: true, created_at: nowStr()
    };
  };

  /* 角色简介：没有就按已有字段拼一段 */
  PR.bioOf = function (a) {
    if (!a) return "";
    if (a.bio) return a.bio;
    const L = [];
    if (a.role) L.push(a.role);
    if (a.era || a.world) L.push("身处" + [a.era, a.world].filter(Boolean).join("·"));
    if (a.cornerstone) L.push("信「" + clip(a.cornerstone, 30) + "」");
    if (arr(a.priorities)[0]) L.push("遇事先顾" + clip(a.priorities[0], 20));
    return L.join("，") + (L.length ? "。" : "");
  };

  /* 角色特点：没有就按优先级与性情拼 */
  PR.traitsOf = function (a) {
    if (!a) return [];
    if (arr(a.traits).length) return a.traits;
    return uniq(arr(a.priorities).slice(0, 3).concat(arr(a.negative).slice(0, 2).map(x => "不做：" + clip(x, 14))));
  };

  /* 列表渲染用摘要 */
  PR.summary = function (a) {
    return {
      id: a.id, name: a.name,
      traits: PR.traitsOf(a).slice(0, 6),
      bio: PR.bioOf(a),
      role: a.role || "", era: a.era || "", world: a.world || "", age: a.age || "",
      costume: a.costume || "",
      manual: !!a.manual
    };
  };

  /* 列表 Markdown（供下载与预览） */
  PR.renderCast = function (list) {
    const L = ["# 剧团角色表 · 共 " + arr(list).length + " 人", ""];
    if (!arr(list).length) return "（剧团里还没有角色）";
    arr(list).forEach((a, i) => {
      const s = PR.summary(a);
      L.push("## " + (i + 1) + ". " + s.name + (s.manual ? "（手动添加）" : ""), "");
      L.push("**简介**：" + (s.bio || "（未填）"), "");
      L.push("**特点**：" + (s.traits.length ? s.traits.join("、") : "（未填）"), "");
      if (s.role || s.era) L.push("**身份**：" + [s.role, s.age, s.era, s.world].filter(Boolean).join(" · "), "");
      if (s.costume) L.push("**服装**：" + s.costume, "");
    });
    return L.join("\n");
  };

  /* ================= 二、背景设计 ================= */

  PR.BG_FIELDS = [
    { key: "era", label: "时代背景", hint: "什么年代、什么世道" },
    { key: "place", label: "地理环境", hint: "城市/乡村/山野/海上，室内还是室外" },
    { key: "society", label: "社会环境", hint: "阶层、规矩、风气、人情" },
    { key: "mood", label: "气氛基调", hint: "压抑/松弛/肃杀/暖意" },
    { key: "detail", label: "环境细节", hint: "声音、气味、光线、器物" }
  ];

  PR.emptyBg = function () {
    return { era: "", place: "", society: "", mood: "", detail: "", props: "", lighting: "" };
  };

  /* 背景拼成给模型看的段落 */
  PR.bgText = function (bg) {
    bg = bg || {};
    const L = [];
    PR.BG_FIELDS.forEach(f => { if (bg[f.key]) L.push("【" + f.label + "】" + bg[f.key]); });
    if (bg.props) L.push("【陈设器物】" + bg.props);
    if (bg.lighting) L.push("【光线】" + bg.lighting);
    return L.join("\n");
  };

  /* 自动设计背景（v8.5：先读剧团角色的时代/身份/简介，时代考据强制 + 质检修复） */
  PR.designBg = async function (conn, opts) {
    opts = opts || {};
    const C = craft();
    const cast = arr(opts.cast);
    const brief = String(opts.brief || "").trim();
    const info = eraOf(cast, [opts.era, brief, opts.bg && opts.bg.era].filter(Boolean).join(" "));
    const castText = C && cast.length ? C.castDigest(cast) : cast.map(a => a.name + (a.role ? "（" + a.role + "）" : "")).join("、");
    const bg = PR.emptyBg();
    const off = () => (C ? C.offlineBg(info && info.key) : PR.offlineBg(opts));

    if (!conn || !conn.ok || !C) {
      return { ok: true, engine: "offline", bg: off(), era: info ? info.label : "", era_key: info ? info.key : "", note: "本地模型未连接，已用规则骨架" };
    }
    const parse = txt => {
      const f = pickFields(txt, [["era", "时代背景"], ["place", "地理环境"], ["society", "社会环境"], ["mood", "气氛基调"], ["detail", "环境细节"], ["props", "陈设器物"]]);
      return f;
    };
    const validate = txt => {
      const f = parse(txt);
      const hits = C.scanEra(txt, info);
      const miss = [];
      if (!f.era) miss.push("时代背景");
      if (!f.place) miss.push("地理环境");
      if (!f.society) miss.push("社会环境");
      if (!f.mood) miss.push("气氛基调");
      if (!f.detail) miss.push("环境细节");
      if (!f.props) miss.push("陈设器物");
      const issues = [];
      if (miss.length) issues.push("缺少：" + miss.join("、"));
      if (hits.length) issues.push("出现时代错置词：" + hits.join("、"));
      return { pass: issues.length === 0, score: Math.max(0, 100 - miss.length * 10 - hits.length * 15), issues, missing: miss, hits, fields: f };
    };
    const sys = "你是影视美术指导兼历史考据顾问。按给定情境与剧团角色信息设计一个可拍摄的场景背景，严格遵守时代考据，不得把不同朝代的服饰、地名、官称、器物混在一起。" +
      "只写看得见、听得到、闻得到的具体东西，不写形容词堆砌，不写心理与剧情。" +
      "严格按下面六行输出，每行以「项目：内容」格式，不要表头、不要多余说明：\n" +
      "时代背景：\n地理环境：\n社会环境：\n气氛基调：\n环境细节：\n陈设器物：" +
      (info ? "\n\n" + info.block : "");
    const ask = "【情境】" + (brief || "（未给情境，请按角色身份与时代合理设定）") +
      (castText ? "\n\n【剧团角色（必须读取并保持一致）】\n" + castText : "") +
      (info ? "\n\n【时代判定】" + info.label : "") +
      (opts.era ? "\n【已填时代字段】" + opts.era : "") +
      "\n\n请设计这个场景的背景：时代、地理、社会、气氛、细节、器物全部匹配上述角色的时代与身份。";
    try {
      const r = await C.askChecked(conn, {
        model: opts.model || "", system: sys, ask: ask, num_predict: 620, temperature: 0.8, timeout: 80000, signal: opts.signal,
        validate: validate,
        repair: (t, c) => "上稿未通过质检：" + ((c && c.issues || []).join("；")) + "。请严格按【时代考据】改正，保持六行「项目：内容」格式重写完整六行。"
      });
      if (r.ok) {
        const f = r.check.fields;
        bg.era = f.era; bg.place = f.place; bg.society = f.society; bg.mood = f.mood; bg.detail = f.detail; bg.props = f.props;
        return { ok: true, engine: "ollama", model: r.model, seconds: r.seconds, bg, era: info ? info.label : "", era_key: info ? info.key : "", attempts: r.attempts, warnings: [] };
      }
      return { ok: true, engine: "offline", bg: off(), era: info ? info.label : "", era_key: info ? info.key : "", check: r.check, warnings: (r.check && r.check.hits) || [], note: "模型稿未过质检（" + ((r.check && r.check.issues || []).join("；") || "格式不全") + "），已用时代规则骨架" };
    } catch (e) {
      return { ok: true, engine: "offline", bg: off(), era: info ? info.label : "", era_key: info ? info.key : "", note: "大模型不可用，已用时代规则骨架：" + e.message };
    }
  };

  PR.offlineBg = function (opts) {
    opts = opts || {};
    const C = craft();
    if (C && C.offlineBg) {
      const d = C.detectEra(arr(opts.cast), [opts.era, opts.eraKey].filter(Boolean).join(" "));
      return C.offlineBg(opts.eraKey || d.key);
    }
    return {
      era: opts.era || "当代",
      place: "一间临街的旧屋，窗朝西，下午的光斜进来",
      society: "熟人社会，人情比规矩重，谁家的事半条街都晓得",
      mood: "表面平静，底下压着没说出口的事",
      detail: "远处有车声，屋里能听见钟摆；空气里有茶凉掉的味道",
      props: "旧木桌、搪瓷缸、一摞没写完的纸、墙上挂着旧照片",
      lighting: "侧逆光，阴影偏重"
    };
  };

  /* ================= 三、服装与场景自动设计 ================= */

  PR.designCostume = async function (conn, opts) {
    opts = opts || {};
    const a = opts.actor;
    if (!a) return { ok: false, note: "请先选一个角色" };
    const C = craft();
    const cast = arr(opts.cast).length ? arr(opts.cast) : [a];
    if (!cast.some(x => x && x.name === a.name)) cast.unshift(a);
    const info = eraOf(cast, [a.era, a.world, a.role, a.age, opts.brief, opts.bg && opts.bg.era].filter(Boolean).join(" "));
    const off = () => PR.offlineCostume(a, { cast: cast, eraKey: info && info.key, branch: true });

    if (!conn || !conn.ok || !C) return { ok: true, engine: "offline", costume: off(), era: info ? info.label : "", era_key: info ? info.key : "", note: "本地模型未连接，已用规则骨架" };
    const parse = txt => pickFields(txt, [["daily", "日常装"], ["key", "关键场次装"], ["accessory", "配件"], ["shoes", "鞋子"], ["state", "穿着状态"]]);
    const validate = txt => {
      const f = parse(txt);
      const hits = C.scanEra(txt, info);
      const miss = [];
      if (!f.daily) miss.push("日常装");
      if (!f.key) miss.push("关键场次装");
      if (!f.accessory) miss.push("配件");
      if (!f.shoes) miss.push("鞋子");
      if (!f.state) miss.push("穿着状态");
      const issues = [];
      if (miss.length) issues.push("缺少：" + miss.join("、"));
      if (hits.length) issues.push("出现时代错置词：" + hits.join("、"));
      return { pass: issues.length === 0, score: Math.max(0, 100 - miss.length * 14 - hits.length * 20), issues, missing: miss, hits, fields: f };
    };
    const sys = "你是影视造型指导兼历史服饰考据顾问。必须先把角色放进他所处的时代、地域与身份里，再设计一套戏服。" +
      "只写具体的面料、颜色、款式、纹样、配件、发式与穿着状态，不写品牌，不写抽象气质。" +
      "同场角色若属同一时代，服装形制必须统一；官民、士商、年龄与性别不同，形制与颜色必须区分，不得僭越，不得混入其他朝代的标志性服饰或现代服装。" +
      "严格按下面五行输出，每行「项目：内容」：\n日常装：\n关键场次装：\n配件：\n鞋子：\n穿着状态：" +
      (info ? "\n\n" + info.block : "");
    const ask = "【剧团角色档案（必须完整读取）】\n" + C.castDigest(cast) +
      "\n\n【本次设计对象】" + a.name + "（身份：" + [a.role, a.age].filter(Boolean).join(" · ") + "；时代/世界：" + [a.era, a.world].filter(Boolean).join(" · ") + "）" +
      (info ? "\n【时代判定】" + info.label : "") +
      (opts.bg && opts.bg.era ? "\n【场景时代字段】" + opts.bg.era : "") +
      (opts.brief ? "\n【情境】" + opts.brief : "") +
      "\n\n请只给「" + a.name + "」设计服装：形制、面料、颜色、纹样、发式/头饰、配件、鞋履与穿着状态都必须符合" + (info ? info.label : "其时代与身份") + "。";
    try {
      const r = await C.askChecked(conn, {
        model: opts.model || "", system: sys, ask: ask, num_predict: 560, temperature: 0.8, timeout: 80000, signal: opts.signal,
        validate: validate,
        repair: (t, c) => "上稿未通过质检：" + ((c && c.issues || []).join("；")) + "。请严格按时代考据与角色身份改写，保持五行「项目：内容」格式重写全部五项。"
      });
      if (r.ok) return { ok: true, engine: "ollama", model: r.model, seconds: r.seconds, costume: r.check.fields, era: info ? info.label : "", era_key: info ? info.key : "", attempts: r.attempts, warnings: [] };
      return { ok: true, engine: "offline", costume: off(), era: info ? info.label : "", era_key: info ? info.key : "", check: r.check, warnings: (r.check && r.check.hits) || [], note: "模型稿未过质检（" + ((r.check && r.check.issues || []).join("；") || "格式不全") + "），已用时代规则骨架" };
    } catch (e) {
      return { ok: true, engine: "offline", costume: off(), era: info ? info.label : "", era_key: info ? info.key : "", note: "大模型不可用，已用时代规则骨架：" + e.message };
    }
  };

  PR.offlineCostume = function (a, opts) {
    opts = opts || {};
    const C = craft();
    if (C && C.offlineCostume) {
      const cast = arr(opts.cast).length ? arr(opts.cast) : (a ? [a] : []);
      const d = C.detectEra(cast, [opts.eraKey, a && a.era, a && a.world, a && a.role].filter(Boolean).join(" "));
      const key = opts.eraKey || d.key;
      return C.offlineCostume(key, C.genderOf(a || {}));
    }
    const plain = /当代|现代|20\d\d/.test((a && a.era) || "") || !(a && a.era);
    return plain ? {
      daily: "深灰棉质衬衫，袖口卷到小臂，外搭一件洗旧的卡其外套",
      key: "同色系换成深色西装外套，不打领带，领口敞一颗扣",
      accessory: "一块旧机械表，一条磨白的皮带",
      shoes: "黑色软皮便鞋，鞋头有折痕",
      state: "衣服穿得久但干净，领口略松，袖口有洗不掉的印子"
    } : {
      daily: "粗布直裰，颜色偏青灰，腰间系一条深色布带",
      key: "换一身浆洗过的深青长衫，外罩半臂",
      accessory: "一枚随身旧玉，一方叠好的手帕",
      shoes: "黑布鞋，鞋底纳得密",
      state: "衣角有磨损，袖口收得干净利落"
    };
  };

  PR.costumeText = function (c) {
    if (!c) return "";
    if (typeof c === "string") return c;
    const L = [];
    if (c.daily) L.push("日常装：" + c.daily);
    if (c.key) L.push("关键场次装：" + c.key);
    if (c.accessory) L.push("配件：" + c.accessory);
    if (c.shoes) L.push("鞋子：" + c.shoes);
    if (c.state) L.push("穿着状态：" + c.state);
    return L.join("\n");
  };

  /* 场景（陈设与机位）自动设计（v8.5：读取剧团角色时代/身份 + 时代考据强制） */
  PR.designScene = async function (conn, opts) {
    opts = opts || {};
    const C = craft();
    const cast = arr(opts.cast).length ? arr(opts.cast) : (opts.actor ? [opts.actor] : []);
    const brief = String(opts.brief || "").trim();
    const info = eraOf(cast, [opts.bg && opts.bg.era, brief, ...cast.map(a => [a.era, a.world, a.role].filter(Boolean).join(" "))].filter(Boolean).join(" "));
    const off = () => PR.offlineScene({ eraKey: info && info.key });

    if (!conn || !conn.ok || !C) return { ok: true, engine: "offline", scene: off(), era: info ? info.label : "", era_key: info ? info.key : "", note: "本地模型未连接，已用规则骨架" };
    const parse = txt => pickFields(txt, [["layout", "空间布局"], ["props", "主要陈设"], ["color", "色彩基调"], ["light", "光线设计"], ["camera", "机位建议"], ["sound", "声音设计"]]);
    const validate = txt => {
      const f = parse(txt);
      const hits = C.scanEra(txt, info);
      const miss = [];
      if (!f.layout) miss.push("空间布局");
      if (!f.props) miss.push("主要陈设");
      if (!f.color) miss.push("色彩基调");
      if (!f.light) miss.push("光线设计");
      if (!f.camera) miss.push("机位建议");
      if (!f.sound) miss.push("声音设计");
      const issues = [];
      if (miss.length) issues.push("缺少：" + miss.join("、"));
      if (hits.length) issues.push("出现时代错置词：" + hits.join("、"));
      return { pass: issues.length === 0, score: Math.max(0, 100 - miss.length * 10 - hits.length * 20), issues, missing: miss, hits, fields: f };
    };
    const sys = "你是影视美术与摄影指导，兼历史场景考据顾问。按情境与剧团角色设计一个可拍摄的场景，严格遵守时代考据。" +
      "只写具体的空间布局、建筑构件、陈设器物、色彩、光线、机位与声音，不写剧情与心理。" +
      "场景所在地点、建筑名称、街市/店铺招牌、官署衙门、器物与称谓必须与该角色时代一致，不得出现后代或现代的事物。" +
      "严格按下面六行输出，每行「项目：内容」：\n空间布局：\n主要陈设：\n色彩基调：\n光线设计：\n机位建议：\n声音设计：" +
      (info ? "\n\n" + info.block : "");
    const ask = "【情境】" + (brief || "（未给情境，请按角色时代与身份合理设定）") +
      (cast.length ? "\n\n【剧团角色（必须读取并保持一致）】\n" + C.castDigest(cast) : "") +
      (opts.bg && PR.bgText(opts.bg) ? "\n\n【背景设定】\n" + PR.bgText(opts.bg) : "") +
      (info ? "\n\n【时代判定】" + info.label : "") +
      "\n\n请设计这个场景：建筑、陈设、地名/店招、声音都要符合角色所处时代与身份。";
    try {
      const r = await C.askChecked(conn, {
        model: opts.model || "", system: sys, ask: ask, num_predict: 620, temperature: 0.8, timeout: 80000, signal: opts.signal,
        validate: validate,
        repair: (t, c) => "上稿未通过质检：" + ((c && c.issues || []).join("；")) + "。请严格按【时代考据】改正，保持六行「项目：内容」格式重写完整六行。"
      });
      if (r.ok) return { ok: true, engine: "ollama", model: r.model, seconds: r.seconds, scene: r.check.fields, era: info ? info.label : "", era_key: info ? info.key : "", attempts: r.attempts, warnings: [] };
      return { ok: true, engine: "offline", scene: off(), era: info ? info.label : "", era_key: info ? info.key : "", check: r.check, warnings: (r.check && r.check.hits) || [], note: "模型稿未过质检（" + ((r.check && r.check.issues || []).join("；") || "格式不全") + "），已用时代规则骨架" };
    } catch (e) {
      return { ok: true, engine: "offline", scene: off(), era: info ? info.label : "", era_key: info ? info.key : "", note: "大模型不可用，已用时代规则骨架：" + e.message };
    }
  };

  PR.offlineScene = function (opts) {
    opts = opts || {};
    const C = craft();
    if (C && C.offlineScene) {
      const key = opts.eraKey || (C.detectEra(arr(opts.cast), [opts.era, opts.brief].filter(Boolean).join(" ")) || {}).key;
      return C.offlineScene(key);
    }
    return {
      layout: "长方形房间，门在画面右侧，窗在左侧，桌子居中偏后",
      props: "一张旧木桌、两把椅子、桌上摊开的纸笔、墙角的柜子",
      color: "低饱和，青灰与暖木色为主",
      light: "主光从左侧窗进来，侧逆；暗部保留细节",
      camera: "中景开场，缓推到近景；反打时越过桌沿",
      sound: "室内安静，只有纸页声与远处环境底噪"
    };
  };

  PR.sceneText = function (s) {
    if (!s) return "";
    if (typeof s === "string") return s;
    const L = [];
    if (s.layout) L.push("空间布局：" + s.layout);
    if (s.props) L.push("主要陈设：" + s.props);
    if (s.color) L.push("色彩基调：" + s.color);
    if (s.light) L.push("光线设计：" + s.light);
    if (s.camera) L.push("机位建议：" + s.camera);
    if (s.sound) L.push("声音设计：" + s.sound);
    return L.join("\n");
  };

  /* ================= 四、自动分镜 ================= */

  /* 把一场戏（对白 + 场景）拆成镜头表 */
  PR.storyboard = async function (conn, opts) {
    opts = opts || {};
    const job = opts.job || {};
    const scene = opts.scene || {};
    const sys = "你是影视分镜师。把给定的一场戏拆成镜头表。" +
      "每个镜头写清：景别、镜头运动、画面内容、台词或声音。" +
      "严格按表格输出，每行一个镜头，用「 | 」分隔五列：\n" +
      "镜号 | 景别 | 运动 | 画面 | 台词/声音\n" +
      "不要写表头以外的多余说明，镜号从 1 开始连续编号。";
    const C = craft();
    /* v8.5：分镜只拍正文，不把戏核字段塞进画面描述 */
    const fullText = job.output || "";
    const onlyBody = (C && C.splitScene) ? (C.splitScene(fullText).body || fullText) : fullText;
    const body = job.kind === "duo" && arr(job.lines).length
      ? job.lines.map(l => l.who + "：" + l.text).join("\n")
      : onlyBody;
    const ask = "【这场戏】\n" + body +
      (job.brief ? "\n\n【情境】" + job.brief : "") +
      (PR.sceneText(scene) ? "\n\n【场景设计】\n" + PR.sceneText(scene) : "") +
      "\n\n请拆成 6-10 个镜头的分镜表。画面列要写出可见的动作、神情与道具，关键转折处给特写或近景。";
    if (!conn || !conn.ok) return { ok: true, engine: "offline", shots: PR.offlineShots(job), note: "本地模型未连接，已用规则骨架" };
    try {
      const res = await AW.Ollama.chat(conn, {
        model: opts.model || "", system: sys,
        messages: [{ role: "user", content: ask }],
        num_predict: 700, options: { temperature: 0.75 }, signal: opts.signal
      });
      const shots = PR.parseShots(String(res.content || ""));
      if (!shots.length) return { ok: true, engine: "offline", shots: PR.offlineShots(job), note: "模型输出无法解析，已用规则骨架" };
      return { ok: true, engine: "ollama", model: res.model, seconds: res.seconds, shots };
    } catch (e) {
      return { ok: true, engine: "offline", shots: PR.offlineShots(job), note: "大模型不可用，已用规则骨架：" + e.message };
    }
  };

  PR.parseShots = function (txt) {
    const out = [];
    String(txt || "").split("\n").forEach(line => {
      const t = line.trim().replace(/^\|/, "").replace(/\|$/, "");
      if (!t || /镜号|景别|---/.test(t)) return;
      const p = t.split("|").map(s => s.trim());
      if (p.length < 4) return;
      const no = (p[0].match(/\d+/) || [])[0];
      if (!no) return;
      out.push({
        no: Number(no),
        size: clip(p[1], 20) || "中景",
        move: clip(p[2], 20) || "固定",
        picture: clip(p[3], 180),
        audio: clip(p[4] || "", 160)
      });
    });
    return out.slice(0, 16);
  };

  PR.offlineShots = function (job) {
    const lines = job.kind === "duo" && arr(job.lines).length
      ? job.lines.map(l => ({ who: l.who, text: l.text }))
      : String(job.output || "").split("\n").filter(Boolean).map((t, i) => ({ who: i === 0 ? job.character : "", text: t }));
    const sizes = ["全景", "中景", "近景", "特写", "中景", "过肩", "近景", "特写"];
    const moves = ["固定", "缓推", "固定", "微推", "横移", "固定", "缓拉", "固定"];
    const shots = [{
      no: 1, size: "全景", move: "固定",
      picture: "建立镜头：交代环境与人物位置", audio: "环境底噪"
    }];
    lines.slice(0, 7).forEach((l, i) => {
      shots.push({
        no: i + 2, size: sizes[i % sizes.length], move: moves[i % moves.length],
        picture: (l.who ? l.who + "：" : "") + "说话时的动作与神情",
        audio: (l.who ? l.who + "：" : "") + clip(l.text, 60)
      });
    });
    shots.push({
      no: shots.length + 1, size: "中景", move: "缓拉",
      picture: "收尾：人物停下动作，画面留白", audio: "环境声渐起"
    });
    return shots;
  };

  PR.renderShots = function (shots) {
    if (!arr(shots).length) return "（尚无分镜）";
    const L = ["| 镜号 | 景别 | 运动 | 画面 | 台词/声音 |", "| --- | --- | --- | --- | --- |"];
    arr(shots).forEach(s => {
      L.push("| " + s.no + " | " + (s.size || "") + " | " + (s.move || "") + " | " +
        (s.picture || "").replace(/\|/g, "／") + " | " + (s.audio || "").replace(/\|/g, "／") + " |");
    });
    return L.join("\n");
  };

  /* ================= 五、剧本输出 ================= */

  /* 一场戏 → 完整剧本（含角色、场景、背景、对白、分镜） */
  PR.script = function (ctx) {
    ctx = ctx || {};
    const job = ctx.job || {}, cast = arr(ctx.cast), bg = ctx.bg || {}, scene = ctx.scene || {};
    const shots = arr(ctx.shots);
    const k = (AW.Studio && AW.Studio.KINDS && AW.Studio.KINDS[job.kind]) || { label: "上工" };
    const L = [];
    const title = ctx.title || (job.brief ? clip(job.brief, 26) : k.label);
    L.push("# 《" + title + "》", "");
    L.push("> 类型：" + k.label + "　生成时间：" + (job.at || nowStr()) +
      "　引擎：" + (job.engine === "ollama" ? "本地模型 " + (job.model || "") : "规则骨架"), "");

    L.push("## 一、人物", "");
    if (!cast.length) L.push("（未指定角色）", "");
    cast.forEach((a, i) => {
      const s = PR.summary(a);
      L.push("### " + (i + 1) + ". " + s.name, "");
      L.push("- **简介**：" + (s.bio || "（未填）"));
      L.push("- **特点**：" + (s.traits.length ? s.traits.join("、") : "（未填）"));
      if (s.role || s.age) L.push("- **身份**：" + [s.role, s.age].filter(Boolean).join(" · "));
      if (s.era || s.world) L.push("- **时代/世界**：" + [s.era, s.world].filter(Boolean).join(" · "));
      if (a.cornerstone) L.push("- **信条**：「" + a.cornerstone + "」");
      if (arr(a.priorities).length) L.push("- **取舍顺序**：" + a.priorities.join(" → "));
      if (arr(a.negative).length) L.push("- **绝不会做**：" + arr(a.negative).slice(0, 4).join("；"));
      if (a.speech) L.push("- **说话方式**：" + clip(a.speech, 200));
      if (arr(a.signature_lines).length) L.push("- **口头常挂**：" + arr(a.signature_lines).slice(0, 3).map(x => "「" + x + "」").join(" "));
      if (a.costume) L.push("- **服装**：" + (typeof a.costume === "string" ? a.costume : PR.costumeText(a.costume)));
      L.push("");
    });

    /* 人物关系 */
    if (cast.length > 1) {
      L.push("### 人物关系", "");
      L.push("| 角色 | 在这场戏里的位置 | 对手戏要点 |", "| --- | --- | --- |");
      cast.forEach(a => {
        const other = cast.filter(x => x.name !== a.name).map(x => x.name).join("、");
        const pr = arr(a.priorities)[0] || "守住自己的分寸";
        L.push("| " + a.name + " | 与 " + other + " 同场 | 先顾「" + clip(pr, 16) + "」，不替对方让路 |");
      });
      L.push("");
    }

    L.push("## 二、背景", "");
    const bgT = PR.bgText(bg);
    if (bgT) {
      PR.BG_FIELDS.forEach(f => { if (bg[f.key]) L.push("- **" + f.label + "**：" + bg[f.key]); });
      if (bg.props) L.push("- **陈设器物**：" + bg.props);
      if (bg.lighting) L.push("- **光线**：" + bg.lighting);
    } else L.push("（未设计背景）");
    const C0 = craft();
    const eraInfo = C0 && C0.eraInfo ? C0.eraInfo(cast, [bg.era, job.brief].filter(Boolean).join(" ")) : null;
    if (eraInfo) {
      L.push("- **时代考据**：" + eraInfo.label);
      if (eraInfo.profile && arr(eraInfo.profile.forbidden).length) {
        L.push("- **时代红线（全剧禁用）**：" + eraInfo.profile.forbidden.slice(0, 12).join("、") + "；服饰、地名、官称、器物、称谓必须符合该时代。");
      }
    }
    L.push("");

    L.push("## 三、场景", "");
    const scT = PR.sceneText(scene);
    if (scT) {
      const s = typeof scene === "string" ? {} : scene;
      if (s.layout) L.push("- **空间布局**：" + s.layout);
      if (s.props) L.push("- **主要陈设**：" + s.props);
      if (s.color) L.push("- **色彩基调**：" + s.color);
      if (s.light) L.push("- **光线设计**：" + s.light);
      if (s.camera) L.push("- **机位建议**：" + s.camera);
      if (s.sound) L.push("- **声音设计**：" + s.sound);
    } else L.push("（未设计场景）");
    L.push("");

    L.push("## 四、情境", "", job.brief || "（未填）", "");

    /* v8.5 本场戏卡：目标 / 阻碍 / 转折 / 两难选择 / 价值翻转 / 落点钩子 */
    const card = Object.assign({}, job.plan || {}, job.sceneCard || {});
    /* 兼容旧记录/外部传入：未带 sceneCard 时从正文头部的戏卡里补解析 */
    if (!card.pov && !card.goal && C0 && C0.splitScene && job.output) {
      const pc = C0.splitScene(String(job.output)).card || {};
      Object.keys(pc).forEach(k => { if (!card[k]) card[k] = pc[k]; });
    }
    if (job.plan && !card.pov) card.pov = job.character || "";
    if (job.plan && !card.goal && (job.plan.goalA || job.plan.goalB)) card.goal = [job.plan.goalA, job.plan.goalB].filter(Boolean).join("；");
    const cardRows = [
      ["视角人物", card.pov], ["本场目标", card.goal], ["阻碍", card.obstacle],
      ["冲突层次", card.layers], ["观众信息差", card.infoGap], ["转折", card.turn],
      ["两难选择", card.choice], ["价值翻转", card.valueShift], ["落点钩子", card.hook]
    ].filter(r => r[1]);
    if (cardRows.length) {
      L.push("### 本场戏卡（冲突设计）", "");
      L.push("| 项目 | 内容 |", "| --- | --- |");
      cardRows.forEach(r => L.push("| " + r[0] + " | " + String(r[1]).replace(/\|/g, "／") + " |"));
      L.push("");
    }

    L.push("## 五、对白与动作", "");
    if (job.kind === "duo" && arr(job.lines).length) {
      job.lines.forEach(l => L.push("**" + l.who + "**：" + l.text, ""));
    } else if (job.output) {
      const sp = C0 && C0.splitScene ? C0.splitScene(job.output) : { body: job.output, card: {} };
      const bodyText = (sp.body || job.output).trim();
      L.push("```", bodyText, "```", "");
      if (sp.card && sp.card.hook) L.push("> **本场落点/钩子**：" + sp.card.hook, "");
    } else L.push("（尚无内容）", "");

    /* 台词表：方便配音与排练 */
    const dlSrc = (job.kind !== "duo" && C0 && C0.splitScene) ? (C0.splitScene(String(job.output || "")).body || String(job.output || "")) : String(job.output || "");
    const dl = (job.kind === "duo" && arr(job.lines).length)
      ? job.lines.map(l => ({ who: l.who, text: l.text }))
      : (() => {
          const out = [];
          const lines = dlSrc.split("\n").map(s => s.trim()).filter(Boolean);
          const re = /^([^：:【】△]{1,14}(?:\s*[（(][^）)]{0,16}[）)])?)\s*[：:]\s*(.*)$/;
          for (let i = 0; i < lines.length; i++) {
            const s = lines[i];
            if (/^△/.test(s) || /^(场次|人物|第\s*\d+\s*场|【)/.test(s)) continue;
            const m = s.match(re);
            if (m) {
              const who = m[1].trim(), txt = String(m[2] || "").trim();
              if (txt) out.push({ who: who, text: txt });
              else {
                const nx = lines[i + 1] || "";
                if (nx && !/^△/.test(nx) && !/^[^：:【】△]{1,14}(?:\s*[（(][^）)]{0,16}[）)])?\s*[：:]\s*$/.test(nx)) { out.push({ who: who, text: nx }); i++; }
              }
              continue;
            }
            if (/[“"「]/.test(s)) out.push({ who: cast[0] ? cast[0].name : "", text: s });
          }
          return out;
        })();
    if (dl.length) {
      L.push("### 台词表", "");
      L.push("| 序 | 角色 | 台词 | 备注 |", "| --- | --- | --- | --- |");
      dl.forEach((x, i) => {
        const note = /[？?]/.test(x.text) ? "问句，尾音上扬" : (/[。！!]$/.test(x.text) ? "陈述，收住" : "话没说完，留半截");
        L.push("| " + (i + 1) + " | " + (x.who || "—") + " | " + x.text.replace(/\|/g, "／") + " | " + note + " |");
      });
      L.push("");
    }

    L.push("## 六、分镜", "", PR.renderShots(shots), "");

    L.push("## 七、道具与调度", "");
    const props = [];
    if (bg.props) props.push(bg.props);
    if (scene && scene.props) props.push(scene.props);
    L.push("- **道具**：" + (props.length ? uniq(props.join("、").split(/[、，,；;]/).map(s => s.trim())).join("、") : "（未指定，按场景陈设取用）"));
    L.push("- **调度**：人物走位跟着分镜里的景别走；关键台词前留一个停顿，不要抢话。");
    if (cast.length > 1) L.push("- **站位**：两人不要并排站；一人在光里、一人在暗处，画面才有张力。");
    L.push("");

    L.push("## 八、拍摄备注", "");
    L.push("- 人物台词照其取舍顺序走，不要为了剧情方便让他破掉自己的底线。");
    cast.forEach(a => {
      if (arr(a.negative).length) L.push("- **" + a.name + "** 绝不会做：" + arr(a.negative).slice(0, 3).join("；") + "。");
    });
    L.push("- 镜头尽量少而准，情绪靠动作与停顿，不靠解说。");
    if (cardRows.length) {
      L.push("- 冲突自检：本场必须让「" + (card.valueShift || "局面从被动翻到主动") + "」发生价值翻转；转折必须是动作或揭示，不得用巧合收场。");
      L.push("- 落点照钩子收：" + (card.hook || "停在没说完的那半句上"));
    } else {
      L.push("- 这场戏的落点放在「没说完的那半句」上，不要把话说尽。");
    }
    L.push("");
    return L.join("\n");
  };

  /* 整部工坊稿：每场戏一个剧本 */
  PR.scriptAll = function (jobs, ctxFn) {
    const list = arr(jobs);
    if (!list.length) return "（尚未上工）";
    const L = ["# 剧团剧本集 · 共 " + list.length + " 场", ""];
    list.forEach((j, i) => {
      L.push("---", "");
      L.push(PR.script(Object.assign({ job: j, title: "第 " + (i + 1) + " 场" }, (ctxFn && ctxFn(j, i)) || {})));
      L.push("");
    });
    return L.join("\n");
  };

  if (typeof module !== "undefined" && module.exports) module.exports = PR;
})(typeof window !== "undefined" ? window : globalThis);
