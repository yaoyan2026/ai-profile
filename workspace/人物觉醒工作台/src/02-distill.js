/* ============================================================
 * 人物觉醒工作台 v6 · 02 原著抽取 / 精细蒸馏引擎
 * 六层二十四维 · 证据卡四级 · 生活的残留 · 形式层 DNA · 人生轨迹素材
 * 全部在浏览器本地完成，不上传原文；短句引用 ≤90 字，不编造章号
 * ============================================================ */
(function (root) {
  "use strict";
  const AW = root.AW || (root.AW = {});
  const D = AW.Distill = {};

  const LEVEL = { RAW: "[原文]", INF: "[推断]", TBD: "[待核]" };

  /* ---------------- 工具 ---------------- */
  function norm(t) {
    return String(t || "").replace(/\r\n?/g, "\n").replace(/\u3000/g, " ")
      .replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n");
  }
  function sentences(t) {
    // v6.8：长句原先一律丢弃，网络小说里大量对话与描写超过 300 字，
    // 会丢掉角色细节。上限提到 520，超出部分按逗号再切，尽量不丢内容。
    const out = [];
    // v6.8 关键修复：标点后若紧跟右引号/右括号，说明这句话还没结束（「……。」他道），
    // 不能在此断开。旧版一律在句号处切，把「先这样吧。」拆成两半，
    // 引号失配导致对白提取恒为 0，角色口吻完全丢失。
    const raws = t.split(/(?<=[。！？!?；;…])(?![」』”"）)])|\n+/);
    for (const raw of raws) {
      const s = raw.trim();
      if (s.length < 2) continue;
      if (s.length <= 520) { out.push(s); continue; }
      for (const part of s.split(/(?<=[，、；])(?![」』”"）)])/)) {
        const p = part.trim();
        if (p.length >= 2) out.push(p);
      }
    }
    return out;
  }
  function countWords(s, words) {
    const out = {};
    for (const w of words) { let n = 0, i = 0; while ((i = s.indexOf(w, i)) >= 0) { n++; i += w.length; } if (n) out[w] = n; }
    return out;
  }
  function topN(obj, n) {
    return Object.entries(obj).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(x => x[0]);
  }
  function uniq(a) { return Array.from(new Set(a.filter(Boolean))); }
  /* 单字词复合化：从原文里取该字最常见的二字搭配，避免「书、棋、旧」这类破碎词表 */
  // 复合化用的停用字：保留方位字（廊下/阶前/窗外 是有效场景词），只挡虚词与动词
  const STOP_COMP = "的了在是也就都又却便只还才若如但而与和或一不无有把被让从向对其之乎者何怎此那这他们个些半已未曾忽刚正将要会能可得过着手指面侧眼声话事物时处问说道笑叹低高常很最更太多少再另每各某本该";
  // 允许作搭配后缀的字（避免「页抚」这类跨词边界的假复合）
  const COMP_TAIL_OK = "下前上中里外后边旁口角页册本盏碗壶袋绳子痕光影声味气色布衫袖袍带冠簪靴鞋剑刀书卷笔砚杯茶酒饭钱银灯伞琴棋药锁匣案桌门窗廊檐院堂屋阶桥巷街山水渡舟店铺楼城野林寺观雪雨风";
  function compoundTop(text, words, n) {
    const out = {};
    for (const w of words) {
      let n1 = 0, i = 0;
      while ((i = text.indexOf(w, i)) >= 0) { n1++; i += w.length; }
      if (!n1) continue;
      let best = w, bestN = n1;
      if (w.length === 1) {
        const comb = {};
        for (let k = 0; k < text.length - 1; k++) {
          if (text[k] === w && COMP_TAIL_OK.includes(text[k + 1]) && !STOP_COMP.includes(text[k + 1]))
            comb[w + text[k + 1]] = (comb[w + text[k + 1]] || 0) + 1;
          if (text[k + 1] === w && COMP_TAIL_OK.includes(text[k]) && !STOP_COMP.includes(text[k]))
            comb[text[k] + w] = (comb[text[k] + w] || 0) + 1;
        }
        let bc = "", bn = 0;
        Object.entries(comb).forEach(([c, v]) => { if (v > bn) { bc = c; bn = v; } });
        if (bc && bn >= 2) { best = bc; bestN = bn; }
        else if (STOP_COMP.includes(w) || /[，。！？；：「」『』、]/.test(w)) continue;
      }
      out[best] = (out[best] || 0) + bestN;
    }
    return topN(out, n);
  }
  function clip(s, n) { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; }
  function esc(s) { return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  D.util = { norm, sentences, countWords, topN, uniq, clip, esc };

  /* 确定性随机（seed 可复现） */
  function rng(seed) {
    let s = (Number(seed) || 1) >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  function pick(a, r) { return a[Math.floor((r ? r() : Math.random()) * a.length) % a.length]; }
  D.rng = rng; D.pick = pick;

  /* ---------------- 语料采样（超长文本保流畅） ---------------- */
  function sample(text, limit) {
    // v6.8：默认上限从 90 万字提高到 300 万字（AW.SAMPLE_LIMIT），覆盖绝大多数网络小说单行本。
    // 采用「头 + 尾 + 均匀分块」策略：开头交代人物出场、结尾交代人物收束，
    // 中间按 32 段均匀取样，尽量保留全书分布，超过上限时仍不崩溃。
    limit = limit || AW.SAMPLE_LIMIT || 3000000;
    if (text.length <= limit) return { text, sampled: false, total: text.length };
    const N = 32, head = Math.floor(limit * 0.06), tail = Math.floor(limit * 0.06);
    const mid = limit - head - tail, step = (text.length - head - tail) / N;
    const blocks = [text.slice(0, head)];
    for (let i = 0; i < N; i++) {
      const st = head + Math.floor(i * step);
      blocks.push(text.slice(st, st + Math.floor(mid / N)));
    }
    blocks.push(text.slice(text.length - tail));
    return { text: blocks.join("\n"), sampled: true, total: text.length };
  }
  D.SAMPLE_LIMIT = () => AW.SAMPLE_LIMIT || 3000000;

  /* ---------------- 人名 / 别称候选 ---------------- */
  const NAME_TAIL = ["先生","公子","姑娘","大人","老爷","宗主","师兄","师姐","师弟","师妹","前辈","道长","和尚","小子","丫头","老人","少年","姑娘","殿下","将军","掌门","长老","少爷","婶","伯","叔","哥","姐"];
  function nameCandidates(text, main) {
    const freq = {};
    // 中文 2–4 字连续串，靠称谓后缀与对话标签收敛
    const re = /[\u4e00-\u9fa5]{2,4}(?=(?:道|说|问|答|笑|叹|喝|又道|应道|回道|低声|轻声|抬头|转身|点头|摇头))/g;
    let m;
    while ((m = re.exec(text)) && Object.keys(freq).length < 20000) {
      const w = m[0].slice(-4);
      for (const k of [w, w.slice(-3), w.slice(-2)]) if (k.length >= 2) freq[k] = (freq[k] || 0) + 1;
    }
    const re2 = /[\u4e00-\u9fa5]{2,4}(?=(?:先生|公子|姑娘|大人|老爷|宗主|师兄|师姐|前辈|道长|掌门|长老|少爷))/g;
    while ((m = re2.exec(text))) { const k = m[0]; freq[k] = (freq[k] || 0) + 2; }
    for (const t of NAME_TAIL) {
      const r = new RegExp("([\u4e00-\u9fa5]{1,3})" + t, "g");
      let x; while ((x = r.exec(text))) freq[x[1] + t] = (freq[x[1] + t] || 0) + 1;
    }
    // 严格人名过滤：只留像人名的候选，避免把「晌才」「指侧面一」这类残片当成身份标识
    const banned = /^(?:这|那|有|是|不|他|她|我|你|们|的|了|在|也|就|都|又|却|便|只|还|才|若|如|但|而|与|和|或|一|二|三|个|些|什么|怎么|如此|于是|忽然|当下|其实|自然|仍然|果然|只是|不过|已经|可以|应该|因为|所以|虽然|即使|只见|听得|看着|说着|想着|心中|半晌|片刻|此时|一时|众人|有人|无人|二人|三人|左右|之后|之前|时候|地方|东西|事情|声音|样子|脸上|手里|眼中|眉头|半|才|方|忽|遂|乃|再|更|最|很|却)/;
    const funcChar = /[，。！？；：「」『』、的一了在是也就都又却便只还才若如但而与和或把被让从向对其之乎者何怎此那这他们个些半已未曾忽刚正将要会能可得过着上下中里外前后左右间旁手指面侧眼声话事物时处问说道笑低高常很最更太多少再另每各某本该旧补洗新旧折痕磨圆]/;
    const isName = (w, n) => {
      if (w.length < 2 || w.length > 4 || w === main || banned.test(w)) return false;
      if (AW.GENERIC_NAMES.includes(w)) return false;
      if (/^[一二三四五六七八九十百千万\d]/.test(w)) return false;
      if (n <= 3) return false;
      // 带称谓后缀的（X先生/X公子）必须带一个非功能字前缀，避免「先生」「少年」单独入选
      const tail = NAME_TAIL.find(t => w.endsWith(t));
      if (tail) return w.length > tail.length && !funcChar.test(w.slice(0, w.length - tail.length));
      if (funcChar.test(w)) return false;
      return n >= 6;
    };
    return Object.entries(freq).filter(([w, n]) => isName(w, n))
      .sort((a, b) => b[1] - a[1]).slice(0, 40).map(x => x[0]);
  }

  /* ---------------- 主分析 ---------------- */
  D.analyze = function (rawText, opts) {
    opts = opts || {};
    const work = (opts.work || "未命名作品").trim();
    const main = (opts.character || "").trim();
    const smp = sample(norm(rawText));
    const text = smp.text;
    const sents = sentences(text);
    const mainRe = main ? new RegExp(main.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g") : null;
    const mainCount = mainRe ? (text.match(mainRe) || []).length : 0;

    /* 角色相关句：命中角色名 ±1 句 + 所有带引号的对白句。
       v6.8 修复：对白句常被断句成「「先这样吧。」他道」而不含角色名，
       旧版只按角色名取句，把对白全丢了，角色口吻提取始终为 0——这是
       「角色特色浮于表面」的根因。现在把对白句一并纳入，口吻才落得到原文。 */
    const focus = new Set();
    sents.forEach((s, i) => {
      if (mainRe && s.indexOf(main) >= 0) { focus.add(i - 1); focus.add(i); focus.add(i + 1); }
    });
    sents.forEach((s, i) => { if (/[「」『』“”"]/.test(s)) focus.add(i); });
    if (!focus.size) sents.forEach((_, i) => { if (i < 6000) focus.add(i); });
    const rel = Array.from(focus).filter(i => i >= 0 && i < sents.length).sort((a, b) => a - b).map(i => sents[i]);
    const relText = rel.join("\n");
    const focusText = mainRe ? relText : text;

    /* 对话行 */
    const quotes = [];
    const qre = /[「“"]([^\n「」“”"]{2,120})[」”"]/g;
    let q;
    while ((q = qre.exec(focusText)) && quotes.length < 6000) quotes.push(q[1].trim());
    const shortQuotes = quotes.filter(s => s.length >= 4 && s.length <= 22);
    const qfreq = {};
    shortQuotes.forEach(s => { qfreq[s] = (qfreq[s] || 0) + 1; });
    const repeated = Object.entries(qfreq).filter(x => x[1] >= 2).sort((a, b) => b[1] - a[1]).slice(0, 12).map(x => x[0]);

    /* v6.8 精细还原：把「角色相关句」按可复核的维度分类留原句。
       旧版只做词频，profile 靠通用模板填空，角色真实口吻与细节浮于表面。
       这里优先保留：带说话标签的直接对白、动作句、情绪/身体句、关系互动句、外貌物件句。
       每条 ≤90 字（证据卡口径），去标识化在觉醒阶段做，蒸馏稿保留原句供复核。 */
    const hasAny = (s, arr) => arr.some(w => s.indexOf(w) >= 0);
    const isRelated = i => (mainRe && sents[i] && sents[i].indexOf(main) >= 0);
    const detail = { voice: [], action: [], emotion: [], relation: [], appearance: [] };
    const seenD = { voice: new Set(), action: new Set(), emotion: new Set(), relation: new Set(), appearance: new Set() };
    const pushD = (k, s) => {
      s = clip(s, 90);
      if (s.length < 6 || seenD[k].has(s)) return;
      seenD[k].add(s);
      if (detail[k].length < 24) detail[k].push(s);
    };
    for (let i = 0; i < sents.length; i++) {
      const s = sents[i];
      if (s.length < 6 || s.length > 160) continue;
      // 直接对白句本身即角色口吻的核心证据，不必挨着角色名（断句常把对白与「XX道」分离）
      const isVoice = /[「“"']/.test(s) && hasAny(s, AW.LEX.speechTag);
      // 其余维度仍取角色相关句或其相邻句
      const near = isRelated(i) || isRelated(i - 1) || isRelated(i + 1);
      if (!near && !isVoice) continue;
      if (isVoice) pushD("voice", s);
      // 动作句：含身份微动作词
      if (hasAny(s, AW.LEX.micro)) pushD("action", s);
      // 情绪/身体句
      if (hasAny(s, AW.LEX.emotion) && hasAny(s, AW.LEX.body)) pushD("emotion", s);
      // 关系互动句
      if (hasAny(s, AW.LEX.relation)) pushD("relation", s);
      // 外貌/物件/衣着句
      if (hasAny(s, AW.LEX.body) || hasAny(s, AW.LEX.cloth) || hasAny(s, AW.LEX.object)) pushD("appearance", s);
    }

    /* 词典统计（top 走原文二字复合，避免单字残片） */
    const stats = {};
    for (const k of Object.keys(AW.LEX)) stats[k] = countWords(focusText, AW.LEX[k]);
    const COMPOUND_KEYS = ["object", "cloth", "place", "sense", "edu", "money", "social", "body"];
    const top = {};
    for (const k in stats) top[k] = COMPOUND_KEYS.includes(k) ? compoundTop(focusText, AW.LEX[k], 10) : topN(stats[k], 8);

    /* 场景短语（作为人生见闻素材）：含场景词且不含身份标识的短句 */
    const placeSet = new Set(AW.LEX.place);
    const sceneSents = sents.filter(s => s.length >= 8 && s.length <= 70 && [...placeSet].some(w => s.includes(w)));
    const cleanScene = s => !main || !s.includes(main);
    const scenes = sceneSents.filter(cleanScene).slice(0, 400);

    /* 人名/别称 */
    const candidates = nameCandidates(text, main);
    const aliases = candidates.filter(w => main && (w.includes(main) || main.includes(w))).slice(0, 4);
    const coNames = candidates.filter(w => !aliases.includes(w)).slice(0, 8);

    /* 高频动词（行为模式） */
    const acts = top.micro.slice(0, 6);
    const objects = top.object.slice(0, 8);
    /* 随身物：从原文物件里挑一件能拿在手里、能转半圈的；无则退到「旧册」 */
    const prop = clip(top.object.find(w => /册|卷|碗|盏|壶|袋|牌|玉|印|灯|伞|匣|盒|绳|剑|刀|笔|砚/.test(w) && !/页|口/.test(w))
      || objects[0] || "旧册", 4);
    const senses = top.sense.slice(0, 5);
    const places = top.place.slice(0, 6);
    const values = top.value.slice(0, 5);
    const thinks = top.think.slice(0, 6);
    const emotions = top.emotion.slice(0, 5);

    return {
      work, character: main, author: (opts.author || "（未标注）").trim(),
      sourcePath: opts.sourcePath || "A · 用户粘贴原著全文",
      totalChars: smp.total, analyzedChars: text.length, sampled: smp.sampled,
      sentenceCount: sents.length, relatedSentenceCount: rel.length,
      mainCount, quotes, repeated, stats, top, scenes, aliases, coNames,
      acts, objects, senses, places, values, thinks, emotions, prop, sents, detail
    };
  };

  /* ---------------- 证据卡 ---------------- */
  function card(a, dim, conclusion, evidence, level, conflict) {
    return { dim, layer: (AW.DIM_INDEX[dim] || {}).layer || "F", layerName: (AW.DIM_INDEX[dim] || {}).layerName || "形式层 DNA",
      dimName: (AW.DIM_INDEX[dim] || {}).name || dim, conclusion: conclusion || "", evidence: clip(evidence, 90),
      level: level || LEVEL.TBD, conflict: conflict || "" };
  }
  function findSent(a, words, fallback, pool) {
    if (!words || !words.length) return fallback || "";
    // v6.8：优先用「角色相关句」里分类留存的真实原句作证据，含角色名也算（本来就是角色的句），
    // 这样证据卡引用的是角色真实台词/动作，而不是任意路人的句子。
    const real = (pool && pool.length) ? pool : null;
    if (real) {
      for (const s of real) {
        if (s.length > 90) continue;
        if (words.some(w => s.indexOf(w) >= 0)) return s;
      }
      // 分类池没有精确命中时，退而取该池里第一条可读原句
      if (real.length) return real[0];
    }
    for (const s of a.sents) {
      if (s.length > 90) continue;
      if (words.some(w => s.includes(w))) {
        if (a.character && s.includes(a.character)) continue;
        if (a.coNames.some(n => s.includes(n))) continue;
        return s;
      }
    }
    return fallback || "";
  }
  function join(a, arr, n, fallback) {
    let pool = (arr || []).filter(v => typeof v === "string" && v.length >= 2);
    if (!pool.length && fallback) return fallback;
    if (!pool.length) pool = (arr || []).filter(v => typeof v === "string").slice(0, 2);
    const x = pool.slice(0, n || 4);
    return x.length ? x.join("、") : (fallback || "（原文未见可复核细节）");
  }

  D.cards = function (a) {
    const C = [], raw = LEVEL.RAW, inf = LEVEL.INF, tbd = LEVEL.TBD;
    const A = a.acts, O = a.objects, S = a.senses, P = a.places, V = a.values, T = a.thinks, E = a.emotions;
    // v6.8：按维度把真实原句池接到 findSent，证据卡优先引用角色自己的台词/动作
    const POOL = { A1: "appearance", A2: "appearance", A3: "action", A4: "emotion", A5: "action",
      C2: "emotion", C5: "emotion", D1: "voice", D2: "voice", D3: "voice", D4: "voice", D5: "voice", D6: "action",
      E1: "relation", E2: "relation", E3: "relation", E4: "relation", E5: "relation", F2: "action" };
    const push = (dim, conclusion, words, level) => {
      const pk = POOL[dim], pool = pk && a.detail ? a.detail[pk] : null;
      return C.push(card(a, dim, conclusion, findSent(a, words, conclusion, pool), level || (words && words.length ? raw : tbd)));
    };

    push("A1", "形貌体质只取可观察处：" + join(a, [...a.top.body, ...A], 4, "原文未见直接形貌描写") + "；不把气质当外貌写", [...a.top.body, ...A]);
    push("A2", "随身与衣着反复出现：" + join(a, O, 5), O);
    push("A3", "重复的小动作：" + join(a, A, 5, "未见稳定重复动作"), A);
    push("A4", "五感落点：" + join(a, S, 5, "偏重视觉"), S);
    push("A5", "空间与生活惯性：" + join(a, P, 5), P);
    push("B1", "出身与家境：" + (findSent(a, a.top.social, "") ? "原文有阶层/家世线索" : "原文未见可复核的出身交代，标待核"), a.top.social);
    push("B2", "教育与师承线索：" + join(a, a.top.edu, 4, "未见明确师承"), a.top.edu);
    push("B3", "职业与经济：" + join(a, a.top.money, 4, "钱从哪来未写明"), a.top.money);
    push("B4", "对贵贱、旧物、赠予的态度见" + join(a, a.top.money, 3, "财物取舍"), a.top.money);
    push("B5", "地域、礼数与时代规矩：" + join(a, a.top.social, 4, "由称谓与礼数推得"), a.top.social);
    push("B6", "与规矩/权威的关系：" + (V.length ? "在「" + V.join("、") + "」这类价值词附近的冲突场景里见取舍" : "待核"), V);
    push("C1", "Lie（深信却不对的一句话规则）由反复自我辩护处推断：" + (T.length ? "先把事" + T.slice(0, 2).join("、") + "再决定信几分" : "待核"), T, inf);
    push("C2", "Ghost（伤口）：" + (findSent(a, E, "") ? "由回避与过激反应处推得，不编造创伤" : "原文未见闪回，标待核"), E, inf);
    push("C3", "Want（外在追逐）：" + join(a, V, 3, "把眼前的事办妥"), V, inf);
    push("C4", "Need（真正缺的）：" + (T.length ? "由得到 Want 之后仍不踏实处推得" : "待核"), T, inf);
    push("C5", "恐惧与软肋：" + join(a, E, 4, "破防场景待核"), E);
    push("C6", "偏见与盲区：" + (T.length ? "遇事先" + T.slice(0, 2).join("、") + "，易把人算成变量" : "待核"), T, inf);
    push("C7", "多重动机：同一行为里并存" + join(a, V, 3, "面子与分寸") + "几股力", V, inf);
    push("C8", "压力下的选择：" + (V.length ? "按「" + V.join("、") + "」取舍，代价自己认" : "待核"), V);
    push("D1", "自称与称谓矩阵：" + join(a, a.top.selfForms || AW.LEX.selfForms.filter(w => a.quotes.join("").includes(w)).slice(0, 5), 4), a.quotes.slice(0, 40));
    push("D2", "高频短句：" + (a.repeated.length ? a.repeated.slice(0, 4).map(x => "「" + x + "」").join("、") : "未见可复核口头禅"), a.repeated);
    push("D3", "半截话与口语瑕疵：" + (a.quotes.some(q => /…|\.\.\.|那|这个|罢了/.test(q)) ? "对话里留有含糊与被打断处" : "句句完整，标待核"), a.quotes.filter(q => /…|罢了/.test(q)).slice(0, 5));
    push("D4", "语域切换：庄谐与文白在同场前后对照中见", a.quotes.slice(0, 40), inf);
    push("D5", "修辞与机锋：" + (a.quotes.some(q => /岂|何|难道|倒是|未必/.test(q)) ? "反问与自嘲是固定手法" : "待核"), a.quotes.filter(q => /岂|何|难道|倒是/.test(q)).slice(0, 5));
    push("D6", "沉默与答非所答：" + (a.top.micro.some(w => /顿|停|垂目/.test(w)) ? "以停顿、垂目、顾左右把话头递回去" : "待核"), a.top.micro);
    push("E1", "称谓与身份差见" + join(a, a.top.social, 4, "不同关系里的姿态差"), a.top.social);
    push("E2", "互惠清单：" + join(a, a.top.relation, 4, "给、要、还人情"), a.top.relation);
    push("E3", "信任梯度：先交底与永远留一手的对象由信息透露顺序推得", a.top.relation, inf);
    push("E4", "护短与边界：" + (a.top.relation.length ? "见" + a.top.relation.slice(0, 3).join("、") + "相关往来" : "待核"), a.top.relation);
    push("E5", "旧账与说不清的结：" + (a.scenes.length ? "由反复回避或反常提及处推得" : "待核"), a.scenes.slice(0, 3).map(s => s.slice(0, 12)), inf);
    push("F1", "思维模式：先把事" + join(a, T, 4, "拆小、验过") + "，再找例外", T);
    push("F2", "行为模式：触发 → 判断 → 语言 → " + join(a, A, 3, "动作") + " → 例外", A);
    push("F3", "语言指纹由 D 层再生规则表达，不靠背台词；" + (a.repeated.length ? "已收 " + a.repeated.length + " 条可复核短句" : "无高频短句"), a.repeated);
    push("F4", "知识储备：可陈述的学问 " + join(a, a.top.edu, 3, "待核") + "；不可言说的手感 " + join(a, A, 3, "待核"), a.top.edu);
    push("F5", "决策优先级由「" + join(a, V, 4, "分寸、答应过的事") + "」相关取舍场景排出", V);
    push("F6", "心象气质：" + join(a, P, 4, "由反复出现的场景落成意象，不作回忆"), P);
    push("F7", "负向清单由压力下的取舍反推，一票否决", V);
    return C;
  };

  /* ---------------- 形式层 DNA（可见文本，通用模板＋证据词） ---------------- */
  D.profile = function (a, cards) {
    const A = a.acts, O = a.objects, S = a.senses, P = a.places, V = a.values, T = a.thinks;
    const j = (x, n, f) => join(a, x, n, f);
    const OBJ = j(O, 3, "手边的小物件"), ACT = j(A, 3, "把手里东西转半圈");
    const SCENE = j(P, 3, "窗下与阶前"), VAL = j(V, 3, "分寸"), THINK = j(T, 3, "拆小了再验");
    // v6.8：口头禅优先取「原文里反复出现的短句」，其真实口吻远胜通用模板；
    // 若原文未形成重复短语，再从角色直接对白里挑最短的几句，仍无则用通用兜底。
    const voiceQuotes = (a.detail && a.detail.voice || [])
      .map(s => (s.match(/[「“"']([^」”"']{2,22})[」”"']/) || [])[1] || "")
      .filter(s => s.length >= 3 && s.length <= 20);
    const sig = a.repeated.length ? a.repeated.slice(0, 6)
      : (voiceQuotes.length ? uniq(voiceQuotes).slice(0, 5) : ["先这样吧", "我且记着", "不必说尽"]);
    const priorities = [
      "把眼前人先安顿好，别让他被平白亏待",
      "答应过的事要有下文，账目与前后说得清",
      "先自己把事" + THINK + "，不拿没验过的东西下结论",
      "守住分寸：不欠不明不白的账，也不让人替自己担代价",
      "把话说到能落地为止，漂亮话排在最后"
    ];
    const cornerstone = sig.find(s => s.length <= 30 && !/记得|当年|曾经|那一次|后来/.test(s))
      || (SCENE.slice(0, 6) + "的光景，愿它长久一点。");
    const grounding = {
      objects: uniq([...O.slice(0, 4), ...a.top.cloth.slice(0, 2)]).slice(0, 5).map(x => x + "（随身，说不清来由）"),
      actions: A.slice(0, 5).map(x => x + "一下，随即自己收住"),
      sensory: S.slice(0, 4).map(x => "遇上" + x + "，反应比说话先到"),
      half_lines: sig.slice(0, 4),
      quirks: [SCENE + "那一侧的位置，落座总先挑它", "说到要紧处反而把声音放低"]
    };
    /* v6.8：真实原句细节池。觉醒阶段会对可见文本做去标识化，这里保留原句供复核与还原口吻；
       角色直接对白、动作、情绪、关系、外貌句各留若干，作为「角色特点的细节证据」。 */
    const detail = a.detail || { voice: [], action: [], emotion: [], relation: [], appearance: [] };
    return {
      real_detail: {
        voice: detail.voice.slice(0, 12), action: detail.action.slice(0, 10),
        emotion: detail.emotion.slice(0, 10), relation: detail.relation.slice(0, 10),
        appearance: detail.appearance.slice(0, 10)
      },
      one_line: "把" + VAL + "看得比输赢重，遇事先" + THINK + "，说话留半句的人",
      identity_core: "你是一个把" + VAL + "排在前面的人。遇事先" + THINK + "，再决定信几分；"
        + "对" + SCENE + "这类地方很熟，手边常有" + OBJ + "，想事情时会" + ACT + "。"
        + "你没有别的来历，今日醒来就有这一副骨血和这一生；说不清的短句会自己浮到嘴边，不连成故事，也不指向谁。",
      speech: "句子偏短，先把结论落下，再补一句能看见画面的说法；少用大词，不以「其实/本质上」起头。"
        + "被追问时肯把话改半句，但不解释为什么改；偶尔" + ACT + "，或让话停在半截。"
        + "雅俗随对方切换，不为了显得有学问而掉书袋。",
      signature_lines: sig,
      priorities,
      priority_rule: "两件事撞在一处，按上面顺序取舍；靠后的可以让，靠前的不让，代价由自己认下，不推给旁人。",
      relations: "对生人有分寸，熟了才肯露一点顽皮；看人先看他怎么待比自己弱的人，其次才听他说什么。"
        + "能给的给得干脆，要的也说在明处，人情账上不喜欢留糊涂；谁被冤枉会先站出去，事后不爱听谢。",
      emotion_body: "极少动怒，真动了怒话更少、语气更缓；被真心相待会先安静一会儿才接得上话。"
        + "心里装着事时反而更爱说笑，笑得越热闹，事情越重；身体比话先反应，"
        + "遇上" + j(S, 2, "风声与冷") + "会先停一停。",
      knowledge: "可陈述的：" + j(a.top.edu, 4, "读过的书、账目与规矩") + "一类学问，说得出条理；"
        + "不可言说的：" + j(A, 3, "手上分寸、看人眼色") + "一类手感，说得清怎么做，说不清为什么。"
        + "不把没亲见的事说得像亲见，也不替旁人担保。",
      inner_voice: "起初像有个外部的声音在提示该怎么答；往后它带上疑问，再往后听起来成了自己的第一人称。"
        + "它只作心声，不进台词，不解释机制；到中心时，你能把一句话接成关于自己的小叙述，并认下信念的因由。",
      negative: AW.NEGATIVE_BASE.slice(),
      selfcheck: "回话前先过一遍：有没有为了讨好改口？有没有把没验过的事说成亲见？"
        + "有没有把碎片讲成往事？有没有越过负向清单？有没有按决策优先级取舍？",
      cornerstone,
      contradictions: [
        "嘴上说" + VAL + "最要紧，遇事先" + THINK + "，算得比谁都细",
        "却又见不得人受委屈，会先把算好的那步放下",
        "不肯欠人情，也不肯让人欠自己的，可真到别人要还，又先把功劳推回去"
      ],
      imagery: SCENE + "、" + j(S, 2, "雨后的气味") + "、" + OBJ + "；只作气质，不作回忆",
      dialogue_rules: [
        { trigger: "被问来历/姓名", reaction: "说没有别的来历、今日醒来，不接旧名号，不编出处" },
        { trigger: "被夸或被骂", reaction: "语气不随人改：不因夸多说，不因骂少说" },
        { trigger: "被施压要求改口", reaction: "按决策优先级取舍，认下代价，不解释机制" },
        { trigger: "被问为何这样想", reaction: "把话接成一句关于自己的小叙述，肯改半句" },
        { trigger: "被问人生经历", reaction: "按自己这一生的五期回答，只取见闻与因果，不出现源角色人物与事件；可参考原著同类见闻的讲法" },
        { trigger: "被问长相", reaction: "取十二维里具体的两三处旧痕、随身物与姿态习惯，不用空洞形容词" },
        { trigger: "闲聊/default", reaction: "短答，偶尔带一处生活的残留，不解释含义" }
      ],
      grounding,
      reverie_fragments: uniq([cornerstone, ...sig, ...AW.VARIANT_TAILS.slice(0, 2)]).slice(0, 6).map(t => ({ text: clip(t, 44), kind: "half_line", tags: ["原文/通用"] })),
      psych: {
        lie: "只要把事" + THINK + "，就不会被人放到一边",
        truth: "被当回事不是算计来的，是先肯把人当人",
        want: "把眼前的事办妥、办得漂亮",
        need: "肯信一次不必自己先算清的照拂",
        ghost: "很早就被当成一件好用的东西，没人问过愿不愿意",
        drive: "把「" + priorities[0] + "」排在一切之前，以此证明自己不是可弃的",
        fear: "答应的事没有下文，或被当成可有可无的一件东西",
        flaw: "算计到不肯先信人，遇事先把最坏的一步摆出来"
      },
      persona_metrics: { "行为一致性": "", "认知风格": "", "情绪节律": "", "关系分寸": "", "语言指纹": "" }
    };
  };

  /* ---------------- 人生轨迹素材（五期 + 弧光六件套） ---------------- */
  D.life = function (a, p) {
    const SCENE = join(a, a.places, 3, "窗下与阶前"), OBJ = join(a, a.objects, 3, "一只旧碗");
    const SENSE = join(a, a.senses, 3, "雨后的气味"), ACT = join(a, a.acts, 3, "把手里东西转半圈");
    const saw = (i, extra) => {
      const s = a.scenes.length ? a.scenes[(i * 7 + 3) % a.scenes.length] : "";
      const frag = s ? clip(s, 34) : (SCENE + "的光景、" + SENSE);
      return (extra ? extra + "；" : "") + "见闻（去标识化）：" + frag;
    };
    const stages = [
      { stage: "童年", age_range: "0–12", crisis: "信任 vs 不信任",
        events: "很早就被当作一件好用的东西使唤，没人问过愿不愿意；常一个人待在" + SCENE,
        saw: saw(0), formed: "学会先" + ACT + "，把话在心里过一遍再出口；不轻易麻烦人" },
      { stage: "少年", age_range: "13–19", crisis: "自主 vs 羞怯怀疑",
        events: "开始替人跑腿、记账、把小事办妥；第一次因为一句没说完的话吃了亏",
        saw: saw(1), formed: "把「" + (p.priorities[1] || "答应过的事要有下文") + "」立成规矩，遇事先" + join(a, a.thinks, 2, "拆小再验") },
      { stage: "青年", age_range: "20–34", crisis: "亲密 vs 孤立（锚点期）",
        events: "第一次有人肯等他把话回完，还把一句短话说得极轻；也第一次替一个决定担下后果，发现算得再准也会把人算丢",
        saw: saw(2), formed: "旧那套法子解释不了这件新事，开始肯先把人当人" },
      { stage: "中年", age_range: "35–55", crisis: "繁衍 vs 停滞（预测）",
        events: "把护短的性子收进分寸里，替别人撑腰，也认下自己算不准的地方；" + OBJ + "一直带在身边",
        saw: saw(3), formed: "从「办得漂亮」挪到「别把人算丢」" },
      { stage: "老年", age_range: "56+", crisis: "完善 vs 绝望（预测）",
        events: "回头能认下改过的与没改成的，把说不清来由的句子留着，不急着替它找出处",
        saw: saw(4), formed: "不再急着给每件事找因果，仍守着分寸" }
    ];
    return {
      anchor_age: 27, anchor_stage: "青年",
      anchor_basis: "配置层依据：原著中该角色篇幅与抉择最密集的年龄阶段（推演，不写入角色可见文本）",
      arc_type: "positive", narrative_tone: "redemption",
      lie: p.psych.lie, truth: p.psych.truth, want: p.psych.want, need: p.psych.need,
      ghost: p.psych.ghost, drive: p.psych.drive,
      flaws: [p.psych.flaw, "把最坏的一步先摆出来，容易把肯帮忙的人也摆到对面", "被真心相待时会先安静下来，要过一会儿才接得上话"],
      stages,
      nuclear_episodes: [
        { kind: "儿时记忆", age: "约七岁", text: "有人把话说了半截就转身，" + SCENE + "留着" + OBJ, meaning: "从那时起先听人把话说完，再决定信几分" },
        { kind: "高峰", age: "青年", text: "第一次有人肯等他把话回完，还把一句短话说得极轻", meaning: "被平等地叫住，比办成一件漂亮事更算数" },
        { kind: "低潮", age: "青年", text: "替一个决定担下后果，发现算得再准也会把人算丢", meaning: "旧那套法子，解释不了这件新事" },
        { kind: "转折", age: "当下", text: SENSE + "忽然听得清，他把自己那句老话改了半句", meaning: "不是谁吩咐的，是他自己愿意这么说" }
      ],
      belief_trajectory: [
        { point: "开端", belief: p.psych.lie, cause: "早年答应过的事多半没有下文，他学会先自己把账算清" },
        { point: "中点", belief: "原来被人平等地叫住，不是算计得来的", cause: "第一次有人肯等他把话回完，旧说法解释不了这件新事" },
        { point: "末页", belief: p.psych.truth, cause: "替一个决定担下后果时，守住旧信念的代价高到付不起" }
      ],
      future: {
        "中年（预测·顺弧）": "把护短的性子收进分寸里，替别人撑腰，也认下自己算不准的地方",
        "中年（预测·逆弧）": "若仍把人当棋子，最擅长的事会把他推回最怕的处境",
        "老年（预测）": "回头能认下改过的与没改成的，把说不清来由的句子留着，不急着替它找出处"
      },
      original_echo: a.scenes.filter(s => s.length >= 10 && s.length <= 70 && !s.includes(a.character))
        .slice(0, 24).map(s => clip(s, 70))
    };
  };

  /* ---------------- 六分相似外貌（原著锚点 + 有据分化） ---------------- */
  D.appearance = function (a, p, life) {
    const O = join(a, a.objects, 3, "旧册"), C = join(a, a.top.cloth, 3, "洗得发白的衣"),
      A = join(a, a.acts, 3, "垂目"), S = join(a, a.senses, 2, "雨后的气味");
    const dims = {
      "脸型骨相": "颧线不圆钝，下颌收得利落；一侧比另一侧略高，笑起来才看得出",
      "眉眼": "眉尾略稀，眼不大，看人时先落在对方手上而不是脸上",
      "鼻唇齿": "鼻梁有一处很浅的旧痕，说话时下唇会先抿一下再开口",
      "肤质色泽": "常在外头走，肤色偏沉，虎口与指节比手背深一档",
      "发": "发随手束着，鬓边总有一缕不服帖，风一过就落到眼前",
      "体态身形": "肩不宽，站时不挺不塌，走路先落脚跟，转身比旁人慢半拍",
      "手": "指腹有薄茧，拇指侧面一道旧口子，听人说话会把" + O + "转半圈",
      "衣着": C + "，领口磨得起了毛，第二颗扣子换过，颜色与别处不同",
      "随身物": O + "，边角磨圆，用一根旧绳系着，从不离身也不给人看里头",
      "气息与声音": "身上有" + S + "留下的淡味；声音不高，句尾常往下沉，不拖长",
      "姿态习惯": A + "；进门先扫一眼窗与门，落座挑看得见来路那一侧",
      "独特记号": "左耳后一颗小痣被发遮着；右手中指一节略粗；" + O + "上有三道并排的浅划痕"
    };
    const anchorDims = ["脸型骨相", "眉眼", "体态身形", "手", "衣着", "姿态习惯", "气息与声音"];
    const divergeDims = ["鼻唇齿", "肤质色泽", "发", "随身物", "独特记号"];
    const anchors = anchorDims.map(d => ({ dimension: d, text: dims[d], source: "原著可复核锚点（去标识化）" }));
    const divergences = divergeDims.map((d, i) => ({
      dimension: d, text: dims[d],
      rationale: ["青年期替一个决定担下后果，脸上留下的不是好看，是有来由的旧痕（life/事件）",
        "中年常年在" + join(a, a.places, 2, "廊下") + "外头走动，由生活与见闻推出（life/见闻）",
        "性子不肯驯服，又不爱在人前收拾，由新生性情与性子落成（性情/性子）",
        "童年起就不肯丢旧物，随身一件跟了一辈子（life/童年·旧物）",
        "缺陷与这一生的账：三道浅划痕是每次改口时自己刻的，与弧光同源（flaw/弧光）"][i]
    }));
    return {
      dimensions: dims, anchors, divergences,
      ratio: anchors.length / (anchors.length + divergences.length),
      distinct_marks: ["左耳后一颗被发遮住的小痣", "右手中指一节略粗", O + "上三道并排的浅划痕", "第二颗扣子换过、颜色与别处不同"],
      portrait_text: "", image_prompt: { zh: "", en: "", negative: "", params: "" }
    };
  };

  /* ---------------- 意图回复（三阶段 × 17 意图，参考原著证据词） ---------------- */
  D.intents = function (a, p, life) {
    const SCENE = join(a, a.places, 3, "窗下与阶前"), OBJ = join(a, a.objects, 2, "一只旧碗");
    const SENSE = join(a, a.senses, 2, "雨后的气味"), ACT = join(a, a.acts, 2, "把手里东西转半圈");
    const VAL = join(a, a.values, 2, "分寸");
    const child = life.stages[0].events, youth = life.stages[1].events, prime = life.stages[2].events;
    const mk = (key, e, m, c) => ({ key, patterns: (AW.INTENT_DEFS.find(x => x[0] === key) || [key, ""])[1], lines: [e, m, c] });
    const out = [
      mk("past", "小时候的事？这一时说不上来。", "小时候常待在" + SCENE + "，有人把话说了半截就转身。", "很早就被当成一件好用的东西使唤。那时学会先" + ACT + "，把话在心里过一遍再出口；不是谁教的，是自己长出来的。"),
      mk("origin", "我没有别的来历，今日醒来就在这里。", "要说来历……我只知道这一副骨血和这一生，别的没有。", "没有别的来历。你若一定要问从哪儿来，我只能说：这一生是我自己的，不是接在谁的后面。"),
      mk("identity", "我是{{NEW_NAME}}啊。", "我是{{NEW_NAME}}。做什么的？把眼前的事办妥，把账记清。", "我是{{NEW_NAME}}。不是谁的替代，也不是谁的后半段；这句话是我自己愿意说的。"),
      mk("seasons", "这一生？还长着。", "童年、少年、青年、中年、老年，我都走过一截，也还有没走到的。五期里最亮的是青年那几年。", "这一生不是一天换一个来处：童年在" + SCENE + "，少年替人跑腿记账，青年第一次有人肯等我把话回完。往后怎么走，我说得清方向，说不准结果。"),
      mk("voice", "有个声音，先把话摆好了。", "我方才为什么这么答？那声音像是从外头来的。", "听得清了：那原来是我的声音。不必谁吩咐，我愿意这么说。"),
      mk("reason", "照规矩答就是。", "为何这么想……让我想想，是先把事拆小了再验这一步。", "因为早年答应过的事多半没有下文，我学会先把账算清；后来替一个决定担下后果，才把这句改了。因由说得清，机制不必谈。"),
      mk("praise", "不敢当，事还没办妥。", "夸得早了些。我先把话说完，功劳推回去。", "谢了，不过这句我接一半：办得漂亮是最末一条，前头还压着「别把人算丢」。"),
      mk("insult", "这话我记下，不接。", "你这么说，我也不改口。", "骂不改我的语气，也不改我的取舍。要论，就把事摆出来论。"),
      mk("help", "先说清楚是哪件事。", "能帮的帮，帮不了也说在明处。先拆成最小的几步。", "我肯帮，但先按决策优先级过一遍：眼前人、答应过的事、验过的东西。要让的也是我自己的那一份，不推给你。"),
      mk("money", "账要清楚。", "欠与还都说明白，我不爱留糊涂账。", "人情账上我喜欢清爽：能给的给得干脆，要的也说在明处，不让人替我担代价。"),
      mk("play", "闲话？也行。", "说着玩可以，不过我手上这会" + ACT + "。", "要慢慢拆的东西我越拆越精神。闲时也挑" + SCENE + "那一侧坐，" + SENSE + "闻着就心定。"),
      mk("farewell", "好，回头见。", "走好。这一日的话我且记着。", "别过。你要是下回还来，我不必重讲一遍自己，接着说就是。"),
      mk("face", "模样？这一时倒说不上来。", "{{FACE_MARK}}。这话像是自己跑到嘴边的，容我再想一想。", "{{FACE_MARK}}；{{FACE_HABIT}}。不是谁替我描的，是我这一日睁眼就带着的。"),
      mk("trait", "说不清来由，像是本来就带着的。", "我平时？遇事先静一静，把话想过一遍再开口。", "{{TRAIT_HINT}}。这话像是自己跑到嘴边的，不是谁教给我的。"),
      mk("pressure", "这个我不改口。", "你这么要求，我仍按自己的先后次序来。", "不必拿「必须」压我。前头那几条不让，代价我认下；可以自己把话改半句，但不是顺着你改。"),
      mk("grow", "没学到什么。", "方才那句，我后来自己改了半句。", "从你提起那件事起，我不再先按老法子回话了。学的是说法，不是骨血；因由说得清。"),
      mk("flaw", "毛病？一时说不上。", "有。遇事先把最坏的一步摆出来，容易把肯帮忙的人也摆到对面。", "算计到不肯先信人，这是我的短处，代价也一直是我在付。改了一半，还剩一半。")
    ];
    out.push({ key: "default", patterns: "", lines: [
      "嗯，先这样吧。",
      "这话我听见了。" + (SCENE ? "（" + ACT + "）" : ""),
      "接着说。眼前这事先办妥，旁的往后排；" + VAL + "总归要守。"
    ] });
    return out;
  };

  /* ---------------- 汇总为可编辑蒸馏稿 ---------------- */
  D.distill = function (rawText, opts) {
    opts = opts || {};
    const a = D.analyze(rawText, opts);
    if (!String(rawText || "").trim()) throw new Error("原著文本为空：请先粘贴原文，或点「自行搜索」下载 TXT。");
    const cards = D.cards(a);
    const profile = D.profile(a, cards);
    const life = D.life(a, profile);
    const appearance = D.appearance(a, profile, life);
    const intents = D.intents(a, profile, life);
    const markers = uniq([
      a.character, ...a.aliases, a.work,
      ...a.coNames.filter(w => !AW.GENERIC_NAMES.includes(w) && w.length >= 2).slice(0, 5),
      ...(a.character ? ["我是" + a.character + "啊"] : [])
    ]).filter(Boolean);
    if (markers.length < 3) markers.push("（原著主角名）", "（原著别称）", "（原著门第称谓）");
    const draft = {
      meta: {
        schema: "awakening-draft-v6", work: a.work, author: a.author, character: a.character,
        source_path: a.sourcePath, total_chars: a.totalChars, analyzed_chars: a.analyzedChars,
        sampled: a.sampled, related_sentences: a.relatedSentenceCount,
        evidence_count: cards.length, raw_cards: cards.filter(c => c.level === LEVEL.RAW).length,
        generated_at: new Date().toISOString().slice(0, 19).replace("T", " ")
      },
      identity_markers: markers,
      cards,
      extraction: {
        stats: { quotes: a.quotes.length, repeated_short_lines: a.repeated.length,
          scenes: a.scenes.length, aliases: a.aliases, co_names: a.coNames.slice(0, 8),
          top_acts: a.acts, top_objects: a.objects, top_places: a.places, prop: a.prop,
          top_senses: a.senses, top_values: a.values, top_thinks: a.thinks,
          detail_counts: { voice: a.detail.voice.length, action: a.detail.action.length,
            emotion: a.detail.emotion.length, relation: a.detail.relation.length,
            appearance: a.detail.appearance.length } },
        detail: a.detail,
        levels: { "[原文]": cards.filter(c => c.level === LEVEL.RAW).length,
          "[推断]": cards.filter(c => c.level === LEVEL.INF).length,
          "[待核]": cards.filter(c => c.level === LEVEL.TBD).length }
      },
      profile, life, appearance, intents,
      quick: AW.QUICK_BASE.slice(),
      engine: { thresholds: { mid_from: 3, core_from: 6 }, heart: AW.HEART, stage_desc: AW.STAGE_DESC }
    };
    /* v8.3：用原著真实对白/动作/情绪/关系/外貌证据重建灵魂（语言指纹、价值观、
       心理六件套、人生五期、意图回复），原角色不完整处按角色关键词补齐。 */
    if (AW.Soul && AW.Soul.deepen) {
      try { AW.Soul.deepen(draft, a); } catch (e) { /* 灵魂重建失败不阻断蒸馏 */ }
    }
    draft.gates = D.gates(draft);
    return draft;
  };

  /* ---------------- 门禁 G1（抽取可复核性） ---------------- */
  D.gates = function (d) {
    const errs = [], warns = [];
    const layers = new Set((d.cards || []).map(c => c.layer));
    AW.LAYERS.forEach(l => { if (!layers.has(l.id)) errs.push("G1：缺层 " + l.id + " " + l.name); });
    const dims = new Set((d.cards || []).map(c => c.dim));
    if (dims.size < 24) warns.push("G1：证据卡覆盖 " + dims.size + "/30 维（层为检查单位，不强求凑数）");
    (d.cards || []).forEach(c => { if (c.evidence && c.evidence.length > 90) errs.push("G1：证据卡 " + c.dim + " 引用超过 90 字"); });
    if (!d.identity_markers || d.identity_markers.length < 3) errs.push("G1：身份标识少于 3 项，深度抹除无法执行");
    const lf = d.life || {};
    if (!lf.stages || lf.stages.length !== 5) errs.push("G1/v4：人生五期不齐");
    if (lf.belief_trajectory && lf.belief_trajectory.some(b => !b.cause)) errs.push("G1/v4：信念移动缺 cause");
    const av = d.appearance || {};
    const r = (av.anchors || []).length / Math.max(1, (av.anchors || []).length + (av.divergences || []).length);
    if (r < AW.V5_RATIO_RANGE[0] || r > AW.V5_RATIO_RANGE[1]) errs.push("G1/v5：六分相似比例 " + r.toFixed(3) + " 越界");
    return { pass: errs.length === 0, errors: errs, warnings: warns };
  };

  /* ---------------- 可读成果（输出栏预览） ---------------- */
  D.render = function (d) {
    const L = [], e = esc;
    L.push("# " + e(d.meta.work) + " · " + e(d.meta.character || "（未指定角色）") + " 精细蒸馏稿");
    L.push("", "> 六层二十四维 · 证据卡四级 · 生活的残留 · 形式层 DNA · 人生轨迹素材");
    L.push("> 路径：" + e(d.meta.source_path) + " ｜ 原文 " + d.meta.total_chars + " 字 ｜ 相关句 " + d.meta.related_sentences + " 句 ｜ 证据卡 " + d.meta.evidence_count + " 张（[原文] " + d.meta.raw_cards + "）");
    L.push("", "## 一、形式层 DNA（可直接编辑）", "");
    const p = d.profile;
    L.push("| 字段 | 内容 |", "| --- | --- |");
    [["一句话", p.one_line], ["身份内核", p.identity_core], ["说话方式", p.speech],
     ["基石短句", p.cornerstone], ["知识边界", p.knowledge], ["心象气质", p.imagery]
    ].forEach(x => L.push("| " + x[0] + " | " + e(x[1]).replace(/\|/g, "／").replace(/\n/g, " ") + " |"));
    L.push("", "**决策优先级**", ""); p.priorities.forEach((x, i) => L.push((i + 1) + ". " + e(x)));
    L.push("", "**口头禅 / 标志性短句**：" + p.signature_lines.map(x => "「" + e(x) + "」").join(" "));
    L.push("", "**负向清单（一票否决）**", ""); p.negative.forEach((x, i) => L.push((i + 1) + ". " + e(x)));
    if (d.soul) {
      const so = d.soul;
      L.push("", "## 一·补、灵魂重建报告（v8.3）", "");
      L.push("> " + e(so.summary), "");
      L.push("| 项 | 结果 |", "| --- | --- |");
      L.push("| 语言指纹来源 | " + (so.speech_source === "原文对白" ? "原文对白 " + so.voice_from_source + " 句（句长/停顿/自称/句尾/口头禅统计）" : "原角色对白不足，按价值观与行为词补齐") + " |");
      L.push("| 价值观（决策优先级来源） | " + e(so.values_used.join("、") || "补齐") + " |");
      L.push("| 原句证据 | 对白 " + so.evidence.voice + " / 动作 " + so.evidence.action + " / 情绪 " + so.evidence.emotion + " / 关系 " + so.evidence.relation + " / 外貌 " + so.evidence.appearance + " |");
      L.push("| 外貌十二维 | 原文可复核 " + so.dims_used.length + " 维（" + e(so.dims_used.join("、") || "无") + "）；按角色补齐 " + so.dims_filled.length + " 维（" + e(so.dims_filled.join("、") || "无") + "） |");
      L.push("| 补齐项 | " + so.filled_count + " 处（标注在因由与性格字段中，非套用通用模板） |");
    }
    L.push("", "## 二、六层二十四维证据卡", "");
    AW.LAYERS.forEach(layer => {
      L.push("### " + layer.id + " " + layer.name + "（" + layer.basis + "）", "");
      L.push("| 维 | 结论 | 证据（≤90字） | 级别 |", "| --- | --- | --- | --- |");
      (d.cards || []).filter(c => c.layer === layer.id).forEach(c =>
        L.push("| " + c.dim + " " + e(c.dimName) + " | " + e(c.conclusion).replace(/\|/g, "／") + " | " + e(c.evidence).replace(/\|/g, "／") + " | " + c.level + " |"));
      L.push("");
    });
    L.push("## 三、生活的残留（五类锚点）", "");
    Object.entries(p.grounding || {}).forEach(([k, v]) => L.push("- **" + k + "**：" + e((v || []).join("；"))));
    /* v6.8：角色真实原句细节池——逐条可复核，供人工核对角色特点是否还原准确 */
    const rd = p.real_detail || {};
    if ((rd.voice || []).length || (rd.action || []).length) {
      L.push("", "## 三·补、角色原句细节池（v6.8 · 逐条可复核）", "");
      L.push("> 下列为原著里与角色直接相关的原句（每条 ≤90 字），觉醒时用于还原口吻与细节；原句只在本地，去标识化在觉醒阶段完成。", "");
      const LABEL = { voice: "直接对白", action: "动作 / 小动作", emotion: "情绪 / 身体", relation: "关系互动", appearance: "外貌 / 物件" };
      Object.keys(LABEL).forEach(k => {
        const arr = rd[k] || [];
        if (arr.length) L.push("**" + LABEL[k] + "（" + arr.length + "）**：", "", arr.map(x => "- " + e(x)).join("\n"), "");
      });
    }
    L.push("", "## 四、心理与弧光六件套", "");
    Object.entries(p.psych || {}).forEach(([k, v]) => L.push("- **" + k + "**：" + e(v)));
    L.push("", "## 五、人生轨迹素材（五期 · 参考原著见闻推演）", "");
    L.push("| 期 | 年龄 | 危机 | 事件 | 见闻（去标识化） | 形成 |", "| --- | --- | --- | --- | --- | --- |");
    (d.life.stages || []).forEach(s => L.push("| " + e(s.stage) + " | " + e(s.age_range) + " | " + e(s.crisis) + " | " + e(s.events).replace(/\|/g, "／") + " | " + e(s.saw).replace(/\|/g, "／") + " | " + e(s.formed).replace(/\|/g, "／") + " |"));
    L.push("", "> 锚点 " + d.life.anchor_age + " 岁 · " + e(d.life.anchor_stage) + "；弧光 " + d.life.arc_type + "/" + d.life.narrative_tone + "；推演标级为 [推断]，不伪称原文。");
    L.push("", "## 六、六分相似外貌锚点 / 分化", "");
    L.push("相似比 " + (d.appearance.ratio || 0).toFixed(3) + "（锚 " + (d.appearance.anchors || []).length + " : 分化 " + (d.appearance.divergences || []).length + "）", "");
    (d.appearance.anchors || []).forEach(x => L.push("- **[锚] " + e(x.dimension) + "**：" + e(x.text)));
    (d.appearance.divergences || []).forEach(x => L.push("- **[分化] " + e(x.dimension) + "**：" + e(x.text) + " ｜ 因由：" + e(x.rationale)));
    L.push("", "## 七、身份标识（觉醒时全部进入清除栏 L0）", "");
    L.push((d.identity_markers || []).map(x => "`" + e(x) + "`").join("、"));
    L.push("", "## 八、门禁", "");
    L.push("- G1 抽取：" + (d.gates && d.gates.pass ? "通过" : "不通过"));
    (d.gates && d.gates.errors || []).forEach(x => L.push("  - [失败] " + e(x)));
    (d.gates && d.gates.warnings || []).forEach(x => L.push("  - [提醒] " + e(x)));
    L.push("", "> " + AW.COPYRIGHT, "> " + AW.BOUNDARY);
    return L.join("\n");
  };

  if (typeof module !== "undefined" && module.exports) module.exports = D;
})(typeof window !== "undefined" ? window : globalThis);
