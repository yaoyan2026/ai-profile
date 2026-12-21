/* ============================================================
 * 人物觉醒工作台 v8.0 · 10 原创化改造引擎（外壳全换 · 灵魂保留）
 *
 * 目的：把觉醒角色改造成「可发表」的原创角色。
 *   · 灵魂（L1 形式层 DNA）不动：基石、决策优先级、负向清单、说话方式、
 *     新生性情、必要缺陷 —— 这些是「相通」的部分。
 *   · 外壳全部原创：姓名、时代、世界观、身份职业、身边关系、器物与地点。
 *
 * 三个能力：
 *   1) 外壳置换  R.shell(opts)            生成一套原创外壳
 *   2) 记忆分层  R.memory(res, draft)     清晰 / 模糊 / 似曾相识 / 已抹除
 *   3) 原创度检测 R.detect(res, draft)    量化与原著重合度，给可发表性
 *
 * 纯本地确定性计算，不发任何网络请求，不会带来卡顿。
 * ============================================================ */
(function (root) {
  "use strict";
  const AW = root.AW || (root.AW = {});
  const R = AW.Reborn = {};
  R.VERSION = "8.0.0";

  const clip = (s, n) => { s = String(s == null ? "" : s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
  const arr = x => Array.isArray(x) ? x : [];
  const uniq = a => Array.from(new Set(arr(a).filter(Boolean)));
  function rng(seed) { let s = (Number(seed) || 1) >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
  function pick(a, r) { return a[Math.floor(r() * a.length) % a.length]; }
  function shuffle(a, r) { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; }

  /* ---------------- 外壳池 ---------------- */
  /* 时代 → 可选世界观 */
  R.ERAS = {
    "古风": ["江湖", "修仙", "官场", "市井", "宅门"],
    "民国": ["江湖", "商战", "报馆", "市井"],
    "现代": ["都市", "悬疑", "职场", "日常", "校园"],
    "近未来": ["科幻", "赛博", "悬疑", "日常"],
    "架空": ["权谋", "冒险", "悬疑", "日常"]
  };

  /* 身份职业池：按「时代·世界观」给候选，用户可改成任意自定义 */
  const ROLES = {
    "古风·江湖": ["镖局账房", "药铺掌柜", "说书人", "渡口船家", "旧货行掌眼", "镖师", "茶楼伙计", "当铺朝奉"],
    "古风·修仙": ["丹房执事", "藏经阁看守", "散修", "符师", "灵植夫", "外门执事", "炼器学徒", "守山人"],
    "古风·官场": ["幕僚", "主簿", "师爷", "书吏", "巡检", "库大使", "奏折誊录"],
    "古风·市井": ["账房先生", "木匠", "铁匠", "茶博士", "货郎", "绸缎庄伙计", "刻字匠", "面摊掌勺"],
    "古风·宅门": ["账房", "管事", "教书先生", "护院", "门房", "采买"],
    "民国·江湖": ["镖局镖师", "戏班班主", "武馆教习", "跑江湖的郎中", "码头把头"],
    "民国·商战": ["洋行襄理", "纱厂账房", "货栈掌柜", "银行跑街", "轮船公司押货"],
    "民国·报馆": ["报馆主笔", "副刊编辑", "访员", "排字工", "报贩头目"],
    "民国·市井": ["茶馆掌柜", "黄包车夫", "当铺朝奉", "裁缝", "面馆掌勺"],
    "现代·都市": ["古籍修复师", "审计", "图书编辑", "程序员", "工业设计师", "花店店主", "调音师", "翻译"],
    "现代·悬疑": ["法医", "刑警", "调查记者", "律师", "痕迹鉴定师", "保险调查员"],
    "现代·职场": ["财务总监", "产品经理", "法务", "猎头", "咨询顾问", "项目经理"],
    "现代·日常": ["面包师", "图书馆管理员", "公交司机", "社区医生", "便利店店长", "宠物美容师"],
    "现代·校园": ["中学教师", "校医", "实验室管理员", "体育老师", "图书管理员"],
    "近未来·科幻": ["记忆修复师", "轨道站维护员", "生态工程师", "深空通信员", "合成师"],
    "近未来·赛博": ["数据审计", "义体技师", "地下诊所医生", "信息掮客", "街区巡逻员"],
    "近未来·悬疑": ["电子取证师", "失踪人口调查员", "事故重建师", "档案管理员"],
    "近未来·日常": ["社区配送员", "水培农场主", "旧物回收工", "夜班调度员"],
    "架空·权谋": ["谋士", "掌书记", "司库", "监察官", "驿使"],
    "架空·冒险": ["向导", "商队领队", "地图绘制师", "赏金猎人", "沉船打捞人"],
    "架空·悬疑": ["验尸官", "巡夜人", "档案书记", "占星师"],
    "架空·日常": ["面包房主", "驿站掌柜", "钟表匠", "邮差"]
  };

  /* 身边关系模板：只给「位置」，不给姓名 —— 与原著关系结构彻底不同 */
  const RELATIONS = [
    ["一位早已不往来的旧友", "两人之间有一笔没算清的旧账，谁都不提"],
    ["一个总来赊账的常客", "账记在册，从不催，也从不免"],
    ["一位教过他手艺的师傅", "人已不在，手艺与规矩都留了下来"],
    ["一个欠他人情却从不提的人", "他不主动讨，也不让对方还"],
    ["一位看不惯他的邻居", "见面总要挑两句理，他不接话"],
    ["一个总把事办砸的后辈", "他骂过两回，仍旧替人收拾"],
    ["一位只谈买卖不谈交情的同行", "两人都清楚分寸在哪儿"],
    ["一个每年只来一回的旧识", "来时不打招呼，走时不送"],
    ["一位替他守着一间旧铺的老人", "铺子还在，人已记不清他是谁"],
    ["一个总想拉他入伙的人", "他每次都推半句，不把话说死"],
    ["一位与他说不到一处去的亲人", "逢年过节照旧走动，话不投机"],
    ["一个把他的话当耳旁风的学徒", "他懒得再说第二遍，只做给看"]
  ];

  /* 器物与地点：替换原著的 top_objects / top_places */
  const PROPS = {
    "古风": { places: ["账房", "廊下", "渡口", "旧铺", "药柜前", "阶前", "灯下", "城门外", "井台边", "后院"],
      objects: ["账册", "算盘", "旧砚", "铜钥匙", "一盏油灯", "磨圆的钱袋", "半截墨条", "竹编箱", "旧绳", "小铜秤"] },
    "民国": { places: ["报馆后间", "弄堂口", "码头", "洋行写字间", "茶馆雅座", "戏园后台", "电车站", "货栈"],
      objects: ["怀表", "钢笔", "一叠旧报", "皮面账簿", "铜镇纸", "旧皮箱", "油纸伞", "一只搪瓷缸"] },
    "现代": { places: ["工位", "地铁站台", "便利店", "档案室", "楼道", "社区图书馆", "地下车库", "阳台"],
      objects: ["旧手机", "工牌", "一个磨损的U盘", "保温杯", "记事本", "钥匙扣", "一支旧钢笔", "降噪耳机"] },
    "近未来": { places: ["数据港", "修复台", "轨道站走廊", "水培舱", "旧城区巷口", "值班室", "冷库"],
      objects: ["存储晶片", "手持终端", "校准仪", "一截旧线缆", "识别牌", "备用电池", "折叠工具组"] },
    "架空": { places: ["驿站", "集市", "钟楼", "档案阁", "渡桥", "旧工坊", "城墙根"],
      objects: ["一枚旧印", "皮质笔记", "黄铜罗盘", "一卷地图", "系着绳的钥匙", "小铜铃"] }
  };

  /* 人生基调：决定这个新人生往哪走（与原著弧光同类但事件全新） */
  const TONES = [
    { key: "立身", text: "靠一门手艺站稳脚跟", want: "把一间铺子开下去", need: "承认自己不必事事都替人兜底" },
    { key: "了账", text: "把一笔陈年旧账算清", want: "找到当年那笔账的另一半", need: "放下「欠与还必须两清」这条规矩" },
    { key: "寻人", text: "找一个不告而别的人", want: "问一句为什么", need: "接受有些事没有回音" },
    { key: "守物", text: "守住一件不该丢的旧物", want: "让它回到原处", need: "明白物件替不了人" },
    { key: "入门", text: "跟一位不肯收徒的人学艺", want: "被承认", need: "把学到的东西用出去" },
    { key: "避祸", text: "躲一桩落到头上的祸事", want: "平安度日", need: "不再靠躲来解决问题" },
    { key: "自立", text: "离开一处待了很久的地方", want: "换个活法", need: "认下自己已经变了" },
    { key: "查证", text: "核一件别人都说是这样的事", want: "知道到底发生了什么", need: "接受真相未必讨喜" }
  ];

  /* ---------------- 1) 外壳置换 ---------------- */
  R.ERAS_LIST = Object.keys(R.ERAS);
  R.worldsOf = function (era) { return (R.ERAS[era] || []).slice(); };
  R.rolesOf = function (era, world) { return (ROLES[era + "·" + world] || ROLES["架空·日常"] || []).slice(); };

  /* 生成一套原创外壳。opts: {era, world, role, name, gender, age, seed, relations} */
  R.shell = function (opts) {
    opts = opts || {};
    const seed = Number(opts.seed) || (Date.now() % 2000000000);
    const r = rng(seed);
    const era = R.ERAS[opts.era] ? opts.era : pick(R.ERAS_LIST, r);
    const worlds = R.ERAS[era];
    const world = worlds.indexOf(opts.world) >= 0 ? opts.world : pick(worlds, r);
    const roles = R.rolesOf(era, world);
    const role = (opts.role || "").trim() || pick(roles, r);
    const pool = PROPS[era] || PROPS["架空"];
    const rels = Array.isArray(opts.relations) && opts.relations.length
      ? opts.relations
      : shuffle(RELATIONS, r).slice(0, 3).map(x => ({ place: x[0], note: x[1] }));
    const tone = opts.tone || pick(TONES, r);
    const gender = opts.gender === "女" ? "女" : "男";
    const age = Number(opts.age) || 26;

    /* 新姓名：避开原著姓氏（若传了 draft） */
    let name = (opts.name || "").trim();
    if (!name) {
      const srcSurname = String(opts.sourceCharacter || "").slice(0, 1);
      const sur = (AW.SURNAMES || ["沈", "谢", "陆", "顾"]).filter(s => s !== srcSurname);
      const given = gender === "女"
        ? (AW.GIVEN_DOUBLE || ["知微"]).slice()
        : (AW.GIVEN_SINGLE || ["砚"]).slice();
      for (let i = 0; i < 200; i++) {
        const g = r() < 0.5 ? pick(given, r) : pick(given, r) + pick(given, r);
        const n = pick(sur, r) + g;
        if (n.length >= 2 && n.length <= 4 && n !== opts.sourceCharacter) { name = n; break; }
      }
      if (!name) name = "沈知微";
    }

    return {
      seed, era, world, role, gender, age, name,
      relations: rels,
      tone: { key: tone.key, text: tone.text, want: tone.want, need: tone.need },
      places: shuffle(pool.places, r).slice(0, 4),
      objects: shuffle(pool.objects, r).slice(0, 4),
      created_at: new Date().toISOString().slice(0, 19).replace("T", " ")
    };
  };

  /* ---------------- 2) 记忆分层 ---------------- */
  /* 把「原著残留」按四层归类：清晰（自己的新人生）/ 模糊 / 似曾相识 / 已抹除 */
  R.memory = function (res, draft, shell) {
    res = res || {}; draft = draft || {};
    const markers = uniq(draft.identity_markers);
    const echo = uniq(arr(draft.life && draft.life.original_echo).concat(
      arr(draft.extraction && draft.extraction.detail && draft.extraction.detail.voice)));
    const sh = shell || {};
    const life = res.life || {};

    /* 清晰：外壳置换后属于他自己的新人生 */
    const clear = [];
    if (sh.role) clear.push("他是" + (sh.era || "") + (sh.world ? "·" + sh.world : "") + "里的" + sh.role);
    if (sh.tone && sh.tone.text) clear.push("这一生的基调：" + sh.tone.text);
    arr(sh.relations).forEach(x => clear.push("身边有" + x.place + "——" + x.note));
    if (sh.places && sh.places.length) clear.push("常待的地方：" + sh.places.join("、"));
    if (sh.objects && sh.objects.length) clear.push("手边的旧物：" + sh.objects.join("、"));
    if (res.name) clear.push("他叫" + (sh.name || res.name));

    /* 模糊：由原著见闻推演而来，只留一个影子，说不清细节 */
    const vague = [];
    arr(life.stages).forEach(s => vague.push("有过一段「" + clip(s.stage || "", 8) + "」的日子：只知道" +
      clip(s.crisis || "", 16) + "，细节记不真切"));
    arr(life.nuclear_episodes).slice(0, 3).forEach(e => vague.push("有一回像发生过" + clip(e.kind || "", 10) +
      "那样的事，但想不起是谁、是哪一年"));

    /* 似曾相识：原著短句留下的熟悉感，不属于自己 */
    const deja = echo.filter(s => s.length >= 8 && s.length <= 70).slice(0, 12)
      .map(s => "「" + clip(s, 60) + "」——听着耳熟，却想不起在哪儿听过");

    /* 已抹除：原著自传 */
    const erased = [];
    markers.forEach(m => erased.push("原名与别称：" + m));
    if (draft.meta && draft.meta.work) erased.push("原著作品：《" + draft.meta.work + "》");
    arr(draft.extraction && draft.extraction.stats && draft.extraction.stats.co_names)
      .forEach(n => erased.push("原著人物：" + n));
    erased.push("原著情节、章回、具体事件");

    return {
      clear, vague, deja, erased,
      counts: { clear: clear.length, vague: vague.length, deja: deja.length, erased: erased.length }
    };
  };

  /* ---------------- 3) 原创度检测 ---------------- */
  /* 找可见文本里与原著连续重合的最长子串（长度阈值默认 12） */
  function longestOverlap(text, phrase) {
    text = String(text || ""); phrase = String(phrase || "");
    if (!text || !phrase) return "";
    const n = phrase.length; if (n < 12) return "";
    const idx = new Map();
    for (let i = 0; i + 12 <= n; i++) idx.set(phrase.slice(i, i + 12), i);
    let best = 0, bestEnd = 0;
    for (let i = 0; i + 12 <= text.length; i++) {
      const p = idx.get(text.slice(i, i + 12));
      if (p === undefined) continue;
      let len = 12;
      while (p + len < n && i + len < text.length && phrase[p + len] === text[i + len]) len++;
      if (len > best) { best = len; bestEnd = i + len; }
    }
    return best >= 12 ? text.slice(bestEnd - best, bestEnd) : "";
  }

  /* 收集角色所有「对外可见」的文本 */
  function visibleTexts(res, shell) {
    const out = [];
    if (res.system) out.push(res.system);
    const docs = res.docs || {};
    ["appearance", "character", "biography", "life"].forEach(k => { if (docs[k]) out.push(docs[k]); });
    if (res.chat) {
      if (res.chat.system) out.push(res.chat.system);
      arr(res.chat.quick).forEach(x => out.push(x));
      arr(res.chat.signature_lines).forEach(x => out.push(x));
      if (res.chat.opening && res.chat.opening.body) out.push(res.chat.opening.body);
      arr(res.chat.intents).forEach(it => arr(it.lines).forEach(l => out.push(l)));
    }
    if (shell) {
      out.push([shell.name, shell.era, shell.world, shell.role].join(" "));
      arr(shell.relations).forEach(x => out.push(x.place + " " + x.note));
      arr(shell.places).concat(arr(shell.objects)).forEach(x => out.push(x));
    }
    return out.join("\n");
  }

  /* 原创度检测：量化与原著的重合度，给可发表性判断 */
  R.detect = function (res, draft, shell, opts) {
    opts = opts || {};
    res = res || {}; draft = draft || {};
    const minLen = Number(opts.minLen) || 12;
    const text = visibleTexts(res, shell);
    const markers = uniq(draft.identity_markers);
    const st = (draft.extraction && draft.extraction.stats) || {};

    const items = [];
    /* A. 姓名与标识残留 */
    const nameHits = markers.filter(m => m && m.length >= 2 && text.indexOf(m) >= 0);
    items.push({
      kind: "姓名与标识", weight: 15, hits: nameHits,
      detail: nameHits.length ? "仍出现：" + nameHits.slice(0, 6).join("、") : "未发现原著姓名或别称",
      fix: nameHits.length ? "在成果文本中全局替换为新名，或重新生成外壳" : ""
    });

    /* B. 专有名词（人物 / 地点 / 器物） */
    const proper = uniq([].concat(arr(st.co_names), arr(st.top_places), arr(st.top_objects)))
      .filter(w => w && w.length >= 2 && (AW.GENERIC_NAMES || []).indexOf(w) < 0);
    const properHits = proper.filter(w => text.indexOf(w) >= 0);
    items.push({
      kind: "专有名词", weight: 6, hits: properHits,
      detail: properHits.length ? "与原著共用：" + properHits.slice(0, 8).join("、") : "未发现共用的原著专有名词",
      fix: properHits.length ? "用外壳池里的器物/地点替换（见「外壳置换」）" : ""
    });

    /* C. 台词原句 */
    const echo = uniq([].concat(
      arr(draft.life && draft.life.original_echo),
      arr(draft.extraction && draft.extraction.detail && draft.extraction.detail.voice),
      arr(draft.extraction && draft.extraction.detail && draft.extraction.detail.action)
    )).filter(s => String(s).length >= minLen);
    const quoteHits = [];
    echo.forEach(s => {
      const seg = longestOverlap(text, s);
      if (seg && seg.length >= minLen) quoteHits.push(clip(seg, 40));
    });
    items.push({
      kind: "台词原句", weight: 8, hits: uniq(quoteHits),
      detail: quoteHits.length ? "有 " + uniq(quoteHits).length + " 处与原著连续重合（≥" + minLen + " 字）" : "未发现与原著连续重合的台词",
      fix: quoteHits.length ? "关闭「原著呼应」，或让角色用自己的话重述" : ""
    });

    /* D. 关系结构 */
    const srcRel = String((draft.profile && draft.profile.relations) || "");
    const shellRel = arr(shell && shell.relations).map(x => x.place).join(" ");
    let relOverlap = 0;
    (srcRel.match(/[\u4e00-\u9fa5]{2,4}/g) || []).forEach(w => {
      if (shellRel.indexOf(w) >= 0) relOverlap++;
    });
    items.push({
      kind: "关系结构", weight: 5, hits: relOverlap ? [relOverlap + " 处"] : [],
      detail: relOverlap ? "外壳关系与原著关系有 " + relOverlap + " 处称谓重合" : "外壳关系与原著关系结构不同",
      fix: relOverlap ? "重新抽取一组关系位置" : ""
    });

    /* E. 情节结构 */
    const srcEps = arr(res.life && res.life.nuclear_episodes).map(e => String(e.text || ""));
    let epOverlap = 0;
    srcEps.forEach(e => {
      const seg = longestOverlap(text, e);
      if (seg && seg.length >= minLen) epOverlap++;
    });
    items.push({
      kind: "情节结构", weight: 5, hits: epOverlap ? [epOverlap + " 处"] : [],
      detail: epOverlap ? "核心场景与原著有 " + epOverlap + " 处连续重合" : "核心场景未见与原著连续重合",
      fix: epOverlap ? "重生人生五期，或用外壳基调重写核心场景" : ""
    });

    /* 评分：100 起扣，下限 0 */
    let score = 100;
    items.forEach(it => {
      const n = it.hits.length;
      score -= Math.min(it.weight * 3, it.weight * n);
    });
    score = Math.max(0, Math.min(100, Math.round(score)));
    const risk = score >= 85 ? "低" : (score >= 70 ? "中" : "高");
    const level = score >= 85 ? "可发表" : (score >= 70 ? "建议再改" : "不建议直接使用");

    return {
      score, risk, level, items,
      summary: "原创度 " + score + " 分（" + level + "）· 风险" + risk +
        " · 命中 " + items.reduce((a, b) => a + b.hits.length, 0) + " 处",
      checked_at: new Date().toISOString().slice(0, 19).replace("T", " ")
    };
  };

  /* ---------------- 4) 应用外壳到成果 ---------------- */
  /* 把外壳写进角色：换名、换器物地点、追加世界观设定段。不动 L1 灵魂层。 */
  R.apply = function (res, draft, shell) {
    res = res || {}; draft = draft || {}; shell = shell || {};
    if (!shell.name) throw new Error("外壳缺少姓名");
    const st = (draft.extraction && draft.extraction.stats) || {};
    const out = JSON.parse(JSON.stringify(res));
    const oldName = res.name || "";
    const maps = [];
    if (oldName && oldName !== shell.name) maps.push([oldName, shell.name]);
    /* 原著器物/地点 → 外壳器物/地点 */
    const srcObjects = arr(st.top_objects).slice(0, 4), srcPlaces = arr(st.top_places).slice(0, 4);
    srcObjects.forEach((o, i) => { if (shell.objects[i] && o && o !== shell.objects[i]) maps.push([o, shell.objects[i]]); });
    srcPlaces.forEach((p, i) => { if (shell.places[i] && p && p !== shell.places[i]) maps.push([p, shell.places[i]]); });
    /* 性别：现有提示词写死「男子」 */
    const gWord = shell.gender === "女" ? "女子" : "男子";

    const rewrite = s => {
      let x = String(s == null ? "" : s);
      maps.sort((a, b) => b[0].length - a[0].length).forEach(([from, to]) => {
        if (from && from.length >= 1) x = x.split(from).join(to);
      });
      x = x.split("东方男子").join("东方" + gWord).split("岁上下的东方男子").join("岁上下的东方" + gWord);
      return x;
    };

    if (out.system) out.system = rewrite(out.system);
    const docs = out.docs || {};
    ["appearance", "character", "biography", "life"].forEach(k => { if (docs[k]) docs[k] = rewrite(docs[k]); });
    out.docs = docs;
    if (out.appearance && out.appearance.portrait_text) out.appearance.portrait_text = rewrite(out.appearance.portrait_text);
    if (out.appearance && out.appearance.image_prompt) {
      const ip = out.appearance.image_prompt;
      ip.zh = rewrite(ip.zh || ""); ip.en = rewrite(ip.en || "");
    }
    if (out.chat) {
      out.chat.system = rewrite(out.chat.system || "");
      out.chat.name = shell.name;
      out.chat.avatar = shell.name.slice(-2);
      out.chat.quick = arr(out.chat.quick).map(rewrite);
      out.chat.signature_lines = arr(out.chat.signature_lines).map(rewrite);
      if (out.chat.opening && out.chat.opening.body) out.chat.opening.body = rewrite(out.chat.opening.body);
      out.chat.intents = arr(out.chat.intents).map(it => Object.assign({}, it, { lines: arr(it.lines).map(rewrite) }));
    }
    out.name = shell.name;

    /* 追加外壳设定段（只增不改，放在 system 末尾，人格层保持原样） */
    const block = [
      "【你生活在什么世界 · 外壳设定】",
      "你叫" + shell.name + "，" + shell.age + " 岁上下的" + (shell.gender === "女" ? "女子" : "男子") +
        "，活在" + shell.era + "的" + shell.world + "里，靠" + shell.role + "这门营生过活。",
      "这一生的基调是" + shell.tone.text + "；你想要的是" + shell.tone.want + "，真正缺的却是" + shell.tone.need + "。",
      "身边是这些位置（不是名字）：" + arr(shell.relations).map(x => x.place + "（" + x.note + "）").join("；") + "。",
      "常待的地方：" + arr(shell.places).join("、") + "；手边的旧物：" + arr(shell.objects).join("、") + "。",
      "以上是你的外壳：名字、营生、世界与身边人都是这一生的，与任何人无关；骨血、性子与说话的分寸仍旧是你自己。"
    ].join("\n");
    out.system = String(out.system || "") + "\n\n" + block;
    if (out.chat) out.chat.system = String(out.chat.system || "") + "\n\n" + block;

    out.shell = shell;
    return out;
  };

  /* ---------------- 5) 报告 ---------------- */
  R.render = function (shell, memory, orig) {
    const L = [];
    L.push("# 原创化改造 · " + (shell.name || "未定名"), "");
    L.push("> 灵魂保留（L1 形式层 DNA 不动）＋ 外壳全换（姓名/时代/世界观/身份/关系/器物地点全部原创）。", "");
    L.push("## 一、外壳", "");
    L.push("| 项 | 内容 |", "| --- | --- |");
    L.push("| 姓名 | " + shell.name + " |");
    L.push("| 时代 | " + shell.era + " |");
    L.push("| 世界观 | " + shell.world + " |");
    L.push("| 身份职业 | " + shell.role + " |");
    L.push("| 性别 / 年龄 | " + shell.gender + " / " + shell.age + " 岁 |");
    L.push("| 这一生的基调 | " + shell.tone.text + "（想要：" + shell.tone.want + "；需要：" + shell.tone.need + "） |");
    L.push("| 常待的地方 | " + arr(shell.places).join("、") + " |");
    L.push("| 手边旧物 | " + arr(shell.objects).join("、") + " |");
    L.push("", "**身边关系（只给位置，不给姓名）**", "");
    arr(shell.relations).forEach((x, i) => L.push((i + 1) + ". " + x.place + " —— " + x.note));
    L.push("", "## 二、记忆分层", "");
    L.push("| 层 | 数量 | 含义 |", "| --- | --- | --- |");
    L.push("| 清晰 | " + memory.counts.clear + " | 属于他自己的新人生 |");
    L.push("| 模糊 | " + memory.counts.vague + " | 知道有这回事，说不清细节 |");
    L.push("| 似曾相识 | " + memory.counts.deja + " | 听着耳熟，但不属于自己 |");
    L.push("| 已抹除 | " + memory.counts.erased + " | 原著自传，已清除 |");
    L.push("", "### 清晰（他自己的）", "");
    arr(memory.clear).forEach(x => L.push("- " + x));
    L.push("", "### 模糊（只剩影子）", "");
    arr(memory.vague).forEach(x => L.push("- " + x));
    L.push("", "### 似曾相识（不连成故事）", "");
    arr(memory.deja).forEach(x => L.push("- " + x));
    L.push("", "### 已抹除（原著自传）", "");
    arr(memory.erased).forEach(x => L.push("- " + x));
    L.push("", "## 三、原创度检测", "");
    L.push("**" + orig.summary + "**", "");
    L.push("| 项 | 结果 | 命中 | 修改建议 |", "| --- | --- | --- | --- |");
    orig.items.forEach(it => L.push("| " + it.kind + " | " + String(it.detail).replace(/\|/g, "／") + " | " +
      it.hits.length + " | " + (it.fix || "—") + " |"));
    L.push("", "### 可发表性判断", "");
    if (orig.score >= 85) L.push("原创度 " + orig.score + " 分，属「可发表」。外壳与原著的重合已在安全范围，灵魂层保留的是性格机制而非具体表达。");
    else if (orig.score >= 70) L.push("原创度 " + orig.score + " 分，属「建议再改」。请按上表修改建议处理命中项后再用于自己的作品。");
    else L.push("原创度 " + orig.score + " 分，属「不建议直接使用」。与原著重合过多，请重新生成外壳或关闭「原著呼应」。");
    L.push("", "> 提示：原创度只衡量文本层面的重合。人物性格机制本身不受著作权保护，但若连名字、经历、关系与标志性台词一并沿用，仍可能构成改编或不正当竞争。发表前建议再由人工通读一遍。", "");
    return L.join("\n");
  };

  /* 一键：生成外壳 → 记忆分层 → 原创度检测 → 应用外壳 → 再检测 */
  R.run = function (res, draft, opts) {
    opts = opts || {};
    const shell = R.shell(Object.assign({}, opts, {
      sourceCharacter: (draft && draft.meta && draft.meta.character) || (res && res.name) || ""
    }));
    const memory = R.memory(res, draft, shell);
    const before = R.detect(res, draft, null);
    const applied = R.apply(res, draft, shell);
    const after = R.detect(applied, draft, shell);
    return {
      shell, memory, before, after, applied,
      report: R.render(shell, memory, after)
    };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = R;
})(typeof window !== "undefined" ? window : globalThis);
